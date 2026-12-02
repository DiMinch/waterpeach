"""Trusted Circle management, Guardian Hub decisions and the family safety feed."""

import asyncio
import secrets
from datetime import timedelta

from sqlalchemy import func, or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.ai.fallbacks import fallback_ops_copilot
from app.ai.security import fold_vietnamese_accents
from app.core.auth import hash_password
from app.core.config import get_settings
from app.core.errors import bad_request, conflict, forbidden, not_found
from app.models import FamilyLink, ScamReport, Transaction, User, ensure_utc, new_id, utcnow
from app.schemas.ai import GuardianDecision, GuardianRelationship, TransactionStatus, VictimAgeGroup
from app.schemas.auth import (
    AddProtectedMemberRequest,
    LinkExistingProtectedMemberRequest,
    ProtectedMember,
    ProtectedMembersResponse,
)
from app.schemas.common import FamilyLinkStatus, OpsDecision, UserRole
from app.schemas.family import (
    AddMemberRequest,
    DeleteMemberResponse,
    FamilyLinkActionResponse,
    FamilyLinkOut,
    GuardianAlert,
    GuardianAlertsResponse,
    GuardianDecisionRequest,
    GuardianDecisionResponse,
    ProtectionSettings,
    RequestUnlinkPayload,
    RespondFamilyLinkRequest,
    SafetyFeedItem,
    SafetyFeedResponse,
    TrustedCircleResponse,
    UpdateSettingsRequest,
)
from app.services import (
    audit_service,
    auth_service,
    ops_service,
    transaction_service,
    webhook_service,
)
from app.services.realtime import EventType, get_event_bus
from app.services.transaction_service import event_payload, get_transaction, get_user

HOLD_VERIFY_EXTENSION = timedelta(minutes=30)

_RELATIONSHIP_KEYWORDS: tuple[tuple[tuple[str, ...], GuardianRelationship], ...] = (
    (("con", "chau"), GuardianRelationship.CHILD_OF_VICTIM),
    (("bo", "me", "ba", "cha"), GuardianRelationship.PARENT_OF_VICTIM),
    (("vo", "chong"), GuardianRelationship.SPOUSE),
)


def infer_guardian_relationship(label: str) -> GuardianRelationship:
    """Map a free-text label such as "Con gái" (guardian's relation to the victim)."""
    words = fold_vietnamese_accents(label).lower().split()
    if not words:
        return GuardianRelationship.OTHER
    for keywords, relationship in _RELATIONSHIP_KEYWORDS:
        if words[0] in keywords:
            return relationship
    return GuardianRelationship.OTHER


def _link_out(link: FamilyLink) -> FamilyLinkOut:
    return FamilyLinkOut(
        link_id=link.id,
        guardian_id=link.guardian_id,
        guardian_name=link.guardian.name,
        guardian_phone=link.guardian.phone,
        relationship=link.relationship,
        privacy_mode=link.privacy_mode,
        status=FamilyLinkStatus(link.status),
    )


def _publish_link_event(link: FamilyLink, status_value: str) -> None:
    get_event_bus().publish(
        EventType.FAMILY_LINK_UPDATED,
        {
            "link_id": link.id,
            "victim_id": link.victim_id,
            "guardian_id": link.guardian_id,
            "status": status_value,
        },
        [UserRole.VICTIM, UserRole.GUARDIAN],
    )


async def _get_victim(db: AsyncSession, victim_id: str) -> User:
    user = await get_user(db, victim_id)
    if user.role != UserRole.VICTIM.value:
        raise forbidden("ROLE_NOT_ALLOWED", "Trusted Circle belongs to a protected member")
    return user


async def _get_guardian(db: AsyncSession, guardian_id: str) -> User:
    user = await get_user(db, guardian_id)
    if user.role != UserRole.GUARDIAN.value:
        raise forbidden("ROLE_NOT_ALLOWED", "Only guardians can use the Guardian Hub")
    return user


# ----------------------------------------------------------------------------- trusted circle


