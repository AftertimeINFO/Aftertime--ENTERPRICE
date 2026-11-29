"""CI/CD pipelines: definitions read from .gitlab-ci.yml, local and GitLab runs with their jobs, checks of GitLab."""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import JSONB

revision: str = "0071_pipelines"
down_revision: str | None = "0070_environments_api"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

NOW = sa.func.now()


def upgrade() -> None:
    # 0001 builds current metadata on a clean install; keep replay safe until 0001 is frozen.
    tables = set(sa.inspect(op.get_bind()).get_table_names())
    if "lab_pipeline_definitions" not in tables:
        op.create_table(
            "lab_pipeline_definitions",
            sa.Column("id", sa.String(64), primary_key=True),
            sa.Column("path", sa.String(400), nullable=False, server_default=""),
            sa.Column("source", sa.Text(), nullable=False),
            sa.Column("git", JSONB(), nullable=False, server_default="{}"),
            sa.Column("received_at", sa.DateTime(timezone=True), server_default=NOW, nullable=False, index=True),
        )
    if "lab_pipeline_runs" not in tables:
        op.create_table(
            "lab_pipeline_runs",
            sa.Column("id", sa.String(80), primary_key=True),
            sa.Column("source", sa.String(20), nullable=False, index=True),
            sa.Column("event", sa.String(80), nullable=False, server_default=""),
            sa.Column("title", sa.String(300), nullable=False, server_default=""),
            sa.Column("status", sa.String(20), nullable=False, server_default="created", index=True),
            sa.Column("definition_id", sa.String(64)),
            sa.Column("variables", JSONB(), nullable=False, server_default="{}"),
            sa.Column("ref", sa.String(200), nullable=False, server_default=""),
            sa.Column("sha", sa.String(64), nullable=False, server_default=""),
            sa.Column("project", sa.String(200), nullable=False, server_default=""),
            sa.Column("gitlab_id", sa.Integer(), index=True),
            sa.Column("web_url", sa.String(500), nullable=False, server_default=""),
            sa.Column("gitlab_offline", sa.Boolean(), nullable=False, server_default=sa.false()),
            sa.Column("pushed", JSONB(), nullable=False, server_default="{}"),
            sa.Column("created_at", sa.DateTime(timezone=True), server_default=NOW, nullable=False, index=True),
            sa.Column("started_at", sa.DateTime(timezone=True)),
            sa.Column("finished_at", sa.DateTime(timezone=True)),
        )
    if "lab_pipeline_jobs" not in tables:
        op.create_table(
            "lab_pipeline_jobs",
            sa.Column("id", sa.String(80), primary_key=True),
            sa.Column("run_id", sa.String(80), nullable=False, index=True),
            sa.Column("name", sa.String(200), nullable=False),
            sa.Column("stage", sa.String(100), nullable=False, server_default=""),
            sa.Column("stage_index", sa.Integer(), nullable=False, server_default="0"),
            sa.Column("position", sa.Integer(), nullable=False, server_default="0"),
            sa.Column("status", sa.String(20), nullable=False, server_default="created", index=True),
            sa.Column("mode", sa.String(20), nullable=False, server_default="script"),
            sa.Column("when", sa.String(20), nullable=False, server_default="on_success"),
            sa.Column("reason", sa.Text(), nullable=False, server_default=""),
            sa.Column("script", JSONB(), nullable=False, server_default="[]"),
            sa.Column("variables", JSONB(), nullable=False, server_default="{}"),
            sa.Column("timeout_s", sa.Integer(), nullable=False, server_default="3600"),
            sa.Column("log", sa.Text(), nullable=False, server_default=""),
            sa.Column("exit_code", sa.Integer()),
            sa.Column("gitlab_id", sa.Integer()),
            sa.Column("web_url", sa.String(500), nullable=False, server_default=""),
            sa.Column("started_at", sa.DateTime(timezone=True)),
            sa.Column("finished_at", sa.DateTime(timezone=True)),
        )
    if "lab_service_checks" not in tables:
        op.create_table(
            "lab_service_checks",
            sa.Column("id", sa.String(80), primary_key=True),
            sa.Column("service", sa.String(80), nullable=False, index=True),
            sa.Column("status", sa.String(20), nullable=False),
            sa.Column("ms", sa.Integer()),
            sa.Column("detail", sa.Text(), nullable=False, server_default=""),
            sa.Column("checked_at", sa.DateTime(timezone=True), server_default=NOW, nullable=False, index=True),
        )


def downgrade() -> None:
    for table in ("lab_service_checks", "lab_pipeline_jobs", "lab_pipeline_runs", "lab_pipeline_definitions"):
        op.drop_table(table)
