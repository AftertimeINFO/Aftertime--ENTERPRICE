"""«Доступ» (Aftertime 1.101.0, AftertimeINFO/Aftertime--ENTERPRICE#3): roles, one-time invitations, people, the test
connection of an administrator.

- ``/api/v1/auth/admin/...`` - an administrator of the stand (level «admin» in the section «system»); these addresses
  are under ``/auth/`` (no check in the middleware), so every endpoint checks it here (``_admin``);
- ``/api/v1/auth/invite/<token>`` - the page of an invitation, open to anyone with the link: what it gives, making the
  account (a login, a name, a password - Keycloak keeps the password), the test connection for an administrator;
- ``/api/v1/auth/preview/end`` - the end of the test connection.

Every change goes to the journal (``auth.role.*``, ``auth.invite.*``, ``auth.user.roles``); passwords and links never do.
"""

from __future__ import annotations

import re
from datetime import UTC, datetime
from typing import Any

from fastapi import APIRouter, HTTPException, Request
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import JSONResponse
from sqlalchemy import select, update

from app.auth import PREVIEW_COOKIE, PREVIEW_HOURS, Identity, _sign, client_address, keycloak_setup, oidc, permissions, sessions
from app.auth.roles_store import AuthInvite, AuthRole, expiry, find_invite, invite_state, invite_view, new_token, validate
from app.db import SessionLocal
from app.models import new_id
from app.services import audit

router = APIRouter(prefix="/api/v1/auth", tags=["access"])
USERNAME_RE = re.compile(r"^[a-z0-9][a-z0-9._-]{2,39}$")
EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
PASSWORD_MIN = 10


def _identity(request: Request) -> Identity | None:
    return getattr(request.state, "identity", None)


def _admin(request: Request, write: bool = False) -> Identity | None:
    """The caller administers the stand; in the optional mode an anonymous caller does too (as before 1.56.0)."""
    identity = _identity(request)
    if identity is None:
        if oidc.settings().mode in ("off", "optional"):
            return None
        raise HTTPException(401, "Потрібен вхід в Aftertime")
    if identity.preview and write:
        raise HTTPException(403, "Тестове підключення за запрошенням: лише перегляд")
    if not permissions.is_stand_admin(identity.roles):
        raise HTTPException(403, "Доступ і ролі змінює лише адміністратор стенда (рівень «Адміністрування» у розділі «Налаштування стенда й доступ»)")
    return identity


def can_preview(identity: Identity | None) -> bool:
    """1.104.1: the test connection - only a person signed in through Keycloak (not anonymous in any AUTH_MODE, not a
    service account or an agent, not already in a test connection) with the administration of the stand."""
    return (identity is not None and identity.kind == "user" and not identity.preview
            and permissions.is_stand_admin(identity.roles))


def _preview_admin(request: Request) -> Identity:
    identity = _identity(request)
    if identity is None:
        raise HTTPException(401, "Тестове підключення доступне лише адміністратору, що увійшов в Aftertime")
    if not can_preview(identity):
        raise HTTPException(403, "Тестове підключення доступне лише адміністратору стенда, що увійшов в Aftertime")
    return identity


def _actor(identity: Identity | None) -> str:
    return identity.actor if identity else ""


def _link(request: Request, token: str) -> str:
    return f"{oidc.settings().public_url}/invite/{token}"


async def _keycloak(call, *args, **kwargs):  # noqa: ANN001, ANN202 - a blocking call of the admin API of Keycloak
    try:
        admin = await run_in_threadpool(keycloak_setup.admin_client)
        return await run_in_threadpool(call, admin, *args, **kwargs)
    except keycloak_setup.UserExists:
        raise
    except RuntimeError as error:
        raise HTTPException(502, f"Keycloak: {error}") from error


# --- roles -------------------------------------------------------------------------------------------------------------

@router.get("/admin/roles")
def list_roles(request: Request) -> list[dict[str, Any]]:
    _admin(request)
    permissions.invalidate()
    return [role.view() for role in permissions.all_roles().values()]


@router.post("/admin/roles")
async def create_role(request: Request) -> dict[str, Any]:
    identity = _admin(request, write=True)
    value, problems = validate(await request.json(), new=True)
    if problems:
        raise HTTPException(422, "; ".join(problems))
    with SessionLocal() as db:
        if db.get(AuthRole, value["id"]) is not None:
            raise HTTPException(409, f"Роль «{value['id']}» уже є")
        db.add(AuthRole(**value, updated_by=_actor(identity)))
        audit.record(db, "auth.role.create", object=value["id"], actor=_actor(identity), client=client_address(request),
                     data={"sections": value["sections"], "flags": value["flags"], "secrets": value["secrets"]})
        db.commit()
    permissions.invalidate()
    role = permissions.all_roles()[value["id"]]
    await _keycloak(keycloak_setup.ensure_role, role)
    return role.view()


