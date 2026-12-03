"""Journal of actions of the core (Aftertime 1.55.0); the connections of the plugin «Віддалений доступ» move into it."""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import JSONB

revision: str = "0076_audit_events"
down_revision: str | None = "0075_plugin_records"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    bind = op.get_bind()
    if "audit_events" not in set(sa.inspect(bind).get_table_names()):
        op.create_table(
            "audit_events",
            sa.Column("id", sa.String(40), primary_key=True),
            sa.Column("at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
            sa.Column("action", sa.String(80), nullable=False),
            sa.Column("environment", sa.String(80), nullable=False, server_default=""),
            sa.Column("object", sa.String(160), nullable=False, server_default=""),
            sa.Column("actor", sa.String(160), nullable=False, server_default=""),
            sa.Column("client", sa.String(80), nullable=False, server_default=""),
            sa.Column("data", JSONB(), nullable=False, server_default="{}"),
        )
        op.create_index("ix_audit_events_environment_at", "audit_events", ["environment", "at"])
        op.create_index("ix_audit_events_action_at", "audit_events", ["action", "at"])
    # the connections logged by the plugin «Віддалений доступ» 1.54.0 (plugin_records remote/sessions) - kept as events
    bind.execute(sa.text("""
        INSERT INTO audit_events (id, at, action, environment, object, actor, client, data)
        SELECT r.id, COALESCE((r.data->>'at')::timestamptz, r.created_at), 'remote.connect', COALESCE(r.data->>'environment', ''),
               COALESCE(r.data->>'node', ''), '', COALESCE(r.data->>'client', ''),
               jsonb_build_object('name', r.data->'name', 'ip', r.data->'ip', 'type', r.data->'type',
                                  'read_only', r.data->'read_only', 'credential', r.data->'credential', 'from', 'plugin 1.54.0')
        FROM plugin_records r
        WHERE r.plugin_id = 'remote' AND r.collection = 'sessions'
          AND NOT EXISTS (SELECT 1 FROM audit_events a WHERE a.id = r.id)
    """))


def downgrade() -> None:
    op.drop_index("ix_audit_events_action_at", table_name="audit_events")
    op.drop_index("ix_audit_events_environment_at", table_name="audit_events")
    op.drop_table("audit_events")
