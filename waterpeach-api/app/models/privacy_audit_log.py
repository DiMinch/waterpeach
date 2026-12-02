from sqlalchemy import ForeignKey, String
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import Base, TimestampMixin
from app.models.transaction import Transaction
from app.models.user import User


class PrivacyAuditLog(TimestampMixin, Base):
    __tablename__ = "privacy_audit_logs"

    id: Mapped[str] = mapped_column(String(32), primary_key=True)
    victim_id: Mapped[str] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), index=True
    )
    guardian_id: Mapped[str] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), index=True
    )
    tx_id: Mapped[str] = mapped_column(
        ForeignKey("transactions.id", ondelete="CASCADE"), index=True
    )
    action: Mapped[str] = mapped_column(String(40), index=True)
    fields_exposed: Mapped[str] = mapped_column(
        String(255), default="amount,recipient,risk_summary (no_balance)"
    )

    guardian: Mapped[User] = relationship(foreign_keys=[guardian_id], lazy="joined")
    transaction: Mapped[Transaction] = relationship(foreign_keys=[tx_id], lazy="joined")
