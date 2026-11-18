"""Vanessa scenarios of the tests, versioned in Aftertime (env_ai_dev#28)."""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql


revision: str = "0064_test_scenarios"
down_revision: str | None = "0063_e2e_run_stand"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    # 0001 builds current metadata on a clean install; keep replay safe until 0001 is frozen.
    if sa.inspect(op.get_bind()).has_table("lab_test_scenarios"):
        return
    op.create_table(
        "lab_test_scenarios",
        sa.Column("id", sa.String(length=80), nullable=False),
        sa.Column("test_id", sa.String(length=200), nullable=False),
        sa.Column("version", sa.Integer(), nullable=False),
        sa.Column("feature", sa.Text(), nullable=False),
        sa.Column("header", postgresql.JSONB(astext_type=sa.Text()), nullable=False, server_default=sa.text("'[]'::jsonb")),
        sa.Column("scenario", sa.Text(), nullable=False),
        sa.Column("blocks", postgresql.JSONB(astext_type=sa.Text()), nullable=False, server_default=sa.text("'[]'::jsonb")),
        sa.Column("trailing_newline", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("digest", sa.String(length=32), nullable=False),
        sa.Column("source", sa.String(length=20), nullable=False, server_default="aftertime"),
        sa.Column("note", sa.Text(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.text("now()")),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("test_id", "version", name="uq_lab_test_scenarios_version"),
    )
    op.create_index("ix_lab_test_scenarios_test_id", "lab_test_scenarios", ["test_id"])


def downgrade() -> None:
    op.drop_table("lab_test_scenarios")