async def get_trusted_circle(db: AsyncSession, victim_id: str) -> TrustedCircleResponse:
    victim = await _get_victim(db, victim_id)
    rows = await db.scalars(
        select(FamilyLink)
        .where(FamilyLink.victim_id == victim_id)
        .order_by(FamilyLink.created_at)
    )
    links = list(rows.unique().all())
    return TrustedCircleResponse(
        victim_id=victim.id,
        victim_name=victim.name,
        members=[_link_out(link) for link in links],
        settings=ProtectionSettings(
            protection_threshold=victim.protection_threshold,
            sensitive_hours_enabled=victim.sensitive_hours_enabled,
            auto_trigger_high_risk=victim.auto_trigger_high_risk,
        ),
    )


async def add_member(db: AsyncSession, req: AddMemberRequest) -> FamilyLinkOut:
    victim = await _get_victim(db, req.victim_id)
    phone = auth_service.normalize_phone(req.guardian_phone)
    guardian = await db.scalar(select(User).where(User.phone == phone))
    requires_acceptance = False
    if guardian is None:
        guardian = User(
            id=new_id("usr"),
            name=req.guardian_name,
            role=UserRole.GUARDIAN.value,
            phone=phone,
            age_group="26_55_adult",
        )
        db.add(guardian)
    elif guardian.role != UserRole.GUARDIAN.value:
        raise conflict("PHONE_IN_USE", "This phone number belongs to a non-guardian account")
    else:
        requires_acceptance = guardian.password_hash is not None
    if guardian.id == victim.id:
        raise conflict("PHONE_IN_USE", "A member cannot guard themselves")

    link_status = (
        FamilyLinkStatus.INVITE_GUARDIAN.value
        if requires_acceptance
        else FamilyLinkStatus.ACTIVE.value
    )
    link = FamilyLink(
        id=new_id("lnk"),
        victim_id=victim.id,
        guardian_id=guardian.id,
        relationship=req.relationship,
        guardian_relationship=infer_guardian_relationship(req.relationship).value,
        status=link_status,
    )
    link.guardian = guardian
    link.victim = victim
    db.add(link)
    try:
        await db.commit()
    except IntegrityError as exc:
        await db.rollback()
        raise conflict("MEMBER_EXISTS", "Guardian is already in this Trusted Circle") from exc
    _publish_link_event(link, link.status)
    return _link_out(link)


async def remove_member(
    db: AsyncSession, link_id: str, *, actor_id: str | None = None
) -> DeleteMemberResponse:
    link = await db.get(FamilyLink, link_id)
    if link is None:
        raise not_found("LINK_NOT_FOUND", "Family link not found")
    if actor_id is not None and actor_id not in (link.victim_id, link.guardian_id):
        raise forbidden("FORBIDDEN", "Bạn không có quyền xóa liên kết gia đình này")
    await db.delete(link)
    await db.commit()
    return DeleteMemberResponse(deleted=True, link_id=link_id)


async def request_unlink(
    db: AsyncSession, link_id: str, req: RequestUnlinkPayload
) -> FamilyLinkActionResponse:
    """Victim requests to remove a guardian; active registered guardians must confirm."""
    link = await db.get(FamilyLink, link_id)
    if link is None:
        raise not_found("LINK_NOT_FOUND", "Không tìm thấy liên kết người thân")
    if link.victim_id != req.victim_id:
        raise forbidden("FORBIDDEN", "Bạn không có quyền thao tác trên liên kết này")

    if link.status in (
        FamilyLinkStatus.INVITE_GUARDIAN.value,
        FamilyLinkStatus.INVITE_VICTIM.value,
    ) or link.guardian.password_hash is None:
        await db.delete(link)
        await db.commit()
        _publish_link_event(link, "deleted")
        return FamilyLinkActionResponse(
            link_id=link_id,
            status="deleted",
            deleted=True,
            message="Đã hủy lời mời liên kết.",
        )

    if link.status == FamilyLinkStatus.ACTIVE.value:
        link.status = FamilyLinkStatus.UNLINK_PENDING.value
        await db.commit()
        _publish_link_event(link, link.status)

    return FamilyLinkActionResponse(
        link_id=link_id,
        status=FamilyLinkStatus.UNLINK_PENDING.value,
        deleted=False,
        message="Đã gửi yêu cầu gỡ tới người thân để xác nhận an toàn.",
    )


