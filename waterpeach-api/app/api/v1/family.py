from typing import Annotated

from fastapi import APIRouter, Query, status

from app.api.deps import DbSession
from app.core.auth import TokenClaims, assert_actor_matches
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
    PrivacyAuditResponse,
    ProtectionSettings,
    RequestUnlinkPayload,
    RespondFamilyLinkRequest,
    SafetyFeedResponse,
    TrustedCircleResponse,
    UpdateSettingsRequest,
)
from app.services import audit_service, family_service

router = APIRouter(tags=["Trusted Circle & Guardian Hub"])


@router.get("/family/trusted-circle", response_model=TrustedCircleResponse)
async def trusted_circle(
    claims: TokenClaims,
    db: DbSession,
    victim_id: Annotated[str, Query(max_length=32)],
) -> TrustedCircleResponse:
    assert_actor_matches(claims, victim_id)
    return await family_service.get_trusted_circle(db, victim_id)


@router.post("/family/members", response_model=FamilyLinkOut, status_code=status.HTTP_201_CREATED)
async def add_member(
    payload: AddMemberRequest, claims: TokenClaims, db: DbSession
) -> FamilyLinkOut:
    assert_actor_matches(claims, payload.victim_id)
    return await family_service.add_member(db, payload)


@router.delete("/family/members/{link_id}", response_model=DeleteMemberResponse)
async def remove_member(
    link_id: str, claims: TokenClaims, db: DbSession
) -> DeleteMemberResponse:
    return await family_service.remove_member(db, link_id, actor_id=claims["sub"])


@router.post("/family/members/{link_id}/request-unlink", response_model=FamilyLinkActionResponse)
async def request_unlink(
    link_id: str, payload: RequestUnlinkPayload, claims: TokenClaims, db: DbSession
) -> FamilyLinkActionResponse:
    """Victim requests removal of a guardian; active guardians must confirm."""
    assert_actor_matches(claims, payload.victim_id)
    return await family_service.request_unlink(db, link_id, payload)


@router.post("/family/members/{link_id}/respond", response_model=FamilyLinkActionResponse)
async def respond_link(
    link_id: str, payload: RespondFamilyLinkRequest, claims: TokenClaims, db: DbSession
) -> FamilyLinkActionResponse:
    """Accept or reject an invite_guardian, invite_victim, or unlink_pending request."""
    assert_actor_matches(claims, payload.actor_id)
    return await family_service.respond_link(db, link_id, payload)


@router.put("/family/settings", response_model=ProtectionSettings)
async def update_settings(
    payload: UpdateSettingsRequest, claims: TokenClaims, db: DbSession
) -> ProtectionSettings:
    assert_actor_matches(claims, payload.victim_id)
    return await family_service.update_settings(db, payload)


@router.get("/family/safety-feed", response_model=SafetyFeedResponse)
async def safety_feed(
    claims: TokenClaims,
    db: DbSession,
    family_member_id: Annotated[str, Query(max_length=32)],
) -> SafetyFeedResponse:
    assert_actor_matches(claims, family_member_id)
    return await family_service.get_safety_feed(db, family_member_id)


@router.get("/family/privacy-audit", response_model=PrivacyAuditResponse)
async def privacy_audit(
    claims: TokenClaims,
    db: DbSession,
    victim_id: Annotated[str, Query(max_length=32)],
    limit: Annotated[int, Query(ge=1, le=200)] = 50,
) -> PrivacyAuditResponse:
    """Victim-only audit log showing which guardian viewed or decided on alerts (never balance)."""
    assert_actor_matches(claims, victim_id)
    return await audit_service.list_victim_audit_logs(db, victim_id, limit=limit)


@router.get("/guardian/protected-members", response_model=ProtectedMembersResponse)
async def protected_members(
    claims: TokenClaims,
    db: DbSession,
    guardian_id: Annotated[str, Query(max_length=32)],
) -> ProtectedMembersResponse:
    """People this guardian protects, with pending-alert counts (no balance)."""
    assert_actor_matches(claims, guardian_id)
    return await family_service.get_protected_members(db, guardian_id)


@router.post(
    "/guardian/protected-members",
    response_model=ProtectedMember,
    status_code=status.HTTP_201_CREATED,
)
async def add_protected_member(
    payload: AddProtectedMemberRequest, claims: TokenClaims, db: DbSession
) -> ProtectedMember:
    """Guardian creates or links a protected family member (victim)."""
    assert_actor_matches(claims, payload.guardian_id)
    return await family_service.add_protected_member(db, payload)


@router.post(
    "/guardian/protected-members/link",
    response_model=ProtectedMember,
    status_code=status.HTTP_201_CREATED,
)
async def link_existing_protected_member(
    payload: LinkExistingProtectedMemberRequest, claims: TokenClaims, db: DbSession
) -> ProtectedMember:
    """Guardian links an existing victim account by phone (requires victim confirmation)."""
    assert_actor_matches(claims, payload.guardian_id)
    return await family_service.link_existing_protected_member(db, payload)


@router.get("/guardian/alerts", response_model=GuardianAlertsResponse)
async def guardian_alerts(
    claims: TokenClaims,
    db: DbSession,
    guardian_id: Annotated[str, Query(max_length=32)],
) -> GuardianAlertsResponse:
    """Privacy-First alerts: no balance, no normal completed transactions."""
    assert_actor_matches(claims, guardian_id)
    return await family_service.get_alerts(db, guardian_id)


@router.post("/guardian/transactions/{tx_id}/decision", response_model=GuardianDecisionResponse)
async def guardian_decision(
    tx_id: str, payload: GuardianDecisionRequest, claims: TokenClaims, db: DbSession
) -> GuardianDecisionResponse:
    """1-tap decision: flag_scam (Đỏ), approve_safe (Xanh), hold_verify (Vàng)."""
    assert_actor_matches(claims, payload.guardian_id)
    return await family_service.decide(db, tx_id, payload)
