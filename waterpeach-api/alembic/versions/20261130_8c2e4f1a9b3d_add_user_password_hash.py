"""add users.password_hash for lightweight auth

Revision ID: 8c2e4f1a9b3d
Revises: 1617c5c1846d
Create Date: 2026-11-30 09:00:00
"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "8c2e4f1a9b3d"
down_revision: str | None = "1617c5c1846d"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column("users", sa.Column("password_hash", sa.String(length=255), nullable=True))


def downgrade() -> None:
    op.drop_column("users", "password_hash")
