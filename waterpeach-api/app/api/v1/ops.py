from typing import Annotated

from fastapi import APIRouter, Depends, Query, status

from app.api.deps import DbSession
from app.core.auth import FraudOpsClaims, assert_actor_matches, require_fraud_ops
from app.schemas.common import BlacklistStatus, EntityType, IncidentFilter, IncidentSort
from app.schemas.ops import (
    BlacklistAppealListResponse,
    BlacklistAppealOut,
    BlacklistAppealReviewRequest,
    BlacklistCreateRequest,
    BlacklistEntry,
    BlacklistListResponse,
    FraudGraphResponse,
    IncidentBrief,
    IncidentQueueResponse,
    OpsActionRequest,
    OpsActionResponse,
    OpsScamReportListResponse,
)
from app.services import appeal_service, blacklist_service, graph_service, ops_service

router = APIRouter(
    prefix="/ops",
    tags=["Fraud Ops Workspace"],
    dependencies=[Depends(require_fraud_ops)],
)


@router.get("/incidents", response_model=IncidentQueueResponse)
async def incidents(
    db: DbSession,
    filter_: Annotated[IncidentFilter, Query(alias="filter")] = IncidentFilter.ALL,
    sort: IncidentSort = IncidentSort.PRIORITY,
    q: Annotated[str | None, Query(max_length=100)] = None,
    limit: Annotated[int, Query(ge=1, le=200)] = 50,
    offset: Annotated[int, Query(ge=0)] = 0,
) -> IncidentQueueResponse:
    """AI-triaged queue with optional server-side search, sorting and pagination."""
    return await ops_service.list_incidents(
        db, filter_, sort=sort, q=q, limit=limit, offset=offset
    )


@router.get("/incidents/{tx_id}/brief", response_model=IncidentBrief)
async def incident_brief(tx_id: str, db: DbSession) -> IncidentBrief:
    """AI Case Brief + Network Threat Intelligence + De-escalation Copilot."""
    return await ops_service.get_brief(db, tx_id)


@router.post("/incidents/{tx_id}/action", response_model=OpsActionResponse)
async def incident_action(
    tx_id: str, payload: OpsActionRequest, claims: FraudOpsClaims, db: DbSession
) -> OpsActionResponse:
    """1-Click containment: cancel_and_refund, blacklist_recipient, release, export_report."""
    assert_actor_matches(claims, payload.ops_id)
    return await ops_service.execute_action(db, tx_id, payload)


@router.get("/blacklist", response_model=BlacklistListResponse)
async def list_blacklist(
    db: DbSession,
    entity_type: EntityType | None = None,
    status_: Annotated[BlacklistStatus | None, Query(alias="status")] = None,
    q: Annotated[str | None, Query(max_length=100)] = None,
) -> BlacklistListResponse:
    entries = await blacklist_service.list_entries(
        db, entity_type=entity_type, status=status_, q=q
    )
    return BlacklistListResponse(entries=entries)


@router.post("/blacklist", response_model=BlacklistEntry, status_code=status.HTTP_201_CREATED)
async def add_blacklist(payload: BlacklistCreateRequest, db: DbSession) -> BlacklistEntry:
    return await ops_service.add_blacklist_entry(db, payload)


@router.get("/scam-reports", response_model=OpsScamReportListResponse)
async def list_scam_reports(db: DbSession) -> OpsScamReportListResponse:
    """List multimodal scam reports submitted across the network for Fraud Ops."""
    return await ops_service.list_scam_reports(db)


@router.get("/appeals", response_model=BlacklistAppealListResponse)
async def list_appeals(
    db: DbSession,
    status_: Annotated[str | None, Query(alias="status", max_length=16)] = None,
) -> BlacklistAppealListResponse:
    """List merchant unblock appeals for Fraud Ops review."""
    return BlacklistAppealListResponse(appeals=await appeal_service.list_appeals(db, status=status_))


@router.post("/appeals/{appeal_id}/review", response_model=BlacklistAppealOut)
async def review_appeal(
    appeal_id: str,
    payload: BlacklistAppealReviewRequest,
    claims: FraudOpsClaims,
    db: DbSession,
) -> BlacklistAppealOut:
    """Approve (remove from Threat Blacklist + clear cache) or reject a merchant appeal."""
    return await appeal_service.review_appeal(db, appeal_id, payload, ops_id=str(claims["sub"]))


@router.get("/fraud-graph", response_model=FraudGraphResponse)
async def get_fraud_graph(
    db: DbSession,
    window_hours: Annotated[int, Query(ge=1, le=720)] = 168,
    focus_node_id: Annotated[str | None, Query(max_length=120)] = None,
    max_nodes: Annotated[int, Query(ge=10, le=300)] = 80,
) -> FraudGraphResponse:
    """Return transaction + device/IP + blacklist network graph & detected mule rings."""
    return await graph_service.build_fraud_graph(
        db, window_hours=window_hours, focus_node_id=focus_node_id, max_nodes=max_nodes
    )
