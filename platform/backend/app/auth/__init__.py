"""Authentication and permissions of Aftertime (1.56.0): Keycloak as the identity provider.

- People sign in through Keycloak (login and password, Google, Microsoft), always with a second factor (an
  authenticator app); the API is the OIDC client (authorization code + PKCE) and keeps the session (``sessions``).
- Service accounts (bridge, agent runner, CI, VM agent) send ``Authorization: Bearer <JWT>`` got from Keycloak with
  ``client_credentials``. The tokens of Aftertime agents (not a JWT) are checked by their own endpoints as before.
- Every request gets ``request.state.identity`` (``Identity`` or ``None``) and ``request.state.actor`` (for the journal).
- ``AUTH_MODE``: ``off`` - no login; ``optional`` (1.56.0) - an anonymous caller works as before, a signed-in one only
  within its roles; ``required`` (1.62.0) - every request of the API but the login needs a person (session) or a
  service account (JWT); an Aftertime agent token is accepted only on its own addresses (``permissions.AGENT_TOKEN``)
  and is checked here before the endpoint. An anonymous request gets 401 with ``X-Aftertime-Login: required``.
- 1.101.0 (AftertimeINFO/Aftertime--ENTERPRICE#3): a request needs a level in a section (``permissions.need``); roles
  are made in «Доступ» (``access``), people come by one-time invitations; an administrator may look at Aftertime with
  the roles of an invitation (``aftertime_preview`` cookie: read only, his own session stays, every start is journaled).
"""

from __future__ import annotations

import base64
import hashlib
import hmac
import json
import os
import re
import secrets
import time
from dataclasses import dataclass, field
from typing import Any
from urllib.parse import urlencode

from fastapi import APIRouter, FastAPI, HTTPException, Request
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import JSONResponse, RedirectResponse
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.auth import keycloak_setup, oidc, permissions, sessions
from app.db import SessionLocal
from app.services import audit

LOGIN_COOKIE = "aftertime_login"
PREVIEW_COOKIE = "aftertime_preview"     # 1.101.0: an administrator sees Aftertime with the roles of an invitation
PREVIEW_HOURS = 1
# 1.104.3: what the test connection may do although it is not a read: check whether the nodes answer and open the screen
# of a node - the module forces «view only» (no keyboard and mouse) for a test connection
PREVIEW_ACTIONS = re.compile(r"^/api/v1/lab/environments/[^/]+/modules/remote/(check|connect)/?$")
_SIGNING = (os.environ.get("AUTH_SESSION_SECRET") or secrets.token_hex(32)).encode()


@dataclass
class Identity:
    kind: str                     # "user" | "service" | "agent" (1.62.0) | "agent-session" (1.65.0: hooks of one agent session)
    subject: str
    username: str
    name: str = ""
    email: str = ""
    roles: list[str] = field(default_factory=list)
    provider: str = ""
    preview: dict[str, Any] | None = None   # 1.101.0: {"invite", "note", "by"} - an administrator in the test connection

    @property
    def permissions(self) -> set[str]:
        return permissions.permissions_of(self.roles)

    @property
    def sections(self) -> dict[str, str]:
        return permissions.section_levels(self.roles)

    @property
    def actor(self) -> str:
        return self.username if self.kind == "user" else f"{self.kind}:{self.username}"

    def view(self) -> dict[str, Any]:
        return {"kind": self.kind, "username": self.username, "name": self.name, "email": self.email, "roles": self.roles,
                "provider": self.provider, "permissions": sorted(self.permissions), "sections": self.sections,
                "flags": sorted(permissions.flags_of(self.roles)), "stand_admin": permissions.is_stand_admin(self.roles),
                "preview": self.preview}


def client_address(request: Request) -> str:
    """The address of the caller: the last entry of X-Forwarded-For (added by nginx, 1.106.0 - the first entries come from
    the client and could be forged), else the peer of the connection."""
    forwarded = request.headers.get("x-forwarded-for", "")
    hops = [hop.strip() for hop in forwarded.split(",") if hop.strip()]
    return (hops[-1] if hops else (request.client.host if request.client else ""))[:80]


