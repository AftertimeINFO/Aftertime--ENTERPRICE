"""Rights on secrets (Aftertime 1.106.0, AftertimeINFO/Aftertime--ENTERPRICE#3): the rules of a role for the secrets of
contours, the area and the protection of a secret; the kind of an agent token (machine under test or runner of the AI
agents - an existing token that has run messages of the AI agents is a runner, the others are agents of machines)."""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import JSONB

revision: str = "0079_secret_policy"
down_revision: str | None = "0078_auth_roles_invites"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    inspector = sa.inspect(op.get_bind())
    roles = {column["name"] for column in inspector.get_columns("auth_roles")}
    if "secrets" not in roles:
        op.add_column("auth_roles", sa.Column("secrets", JSONB(), nullable=False, server_default="{}"))
    secrets = {column["name"] for column in inspector.get_columns("lab_secrets")}
    if "area" not in secrets:
        op.add_column("lab_secrets", sa.Column("area", sa.String(80), nullable=True))
    if "protected" not in secrets:
        op.add_column("lab_secrets", sa.Column("protected", sa.Boolean(), nullable=False, server_default=sa.false()))
    agents = {column["name"] for column in inspector.get_columns("lab_agents")}
    if "kind" not in agents:
        op.add_column("lab_agents", sa.Column("kind", sa.String(20), nullable=True))
        if "agent_turns" in set(inspector.get_table_names()):
            op.execute("UPDATE lab_agents SET kind = CASE WHEN name IN (SELECT DISTINCT runner FROM agent_turns WHERE runner IS NOT NULL) "
                       "THEN 'runner' ELSE 'vm' END")


def downgrade() -> None:
    op.drop_column("lab_agents", "kind")
    op.drop_column("lab_secrets", "protected")
    op.drop_column("lab_secrets", "area")
    op.drop_column("auth_roles", "secrets")
