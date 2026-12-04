"""Sessions of signed-in people (1.56.0): the browser keeps a random value in a cookie, the API keeps its hash.

A session is ended by logging out, by its time (``AUTH_SESSION_HOURS``) or by deleting the row (an administrator).
"""

from __future__ import annotations

import hashlib
import secrets
from datetime import UTC, datetime, timedelta
from typing import Any

from sqlalchemy import DateTime, String, Text, delete, func, select
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, Session, mapped_column

from app.db import Base

COOKIE = "aftertime_session"


class AuthSession(Base):
    __tablename__ = "auth_sessions"
    id: Mapped[str] = mapped_column(String(64), primary_key=True)          # sha256 of the cookie value
    subject: Mapped[str] = mapped_column(String(80))
    username: Mapped[str] = mapped_column(String(160))
    name: Mapped[str] = mapped_column(String(200), default="", server_default="")
    email: Mapped[str] = mapped_column(String(200), default="", server_default="")
    roles: Mapped[list] = mapped_column(JSONB, default=list)
    provider: Mapped[str] = mapped_column(String(40), default="", server_default="")   # google / microsoft / password
    id_token: Mapped[str] = mapped_column(Text, default="", server_default="")
    client: Mapped[str] = mapped_column(String(80), default="", server_default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    seen_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))


def _hash(value: str) -> str:
    return hashlib.sha256(value.encode()).hexdigest()


def create(db: Session, *, claims: dict[str, Any], roles: list[str], id_token: str, client: str, hours: int) -> str:
    """A new session; returns the value for the cookie (not stored)."""
    value = secrets.token_urlsafe(32)
    now = datetime.now(UTC)
    db.execute(delete(AuthSession).where(AuthSession.expires_at < now))
    db.add(AuthSession(
        id=_hash(value), subject=str(claims.get("sub") or "")[:80],
        username=str(claims.get("preferred_username") or claims.get("email") or claims.get("sub") or "")[:160],
        name=str(claims.get("name") or "")[:200], email=str(claims.get("email") or "")[:200], roles=roles,
        provider=str(claims.get("identity_provider") or "password")[:40], id_token=id_token, client=client[:80],
        expires_at=now + timedelta(hours=hours)))
    db.commit()
    return value


def find(db: Session, value: str) -> AuthSession | None:
    if not value:
        return None
    row = db.get(AuthSession, _hash(value))
    now = datetime.now(UTC)
    if row is None or row.expires_at < now:
        return None
    if (now - row.seen_at).total_seconds() > 300:
        row.seen_at = now
        db.commit()
    return row


def end(db: Session, value: str) -> AuthSession | None:
    row = db.get(AuthSession, _hash(value)) if value else None
    if row is not None:
        db.delete(row)
        db.commit()
    return row


def end_subject(db: Session, subject: str) -> int:
    """1.103.0: ends every session of a person (roles changed, the account switched off) - the next request asks to sign in."""
    count = db.execute(delete(AuthSession).where(AuthSession.subject == subject)).rowcount
    db.commit()
    return count


def active(db: Session) -> list[dict[str, Any]]:
    rows = db.scalars(select(AuthSession).where(AuthSession.expires_at >= datetime.now(UTC)).order_by(AuthSession.seen_at.desc()))
    return [{"username": row.username, "name": row.name, "roles": row.roles, "provider": row.provider, "client": row.client,
             "created_at": row.created_at, "seen_at": row.seen_at, "expires_at": row.expires_at} for row in rows]