def _agent(db: Session, token: str) -> Identity | None:
    """1.62.0: an Aftertime agent (VM agent, agent runner) by its token; its endpoints check it again (``require_agent``)."""
    from app.models import LabAgent  # noqa: PLC0415 - models import the whole app

    row = db.scalar(select(LabAgent).where(LabAgent.token_hash == hashlib.sha256(token.encode("utf-8")).hexdigest(),
                                           LabAgent.revoked_at.is_(None)))
    return Identity("agent", str(row.id), row.name) if row is not None else None


def session_token(session_id: str) -> str:
    """1.65.0: the token of an agent session for its Claude Code (env ``AFTERTIME_SESSION_TOKEN``): signed with
    ``AUTH_SESSION_SECRET``, valid only for the hooks of this session (``permissions.session_token_path``)."""
    mac = hmac.new(_SIGNING, f"agent-session:{session_id}".encode(), hashlib.sha256).hexdigest()[:40]
    return f"{permissions.SESSION_TOKEN_PREFIX}{session_id}.{mac}"


def _agent_session(token: str) -> str | None:
    """The session id of a valid session token, else ``None``."""
    session_id, _, mac = token[len(permissions.SESSION_TOKEN_PREFIX):].rpartition(".")
    return session_id if session_id and hmac.compare_digest(session_token(session_id), token) else None


def identify(request: Request, db: Session, config: oidc.AuthSettings) -> Identity | None:
    """The caller: a service token (JWT) or the session cookie; ``None`` - anonymous. A bad JWT raises TokenError.
    1.62.0: in the ``required`` mode an Aftertime agent token on its own addresses is an ``agent`` identity."""
    token = request.headers.get("authorization", "").removeprefix("Bearer ").strip()
    if token.startswith(permissions.SESSION_TOKEN_PREFIX):
        session_id = _agent_session(token)
        if session_id is None:
            raise oidc.TokenError("токен сесії агента недійсний")
        if not permissions.session_token_path(request.method, request.url.path, session_id):
            raise oidc.TokenError("токен сесії агента діє лише для хуків своєї сесії")
        return Identity("agent-session", session_id, session_id)
    if token and not oidc.looks_like_jwt(token) and config.mode == "required":
        if not permissions.agent_token_path(request.url.path):
            raise oidc.TokenError("токен агента Aftertime діє лише для адрес агента й ранера")
        agent = _agent(db, token)
        if agent is None:
            raise oidc.TokenError("токен агента недійсний або відкликаний")
        return agent
    if token and oidc.looks_like_jwt(token):
        claims = oidc.verify(token, config)
        client = str(claims.get("azp") or claims.get("client_id") or "")
        if client in config.service_clients:
            return Identity("service", str(claims.get("sub") or ""), client, roles=permissions.roles_from_claims(claims))
        if client == config.client_id:
            return Identity("user", str(claims.get("sub") or ""), str(claims.get("preferred_username") or ""),
                            str(claims.get("name") or ""), str(claims.get("email") or ""), permissions.roles_from_claims(claims))
        raise oidc.TokenError(f"токен клієнта «{client}» Aftertime не приймає")
    row = sessions.find(db, request.cookies.get(sessions.COOKIE, ""))
    if row is None:
        return None
    if not _still_valid(db, row):
        return None
    person = Identity("user", row.subject, row.username, row.name, row.email, list(row.roles or []), row.provider)
    return _previewed(request, db, person) or person


# 1.103.0: a session is checked against Keycloak at most every CHECK_SECONDS (per API process): a person deleted or
# switched off there loses the session, changed roles take effect without a new sign-in (also for changes made in the
# console of Keycloak). Keycloak away - the session stays as it was (no lock-out by an outage).
CHECK_SECONDS = 120
_CHECKED: dict[str, float] = {}


def _check_keycloak(subject: str) -> dict[str, Any] | None | str:
    try:
        return keycloak_setup.user_state(keycloak_setup.admin_client(), subject)
    except Exception:  # noqa: BLE001 - Keycloak away or no rights on the users
        return "unknown"


def _still_valid(db: Session, row: sessions.AuthSession) -> bool:
    now = time.monotonic()
    if now - _CHECKED.get(row.id, 0.0) < CHECK_SECONDS:
        return True
    _CHECKED[row.id] = now
    if len(_CHECKED) > 5000:
        _CHECKED.clear()
    state = _check_keycloak(row.subject)
    if state == "unknown":
        return True
    if state is None or not state["enabled"]:
        audit.record(db, "auth.session.ended", actor=row.username, data={"reason": "deleted" if state is None else "disabled"})
        db.delete(row)
        db.commit()
        _CHECKED.pop(row.id, None)
        return False
    if sorted(state["roles"]) != sorted(row.roles or []):
        audit.record(db, "auth.session.roles", actor=row.username, data={"before": list(row.roles or []), "after": state["roles"]})
        row.roles = state["roles"]
        db.commit()
    return True