@router.put("/admin/roles/{role_id}")
async def update_role(role_id: str, request: Request) -> dict[str, Any]:
    identity = _admin(request, write=True)
    if role_id in permissions.SYSTEM_ROLES:
        raise HTTPException(409, "Системну роль не змінюють: створіть нову роль")
    value, problems = validate({**(await request.json()), "id": role_id}, new=False)
    if problems:
        raise HTTPException(422, "; ".join(problems))
    with SessionLocal() as db:
        row = db.get(AuthRole, role_id)
        if row is None:
            raise HTTPException(404, "Ролі немає")
        before = {"sections": row.sections, "flags": row.flags, "title": row.title, "secrets": row.secrets}
        row.title, row.description, row.sections, row.flags = value["title"], value["description"], value["sections"], value["flags"]
        row.secrets = value["secrets"]
        row.updated_by, row.updated_at = _actor(identity), datetime.now(UTC)
        audit.record(db, "auth.role.update", object=role_id, actor=_actor(identity), client=client_address(request),
                     data={"before": before, "after": {k: value[k] for k in ("sections", "flags", "title", "secrets")}})
        db.commit()
    permissions.invalidate()
    role = permissions.all_roles()[role_id]
    await _keycloak(keycloak_setup.ensure_role, role)
    return role.view()


@router.delete("/admin/roles/{role_id}")
async def delete_role(role_id: str, request: Request) -> dict[str, Any]:
    identity = _admin(request, write=True)
    if role_id in permissions.SYSTEM_ROLES:
        raise HTTPException(409, "Системну роль не видаляють")
    with SessionLocal() as db:
        row = db.get(AuthRole, role_id)
        if row is None:
            raise HTTPException(404, "Ролі немає")
        waiting = [item.id for item in db.scalars(select(AuthInvite)) if role_id in (item.roles or []) and invite_state(item) == "active"]
        if waiting:
            raise HTTPException(409, f"Роль є в активних запрошеннях ({len(waiting)}): спершу відкличте їх")
        db.delete(row)
        audit.record(db, "auth.role.delete", object=role_id, actor=_actor(identity), client=client_address(request))
        db.commit()
    permissions.invalidate()
    await _keycloak(keycloak_setup.delete_role, role_id)
    return {"deleted": role_id}


# --- invitations -------------------------------------------------------------------------------------------------------

def _roles_of(body: dict[str, Any]) -> list[str]:
    roles = body.get("roles") or []
    known = permissions.all_roles()
    if not isinstance(roles, list) or not roles or any(role not in known for role in roles):
        raise HTTPException(422, f"Ролі запрошення: непорожній список з {', '.join(known)}")
    return sorted(set(roles))


@router.get("/admin/invites")
def list_invites(request: Request) -> list[dict[str, Any]]:
    _admin(request)
    with SessionLocal() as db:
        return [invite_view(row) for row in db.scalars(select(AuthInvite).order_by(AuthInvite.created_at.desc()).limit(200))]


@router.post("/admin/invites")
async def create_invite(request: Request) -> dict[str, Any]:
    identity = _admin(request, write=True)
    body = await request.json()
    roles = _roles_of(body)
    token, token_hash = new_token()
    with SessionLocal() as db:
        row = AuthInvite(id=new_id(), token_hash=token_hash, roles=roles, note=str(body.get("note") or "").strip()[:300],
                         created_by=_actor(identity), expires_at=expiry(body.get("days")))
        db.add(row)
        audit.record(db, "auth.invite.create", object=row.id, actor=_actor(identity), client=client_address(request),
                     data={"roles": roles, "expires_at": row.expires_at.isoformat(), "note": row.note})
        db.commit()
        return {**invite_view(row), "link": _link(request, token)}


@router.post("/admin/invites/{invite_id}/reissue")
async def reissue_invite(invite_id: str, request: Request) -> dict[str, Any]:
    """A new link for an unused invitation (the old link stops working); the time starts again."""
    identity = _admin(request, write=True)
    body = await request.json() if (await request.body()) else {}
    token, token_hash = new_token()
    with SessionLocal() as db:
        row = db.get(AuthInvite, invite_id)
        if row is None:
            raise HTTPException(404, "Запрошення немає")
        if row.used_at is not None:
            raise HTTPException(409, "Запрошення вже використано")
        row.token_hash, row.revoked_at, row.expires_at = token_hash, None, expiry(body.get("days"))
        audit.record(db, "auth.invite.reissue", object=row.id, actor=_actor(identity), client=client_address(request))
        db.commit()
        return {**invite_view(row), "link": _link(request, token)}


