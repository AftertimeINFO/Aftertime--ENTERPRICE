"""Tables of the agents plugin (migration 0072_agent_sessions): sessions, turns, events of a turn, tool approvals."""

from __future__ import annotations

from datetime import UTC, datetime

from sqlalchemy import BigInteger, Boolean, DateTime, Float, Integer, String, Text, UniqueConstraint, func
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.db import Base
from app.models import new_id




def _created() -> datetime:
    """1.28.0: the time of a row from Python - rows made in one transaction keep their order (``now()`` is one per transaction)."""
    return datetime.now(UTC)

class AgentSession(Base):
    """A conversation of an agent about one task in one contour; continued by turns, forked into a new session."""

    __tablename__ = "agent_sessions"
    id: Mapped[str] = mapped_column(String(40), primary_key=True, default=new_id)
    task_id: Mapped[int | None] = mapped_column(Integer, index=True)
    task_url: Mapped[str | None] = mapped_column(String(400))
    title: Mapped[str] = mapped_column(String(300), default="")
    context: Mapped[str | None] = mapped_column(Text)
    contour: Mapped[str] = mapped_column(String(80), default="dev")
    mode: Mapped[str] = mapped_column(String(20), default="plan")
    model: Mapped[str] = mapped_column(String(80), default="")
    connection: Mapped[str] = mapped_column(String(40), default="", server_default="")
    effort: Mapped[str] = mapped_column(String(20), default="", server_default="")
    status: Mapped[str] = mapped_column(String(20), default="queued")
    sdk_session_id: Mapped[str | None] = mapped_column(String(80))
    parent_id: Mapped[str | None] = mapped_column(String(40), index=True)
    fork_pending: Mapped[bool] = mapped_column(Boolean, default=False, server_default="false")
    cost_usd: Mapped[float] = mapped_column(Float, default=0, server_default="0")
    input_tokens: Mapped[int] = mapped_column(BigInteger, default=0, server_default="0")
    output_tokens: Mapped[int] = mapped_column(BigInteger, default=0, server_default="0")
    cache_read_tokens: Mapped[int] = mapped_column(BigInteger, default=0, server_default="0")
    agent_turns: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    last_seq: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    last_error: Mapped[str | None] = mapped_column(Text)
    archived: Mapped[bool] = mapped_column(Boolean, default=False, server_default="false")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), default=_created)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())


class AgentTurn(Base):
    """One message of the person and the agent's work on it, run by the host runner."""

    __tablename__ = "agent_turns"
    id: Mapped[str] = mapped_column(String(40), primary_key=True, default=new_id)
    session_id: Mapped[str] = mapped_column(String(40), index=True)
    prompt: Mapped[str] = mapped_column(Text, default="")
    mode: Mapped[str] = mapped_column(String(20), default="plan")
    status: Mapped[str] = mapped_column(String(20), default="queued", index=True)
    stop_requested: Mapped[bool] = mapped_column(Boolean, default=False, server_default="false")
    lock: Mapped[str | None] = mapped_column(String(120))
    runner: Mapped[str | None] = mapped_column(String(120))
    waiting: Mapped[str | None] = mapped_column(String(300))
    result: Mapped[str | None] = mapped_column(Text)
    error: Mapped[str | None] = mapped_column(Text)
    cost_usd: Mapped[float] = mapped_column(Float, default=0, server_default="0")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), default=_created)
    started_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    finished_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class AgentEvent(Base):
    """What happened in a turn, in order: the person's message, text, thinking, tool calls and results, approvals."""

    __tablename__ = "agent_events"
    __table_args__ = (UniqueConstraint("session_id", "seq", name="uq_agent_events_seq"),)
    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    session_id: Mapped[str] = mapped_column(String(40), index=True)
    turn_id: Mapped[str | None] = mapped_column(String(40))
    seq: Mapped[int] = mapped_column(Integer)
    at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    kind: Mapped[str] = mapped_column(String(30))
    data: Mapped[dict] = mapped_column(JSONB, default=dict)


class AgentApproval(Base):
    """A tool call the agent waits on: the person allows or denies it (a plan is approved the same way)."""

    __tablename__ = "agent_approvals"
    id: Mapped[str] = mapped_column(String(40), primary_key=True, default=new_id)
    session_id: Mapped[str] = mapped_column(String(40), index=True)
    turn_id: Mapped[str] = mapped_column(String(40), index=True)
    tool: Mapped[str] = mapped_column(String(200))
    tool_use_id: Mapped[str | None] = mapped_column(String(80))
    input: Mapped[dict] = mapped_column(JSONB, default=dict)
    description: Mapped[str | None] = mapped_column(Text)
    status: Mapped[str] = mapped_column(String(20), default="pending", index=True)
    message: Mapped[str | None] = mapped_column(Text)
    mode_after: Mapped[str | None] = mapped_column(String(20))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), default=_created)
    decided_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    # 1.16.0: why Aftertime asked a person (the steps of its permission engine) and the rules it suggests
    policy: Mapped[dict | None] = mapped_column(JSONB)


class AgentRule(Base):
    """A rule of the permission engine (1.16.0, ``policy.py``): what Aftertime allows, denies or asks a person about."""

    __tablename__ = "agent_rules"
    id: Mapped[str] = mapped_column(String(40), primary_key=True, default=new_id)
    title: Mapped[str] = mapped_column(String(200), default="")
    contour: Mapped[str] = mapped_column(String(80), default="*")
    tool: Mapped[str] = mapped_column(String(400), default="")
    kind: Mapped[str] = mapped_column(String(20))
    pattern: Mapped[str] = mapped_column(Text, default="")
    decision: Mapped[str] = mapped_column(String(10))
    priority: Mapped[int] = mapped_column(Integer, default=100)
    enabled: Mapped[bool] = mapped_column(Boolean, default=True)
    note: Mapped[str | None] = mapped_column(Text)
    tests: Mapped[dict] = mapped_column(JSONB, default=dict)
    source: Mapped[str] = mapped_column(String(20), default="person")
    seed_key: Mapped[str | None] = mapped_column(String(60), unique=True)
    hits: Mapped[int] = mapped_column(Integer, default=0)
    last_hit_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), default=_created)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class AgentDecision(Base):
    """The audit of the permission engine: every call it decided and every answer of a person."""

    __tablename__ = "agent_decisions"
    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), index=True)
    session_id: Mapped[str | None] = mapped_column(String(40), index=True)
    turn_id: Mapped[str | None] = mapped_column(String(40))
    contour: Mapped[str] = mapped_column(String(80), default="")
    tool: Mapped[str] = mapped_column(String(200))
    subject: Mapped[str] = mapped_column(Text, default="")
    decision: Mapped[str] = mapped_column(String(10), index=True)
    layer: Mapped[str] = mapped_column(String(40), default="")
    reason: Mapped[str] = mapped_column(Text, default="")
    rule_id: Mapped[str | None] = mapped_column(String(40), index=True)
    steps: Mapped[list] = mapped_column(JSONB, default=list)


TABLES = [AgentSession.__table__, AgentTurn.__table__, AgentEvent.__table__, AgentApproval.__table__,
          AgentRule.__table__, AgentDecision.__table__]
