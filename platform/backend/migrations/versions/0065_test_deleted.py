"""A test deleted from its card in Aftertime (env_ai_dev#32): soft, restorable, results history kept."""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op


revision: str = "0065_test_deleted"
down_revision: str | None = "0064_test_scenarios"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    # 0001 builds current metadata on a clean install; keep replay safe until 0001 is frozen.
    columns = {column["name"] for column in sa.inspect(op.get_bind()).get_columns("lab_tests")}
    if "deleted_at" not in columns:
        op.add_column("lab_tests", sa.Column("deleted_at", sa.DateTime(timezone=True), nullable=True))
    if "deleted_reason" not in columns:
        op.add_column("lab_tests", sa.Column("deleted_reason", sa.Text(), nullable=True))


def downgrade() -> None:
    op.drop_column("lab_tests", "deleted_reason")
    op.drop_column("lab_tests", "deleted_at")
