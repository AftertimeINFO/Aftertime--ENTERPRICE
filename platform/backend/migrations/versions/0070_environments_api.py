"""Contours with their C4 model and entry points, secrets, API test templates and their runs."""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import JSONB

revision: str = "0070_environments_api"
down_revision: str | None = "0069_test_groups"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

NOW = sa.func.now()


def upgrade() -> None:
    # 0001 builds current metadata on a clean install; keep replay safe until 0001 is frozen.
    tables = set(sa.inspect(op.get_bind()).get_table_names())
    if "lab_environments" not in tables:
        op.create_table(
            "lab_environments",
            sa.Column("id", sa.String(80), primary_key=True),
            sa.Column("title", sa.String(200), nullable=False),
            sa.Column("description", sa.Text()),
            sa.Column("position", sa.Integer(), nullable=False, server_default="0"),
            sa.Column("model", JSONB(), nullable=False, server_default="{}"),
            sa.Column("revision", sa.Integer(), nullable=False, server_default="1"),
            sa.Column("updated_at", sa.DateTime(timezone=True), server_default=NOW, nullable=False),
        )
    if "lab_environment_versions" not in tables:
        op.create_table(
            "lab_environment_versions",
            sa.Column("id", sa.String(80), primary_key=True),
            sa.Column("environment_id", sa.String(80), nullable=False, index=True),
            sa.Column("revision", sa.Integer(), nullable=False),
            sa.Column("title", sa.String(200), nullable=False),
            sa.Column("description", sa.Text()),
            sa.Column("model", JSONB(), nullable=False, server_default="{}"),
            sa.Column("note", sa.String(300), nullable=False, server_default=""),
            sa.Column("saved_at", sa.DateTime(timezone=True), server_default=NOW, nullable=False, index=True),
        )
    if "lab_secrets" not in tables:
        op.create_table(
            "lab_secrets",
            sa.Column("name", sa.String(120), primary_key=True),
            sa.Column("value", sa.Text(), nullable=False),
            sa.Column("description", sa.Text()),
            sa.Column("updated_at", sa.DateTime(timezone=True), server_default=NOW, nullable=False),
        )
    if "lab_api_templates" not in tables:
        op.create_table(
            "lab_api_templates",
            sa.Column("id", sa.String(120), primary_key=True),
            sa.Column("title", sa.String(300), nullable=False),
            sa.Column("system", sa.String(80), nullable=False, server_default=""),
            sa.Column("source", sa.Text(), nullable=False),
            sa.Column("revision", sa.Integer(), nullable=False, server_default="1"),
            sa.Column("position", sa.Integer(), nullable=False, server_default="0"),
            sa.Column("archived_at", sa.DateTime(timezone=True)),
            sa.Column("updated_at", sa.DateTime(timezone=True), server_default=NOW, nullable=False),
        )
    if "lab_api_template_versions" not in tables:
        op.create_table(
            "lab_api_template_versions",
            sa.Column("id", sa.String(80), primary_key=True),
            sa.Column("template_id", sa.String(120), nullable=False, index=True),
            sa.Column("revision", sa.Integer(), nullable=False),
            sa.Column("source", sa.Text(), nullable=False),
            sa.Column("note", sa.String(300), nullable=False, server_default=""),
            sa.Column("saved_at", sa.DateTime(timezone=True), server_default=NOW, nullable=False, index=True),
        )
    if "lab_api_runs" not in tables:
        op.create_table(
            "lab_api_runs",
            sa.Column("id", sa.String(80), primary_key=True),
            sa.Column("environment_id", sa.String(80), nullable=False, index=True),
            sa.Column("status", sa.String(20), nullable=False, server_default="queued", index=True),
            sa.Column("request", JSONB(), nullable=False, server_default="{}"),
            sa.Column("summary", JSONB(), nullable=False, server_default="{}"),
            sa.Column("cases", JSONB(), nullable=False, server_default="[]"),
            sa.Column("error", sa.Text()),
            sa.Column("launch_id", sa.String(80)),
            sa.Column("created_at", sa.DateTime(timezone=True), server_default=NOW, nullable=False, index=True),
            sa.Column("started_at", sa.DateTime(timezone=True)),
            sa.Column("finished_at", sa.DateTime(timezone=True)),
        )


def downgrade() -> None:
    for table in ("lab_api_runs", "lab_api_template_versions", "lab_api_templates", "lab_secrets",
                  "lab_environment_versions", "lab_environments"):
        op.drop_table(table)
