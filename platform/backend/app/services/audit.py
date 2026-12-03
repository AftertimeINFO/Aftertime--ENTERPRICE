"""Journal of actions (Aftertime 1.55.0): who did what, on which contour and object - one service of the core.

Modules write here instead of keeping their own logs (the remote access writes ``remote.connect``); the authentication
(1.56.0) fills ``actor`` with the person or the service account. Rows are never changed or deleted by the application.

    audit.record(db, "remote.connect", environment="prod", object="pc-180-111", actor="", client="192.168.105.43",
                 data={"type": "vnc", "read_only": True})
"""

from __future__ import annotations

from datetime import datetime
from typing import Any

from sqlalchemy import DateTime, Index, String, func, select
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, Session, mapped_column

from app.db import Base
from app.models import new_id


class AuditEvent(Base):
    __tablename__ = "audit_events"
    __table_args__ = (Index("ix_audit_events_environment_at", "environment", "at"), Index("ix_audit_events_action_at", "action", "at"))
    id: Mapped[str] = mapped_column(String(40), primary_key=True, default=new_id)
    at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    action: Mapped[str] = mapped_column(String(80))
    environment: Mapped[str] = mapped_column(String(80), default="", server_default="")
    object: Mapped[str] = mapped_column(String(160), default="", server_default="")
    actor: Mapped[str] = mapped_column(String(160), default="", server_default="")        # person or service account (1.56.0)
    client: Mapped[str] = mapped_column(String(80), default="", server_default="")         # address of the browser / caller
    data: Mapped[dict] = mapped_column(JSONB, default=dict)


def record(db: Session, action: str, *, environment: str = "", object: str = "", actor: str = "", client: str = "",
           data: dict[str, Any] | None = None) -> AuditEvent:
    """Adds an event to the session (the caller commits). Never put secrets into ``data``."""
    row = AuditEvent(action=action[:80], environment=(environment or "")[:80], object=(object or "")[:160],
                     actor=(actor or "")[:160], client=(client or "")[:80], data=data or {})
    db.add(row)
    return row


def events(db: Session, *, environment: str | None = None, action_prefix: str | None = None, limit: int = 100) -> list[dict[str, Any]]:
    query = select(AuditEvent)
    if environment:
        query = query.where(AuditEvent.environment == environment)
    if action_prefix:
        query = query.where(AuditEvent.action.startswith(action_prefix))
    rows = db.scalars(query.order_by(AuditEvent.at.desc()).limit(max(1, min(limit, 1000))))
    return [{"id": row.id, "at": row.at, "action": row.action, "environment": row.environment, "object": row.object,
             "actor": row.actor, "client": row.client, "data": row.data or {}} for row in rows]
