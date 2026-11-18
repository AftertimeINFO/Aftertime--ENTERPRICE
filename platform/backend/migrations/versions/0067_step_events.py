"""Step events of test runs and the agents that report them (ski_hire/DEV/env_ai_dev#34)."""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op


revision: str = "0067_step_events"
down_revision: str | None = "0066_test_script"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    # 0001 builds current metadata on a clean install; keep replay safe until 0001 is frozen.
    tables = set(sa.inspect(op.get_bind()).get_table_names())
    if "lab_step_events" not in tables:
        op.create_table(
            "lab_step_events",
            sa.Column("id", sa.String(80), primary_key=True),
            sa.Column("run_id", sa.String(80), sa.ForeignKey("lab_e2e_runs.id", ondelete="CASCADE"), nullable=False),
            sa.Column("seq", sa.Integer(), nullable=False),
            sa.Column("event", sa.String(10), nullable=False),
            sa.Column("at", sa.DateTime(timezone=True), nullable=False),
            sa.Column("status", sa.String(20), nullable=False),
            sa.Column("line", sa.Integer(), nullable=True),
            sa.Column("file", sa.Text(), nullable=True),
            sa.Column("text", sa.Text(), nullable=True),
            sa.Column("error", sa.Text(), nullable=True),
            sa.Column("context", sa.Boolean(), nullable=False, server_default=sa.false()),
            sa.Column("scenario_version", sa.Integer(), nullable=True),
            sa.Column("block_index", sa.Integer(), nullable=True),
            sa.Column("step_index", sa.Integer(), nullable=True),
            sa.Column("phase", sa.String(80), nullable=True),
            sa.UniqueConstraint("run_id", "seq", name="uq_lab_step_events_run_seq"),
        )
        op.create_index("ix_lab_step_events_run_id", "lab_step_events", ["run_id"])
        op.create_index("ix_lab_step_events_at", "lab_step_events", ["at"])
    if "lab_agents" not in tables:
        op.create_table(
            "lab_agents",
            sa.Column("id", sa.String(80), primary_key=True),
            sa.Column("name", sa.String(120), nullable=False, unique=True),
            sa.Column("token_hash", sa.String(128), nullable=False),
            sa.Column("machine", sa.String(200), nullable=True),
            sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
            sa.Column("last_seen", sa.DateTime(timezone=True), nullable=True),
            sa.Column("revoked_at", sa.DateTime(timezone=True), nullable=True),
        )


def downgrade() -> None:
    op.drop_table("lab_agents")
    op.drop_index("ix_lab_step_events_at", table_name="lab_step_events")
    op.drop_index("ix_lab_step_events_run_id", table_name="lab_step_events")
    op.drop_table("lab_step_events")
