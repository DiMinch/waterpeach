from typing import Annotated

from fastapi import APIRouter, Query, status

from app.api.deps import DbSession
from app.schemas.auth import (
    AddProtectedMemberRequest,
    LinkExistingProtectedMemberRequest,
    ProtectedMember,
    ProtectedMembersResponse,
)
from app.schemas.family import (
    AddMemberRequest,
    DeleteMemberResponse,
    FamilyLinkActionResponse,
    FamilyLinkOut,
    GuardianAlertsResponse,
    GuardianDecisionRequest,
    GuardianDecisionResponse,
    ProtectionSettings,
    RequestUnlinkPayload,
    RespondFamilyLinkRequest,
    SafetyFeedResponse,
    TrustedCircleResponse,
    UpdateSettingsRequest,
)
from app.services import family_service

router = APIRouter(tags=["Trusted Circle & Guardian Hub"])


@router.get("/family/trusted-circle", response_model=TrustedCircleResponse)
async def trusted_circle(
    db: DbSession, victim_id: Annotated[str, Query(max_length=32)]
) -> TrustedCircleResponse:
    return await family_service.get_trusted_circle(db, victim_id)


@router.post("/family/members", response_model=FamilyLinkOut, status_code=status.HTTP_201_CREATED)
async def add_member(payload: AddMemberRequest, db: DbSession) -> FamilyLinkOut:
    return await family_service.add_member(db, payload)


@router.delete("/family/members/{link_id}", response_model=DeleteMemberResponse)
async def remove_member(link_id: str, db: DbSession) -> DeleteMemberResponse:
    return await family_service.remove_member(db, link_id)


@router.post("/family/members/{link_id}/request-unlink", response_model=FamilyLinkActionResponse)
async def request_unlink(
    link_id: str, payload: RequestUnlinkPayload, db: DbSession
) -> FamilyLinkActionResponse:
    """Victim requests removal of a guardian; active guardians must confirm."""
    return await family_service.request_unlink(db, link_id, payload)


@router.post("/family/members/{link_id}/respond", response_model=FamilyLinkActionResponse)
async def respond_link(
    link_id: str, payload: RespondFamilyLinkRequest, db: DbSession
) -> FamilyLinkActionResponse:
    """Accept or reject an invite_guardian, invite_victim, or unlink_pending request."""
    return await family_service.respond_link(db, link_id, payload)


@router.put("/family/settings", response_model=ProtectionSettings)
async def update_settings(payload: UpdateSettingsRequest, db: DbSession) -> ProtectionSettings:
    return await family_service.update_settings(db, payload)


@router.get("/family/safety-feed", response_model=SafetyFeedResponse)
async def safety_feed(
    db: DbSession, family_member_id: Annotated[str, Query(max_length=32)]
) -> SafetyFeedResponse:
    return await family_service.get_safety_feed(db, family_member_id)


@router.get("/guardian/protected-members", response_model=ProtectedMembersResponse)
async def protected_members(
    db: DbSession, guardian_id: Annotated[str, Query(max_length=32)]
) -> ProtectedMembersResponse:
    """People this guardian protects, with pending-alert counts (no balance)."""
    return await family_service.get_protected_members(db, guardian_id)


@router.post(
    "/guardian/protected-members",
    response_model=ProtectedMember,
    status_code=status.HTTP_201_CREATED,
)
async def add_protected_member(
    payload: AddProtectedMemberRequest, db: DbSession
) -> ProtectedMember:
    """Guardian creates or links a protected family member (victim)."""
    return await family_service.add_protected_member(db, payload)


@router.post(
    "/guardian/protected-members/link",
    response_model=ProtectedMember,
    status_code=status.HTTP_201_CREATED,
)
async def link_existing_protected_member(
    payload: LinkExistingProtectedMemberRequest, db: DbSession
) -> ProtectedMember:
    """Guardian links an existing victim account by phone (requires victim confirmation)."""
    return await family_service.link_existing_protected_member(db, payload)


@router.get("/guardian/alerts", response_model=GuardianAlertsResponse)
async def guardian_alerts(
    db: DbSession, guardian_id: Annotated[str, Query(max_length=32)]
) -> GuardianAlertsResponse:
    """Privacy-First alerts: no balance, no normal completed transactions."""
    return await family_service.get_alerts(db, guardian_id)


@router.post("/guardian/transactions/{tx_id}/decision", response_model=GuardianDecisionResponse)
async def guardian_decision(
    tx_id: str, payload: GuardianDecisionRequest, db: DbSession
) -> GuardianDecisionResponse:
    """1-tap decision: flag_scam (Đỏ), approve_safe (Xanh), hold_verify (Vàng)."""
    return await family_service.decide(db, tx_id, payload)
