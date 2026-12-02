"""DTOs for Scam Check, Fraud Ops Workspace, Threat Blacklist, demo and realtime events."""

from typing import Any, Literal

from pydantic import BaseModel, Field

from app.schemas.ai import (
    DeescalationCopilot,
    ExtractedEntities,
    ForensicAnalysis,
    GuardianDecision,
    PriorityBadge,
    ScamVerdict,
    TacticDetected,
    TransactionStatus,
)
from app.schemas.banking import TransactionDetail
from app.schemas.common import (
    BlacklistStatus,
    EntityType,
    OpsAction,
    OpsDecision,
    UserRole,
    VNDateTime,
)


class ScamCheckResponse(BaseModel):
    report_id: str
    verdict: ScamVerdict
    risk_score: int
    scam_category: str
    summary: str
    tactics_detected: list[TacticDetected] = Field(default_factory=list)
    extracted_entities: ExtractedEntities = Field(default_factory=ExtractedEntities)
    forensic_analysis: ForensicAnalysis | None = None
    advice_for_family: str
    blacklisted_entities_count: int = 0
    shared_to_family: bool
    used_fallback: bool = False
    created_at: VNDateTime


class OpsStats(BaseModel):
    critical_queue_count: int
    auto_resolved_count: int
    false_positive_reduction_pct: float


class Incident(BaseModel):
    tx_id: str
    priority_badge: PriorityBadge
    victim_name: str
    victim_age_group: str
    amount: int
    recipient_name: str
    recipient_account: str
    ai_risk_score: int
    guardian_decision: GuardianDecision
    ops_decision: OpsDecision
    status: TransactionStatus
    created_at: VNDateTime


class IncidentQueueResponse(BaseModel):
    stats: OpsStats
    total_count: int = 0
    incidents: list[Incident]


class NetworkThreatIntel(BaseModel):
    matched_reports_count: int
    matched_entities: list[str]
    cross_family_alert: bool
    blacklist_status: BlacklistStatus


class IncidentBrief(BaseModel):
    tx_id: str
    priority_badge: PriorityBadge
    case_summary: str
    recommended_action: str
    confidence_score: float
    network_threat_intel: NetworkThreatIntel
    deescalation_copilot: DeescalationCopilot
    used_fallback: bool = False


class OpsActionRequest(BaseModel):
    ops_id: str = Field(..., min_length=1, max_length=32)
    action: OpsAction
    add_to_blacklist: bool = False
    notes: str | None = Field(default=None, max_length=1000)


class BlacklistEntry(BaseModel):
    id: str
    entity_type: EntityType
    entity_value: str
    report_count: int
    distinct_family_count: int = 0
    consensus_threshold: int = 3
    scam_pattern: str
    status: BlacklistStatus
    created_at: VNDateTime
    updated_at: VNDateTime


class BlacklistListResponse(BaseModel):
    entries: list[BlacklistEntry]


class BlacklistCreateRequest(BaseModel):
    entity_type: EntityType
    entity_value: str = Field(..., min_length=3, max_length=500)
    scam_pattern: str = Field(default="MANUAL_REPORT", max_length=100)
    status: BlacklistStatus = BlacklistStatus.CONFIRMED_BLACKLISTED


class BlacklistAppealCreateRequest(BaseModel):
    entity_type: EntityType
    entity_value: str = Field(..., min_length=3, max_length=500)
    merchant_name: str = Field(..., min_length=2, max_length=200)
    tax_code: str | None = Field(default=None, max_length=32)
    contact_phone: str = Field(..., min_length=8, max_length=20)
    reason: str = Field(..., min_length=5, max_length=1000)
    evidence_note: str = Field(default="", max_length=1000)


class BlacklistAppealReviewRequest(BaseModel):
    decision: Literal["approve", "reject"]
    review_notes: str = Field(default="", max_length=1000)


class BlacklistAppealOut(BaseModel):
    appeal_id: str
    blacklist_id: str | None = None
    entity_type: EntityType
    entity_value: str
    merchant_name: str
    tax_code: str | None = None
    contact_phone: str
    reason: str
    evidence_note: str
    tax_verification: dict[str, Any] = Field(default_factory=dict)
    status: str
    reviewed_by: str | None = None
    review_notes: str | None = None
    reviewed_at: VNDateTime | None = None
    created_at: VNDateTime


class BlacklistAppealListResponse(BaseModel):
    appeals: list[BlacklistAppealOut]


class FraudGraphNode(BaseModel):
    id: str
    node_type: Literal["sender", "recipient", "device", "ip"]
    label: str
    risk_level: str = "LOW"
    blacklisted: bool = False
    degree: int = 0


class FraudGraphEdge(BaseModel):
    source: str
    target: str
    edge_type: Literal["TRANSFERRED_TO", "USED_DEVICE", "USED_IP"]
    tx_count: int = 1
    total_amount: int = 0


class FraudGraphRing(BaseModel):
    ring_id: str
    pattern: Literal["FAN_IN_MULE", "FAN_OUT_BURST", "SHARED_DEVICE", "SHARED_IP"]
    hub_node_id: str
    hub_label: str
    member_count: int
    total_amount: int
    risk_score: int
    summary: str


class FraudGraphSummary(BaseModel):
    total_nodes: int
    total_edges: int
    suspect_rings_count: int
    fan_in_accounts_count: int
    shared_infra_clusters_count: int


class FraudGraphResponse(BaseModel):
    window_hours: int
    nodes: list[FraudGraphNode]
    edges: list[FraudGraphEdge]
    suspect_rings: list[FraudGraphRing]
    summary: FraudGraphSummary


class OpsActionResponse(BaseModel):
    transaction: TransactionDetail
    blacklist_entry: BlacklistEntry | None = None
    incident_report: dict[str, Any]


class OpsScamReportItem(BaseModel):
    report_id: str
    submitted_by: str
    submitted_by_name: str
    verdict: ScamVerdict
    risk_score: int
    scam_category: str
    summary: str
    advice_for_family: str
    tactics_detected: list[TacticDetected] = Field(default_factory=list)
    extracted_entities: ExtractedEntities = Field(default_factory=ExtractedEntities)
    shared_to_family: bool
    created_at: VNDateTime


class OpsScamReportListResponse(BaseModel):
    items: list[OpsScamReportItem]


class DemoScenarioResponse(BaseModel):
    scenario_id: int
    title: str
    next_step: str
    transaction: TransactionDetail | None = None
    scam_report: ScamCheckResponse | None = None


class DemoResetResponse(BaseModel):
    reset: bool
    users: int
    transactions: int


class RealtimeEvent(BaseModel):
    event: str
    timestamp: VNDateTime
    target_roles: list[UserRole]
    payload: dict[str, Any]
