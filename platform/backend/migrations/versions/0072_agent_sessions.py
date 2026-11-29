"""Agents plugin (Aftertime 1.12.0): agent sessions per task, their turns, events and tool approvals."""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import JSONB

revision: str = "0072_agent_sessions"
down_revision: str | None = "0071_pipelines"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

NOW = sa.func.now()


def upgrade() -> None:
    tables = set(sa.inspect(op.get_bind()).get_table_names())
    if "agent_sessions" not in tables:
        op.create_table(
            "agent_sessions",
            sa.Column("id", sa.String(40), primary_key=True),
            sa.Column("task_id", sa.Integer(), index=True),
            sa.Column("task_url", sa.String(400)),
            sa.Column("title", sa.String(300), nullable=False, server_default=""),
            sa.Column("context", sa.Text()),
            sa.Column("contour", sa.String(80), nullable=False, server_default="dev"),
            sa.Column("mode", sa.String(20), nullable=False, server_default="plan"),
            sa.Column("model", sa.String(80), nullable=False, server_default=""),
            sa.Column("status", sa.String(20), nullable=False, server_default="queued"),
            sa.Column("sdk_session_id", sa.String(80)),
            sa.Column("parent_id", sa.String(40), index=True),
            sa.Column("fork_pending", sa.Boolean(), nullable=False, server_default="false"),
            sa.Column("cost_usd", sa.Float(), nullable=False, server_default="0"),
            sa.Column("input_tokens", sa.BigInteger(), nullable=False, server_default="0"),
            sa.Column("output_tokens", sa.BigInteger(), nullable=False, server_default="0"),
            sa.Column("cache_read_tokens", sa.BigInteger(), nullable=False, server_default="0"),
            sa.Column("agent_turns", sa.Integer(), nullable=False, server_default="0"),
            sa.Column("last_seq", sa.Integer(), nullable=False, server_default="0"),
            sa.Column("last_error", sa.Text()),
            sa.Column("archived", sa.Boolean(), nullable=False, server_default="false"),
            sa.Column("created_at", sa.DateTime(timezone=True), server_default=NOW, nullable=False),
            sa.Column("updated_at", sa.DateTime(timezone=True), server_default=NOW, nullable=False),
        )
    if "agent_turns" not in tables:
        op.create_table(
            "agent_turns",
            sa.Column("id", sa.String(40), primary_key=True),
            sa.Column("session_id", sa.String(40), nullable=False, index=True),
            sa.Column("prompt", sa.Text(), nullable=False, server_default=""),
            sa.Column("mode", sa.String(20), nullable=False, server_default="plan"),
            sa.Column("status", sa.String(20), nullable=False, server_default="queued", index=True),
            sa.Column("stop_requested", sa.Boolean(), nullable=False, server_default="false"),
            sa.Column("lock", sa.String(120)),
            sa.Column("runner", sa.String(120)),
            sa.Column("waiting", sa.String(300)),
            sa.Column("result", sa.Text()),
            sa.Column("error", sa.Text()),
            sa.Column("cost_usd", sa.Float(), nullable=False, server_default="0"),
            sa.Column("created_at", sa.DateTime(timezone=True), server_default=NOW, nullable=False),
            sa.Column("started_at", sa.DateTime(timezone=True)),
            sa.Column("finished_at", sa.DateTime(timezone=True)),
        )
    if "agent_events" not in tables:
        op.create_table(
            "agent_events",
            sa.Column("id", sa.BigInteger(), primary_key=True, autoincrement=True),
            sa.Column("session_id", sa.String(40), nullable=False, index=True),
            sa.Column("turn_id", sa.String(40)),
            sa.Column("seq", sa.Integer(), nullable=False),
            sa.Column("at", sa.DateTime(timezone=True), server_default=NOW, nullable=False),
            sa.Column("kind", sa.String(30), nullable=False),
            sa.Column("data", JSONB(), nullable=False, server_default="{}"),
            sa.UniqueConstraint("session_id", "seq", name="uq_agent_events_seq"),
        )
    if "agent_approvals" not in tables:
        op.create_table(
            "agent_approvals",
            sa.Column("id", sa.String(40), primary_key=True),
            sa.Column("session_id", sa.String(40), nullable=False, index=True),
            sa.Column("turn_id", sa.String(40), nullable=False, index=True),
            sa.Column("tool", sa.String(200), nullable=False),
            sa.Column("tool_use_id", sa.String(80)),
            sa.Column("input", JSONB(), nullable=False, server_default="{}"),
            sa.Column("description", sa.Text()),
            sa.Column("status", sa.String(20), nullable=False, server_default="pending", index=True),
            sa.Column("message", sa.Text()),
            sa.Column("mode_after", sa.String(20)),
            sa.Column("created_at", sa.DateTime(timezone=True), server_default=NOW, nullable=False),
            sa.Column("decided_at", sa.DateTime(timezone=True)),
        )


def downgrade() -> None:
    for table in ("agent_approvals", "agent_events", "agent_turns", "agent_sessions"):
        op.drop_table(table)
