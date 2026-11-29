"""Records of plugins (Aftertime 1.20.0, modular structure): documents of a plugin and their versions, no table per plugin."""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import JSONB

revision: str = "0075_plugin_records"
down_revision: str | None = "0074_agent_policy"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

NOW = sa.func.now()


def upgrade() -> None:
    tables = set(sa.inspect(op.get_bind()).get_table_names())
    if "plugin_records" not in tables:
        op.create_table(
            "plugin_records",
            sa.Column("id", sa.String(40), primary_key=True),
            sa.Column("plugin_id", sa.String(32), nullable=False),
            sa.Column("collection", sa.String(40), nullable=False),
            sa.Column("key", sa.String(120), nullable=False),
            sa.Column("data", JSONB(), nullable=False, server_default="{}"),
            sa.Column("version", sa.Integer(), nullable=False, server_default="1"),
            sa.Column("archived", sa.Boolean(), nullable=False, server_default="false"),
            sa.Column("created_by", sa.String(80), nullable=False, server_default=""),
            sa.Column("updated_by", sa.String(80), nullable=False, server_default=""),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=NOW),
            sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False, server_default=NOW),
            sa.UniqueConstraint("plugin_id", "collection", "key", name="uq_plugin_records_key"),
        )
        op.create_index("ix_plugin_records_plugin_id", "plugin_records", ["plugin_id"])
    if "plugin_record_versions" not in tables:
        op.create_table(
            "plugin_record_versions",
            sa.Column("id", sa.String(40), primary_key=True),
            sa.Column("record_id", sa.String(40), sa.ForeignKey("plugin_records.id", ondelete="CASCADE"), nullable=False),
            sa.Column("version", sa.Integer(), nullable=False),
            sa.Column("data", JSONB(), nullable=False, server_default="{}"),
            sa.Column("author", sa.String(80), nullable=False, server_default=""),
            sa.Column("note", sa.Text()),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=NOW),
            sa.UniqueConstraint("record_id", "version", name="uq_plugin_record_versions"),
        )
        op.create_index("ix_plugin_record_versions_record_id", "plugin_record_versions", ["record_id"])


def downgrade() -> None:
    op.drop_table("plugin_record_versions")
    op.drop_table("plugin_records")
