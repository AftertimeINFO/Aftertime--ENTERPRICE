"""Roles made in the interface, one-time invitations; the role «Адміністратор прокатної системи» (Aftertime 1.101.0,
AftertimeINFO/Aftertime--ENTERPRICE#3)."""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import JSONB

revision: str = "0078_auth_roles_invites"
down_revision: str | None = "0077_auth_sessions"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

RENTAL_ADMIN = {
    "id": "rental-admin",
    "title": "Адміністратор прокатної системи",
    "description": "Повний доступ лише до контурів прокатної системи: моделі, вузли, секрети, API блоків, документація блоків, "
                   "віддалений доступ. Інших розділів не бачить.",
}


def upgrade() -> None:
    tables = set(sa.inspect(op.get_bind()).get_table_names())
    if "auth_roles" not in tables:
        roles = op.create_table(
            "auth_roles",
            sa.Column("id", sa.String(40), primary_key=True),
            sa.Column("title", sa.String(120), nullable=False),
            sa.Column("description", sa.Text(), nullable=False, server_default=""),
            sa.Column("sections", JSONB(), nullable=False, server_default="{}"),
            sa.Column("flags", JSONB(), nullable=False, server_default="[]"),
            sa.Column("updated_by", sa.String(160), nullable=False, server_default=""),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
            sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        )
        op.bulk_insert(roles, [{**RENTAL_ADMIN, "sections": {"contours": "admin"},
                                "flags": ["remote.control", "remote.view", "secrets.reveal"], "updated_by": "migration 0078"}])
    if "auth_invites" not in tables:
        op.create_table(
            "auth_invites",
            sa.Column("id", sa.String(40), primary_key=True),
            sa.Column("token_hash", sa.String(64), nullable=False, unique=True),
            sa.Column("roles", JSONB(), nullable=False, server_default="[]"),
            sa.Column("note", sa.String(300), nullable=False, server_default=""),
            sa.Column("created_by", sa.String(160), nullable=False, server_default=""),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
            sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
            sa.Column("used_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("used_by", sa.String(160), nullable=False, server_default=""),
            sa.Column("revoked_at", sa.DateTime(timezone=True), nullable=True),
        )


def downgrade() -> None:
    op.drop_table("auth_invites")
    op.drop_table("auth_roles")