def _previewed(request: Request, db: Session, person: Identity) -> Identity | None:
    """1.101.0: the test connection of an administrator - the roles of the invitation instead of his own, while the
    invitation is still active and he is still an administrator of the stand."""
    saved = _unsign(request.cookies.get(PREVIEW_COOKIE, ""))
    if not saved or saved.get("by") != person.subject or not permissions.is_stand_admin(person.roles):
        return None
    from app.auth.roles_store import AuthInvite, invite_state  # noqa: PLC0415 - the store imports the database

    invite = db.get(AuthInvite, str(saved.get("invite") or ""))
    if invite is None or invite_state(invite) != "active":
        return None
    return Identity("user", person.subject, person.username, person.name, person.email, list(invite.roles or []),
                    person.provider, preview={"invite": invite.id, "note": invite.note, "by": person.username})


def _sign(data: dict[str, Any]) -> str:
    body = base64.urlsafe_b64encode(json.dumps(data, separators=(",", ":")).encode()).decode().rstrip("=")
    return body + "." + hmac.new(_SIGNING, body.encode(), hashlib.sha256).hexdigest()


def _unsign(value: str) -> dict[str, Any] | None:
    body, _, mac = value.rpartition(".")
    if not body or not hmac.compare_digest(mac, hmac.new(_SIGNING, body.encode(), hashlib.sha256).hexdigest()):
        return None
    data = json.loads(base64.urlsafe_b64decode(body + "=" * (-len(body) % 4)))
    return data if float(data.get("exp") or 0) > time.time() else None


def _safe_next(value: str | None) -> str:
    value = value or "/"
    return value if value.startswith("/") and not value.startswith("//") and "\\" not in value else "/"


def _pkce() -> tuple[str, str]:
    verifier = secrets.token_urlsafe(48)
    challenge = base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest()).decode().rstrip("=")
    return verifier, challenge


router = APIRouter(prefix="/api/v1/auth", tags=["auth"])


@router.get("/status")
def status(request: Request) -> dict[str, Any]:
    config = oidc.settings()
    identity: Identity | None = getattr(request.state, "identity", None)
    state = keycloak_setup.STATE
    return {
        "mode": config.mode, "ready": bool(state["ready"]), "problem": state["error"],
        "providers": [{"id": "password", "title": "Логін і пароль"}] + [
            {"id": alias, "title": title} for alias, title in (("google", "Google"), ("microsoft", "Microsoft"))
            if state["providers"].get(alias)],
        "user": identity.view() if identity else None,
        # 1.101.0: the sections of the menu with the level of the caller (anonymous in the optional mode - everything)
        "sections": identity.sections if identity else (
            {key: "admin" for key in permissions.SECTIONS} if config.mode == "optional" else {key: "none" for key in permissions.SECTIONS}),
        "users_problem": state.get("users_problem", ""),
        # anonymous in the optional mode: everything, as before 1.56.0; in the required mode - nothing (1.62.0)
        "permissions": sorted(identity.permissions) if identity else (
            sorted(permissions.PERMISSIONS) if config.mode == "optional" else []),
        "login_required": config.mode == "required" and identity is None,
        "account_url": f"{config.issuer}/account/", "token_url": config.token_url,
    }


@router.get("/catalog")
def catalog() -> dict[str, Any]:
    return {"roles": [role.view() for role in permissions.all_roles().values()],
            "permissions": [{"id": key, "title": title} for key, title in permissions.PERMISSIONS.items()],
            "sections": [{"id": key, "title": title} for key, title in permissions.SECTIONS.items()],
            "levels": [{"id": key, "title": permissions.LEVEL_TITLES[key]} for key in permissions.LEVELS],
            "flags": [{"id": key, "title": title} for key, title in permissions.FLAGS.items()]}


