"""Privacy-First alert access audit trail for the protected member (Victim)."""

from datetime import timedelta

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import forbidden
from app.models import FamilyLink, PrivacyAuditLog, new_id, utcnow
from app.schemas.ai import TransactionStatus
from app.schemas.common import UserRole
from app.schemas.family import PrivacyAuditEntry, PrivacyAuditResponse
from app.services import transaction_service

_ACTION_LABELS: dict[str, str] = {
    "viewed_alerts_feed": "Đã xem thẻ cảnh báo",
    "viewed_tx_detail": "Đã xem chi tiết giao dịch cảnh báo",
    "decided_flag_scam": "Đã bấm Nút Đỏ (Báo lừa đảo & hoàn tiền)",
    "decided_approve_safe": "Đã bấm Nút Xanh (Xác nhận an toàn)",
    "decided_hold_verify": "Đã bấm Nút Vàng (Gia hạn 30 phút & hỏi thêm)",
}


async def record_guardian_access(
    db: AsyncSession,
    *,
    victim_id: str,
    guardian_id: str,
    tx_id: str,
    action: str,
    fields_exposed: str = "amount,recipient,risk_summary (no_balance)",
    dedupe_seconds: int = 60,
) -> PrivacyAuditLog | None:
    """Persist an audit event when a guardian views or decides on an alert."""
    if action.startswith("viewed_") and dedupe_seconds > 0:
        cutoff = utcnow() - timedelta(seconds=dedupe_seconds)
        existing = await db.scalar(
            select(PrivacyAuditLog)
            .where(
                PrivacyAuditLog.victim_id == victim_id,
                PrivacyAuditLog.guardian_id == guardian_id,
                PrivacyAuditLog.tx_id == tx_id,
                PrivacyAuditLog.action == action,
                PrivacyAuditLog.created_at >= cutoff,
            )
            .limit(1)
        )
        if existing is not None:
            return None

    row = PrivacyAuditLog(
        id=new_id("aud"),
        victim_id=victim_id,
        guardian_id=guardian_id,
        tx_id=tx_id,
        action=action,
        fields_exposed=fields_exposed,
    )
    db.add(row)
    return row


async def list_victim_audit_logs(
    db: AsyncSession, victim_id: str, *, limit: int = 50
) -> PrivacyAuditResponse:
    """Return chronological access audit logs for ``victim_id``."""
    user = await transaction_service.get_user(db, victim_id)
    if user.role != UserRole.VICTIM.value:
        raise forbidden("ROLE_NOT_ALLOWED", "Chỉ thành viên được bảo vệ mới xem được nhật ký này")

    links = (
        await db.scalars(select(FamilyLink).where(FamilyLink.victim_id == victim_id))
    ).unique().all()
    rel_map = {link.guardian_id: link.relationship for link in links}

    rows = (
        await db.scalars(
            select(PrivacyAuditLog)
            .where(PrivacyAuditLog.victim_id == victim_id)
            .order_by(PrivacyAuditLog.created_at.desc())
            .limit(limit)
        )
    ).unique().all()

    return PrivacyAuditResponse(
        victim_id=user.id,
        entries=[
            PrivacyAuditEntry(
                audit_id=r.id,
                guardian_id=r.guardian_id,
                guardian_name=r.guardian.name,
                relationship=rel_map.get(r.guardian_id, "Người thân"),
                tx_id=r.tx_id,
                recipient_name=r.transaction.recipient_name,
                amount=r.transaction.amount,
                tx_status=TransactionStatus(r.transaction.status),
                action=r.action,
                action_label=_ACTION_LABELS.get(r.action, r.action),
                fields_exposed=r.fields_exposed,
                created_at=r.created_at,
            )
            for r in rows
        ],
    )
