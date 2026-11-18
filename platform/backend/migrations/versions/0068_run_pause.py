"""Pause of an E2E run between its tests (ski_hire/DEV/env_ai_dev#35): the flag and where the runner waits."""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql


revision: str = "0068_run_pause"
down_revision: str | None = "0067_step_events"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    # 0001 builds current metadata on a clean install; keep replay safe until 0001 is frozen.
    columns = {column["name"] for column in sa.inspect(op.get_bind()).get_columns("lab_e2e_runs")}
    if "pause_requested" not in columns:
        op.add_column("lab_e2e_runs", sa.Column("pause_requested", sa.Boolean(), nullable=False, server_default=sa.false()))
    if "gate" not in columns:
        op.add_column("lab_e2e_runs", sa.Column("gate", postgresql.JSONB(), nullable=True))


def downgrade() -> None:
    op.drop_column("lab_e2e_runs", "gate")
    op.drop_column("lab_e2e_runs", "pause_requested")
