"""Agents plugin (Aftertime 1.16.0): the permission engine - rules, the audit of decisions, why a person was asked."""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import JSONB

revision: str = "0074_agent_policy"
down_revision: str | None = "0073_agent_connections"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

NOW = sa.func.now()


def upgrade() -> None:
    inspector = sa.inspect(op.get_bind())
    tables = set(inspector.get_table_names())
    if "agent_rules" not in tables:
        op.create_table(
            "agent_rules",
            sa.Column("id", sa.String(40), primary_key=True),
            sa.Column("title", sa.String(200), nullable=False, server_default=""),
            sa.Column("contour", sa.String(80), nullable=False, server_default="*"),
            sa.Column("tool", sa.String(400), nullable=False, server_default=""),
            sa.Column("kind", sa.String(20), nullable=False),
            sa.Column("pattern", sa.Text(), nullable=False, server_default=""),
            sa.Column("decision", sa.String(10), nullable=False),
            sa.Column("priority", sa.Integer(), nullable=False, server_default="100"),
            sa.Column("enabled", sa.Boolean(), nullable=False, server_default="true"),
            sa.Column("note", sa.Text()),
            sa.Column("tests", JSONB(), nullable=False, server_default="{}"),
            sa.Column("source", sa.String(20), nullable=False, server_default="person"),
            sa.Column("seed_key", sa.String(60), unique=True),
            sa.Column("hits", sa.Integer(), nullable=False, server_default="0"),
            sa.Column("last_hit_at", sa.DateTime(timezone=True)),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=NOW),
            sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False, server_default=NOW),
        )
    if "agent_decisions" not in tables:
        op.create_table(
            "agent_decisions",
            sa.Column("id", sa.BigInteger(), primary_key=True, autoincrement=True),
            sa.Column("at", sa.DateTime(timezone=True), nullable=False, server_default=NOW, index=True),
            sa.Column("session_id", sa.String(40), index=True),
            sa.Column("turn_id", sa.String(40)),
            sa.Column("contour", sa.String(80), nullable=False, server_default=""),
            sa.Column("tool", sa.String(200), nullable=False),
            sa.Column("subject", sa.Text(), nullable=False, server_default=""),
            sa.Column("decision", sa.String(10), nullable=False, index=True),
            sa.Column("layer", sa.String(40), nullable=False, server_default=""),
            sa.Column("reason", sa.Text(), nullable=False, server_default=""),
            sa.Column("rule_id", sa.String(40), index=True),
            sa.Column("steps", JSONB(), nullable=False, server_default="[]"),
        )
    if "policy" not in {column["name"] for column in inspector.get_columns("agent_approvals")}:
        op.add_column("agent_approvals", sa.Column("policy", JSONB()))


def downgrade() -> None:
    op.drop_column("agent_approvals", "policy")
    op.drop_table("agent_decisions")
    op.drop_table("agent_rules")