async def respond_link(
    db: AsyncSession, link_id: str, req: RespondFamilyLinkRequest
) -> FamilyLinkActionResponse:
    """Accept or reject a pending invite or unlink confirmation request."""
    link = await db.get(FamilyLink, link_id)
    if link is None:
        raise not_found("LINK_NOT_FOUND", "Không tìm thấy liên kết người thân")

    if link.status == FamilyLinkStatus.INVITE_GUARDIAN.value:
        if req.actor_id != link.guardian_id:
            raise forbidden("FORBIDDEN", "Chỉ người thân được mời mới có thể phản hồi")
        if req.accept:
            link.status = FamilyLinkStatus.ACTIVE.value
            await db.commit()
            _publish_link_event(link, link.status)
            return FamilyLinkActionResponse(
                link_id=link_id,
                status=FamilyLinkStatus.ACTIVE.value,
                deleted=False,
                message="Đã chấp nhận lời mời bảo vệ người thân.",
            )
        await db.delete(link)
        await db.commit()
        _publish_link_event(link, "deleted")
        return FamilyLinkActionResponse(
            link_id=link_id,
            status="deleted",
            deleted=True,
            message="Đã từ chối lời mời kết nối.",
        )

    if link.status == FamilyLinkStatus.INVITE_VICTIM.value:
        if req.actor_id != link.victim_id:
            raise forbidden("FORBIDDEN", "Chỉ người được bảo vệ mới có thể phản hồi lời mời này")
        if req.accept:
            link.status = FamilyLinkStatus.ACTIVE.value
            await db.commit()
            _publish_link_event(link, link.status)
            return FamilyLinkActionResponse(
                link_id=link_id,
                status=FamilyLinkStatus.ACTIVE.value,
                deleted=False,
                message="Đã đồng ý kết nối với người thân vào Vòng tròn tin cậy.",
            )
        await db.delete(link)
        await db.commit()
        _publish_link_event(link, "deleted")
        return FamilyLinkActionResponse(
            link_id=link_id,
            status="deleted",
            deleted=True,
            message="Đã từ chối lời mời liên kết.",
        )

    if link.status == FamilyLinkStatus.UNLINK_PENDING.value:
        if req.actor_id != link.guardian_id:
            raise forbidden("FORBIDDEN", "Chỉ người giám hộ mới có thể xác nhận yêu cầu gỡ")
        if req.accept:
            await db.delete(link)
            await db.commit()
            _publish_link_event(link, "deleted")
            return FamilyLinkActionResponse(
                link_id=link_id,
                status="deleted",
                deleted=True,
                message="Đã xác nhận gỡ liên kết bảo vệ.",
            )
        link.status = FamilyLinkStatus.ACTIVE.value
        await db.commit()
        _publish_link_event(link, link.status)
        return FamilyLinkActionResponse(
            link_id=link_id,
            status=FamilyLinkStatus.ACTIVE.value,
            deleted=False,
            message="Đã từ chối yêu cầu gỡ để tiếp tục bảo vệ người thân.",
        )

    raise conflict("LINK_NOT_PENDING", "Liên kết này không có yêu cầu chờ xác nhận")


async def update_settings(db: AsyncSession, req: UpdateSettingsRequest) -> ProtectionSettings:
    victim = await _get_victim(db, req.victim_id)
    if req.protection_threshold is not None:
        victim.protection_threshold = req.protection_threshold
    if req.sensitive_hours_enabled is not None:
        victim.sensitive_hours_enabled = req.sensitive_hours_enabled
    if req.auto_trigger_high_risk is not None:
        victim.auto_trigger_high_risk = req.auto_trigger_high_risk
    await db.commit()
    return ProtectionSettings(
        protection_threshold=victim.protection_threshold,
        sensitive_hours_enabled=victim.sensitive_hours_enabled,
        auto_trigger_high_risk=victim.auto_trigger_high_risk,
    )


# ----------------------------------------------------------------------------- guardian hub


async def _guardian_links(db: AsyncSession, guardian_id: str) -> list[FamilyLink]:
    """Protective links (active + unlink_pending so alerts keep firing until confirmed)."""
    rows = await db.scalars(
        select(FamilyLink).where(
            FamilyLink.guardian_id == guardian_id,
            FamilyLink.status.in_(transaction_service.ACTIVE_PROTECTIVE_LINK_STATUSES),
        )
    )
    return list(rows.unique().all())