@router.get("/login")
def login(next: str | None = None, provider: str | None = None) -> RedirectResponse:
    config = oidc.settings()
    if config.mode == "off":
        return RedirectResponse(_safe_next(next))
    endpoint = oidc.discovery(config)["authorization_endpoint"]
    verifier, challenge = _pkce()
    state, nonce = secrets.token_urlsafe(24), secrets.token_urlsafe(24)
    query = {"response_type": "code", "client_id": config.client_id, "redirect_uri": config.redirect_uri,
             "scope": "openid profile email", "state": state, "nonce": nonce, "code_challenge": challenge,
             "code_challenge_method": "S256", "ui_locales": "uk"}
    if provider in ("google", "microsoft"):
        query["kc_idp_hint"] = provider
    response = RedirectResponse(f"{endpoint}?{urlencode(query)}", status_code=302)
    response.set_cookie(LOGIN_COOKIE, _sign({"state": state, "nonce": nonce, "verifier": verifier, "next": _safe_next(next),
                                              "exp": time.time() + 600}),
                        max_age=600, httponly=True, samesite="lax", secure=config.secure, path="/api/v1/auth/")
    return response


@router.get("/callback")
def callback(request: Request, code: str = "", state: str = "", error: str = "") -> RedirectResponse:
    config = oidc.settings()
    saved = _unsign(request.cookies.get(LOGIN_COOKIE, ""))

    def fail(reason: str) -> RedirectResponse:
        response = RedirectResponse("/?" + urlencode({"auth_error": reason}), status_code=302)
        response.delete_cookie(LOGIN_COOKIE, path="/api/v1/auth/")
        return response

    if error:
        return fail(error)
    if not saved or not code or not hmac.compare_digest(saved.get("state", ""), state):
        return fail("Вхід не завершено: почніть знову (сторінку входу відкрито задовго або в іншому вікні)")
    try:
        tokens = oidc.exchange_code(code, saved["verifier"], config)
        id_claims = oidc.verify(tokens["id_token"], config)
        access = oidc.verify(tokens["access_token"], config)
    except (oidc.TokenError, KeyError) as problem:
        return fail(str(problem))
    audience = id_claims.get("aud")
    audiences = audience if isinstance(audience, list) else [audience]
    if id_claims.get("nonce") != saved.get("nonce") or config.client_id not in audiences:
        return fail("Токен входу не для Aftertime")
    roles = permissions.roles_from_claims(access)
    client = client_address(request)
    with SessionLocal() as db:
        value = sessions.create(db, claims={**id_claims, **{k: access[k] for k in ("identity_provider",) if k in access}},
                                roles=roles, id_token=tokens["id_token"], client=client, hours=config.session_hours)
        audit.record(db, "auth.login", actor=str(id_claims.get("preferred_username") or ""), client=client,
                     data={"roles": roles})
        db.commit()
    response = RedirectResponse(saved.get("next") or "/", status_code=302)
    response.delete_cookie(LOGIN_COOKIE, path="/api/v1/auth/")
    response.set_cookie(sessions.COOKIE, value, max_age=config.session_hours * 3600, httponly=True, samesite="lax",
                        secure=config.secure, path="/")
    return response


@router.post("/logout")
def logout(request: Request) -> JSONResponse:
    config = oidc.settings()
    logout_url = "/"
    with SessionLocal() as db:
        row = sessions.end(db, request.cookies.get(sessions.COOKIE, ""))
        if row is not None:
            audit.record(db, "auth.logout", actor=row.username, client=client_address(request))
            db.commit()
            try:
                end = oidc.discovery(config).get("end_session_endpoint")
                if end:
                    logout_url = f"{end}?{urlencode({'id_token_hint': row.id_token, 'post_logout_redirect_uri': config.public_url + '/'})}"
            except Exception:  # noqa: BLE001 - Keycloak away: the session of Aftertime is ended anyway
                pass
    response = JSONResponse({"logout_url": logout_url})
    response.delete_cookie(sessions.COOKIE, path="/")
    response.delete_cookie(PREVIEW_COOKIE, path="/")
    return response


@router.get("/sessions")
def active_sessions(request: Request) -> list[dict[str, Any]]:
    identity: Identity | None = getattr(request.state, "identity", None)
    if identity is None or identity.preview or not permissions.is_stand_admin(identity.roles):
        raise HTTPException(403, "Сеанси бачить лише адміністратор")
    with SessionLocal() as db:
        return sessions.active(db)


