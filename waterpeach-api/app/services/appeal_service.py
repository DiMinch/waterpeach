"""Merchant / HKD Appeal workflow for entities flagged in Threat Blacklist."""

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.ai.entity_verifier import lookup_vietqr_tax_code
from app.core.errors import conflict, not_found
from app.models import BlacklistAppeal, new_id, utcnow
from app.schemas.common import EntityType, UserRole
from app.schemas.ops import (
    BlacklistAppealCreateRequest,
    BlacklistAppealOut,
    BlacklistAppealReviewRequest,
)
from app.services import blacklist_service
from app.services.realtime import EventType, get_event_bus


def to_appeal_out(row: BlacklistAppeal) -> BlacklistAppealOut:
    return BlacklistAppealOut(
        appeal_id=row.id,
        blacklist_id=row.blacklist_id,
        entity_type=EntityType(row.entity_type),
        entity_value=row.entity_value,
        merchant_name=row.merchant_name,
        tax_code=row.tax_code,
        contact_phone=row.contact_phone,
        reason=row.reason,
        evidence_note=row.evidence_note,
        tax_verification=row.tax_verification_json or {},
        status=row.status,
        reviewed_by=row.reviewed_by,
        review_notes=row.review_notes,
        reviewed_at=row.reviewed_at,
        created_at=row.created_at,
    )


async def submit_appeal(
    db: AsyncSession, req: BlacklistAppealCreateRequest
) -> BlacklistAppealOut:
    """Submit an unblock appeal for a merchant/shop flagged in Threat Blacklist."""
    bl_entry = await blacklist_service.find(db, req.entity_type, req.entity_value)
    if bl_entry is None:
        raise not_found(
            "BLACKLIST_ENTRY_NOT_FOUND",
            "Không tìm thấy đối tượng này trong danh sách cảnh báo để khiếu nại.",
        )

    tax_verification: dict[str, object] = {}
    if req.tax_code and req.tax_code.strip():
        tax_res = await lookup_vietqr_tax_code(req.tax_code.strip())
        tax_verification = tax_res.model_dump(mode="json")

    appeal = BlacklistAppeal(
        id=new_id("apl"),
        blacklist_id=bl_entry.id,
        entity_type=req.entity_type.value,
        entity_value=blacklist_service.normalize_entity(req.entity_type, req.entity_value),
        merchant_name=req.merchant_name.strip(),
        tax_code=req.tax_code.strip() if req.tax_code else None,
        contact_phone=req.contact_phone.strip(),
        reason=req.reason.strip(),
        evidence_note=req.evidence_note.strip(),
        tax_verification_json=tax_verification,
        status="pending",
    )
    db.add(appeal)
    await db.commit()
    await db.refresh(appeal)

    get_event_bus().publish(
        EventType.OPS_APPEAL_SUBMITTED,
        {
            "appeal_id": appeal.id,
            "entity_type": appeal.entity_type,
            "entity_value": appeal.entity_value,
            "merchant_name": appeal.merchant_name,
        },
        [UserRole.FRAUD_OPS],
    )
    return to_appeal_out(appeal)


async def get_appeal(db: AsyncSession, appeal_id: str) -> BlacklistAppealOut:
    row = await db.get(BlacklistAppeal, appeal_id)
    if row is None:
        raise not_found("APPEAL_NOT_FOUND", "Không tìm thấy hồ sơ khiếu nại.")
    return to_appeal_out(row)


async def list_appeals(
    db: AsyncSession, *, status: str | None = None
) -> list[BlacklistAppealOut]:
    stmt = select(BlacklistAppeal).order_by(BlacklistAppeal.created_at.desc()).limit(100)
    if status:
        stmt = stmt.where(BlacklistAppeal.status == status)
    rows = (await db.scalars(stmt)).all()
    return [to_appeal_out(row) for row in rows]


async def review_appeal(
    db: AsyncSession,
    appeal_id: str,
    req: BlacklistAppealReviewRequest,
    *,
    ops_id: str,
) -> BlacklistAppealOut:
    row = await db.get(BlacklistAppeal, appeal_id)
    if row is None:
        raise not_found("APPEAL_NOT_FOUND", "Không tìm thấy hồ sơ khiếu nại.")
    if row.status != "pending":
        raise conflict("APPEAL_ALREADY_REVIEWED", "Hồ sơ khiếu nại này đã được xử lý.")

    if req.decision == "approve":
        await blacklist_service.remove_entry(db, EntityType(row.entity_type), row.entity_value)
        row.status = "approved"
        row.blacklist_id = None
    else:
        row.status = "rejected"

    row.reviewed_by = ops_id
    row.review_notes = req.review_notes.strip() or None
    row.reviewed_at = utcnow()
    await db.commit()
    await db.refresh(row)
    return to_appeal_out(row)
