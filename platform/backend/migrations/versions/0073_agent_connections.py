"""Agents plugin (Aftertime 1.14.0): the connection and effort a session runs with."""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0073_agent_connections"
down_revision: str | None = "0072_agent_sessions"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    columns = {column["name"] for column in sa.inspect(op.get_bind()).get_columns("agent_sessions")}
    if "connection" not in columns:
        op.add_column("agent_sessions", sa.Column("connection", sa.String(40), nullable=False, server_default=""))
    if "effort" not in columns:
        op.add_column("agent_sessions", sa.Column("effort", sa.String(20), nullable=False, server_default=""))


def downgrade() -> None:
    op.drop_column("agent_sessions", "effort")
    op.drop_column("agent_sessions", "connection")