@router.post("/admin/invites/{invite_id}/revoke")
def revoke_invite(invite_id: str, request: Request) -> dict[str, Any]:
    identity = _admin(request, write=True)
    with SessionLocal() as db:
        row = db.get(AuthInvite, invite_id)
        if row is None:
            raise HTTPException(404, "Запрошення немає")
        if row.revoked_at is None and row.used_at is None:
            row.revoked_at = datetime.now(UTC)
            audit.record(db, "auth.invite.revoke", object=row.id, actor=_actor(identity), client=client_address(request))
            db.commit()
        return invite_view(row)


def _start_preview(request: Request, identity: Identity | None, row: AuthInvite) -> JSONResponse:
    if not can_preview(identity):
        raise HTTPException(403, "Тестове підключення доступне лише адміністратору стенда, що увійшов в Aftertime")
    if invite_state(row) != "active":
        raise HTTPException(409, "Запрошення неактивне (використане, відкликане чи прострочене)")
    with SessionLocal() as db:
        audit.record(db, "auth.invite.preview", object=row.id, actor=_actor(identity), client=client_address(request),
                     data={"roles": row.roles})
        db.commit()
    config = oidc.settings()
    response = JSONResponse({"preview": row.id, "roles": row.roles, "next": "/"})
    response.set_cookie(PREVIEW_COOKIE, _sign({"invite": row.id, "by": identity.subject,
                                               "exp": datetime.now(UTC).timestamp() + PREVIEW_HOURS * 3600}),
                        max_age=PREVIEW_HOURS * 3600, httponly=True, samesite="lax", secure=config.secure, path="/")
    return response


@router.post("/admin/invites/{invite_id}/preview")
def preview_invite(invite_id: str, request: Request) -> JSONResponse:
    identity = _preview_admin(request)
    with SessionLocal() as db:
        row = db.get(AuthInvite, invite_id)
    if row is None:
        raise HTTPException(404, "Запрошення немає")
    return _start_preview(request, identity, row)


@router.post("/preview/end")
def end_preview(request: Request) -> JSONResponse:
    identity = _identity(request)
    if identity is not None and identity.preview:
        with SessionLocal() as db:
            audit.record(db, "auth.invite.preview.end", object=identity.preview.get("invite", ""), actor=_actor(identity),
                         client=client_address(request))
            db.commit()
    response = JSONResponse({"ended": True})
    response.delete_cookie(PREVIEW_COOKIE, path="/")
    return response


# --- the page of an invitation (anyone with the link) ------------------------------------------------------------------

@router.get("/invite/{token}")
def invite_page(token: str, request: Request) -> dict[str, Any]:
    with SessionLocal() as db:
        row = find_invite(db, token)
    if row is None:
        raise HTTPException(404, "Посилання недійсне: запрошення немає або його перевипущено")
    identity = _identity(request)
    real_admin = can_preview(identity)
    known = permissions.all_roles()
    view = invite_view(row)
    return {"state": view["state"], "note": row.note, "expires_at": row.expires_at, "role_titles": view["role_titles"],
            "sections": permissions.section_levels(row.roles), "section_titles": permissions.SECTIONS,
            "roles": [known[name].view() for name in row.roles if name in known],
            "can_preview": real_admin and view["state"] == "active", "signed_in": identity is not None,
            "password_min": PASSWORD_MIN}


@router.post("/invite/{token}/preview")
def invite_page_preview(token: str, request: Request) -> JSONResponse:
    """The test connection from the link itself: an administrator opened it and sees what the person will see."""
    identity = _preview_admin(request)
    with SessionLocal() as db:
        row = find_invite(db, token)
    if row is None:
        raise HTTPException(404, "Посилання недійсне")
    return _start_preview(request, identity, row)


