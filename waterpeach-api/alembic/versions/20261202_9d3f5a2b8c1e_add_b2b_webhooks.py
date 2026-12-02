"""add B2B webhook_url on transactions and webhook_deliveries table

Revision ID: 9d3f5a2b8c1e
Revises: 8c2e4f1a9b3d
Create Date: 2026-12-02 23:10:00
"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "9d3f5a2b8c1e"
down_revision: str | None = "8c2e4f1a9b3d"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column("transactions", sa.Column("webhook_url", sa.String(length=500), nullable=True))
    op.create_table(
        "webhook_deliveries",
        sa.Column("id", sa.String(length=32), nullable=False),
        sa.Column("tx_id", sa.String(length=32), nullable=False),
        sa.Column("partner_tx_ref", sa.String(length=64), nullable=True),
        sa.Column("event", sa.String(length=40), nullable=False),
        sa.Column("target_url", sa.String(length=500), nullable=False),
        sa.Column("payload_json", sa.JSON(), nullable=False),
        sa.Column("signature", sa.String(length=128), nullable=False),
        sa.Column("status", sa.String(length=16), nullable=False),
        sa.Column("attempts", sa.Integer(), nullable=False),
        sa.Column("http_status", sa.Integer(), nullable=True),
        sa.Column("last_error", sa.Text(), nullable=True),
        sa.Column("delivered_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["tx_id"], ["transactions.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_webhook_deliveries_tx_id", "webhook_deliveries", ["tx_id"])
    op.create_index(
        "ix_webhook_deliveries_partner_tx_ref", "webhook_deliveries", ["partner_tx_ref"]
    )
    op.create_index("ix_webhook_deliveries_status", "webhook_deliveries", ["status"])


def downgrade() -> None:
    op.drop_index("ix_webhook_deliveries_status", table_name="webhook_deliveries")
    op.drop_index("ix_webhook_deliveries_partner_tx_ref", table_name="webhook_deliveries")
    op.drop_index("ix_webhook_deliveries_tx_id", table_name="webhook_deliveries")
    op.drop_table("webhook_deliveries")
    op.drop_column("transactions", "webhook_url")