def _resolve(request: Request, config: oidc.AuthSettings) -> Identity | None:
    with SessionLocal() as db:
        return identify(request, db, config)


SAFE_METHODS = ("GET", "HEAD", "OPTIONS")


def cross_site(request: Request, config: oidc.AuthSettings) -> str:
    """1.106.0: CSRF - a changing request that a browser sends from another site (another host, port or scheme) is
    refused, whatever cookie it carries. Modern browsers say it in ``Sec-Fetch-Site``; older ones - by ``Origin``, which
    must be the host of the request itself, the public address or an allowed origin of CORS. Callers without a browser
    (bridge, CI, agents) send neither header and are checked by their tokens."""
    if request.method.upper() in SAFE_METHODS:
        return ""
    site = request.headers.get("sec-fetch-site", "").lower()
    if site in ("cross-site", "same-site"):
        return "Запит з іншого сайту відхилено (захист від CSRF)"
    origin = request.headers.get("origin", "")
    if not site and origin and origin != "null":
        from urllib.parse import urlsplit  # noqa: PLC0415

        from app.config import settings as app_settings  # noqa: PLC0415

        wanted = urlsplit(origin).netloc.lower()
        own = {request.headers.get("host", "").lower(), urlsplit(config.public_url).netloc.lower()}
        own |= {urlsplit(item).netloc.lower() for item in getattr(app_settings, "cors_origins", []) or []}
        if wanted not in own and wanted.split(":")[0] not in {item.split(":")[0] for item in own if item}:
            return "Запит з іншого сайту відхилено (захист від CSRF)"
    elif origin == "null":
        return "Запит з іншого сайту відхилено (захист від CSRF)"
    return ""


def install(app: FastAPI) -> None:
    from app.auth import access  # noqa: PLC0415 - access imports this module

    app.include_router(router)
    app.include_router(access.router)       # 1.101.0: roles, invitations, people, the test connection

    @app.middleware("http")
    async def authenticate(request: Request, call_next):  # noqa: ANN001, ANN202 - Starlette middleware
        config = oidc.settings()
        request.state.identity = None
        request.state.actor = ""
        if config.mode == "off" or not request.url.path.startswith(permissions.API + "/"):
            return await call_next(request)
        refused = cross_site(request, config)
        if refused:
            return JSONResponse({"detail": refused}, status_code=403)
        try:
            identity = await run_in_threadpool(_resolve, request, config)
        except oidc.TokenError as problem:
            return JSONResponse({"detail": f"Токен не прийнято: {problem}"}, status_code=401)
        except Exception as problem:  # noqa: BLE001 - Keycloak away: a JWT cannot be checked
            return JSONResponse({"detail": f"Не вдалося перевірити токен: {problem}"}, status_code=503)
        request.state.identity = identity
        request.state.actor = identity.actor if identity else ""
        need = permissions.need(request.method, request.url.path)
        if identity is None and need and config.mode == "required":
            detail = "Потрібен вхід в Aftertime"
            if request.url.path.startswith(permissions.API + "/plugins/hooks/"):  # 1.65.0: an agent without its token
                detail += ' (агент: додай до curl -H "Authorization: Bearer $AFTERTIME_SESSION_TOKEN")'
            return JSONResponse({"detail": detail}, status_code=401,
                                headers={"X-Aftertime-Login": "required", "WWW-Authenticate": 'Bearer realm="aftertime"'})
        if identity is not None and identity.kind in ("agent", "agent-session"):
            return await call_next(request)  # its own addresses only (identify); the endpoint checks the token again
        if identity is not None and identity.preview and request.method.upper() not in ("GET", "HEAD", "OPTIONS") \
                and not request.url.path.startswith(permissions.API + "/auth/") and not PREVIEW_ACTIONS.match(request.url.path):
            return JSONResponse({"detail": "Тестове підключення за запрошенням: лише перегляд, зміни недоступні"}, status_code=403)
        if identity is not None and need and not permissions.allows(identity.roles, need):
            return JSONResponse({"detail": f"Немає доступу: потрібен рівень {permissions.describe(need)}; "
                                           f"ролі: {', '.join(identity.roles) or 'немає'}"}, status_code=403)
        return await call_next(request)

    @app.on_event("startup")
    def _keycloak() -> None:
        keycloak_setup.start()