async def get_protected_members(db: AsyncSession, guardian_id: str) -> ProtectedMembersResponse:
    """People this guardian protects (Privacy-First: no balance, no transaction history)."""
    guardian = await _get_guardian(db, guardian_id)
    rows_links = await db.scalars(
        select(FamilyLink).where(FamilyLink.guardian_id == guardian_id)
    )
    links = list(rows_links.unique().all())
    active_victim_ids = [
        link.victim_id
        for link in links
        if link.status in transaction_service.ACTIVE_PROTECTIVE_LINK_STATUSES
    ]
    pending: dict[str, int] = {}
    if active_victim_ids:
        rows = await db.execute(
            select(Transaction.sender_id, func.count())
            .where(
                Transaction.sender_id.in_(active_victim_ids),
                Transaction.status == TransactionStatus.COOLING_OFF.value,
            )
            .group_by(Transaction.sender_id)
        )
        pending = {sender: int(count) for sender, count in rows.all()}
    return ProtectedMembersResponse(
        guardian_id=guardian.id,
        guardian_name=guardian.name,
        members=[
            ProtectedMember(
                link_id=link.id,
                victim_id=link.victim_id,
                victim_name=link.victim.name,
                relationship=link.relationship,
                age_group=VictimAgeGroup(link.victim.age_group),
                avatar=link.victim.avatar,
                status=link.status,
                pending_alerts=(
                    pending.get(link.victim_id, 0)
                    if link.status in transaction_service.ACTIVE_PROTECTIVE_LINK_STATUSES
                    else 0
                ),
                linked_at=link.created_at,
            )
            for link in sorted(links, key=lambda item: item.created_at)
        ],
    )


async def link_existing_protected_member(
    db: AsyncSession, req: LinkExistingProtectedMemberRequest
) -> ProtectedMember:
    """Guardian looks up an existing ``victim`` by phone and sends a consent invitation."""
    guardian = await _get_guardian(db, req.guardian_id)
    phone = auth_service.normalize_phone(req.victim_phone)
    if not auth_service.is_valid_phone(phone):
        raise bad_request("INVALID_PHONE", "Số điện thoại người thân không hợp lệ")

    victim = await db.scalar(select(User).where(User.phone == phone))
    if victim is None:
        raise not_found(
            "USER_NOT_FOUND",
            "Không tìm thấy tài khoản với số điện thoại này. Hãy tạo tài khoản mới cho người thân.",
        )
    if victim.id == guardian.id:
        raise conflict("PHONE_IN_USE", "Bạn không thể tự liên kết với chính mình")
    if victim.role != UserRole.VICTIM.value:
        raise conflict(
            "ROLE_MISMATCH",
            "Số điện thoại này không phải tài khoản Người được bảo vệ",
        )

    existing_link = await db.scalar(
        select(FamilyLink).where(
            FamilyLink.victim_id == victim.id,
            FamilyLink.guardian_id == guardian.id,
        )
    )
    if existing_link is not None:
        raise conflict("ALREADY_LINKED", "Người thân này đã được liên kết hoặc đang chờ xác nhận")

    link = FamilyLink(
        id=new_id("lnk"),
        victim_id=victim.id,
        guardian_id=guardian.id,
        relationship=req.relationship.strip(),
        guardian_relationship=infer_guardian_relationship(req.relationship).value,
        status=FamilyLinkStatus.INVITE_VICTIM.value,
    )
    link.victim = victim
    link.guardian = guardian
    db.add(link)
    await db.commit()
    await db.refresh(link)
    _publish_link_event(link, link.status)

    return ProtectedMember(
        link_id=link.id,
        victim_id=victim.id,
        victim_name=victim.name,
        relationship=link.relationship,
        age_group=VictimAgeGroup(victim.age_group),
        avatar=victim.avatar,
        status=link.status,
        pending_alerts=0,
        linked_at=link.created_at,
    )


