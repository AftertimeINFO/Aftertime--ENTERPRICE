"""Scenario of a Playwright test read from its spec by the bridge (ski_hire/DEV/e2e#12): shown read-only in the test card."""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql


revision: str = "0066_test_script"
down_revision: str | None = "0065_test_deleted"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    # 0001 builds current metadata on a clean install; keep replay safe until 0001 is frozen.
    columns = {column["name"] for column in sa.inspect(op.get_bind()).get_columns("lab_tests")}
    if "script" not in columns:
        op.add_column("lab_tests", sa.Column("script", postgresql.JSONB(), nullable=True))


def downgrade() -> None:
    op.drop_column("lab_tests", "script")
