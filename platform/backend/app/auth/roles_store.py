"""Roles made in the interface and invitations (Aftertime 1.101.0, AftertimeINFO/Aftertime--ENTERPRICE#3).

- ``auth_roles``: a role of an administrator: the level in every section and the flags (system roles live in the code);
- ``auth_invites``: a one-time link to make an account with given roles. Only the hash of the link is kept: the link
  is shown once (made or issued again); it works once, until its time, and may be revoked.
"""

from __future__ import annotations

import hashlib
import secrets
from datetime import UTC, datetime, timedelta
from typing import Any

from sqlalchemy import DateTime, String, Text, func, select
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, Session, mapped_column

from app.auth import permissions
from app.db import Base, SessionLocal

INVITE_DAYS_MAX = 30


class AuthRole(Base):
    __tablename__ = "auth_roles"
    id: Mapped[str] = mapped_column(String(40), primary_key=True)
    title: Mapped[str] = mapped_column(String(120))
    description: Mapped[str] = mapped_column(Text, default="", server_default="")
    sections: Mapped[dict] = mapped_column(JSONB, default=dict)
    flags: Mapped[list] = mapped_column(JSONB, default=list)
    secrets: Mapped[dict] = mapped_column(JSONB, default=dict)      # 1.106.0: rights on the secrets of contours
    updated_by: Mapped[str] = mapped_column(String(160), default="", server_default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class AuthInvite(Base):
    __tablename__ = "auth_invites"
    id: Mapped[str] = mapped_column(String(40), primary_key=True)
    token_hash: Mapped[str] = mapped_column(String(64), unique=True)
    roles: Mapped[list] = mapped_column(JSONB, default=list)
    note: Mapped[str] = mapped_column(String(300), default="", server_default="")
    created_by: Mapped[str] = mapped_column(String(160), default="", server_default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    used_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    used_by: Mapped[str] = mapped_column(String(160), default="", server_default="")
    revoked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


def to_role(row: AuthRole) -> permissions.Role:
    sections = {key: value for key, value in (row.sections or {}).items() if key in permissions.SECTIONS and value in permissions.LEVELS}
    return permissions.Role(row.id, row.title, row.description or "", sections,
                            frozenset(flag for flag in (row.flags or []) if flag in permissions.FLAGS),
                            secrets=dict(row.secrets or {}))


def load() -> dict[str, permissions.Role]:
    with SessionLocal() as db:
        return {row.id: to_role(row) for row in db.scalars(select(AuthRole).order_by(AuthRole.title))}


def validate(body: dict[str, Any], *, new: bool) -> tuple[dict[str, Any], list[str]]:
    """A role from the form: id (for a new one), title, description, sections {section: level}, flags."""
    problems: list[str] = []
    role_id = str(body.get("id") or "").strip()
    if new:
        if not permissions.ROLE_ID_RE.match(role_id):
            problems.append("Код ролі: латиниця в нижньому регістрі, цифри й дефіс, 2-31 символ, з літери")
        elif role_id in permissions.SYSTEM_ROLES:
            problems.append("Цей код належить системній ролі")
    title = str(body.get("title") or "").strip()
    if not title:
        problems.append("Назва ролі обов'язкова")
    raw = body.get("sections") or {}
    if not isinstance(raw, dict):
        problems.append("sections: об'єкт {розділ: рівень}")
        raw = {}
    sections = {}
    for key, value in raw.items():
        if key not in permissions.SECTIONS:
            problems.append(f"Невідомий розділ «{key}»")
        elif value not in permissions.LEVELS:
            problems.append(f"Розділ «{key}»: рівень з {', '.join(permissions.LEVELS)}")
        elif value != "none":
            sections[key] = value
    flags = body.get("flags") or []
    if not isinstance(flags, list) or any(flag not in permissions.FLAGS for flag in flags):
        problems.append(f"flags: список з {', '.join(permissions.FLAGS)}")
        flags = []
    from app.auth import secret_policy  # noqa: PLC0415 - the policy imports permissions

    secrets, secret_problems = secret_policy.validate_rules(body.get("secrets"))
    problems += secret_problems
    if not sections and not problems:
        problems.append("Роль без жодного розділу нічого не дає: оберіть хоча б один розділ")
    return {"id": role_id, "title": title[:120], "description": str(body.get("description") or "").strip(),
            "sections": sections, "flags": sorted(set(flags)), "secrets": secrets}, problems


def _hash(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def new_token() -> tuple[str, str]:
    token = secrets.token_urlsafe(32)
    return token, _hash(token)


def find_invite(db: Session, token: str) -> AuthInvite | None:
    return db.scalar(select(AuthInvite).where(AuthInvite.token_hash == _hash(token))) if token else None


def invite_state(row: AuthInvite) -> str:
    if row.revoked_at is not None:
        return "revoked"
    if row.used_at is not None:
        return "used"
    return "expired" if row.expires_at < datetime.now(UTC) else "active"


def invite_view(row: AuthInvite) -> dict[str, Any]:
    known = permissions.all_roles()
    return {"id": row.id, "roles": row.roles, "role_titles": [known[name].title if name in known else f"{name} (немає)" for name in row.roles],
            "note": row.note, "created_by": row.created_by, "created_at": row.created_at, "expires_at": row.expires_at,
            "used_at": row.used_at, "used_by": row.used_by, "revoked_at": row.revoked_at, "state": invite_state(row)}


def expiry(days: Any) -> datetime:
    try:
        value = int(days)
    except (TypeError, ValueError):
        value = 7
    return datetime.now(UTC) + timedelta(days=min(max(value, 1), INVITE_DAYS_MAX))