async def add_protected_member(
    db: AsyncSession, req: AddProtectedMemberRequest
) -> ProtectedMember:
    """Create (or link) a protected ``victim`` account on behalf of a guardian."""
    guardian = await _get_guardian(db, req.guardian_id)
    phone = auth_service.normalize_phone(req.victim_phone)
    if not auth_service.is_valid_phone(phone):
        raise bad_request("INVALID_PHONE", "Số điện thoại người thân không hợp lệ")

    victim = await db.scalar(select(User).where(User.phone == phone))
    resolved_age_group = auth_service.classify_age_group(req.birth_year)
    if victim is None:
        victim = User(
            id=new_id("usr"),
            name=req.victim_name.strip(),
            role=UserRole.VICTIM.value,
            phone=phone,
            account_number="10" + "".join(secrets.choice("0123456789") for _ in range(8)),
            bank_name="Waterpeach",
            balance=get_settings().REGISTER_STARTING_BALANCE,
            age_group=resolved_age_group.value,
            password_hash=hash_password(req.password),
        )
        db.add(victim)
        await db.flush()
    elif victim.role != UserRole.VICTIM.value:
        raise conflict(
            "ROLE_MISMATCH",
            "Số điện thoại này không phải tài khoản người được bảo vệ",
        )

    existing_link = await db.scalar(
        select(FamilyLink).where(
            FamilyLink.victim_id == victim.id,
            FamilyLink.guardian_id == guardian.id,
        )
    )
    if existing_link is not None:
        raise conflict("ALREADY_LINKED", "Người thân này đã được liên kết với bạn")

    link = FamilyLink(
        id=new_id("lnk"),
        victim_id=victim.id,
        guardian_id=guardian.id,
        relationship=req.relationship.strip(),
        guardian_relationship=infer_guardian_relationship(req.relationship).value,
        status="active",
    )
    db.add(link)
    await db.commit()
    await db.refresh(link)

    pending_alerts = int(
        await db.scalar(
            select(func.count()).where(
                Transaction.sender_id == victim.id,
                Transaction.status == TransactionStatus.COOLING_OFF.value,
            )
        )
        or 0
    )
    return ProtectedMember(
        link_id=link.id,
        victim_id=victim.id,
        victim_name=victim.name,
        relationship=link.relationship,
        age_group=VictimAgeGroup(victim.age_group),
        avatar=victim.avatar,
        status=link.status,
        pending_alerts=pending_alerts,
        linked_at=link.created_at,
    )


async def get_alerts(db: AsyncSession, guardian_id: str) -> GuardianAlertsResponse:
    await _get_guardian(db, guardian_id)
    links = {link.victim_id: link for link in await _guardian_links(db, guardian_id)}
    if not links:
        return GuardianAlertsResponse(alerts=[])
    rows = await db.scalars(
        select(Transaction)
        .where(
            Transaction.sender_id.in_(links.keys()),
            Transaction.status != TransactionStatus.COMPLETED.value,
        )
        .order_by(Transaction.created_at.desc())
        .limit(50)
    )
    alerts: list[GuardianAlert] = []
    audit_written = False
    for tx in rows.unique().all():
        analysis = transaction_service.to_ai_analysis(tx)
        alerts.append(
            GuardianAlert(
                tx_id=tx.id,
                victim_id=tx.sender_id,
                victim_name=tx.sender.name,
                relationship=links[tx.sender_id].relationship,
                amount=tx.amount,
                recipient_name=tx.recipient_name,
                recipient_account=tx.recipient_account,
                recipient_bank=tx.recipient_bank,
                is_new_recipient=tx.is_new_recipient,
                status=TransactionStatus(tx.status),
                cooling_off_expires_at=tx.cooling_off_expires_at,
                ai_risk_score=tx.ai_risk_score,
                risk_level=analysis.risk_level,
                reasoning_for_guardian=analysis.reasoning_for_guardian,
                guardian_decision=GuardianDecision(tx.guardian_decision),
                created_at=tx.created_at,
            )
        )
        logged = await audit_service.record_guardian_access(
            db,
            victim_id=tx.sender_id,
            guardian_id=guardian_id,
            tx_id=tx.id,
            action="viewed_alerts_feed",
        )
        if logged is not None:
            audit_written = True
    if audit_written:
        await db.commit()
    return GuardianAlertsResponse(alerts=alerts)


