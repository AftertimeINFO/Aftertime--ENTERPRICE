"""Tree of test groups (ski_hire/DEV/env_ai_dev#36): groups of any depth, place of a test in it, tests made by hand."""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op


revision: str = "0069_test_groups"
down_revision: str | None = "0068_run_pause"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    # 0001 builds current metadata on a clean install; keep replay safe until 0001 is frozen.
    inspector = sa.inspect(op.get_bind())
    if "lab_test_groups" not in inspector.get_table_names():
        op.create_table(
            "lab_test_groups",
            sa.Column("id", sa.String(80), primary_key=True),
            sa.Column("parent_id", sa.String(80), nullable=True, index=True),
            sa.Column("title", sa.Text(), nullable=False),
            sa.Column("description", sa.Text(), nullable=True),
            sa.Column("position", sa.Integer(), nullable=False, server_default="0"),
            sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        )
    columns = {column["name"] for column in inspector.get_columns("lab_tests")}
    if "group_id" not in columns:
        op.add_column("lab_tests", sa.Column("group_id", sa.String(80), nullable=True))
        op.create_index("ix_lab_tests_group_id", "lab_tests", ["group_id"])
    if "position" not in columns:
        op.add_column("lab_tests", sa.Column("position", sa.Integer(), nullable=False, server_default="0"))
    if "manual" not in columns:
        op.add_column("lab_tests", sa.Column("manual", sa.Boolean(), nullable=False, server_default=sa.false()))
    if "description" not in columns:
        op.add_column("lab_tests", sa.Column("description", sa.Text(), nullable=True))


def downgrade() -> None:
    for column in ("description", "manual", "position"):
        op.drop_column("lab_tests", column)
    op.drop_index("ix_lab_tests_group_id", "lab_tests")
    op.drop_column("lab_tests", "group_id")
    op.drop_table("lab_test_groups")