@router.post("/invite/{token}/accept")
async def accept_invite(token: str, request: Request) -> dict[str, Any]:
    body = await request.json()
    username = str(body.get("username") or "").strip().lower()
    name = " ".join(str(body.get("name") or "").split())[:200]
    email = str(body.get("email") or "").strip()[:200]
    password = str(body.get("password") or "")
    problems = []
    if not USERNAME_RE.match(username):
        problems.append("Логін: 3-40 символів - латиниця в нижньому регістрі, цифри, крапка, дефіс, підкреслення")
    # 1.102.1: the profile of the realm requires the e-mail, the first and the last name - without them Keycloak stops the
    # first sign-in with «Оновити інформацію облікового запису» (found on 04.12 signing in with a real invitation)
    if len(name.split()) < 2:
        problems.append("Вкажіть ім'я та прізвище (два слова)")
    if not EMAIL_RE.match(email):
        problems.append("Вкажіть пошту у вигляді name@example.com")
    if len(password) < PASSWORD_MIN or password.strip() != password or password.lower() == username:
        problems.append(f"Пароль: щонайменше {PASSWORD_MIN} символів, без пробілів на краях, не збігається з логіном")
    if problems:
        raise HTTPException(422, "; ".join(problems))
    client = client_address(request)
    with SessionLocal() as db:
        row = find_invite(db, token)
        if row is None:
            raise HTTPException(404, "Посилання недійсне")
        # the invitation is taken first (one request wins), and given back if Keycloak does not make the account
        taken = db.execute(update(AuthInvite).where(AuthInvite.id == row.id, AuthInvite.used_at.is_(None), AuthInvite.revoked_at.is_(None),
                                                    AuthInvite.expires_at > datetime.now(UTC))
                           .values(used_at=datetime.now(UTC), used_by=username)).rowcount
        db.commit()
        if taken != 1:
            raise HTTPException(409, "Запрошення вже використане, відкликане або прострочене")
        roles = list(row.roles or [])
    try:
        await _keycloak(keycloak_setup.create_user, username=username, name=name, email=email, password=password, roles=roles)
    except (keycloak_setup.UserExists, HTTPException) as error:
        with SessionLocal() as db:
            db.execute(update(AuthInvite).where(AuthInvite.id == row.id).values(used_at=None, used_by=""))
            db.commit()
        if isinstance(error, keycloak_setup.UserExists):
            raise HTTPException(409, "Такий логін або пошта вже зайняті: оберіть інший") from error
        raise
    with SessionLocal() as db:
        audit.record(db, "auth.invite.accept", object=row.id, actor=username, client=client, data={"roles": roles})
        db.commit()
    return {"created": username, "login": "/api/v1/auth/login?next=/"}


# --- people ------------------------------------------------------------------------------------------------------------

@router.get("/admin/users")
async def list_users(request: Request) -> list[dict[str, Any]]:
    _admin(request)
    return await _keycloak(keycloak_setup.users)


@router.put("/admin/users/{user_id}/roles")
async def set_roles(user_id: str, request: Request) -> dict[str, Any]:
    identity = _admin(request, write=True)
    body = await request.json()
    roles = body.get("roles")
    known = permissions.all_roles()
    if not isinstance(roles, list) or any(role not in known for role in roles):
        raise HTTPException(422, f"Ролі: список з {', '.join(known)}")
    if identity is not None and user_id == identity.subject:
        people = await _keycloak(keycloak_setup.users, raw=True)
        groups = next((person["groups"] for person in people if person["id"] == user_id), [])
        if not permissions.is_stand_admin(list(roles) + list(groups)):
            raise HTTPException(409, "Не можна забрати адміністрування стенда в самого себе")
    result = await _keycloak(keycloak_setup.set_user_roles, user_id, sorted(set(roles)))
    ended = _end_sessions(user_id, identity)
    with SessionLocal() as db:
        audit.record(db, "auth.user.roles", object=user_id, actor=_actor(identity), client=client_address(request),
                     data={"roles": result, "sessions_ended": ended})
        db.commit()
    return {"id": user_id, "roles": result, "sessions_ended": ended,
            "note": f"Ролі змінено; відкритих сеансів людини завершено: {ended} - нові ролі діють з її наступного входу"
            if ended else "Ролі змінено; нові ролі діють з наступного входу людини"}


def _end_sessions(user_id: str, identity: Identity | None) -> int:
    """1.103.0: the sessions of a person whose roles or account changed end at once (own session - kept: an administrator
    changing his own roles stays signed in; the check against Keycloak brings his new roles in a couple of minutes)."""
    if identity is not None and identity.subject == user_id:
        return 0
    with SessionLocal() as db:
        return sessions.end_subject(db, user_id)


@router.put("/admin/users/{user_id}/enabled")
async def set_enabled(user_id: str, request: Request) -> dict[str, Any]:
    """1.103.0: switch an account off (sign-in impossible, open sessions end at once) or on again - nothing is deleted."""
    identity = _admin(request, write=True)
    enabled = bool((await request.json()).get("enabled"))
    if identity is not None and user_id == identity.subject and not enabled:
        raise HTTPException(409, "Не можна вимкнути власний обліковий запис")
    await _keycloak(keycloak_setup.set_enabled, user_id, enabled)
    ended = 0 if enabled else _end_sessions(user_id, identity)
    with SessionLocal() as db:
        audit.record(db, "auth.user.enabled" if enabled else "auth.user.disabled", object=user_id, actor=_actor(identity),
                     client=client_address(request), data={"sessions_ended": ended})
        db.commit()
    return {"id": user_id, "enabled": enabled, "sessions_ended": ended,
            "note": "Обліковий запис увімкнено" if enabled else f"Обліковий запис вимкнено; завершено сеансів: {ended}"}