async def decide(
    db: AsyncSession, tx_id: str, req: GuardianDecisionRequest
) -> GuardianDecisionResponse:
    await _get_guardian(db, req.guardian_id)
    tx = await get_transaction(db, tx_id, for_update=True)
    if tx.sender_id not in {link.victim_id for link in await _guardian_links(db, req.guardian_id)}:
        raise forbidden("NOT_GUARDIAN_OF_SENDER", "Guardian is not in the sender's Trusted Circle")
    if tx.status != TransactionStatus.COOLING_OFF.value:
        raise conflict("TX_NOT_PENDING", "Transaction is not waiting for a guardian decision")
    if req.decision == GuardianDecision.PENDING:
        raise conflict("INVALID_DECISION", "Decision must be flag_scam, approve_safe or hold_verify")

    tx.guardian_decision = req.decision.value
    tx.guardian_note = req.note
    questions: list[str] = []
    bus = get_event_bus()

    if req.decision == GuardianDecision.FLAG_SCAM:
        await transaction_service.release_hold(db, tx)
        tx.status = TransactionStatus.BLOCKED.value
    elif req.decision == GuardianDecision.APPROVE_SAFE:
        await transaction_service.settle_hold(db, tx)
        tx.status = TransactionStatus.RELEASED.value
        tx.ops_decision = OpsDecision.FALSE_POSITIVE.value
    else:
        current = ensure_utc(tx.cooling_off_expires_at) if tx.cooling_off_expires_at else utcnow()
        base = max(current, utcnow())
        tx.cooling_off_expires_at = base + HOLD_VERIFY_EXTENSION
        try:
            brief = await asyncio.wait_for(ops_service.generate_brief(db, tx), timeout=2.5)
            questions = brief.deescalation_copilot.verification_questions
        except TimeoutError:
            fb = fallback_ops_copilot(ops_service._copilot_request(tx))
            questions = fb.deescalation_copilot.verification_questions

    await audit_service.record_guardian_access(
        db,
        victim_id=tx.sender_id,
        guardian_id=req.guardian_id,
        tx_id=tx.id,
        action=f"decided_{req.decision.value}",
    )
    await db.commit()
    bus.publish(EventType.GUARDIAN_DECISION_MADE, event_payload(tx))
    if req.decision == GuardianDecision.FLAG_SCAM:
        bus.publish(EventType.OPS_INCIDENT_ESCALATED, event_payload(tx), [UserRole.FRAUD_OPS])
        await webhook_service.dispatch_tx_webhook(db, tx, "TX_BLOCKED")
    elif req.decision == GuardianDecision.APPROVE_SAFE:
        await webhook_service.dispatch_tx_webhook(db, tx, "TX_RELEASED")
    else:
        await webhook_service.dispatch_tx_webhook(db, tx, "TX_HOLD_EXTENDED")
    return GuardianDecisionResponse(
        tx_id=tx.id,
        status=TransactionStatus(tx.status),
        guardian_decision=GuardianDecision(tx.guardian_decision),
        ops_decision=OpsDecision(tx.ops_decision),
        cooling_off_expires_at=tx.cooling_off_expires_at,
        suggested_verification_questions=questions,
    )


# ----------------------------------------------------------------------------- safety feed


async def family_member_ids(db: AsyncSession, user: User) -> set[str]:
    if user.role == UserRole.VICTIM.value:
        victim_ids = {user.id}
    elif user.role == UserRole.GUARDIAN.value:
        victim_ids = {link.victim_id for link in await _guardian_links(db, user.id)}
    else:
        raise forbidden("ROLE_NOT_ALLOWED", "Safety feed is only for family members")
    rows = await db.scalars(
        select(FamilyLink).where(
            FamilyLink.victim_id.in_(victim_ids), FamilyLink.status == "active"
        )
    )
    return victim_ids | {link.guardian_id for link in rows.unique().all()} | {user.id}


async def get_safety_feed(db: AsyncSession, family_member_id: str) -> SafetyFeedResponse:
    user = await get_user(db, family_member_id)
    member_ids = await family_member_ids(db, user)
    rows = await db.scalars(
        select(ScamReport)
        .where(
            ScamReport.submitted_by.in_(member_ids),
            or_(ScamReport.shared_to_family.is_(True), ScamReport.submitted_by == user.id),
        )
        .order_by(ScamReport.created_at.desc())
        .limit(50)
    )
    return SafetyFeedResponse(
        items=[
            SafetyFeedItem(
                report_id=r.id,
                submitted_by=r.submitted_by,
                submitted_by_name=r.submitter.name,
                verdict=r.ai_verdict,
                risk_score=r.risk_score,
                scam_category=r.scam_category,
                summary=r.summary,
                advice_for_family=r.advice_for_family,
                tactics_detected=r.tactics_detected,
                created_at=r.created_at,
            )
            for r in rows.unique().all()
        ]
    )
