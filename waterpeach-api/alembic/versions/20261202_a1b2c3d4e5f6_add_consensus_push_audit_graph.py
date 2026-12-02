"""add consensus blacklist, appeals, FCM push subscriptions, privacy audit & graph columns

Revision ID: a1b2c3d4e5f6
Revises: 9d3f5a2b8c1e
Create Date: 2026-12-02 23:35:00
"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "a1b2c3d4e5f6"
down_revision: str | None = "9d3f5a2b8c1e"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column(
        "threat_blacklist",
        sa.Column("reporting_families_json", sa.JSON(), nullable=False, server_default="[]"),
    )
    op.add_column(
        "threat_blacklist",
        sa.Column("distinct_family_count", sa.Integer(), nullable=False, server_default="0"),
    )
    op.add_column("transactions", sa.Column("device_id", sa.String(length=64), nullable=True))
    op.add_column("transactions", sa.Column("client_ip", sa.String(length=64), nullable=True))
    op.create_index("ix_transactions_device_id", "transactions", ["device_id"])
    op.create_index("ix_transactions_client_ip", "transactions", ["client_ip"])

    op.create_table(
        "blacklist_appeals",
        sa.Column("id", sa.String(length=32), nullable=False),
        sa.Column("blacklist_id", sa.String(length=32), nullable=True),
        sa.Column("entity_type", sa.String(length=16), nullable=False),
        sa.Column("entity_value", sa.String(length=500), nullable=False),
        sa.Column("merchant_name", sa.String(length=200), nullable=False),
        sa.Column("tax_code", sa.String(length=32), nullable=True),
        sa.Column("contact_phone", sa.String(length=20), nullable=False),
        sa.Column("reason", sa.Text(), nullable=False),
        sa.Column("evidence_note", sa.Text(), nullable=False),
        sa.Column("tax_verification_json", sa.JSON(), nullable=False),
        sa.Column("status", sa.String(length=16), nullable=False),
        sa.Column("reviewed_by", sa.String(length=32), nullable=True),
        sa.Column("review_notes", sa.Text(), nullable=True),
        sa.Column("reviewed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["blacklist_id"], ["threat_blacklist.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_blacklist_appeals_blacklist_id", "blacklist_appeals", ["blacklist_id"])
    op.create_index("ix_blacklist_appeals_entity_type", "blacklist_appeals", ["entity_type"])
    op.create_index("ix_blacklist_appeals_entity_value", "blacklist_appeals", ["entity_value"])
    op.create_index("ix_blacklist_appeals_status", "blacklist_appeals", ["status"])

    op.create_table(
        "push_subscriptions",
        sa.Column("id", sa.String(length=32), nullable=False),
        sa.Column("user_id", sa.String(length=32), nullable=False),
        sa.Column("fcm_token", sa.String(length=512), nullable=False),
        sa.Column("platform", sa.String(length=16), nullable=False),
        sa.Column("device_label", sa.String(length=120), nullable=False),
        sa.Column("active", sa.Boolean(), nullable=False),
        sa.Column("last_sent_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("fcm_token"),
    )
    op.create_index("ix_push_subscriptions_user_id", "push_subscriptions", ["user_id"])
    op.create_index("ix_push_subscriptions_active", "push_subscriptions", ["active"])

    op.create_table(
        "privacy_audit_logs",
        sa.Column("id", sa.String(length=32), nullable=False),
        sa.Column("victim_id", sa.String(length=32), nullable=False),
        sa.Column("guardian_id", sa.String(length=32), nullable=False),
        sa.Column("tx_id", sa.String(length=32), nullable=False),
        sa.Column("action", sa.String(length=40), nullable=False),
        sa.Column("fields_exposed", sa.String(length=255), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["guardian_id"], ["users.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["tx_id"], ["transactions.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["victim_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_privacy_audit_logs_victim_id", "privacy_audit_logs", ["victim_id"])
    op.create_index("ix_privacy_audit_logs_guardian_id", "privacy_audit_logs", ["guardian_id"])
    op.create_index("ix_privacy_audit_logs_tx_id", "privacy_audit_logs", ["tx_id"])
    op.create_index("ix_privacy_audit_logs_action", "privacy_audit_logs", ["action"])


def downgrade() -> None:
    op.drop_index("ix_privacy_audit_logs_action", table_name="privacy_audit_logs")
    op.drop_index("ix_privacy_audit_logs_tx_id", table_name="privacy_audit_logs")
    op.drop_index("ix_privacy_audit_logs_guardian_id", table_name="privacy_audit_logs")
    op.drop_index("ix_privacy_audit_logs_victim_id", table_name="privacy_audit_logs")
    op.drop_table("privacy_audit_logs")

    op.drop_index("ix_push_subscriptions_active", table_name="push_subscriptions")
    op.drop_index("ix_push_subscriptions_user_id", table_name="push_subscriptions")
    op.drop_table("push_subscriptions")

    op.drop_index("ix_blacklist_appeals_status", table_name="blacklist_appeals")
    op.drop_index("ix_blacklist_appeals_entity_value", table_name="blacklist_appeals")
    op.drop_index("ix_blacklist_appeals_entity_type", table_name="blacklist_appeals")
    op.drop_index("ix_blacklist_appeals_blacklist_id", table_name="blacklist_appeals")
    op.drop_table("blacklist_appeals")

    op.drop_index("ix_transactions_client_ip", table_name="transactions")
    op.drop_index("ix_transactions_device_id", table_name="transactions")
    op.drop_column("transactions", "client_ip")
    op.drop_column("transactions", "device_id")

    op.drop_column("threat_blacklist", "distinct_family_count")
    op.drop_column("threat_blacklist", "reporting_families_json")
