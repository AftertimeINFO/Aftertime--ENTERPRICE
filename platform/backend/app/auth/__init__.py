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
"""

from __future__ import annotations

import base64
import hashlib
import hmac
import json
import os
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

    @property
    def permissions(self) -> set[str]:
        return permissions.permissions_of(self.roles)

    @property
    def actor(self) -> str:
        return self.username if self.kind == "user" else f"{self.kind}:{self.username}"

    def view(self) -> dict[str, Any]:
        return {"kind": self.kind, "username": self.username, "name": self.name, "email": self.email, "roles": self.roles,
                "provider": self.provider, "permissions": sorted(self.permissions)}


def client_address(request: Request) -> str:
    forwarded = request.headers.get("x-forwarded-for", "")
    return (forwarded.split(",")[0].strip() if forwarded else (request.client.host if request.client else ""))[:80]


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
    return Identity("user", row.subject, row.username, row.name, row.email, list(row.roles or []), row.provider)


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
        # anonymous in the optional mode: everything, as before 1.56.0; in the required mode - nothing (1.62.0)
        "permissions": sorted(identity.permissions) if identity else (
            sorted(permissions.PERMISSIONS) if config.mode == "optional" else []),
        "login_required": config.mode == "required" and identity is None,
        "account_url": f"{config.issuer}/account/", "token_url": config.token_url,
    }


@router.get("/catalog")
def catalog() -> dict[str, Any]:
    return {"roles": [{"id": role, "keycloak": permissions.ROLE_PREFIX + role, "title": title,
                       "permissions": sorted(permissions.ROLE_PERMISSIONS[role])} for role, title in permissions.ROLES.items()],
            "permissions": [{"id": key, "title": title} for key, title in permissions.PERMISSIONS.items()]}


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
    return response


@router.get("/sessions")
def active_sessions(request: Request) -> list[dict[str, Any]]:
    identity: Identity | None = getattr(request.state, "identity", None)
    if identity is None or "admin" not in identity.permissions:
        raise HTTPException(403, "Сеанси бачить лише адміністратор")
    with SessionLocal() as db:
        return sessions.active(db)


def _resolve(request: Request, config: oidc.AuthSettings) -> Identity | None:
    with SessionLocal() as db:
        return identify(request, db, config)


def install(app: FastAPI) -> None:
    app.include_router(router)

    @app.middleware("http")
    async def authenticate(request: Request, call_next):  # noqa: ANN001, ANN202 - Starlette middleware
        config = oidc.settings()
        request.state.identity = None
        request.state.actor = ""
        if config.mode == "off" or not request.url.path.startswith(permissions.API + "/"):
            return await call_next(request)
        try:
            identity = await run_in_threadpool(_resolve, request, config)
        except oidc.TokenError as problem:
            return JSONResponse({"detail": f"Токен не прийнято: {problem}"}, status_code=401)
        except Exception as problem:  # noqa: BLE001 - Keycloak away: a JWT cannot be checked
            return JSONResponse({"detail": f"Не вдалося перевірити токен: {problem}"}, status_code=503)
        request.state.identity = identity
        request.state.actor = identity.actor if identity else ""
        need = permissions.required(request.method, request.url.path)
        if identity is None and need and config.mode == "required":
            detail = "Потрібен вхід в Aftertime"
            if request.url.path.startswith(permissions.API + "/plugins/hooks/"):  # 1.65.0: an agent without its token
                detail += ' (агент: додай до curl -H "Authorization: Bearer $AFTERTIME_SESSION_TOKEN")'
            return JSONResponse({"detail": detail}, status_code=401,
                                headers={"X-Aftertime-Login": "required", "WWW-Authenticate": 'Bearer realm="aftertime"'})
        if identity is not None and identity.kind in ("agent", "agent-session"):
            return await call_next(request)  # its own addresses only (identify); the endpoint checks the token again
        if identity is not None and need and need not in identity.permissions:
            return JSONResponse({"detail": f"Немає права «{permissions.PERMISSIONS.get(need, need)}» ({need}); "
                                           f"ролі: {', '.join(identity.roles) or 'немає'}"}, status_code=403)
        return await call_next(request)

    @app.on_event("startup")
    def _keycloak() -> None:
        keycloak_setup.start()
