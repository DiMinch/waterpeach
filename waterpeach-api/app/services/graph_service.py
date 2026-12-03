"""Mule-Ring Fraud Graph Analytics connecting transactions + threat_blacklist."""

from collections import defaultdict
from dataclasses import dataclass
from datetime import timedelta

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import ThreatBlacklist, Transaction, utcnow
from app.schemas.common import BlacklistStatus, EntityType
from app.schemas.ops import (
    FraudGraphEdge,
    FraudGraphNode,
    FraudGraphResponse,
    FraudGraphRing,
    FraudGraphSummary,
)
from app.services import blacklist_service

_IGNORED_IPS = frozenset({"", "127.0.0.1", "::1", "testclient"})


@dataclass
class GraphRiskSignal:
    bonus_score: int
    signals: list[str]
    distinct_senders_to_recipient: int = 0
    distinct_recipients_from_sender: int = 0


def normalize_client_ip(raw_ip: str | None) -> str | None:
    if not raw_ip:
        return None
    cleaned = raw_ip.strip()
    if not cleaned or cleaned in _IGNORED_IPS:
        return None
    return cleaned


async def evaluate_graph_risk(
    db: AsyncSession,
    *,
    sender_id: str,
    recipient_account: str,
    device_id: str | None = None,
    client_ip: str | None = None,
    window_hours: int = 24,
) -> GraphRiskSignal:
    """Detect fan-in mule accounts, fan-out bursts, and shared device/IP rings."""
    cutoff = utcnow() - timedelta(hours=window_hours)
    recent_txs = (
        await db.scalars(
            select(Transaction)
            .where(Transaction.created_at >= cutoff)
            .order_by(Transaction.created_at.desc())
            .limit(1000)
        )
    ).unique().all()

    norm_recipient = blacklist_service.normalize_entity(EntityType.BANK_ACCOUNT, recipient_account)
    clean_device = device_id.strip() if device_id and device_id.strip() else None
    clean_ip = normalize_client_ip(client_ip)

    bonus = 0
    signals: list[str] = []

    # 1. Fan-in Mule Detection: >= 3 distinct senders transferring to the same recipient in window
    senders_to_recipient = {
        tx.sender_id
        for tx in recent_txs
        if blacklist_service.normalize_entity(EntityType.BANK_ACCOUNT, tx.recipient_account)
        == norm_recipient
    }
    senders_to_recipient.add(sender_id)
    if len(senders_to_recipient) >= 3:
        bonus += 35
        signals.append("GRAPH_FAN_IN_MULE_SUSPECTED")

    # 2. Fan-out Burst Detection: sender dispersing to >= 4 distinct recipients in window
    recipients_from_sender = {
        blacklist_service.normalize_entity(EntityType.BANK_ACCOUNT, tx.recipient_account)
        for tx in recent_txs
        if tx.sender_id == sender_id
    }
    recipients_from_sender.add(norm_recipient)
    if len(recipients_from_sender) >= 4:
        bonus += 20
        signals.append("GRAPH_FAN_OUT_BURST")

    # 3. Shared Device / IP Ring + 1-hop Blacklist link
    infra_senders: set[str] = set()
    infra_blocked = False
    infra_accounts: set[str] = set()
    for tx in recent_txs:
        matched_device = clean_device is not None and tx.device_id == clean_device
        matched_ip = clean_ip is not None and normalize_client_ip(tx.client_ip) == clean_ip
        if matched_device or matched_ip:
            infra_senders.add(tx.sender_id)
            infra_accounts.add(
                blacklist_service.normalize_entity(EntityType.BANK_ACCOUNT, tx.recipient_account)
            )
            if tx.status == "blocked":
                infra_blocked = True

    if (clean_device or clean_ip) and (
        len(infra_senders | {sender_id}) >= 2 or infra_blocked
    ):
        bonus += 25
        signals.append("GRAPH_SHARED_INFRA_RING")

    if infra_accounts:
        bl_accounts = {
            row.entity_value
            for row in (
                await db.scalars(
                    select(ThreatBlacklist).where(
                        ThreatBlacklist.entity_type == EntityType.BANK_ACCOUNT.value,
                        ThreatBlacklist.status != BlacklistStatus.NONE.value,
                    )
                )
            ).all()
        }
        if infra_accounts & bl_accounts:
            bonus += 30
            signals.append("GRAPH_BLACKLIST_HOP_LINK")

    return GraphRiskSignal(
        bonus_score=bonus,
        signals=signals,
        distinct_senders_to_recipient=len(senders_to_recipient),
        distinct_recipients_from_sender=len(recipients_from_sender),
    )


async def build_fraud_graph(
    db: AsyncSession,
    *,
    window_hours: int = 168,
    focus_node_id: str | None = None,
    max_nodes: int = 80,
) -> FraudGraphResponse:
    """Build transaction + blacklist network graph with ego-network and max_nodes pruning."""
    cutoff = utcnow() - timedelta(hours=window_hours)
    txs = (
        await db.scalars(
            select(Transaction)
            .where(Transaction.created_at >= cutoff)
            .order_by(Transaction.created_at.desc())
            .limit(300)
        )
    ).unique().all()

    bl_rows = (
        await db.scalars(
            select(ThreatBlacklist).where(
                ThreatBlacklist.entity_type == EntityType.BANK_ACCOUNT.value
            )
        )
    ).all()
    bl_status_by_acc = {row.entity_value: row.status for row in bl_rows}

    nodes: dict[str, FraudGraphNode] = {}
    edges: dict[tuple[str, str, str], FraudGraphEdge] = {}

    fan_in_senders: dict[str, set[str]] = defaultdict(set)
    fan_in_amounts: dict[str, int] = defaultdict(int)
    fan_out_recipients: dict[str, set[str]] = defaultdict(set)
    fan_out_amounts: dict[str, int] = defaultdict(int)
    device_senders: dict[str, set[str]] = defaultdict(set)
    device_amounts: dict[str, int] = defaultdict(int)
    ip_senders: dict[str, set[str]] = defaultdict(set)
    ip_amounts: dict[str, int] = defaultdict(int)

    for tx in txs:
        sender_node_id = f"sender:{tx.sender_id}"
        if sender_node_id not in nodes:
            nodes[sender_node_id] = FraudGraphNode(
                id=sender_node_id,
                node_type="sender",
                label=tx.sender.name,
                risk_level="LOW",
                degree=0,
            )

        norm_acc = blacklist_service.normalize_entity(EntityType.BANK_ACCOUNT, tx.recipient_account)
        rec_node_id = f"recipient:{norm_acc}"
        bl_status = bl_status_by_acc.get(norm_acc, "none")
        if rec_node_id not in nodes:
            nodes[rec_node_id] = FraudGraphNode(
                id=rec_node_id,
                node_type="recipient",
                label=f"{tx.recipient_name} ({norm_acc})",
                risk_level=(
                    "CRITICAL"
                    if bl_status == "confirmed_blacklisted"
                    else "HIGH"
                    if bl_status == "suspected"
                    else "LOW"
                ),
                blacklisted=bl_status != "none",
                degree=0,
            )

        tx_edge_key = (sender_node_id, rec_node_id, "TRANSFERRED_TO")
        if tx_edge_key not in edges:
            edges[tx_edge_key] = FraudGraphEdge(
                source=sender_node_id,
                target=rec_node_id,
                edge_type="TRANSFERRED_TO",
                tx_count=0,
                total_amount=0,
            )
        edges[tx_edge_key].tx_count += 1
        edges[tx_edge_key].total_amount += tx.amount

        fan_in_senders[norm_acc].add(tx.sender_id)
        fan_in_amounts[norm_acc] += tx.amount
        fan_out_recipients[tx.sender_id].add(norm_acc)
        fan_out_amounts[tx.sender_id] += tx.amount

        if tx.device_id and tx.device_id.strip():
            dev_val = tx.device_id.strip()
            dev_node_id = f"device:{dev_val}"
            if dev_node_id not in nodes:
                nodes[dev_node_id] = FraudGraphNode(
                    id=dev_node_id,
                    node_type="device",
                    label=f"Thiết bị {dev_val}",
                    risk_level="LOW",
                    degree=0,
                )
            dev_edge_key = (sender_node_id, dev_node_id, "USED_DEVICE")
            if dev_edge_key not in edges:
                edges[dev_edge_key] = FraudGraphEdge(
                    source=sender_node_id,
                    target=dev_node_id,
                    edge_type="USED_DEVICE",
                    tx_count=0,
                    total_amount=0,
                )
            edges[dev_edge_key].tx_count += 1
            edges[dev_edge_key].total_amount += tx.amount
            device_senders[dev_val].add(tx.sender_id)
            device_amounts[dev_val] += tx.amount

        clean_ip = normalize_client_ip(tx.client_ip)
        if clean_ip:
            ip_node_id = f"ip:{clean_ip}"
            if ip_node_id not in nodes:
                nodes[ip_node_id] = FraudGraphNode(
                    id=ip_node_id,
                    node_type="ip",
                    label=f"IP {clean_ip}",
                    risk_level="LOW",
                    degree=0,
                )
            ip_edge_key = (sender_node_id, ip_node_id, "USED_IP")
            if ip_edge_key not in edges:
                edges[ip_edge_key] = FraudGraphEdge(
                    source=sender_node_id,
                    target=ip_node_id,
                    edge_type="USED_IP",
                    tx_count=0,
                    total_amount=0,
                )
            edges[ip_edge_key].tx_count += 1
            edges[ip_edge_key].total_amount += tx.amount
            ip_senders[clean_ip].add(tx.sender_id)
            ip_amounts[clean_ip] += tx.amount

    for edge in edges.values():
        nodes[edge.source].degree += 1
        nodes[edge.target].degree += 1

    rings: list[FraudGraphRing] = []
    for acc, senders in fan_in_senders.items():
        if len(senders) >= 3:
            rec_id = f"recipient:{acc}"
            nodes[rec_id].risk_level = "CRITICAL"
            rings.append(
                FraudGraphRing(
                    ring_id=f"ring_fanin_{acc}",
                    pattern="FAN_IN_MULE",
                    hub_node_id=rec_id,
                    hub_label=nodes[rec_id].label,
                    member_count=len(senders),
                    total_amount=fan_in_amounts[acc],
                    risk_score=90 if bl_status_by_acc.get(acc) else 80,
                    summary=f"{len(senders)} người gửi khác nhau chuyển dồn về STK {acc}",
                )
            )

    for sender_id, recs in fan_out_recipients.items():
        if len(recs) >= 4:
            s_id = f"sender:{sender_id}"
            nodes[s_id].risk_level = "HIGH"
            rings.append(
                FraudGraphRing(
                    ring_id=f"ring_fanout_{sender_id}",
                    pattern="FAN_OUT_BURST",
                    hub_node_id=s_id,
                    hub_label=nodes[s_id].label,
                    member_count=len(recs),
                    total_amount=fan_out_amounts[sender_id],
                    risk_score=75,
                    summary=f"Tài khoản {nodes[s_id].label} phát tán tới {len(recs)} STK khác nhau",
                )
            )

    for dev, senders in device_senders.items():
        if len(senders) >= 2:
            d_id = f"device:{dev}"
            nodes[d_id].risk_level = "HIGH"
            rings.append(
                FraudGraphRing(
                    ring_id=f"ring_dev_{dev}",
                    pattern="SHARED_DEVICE",
                    hub_node_id=d_id,
                    hub_label=nodes[d_id].label,
                    member_count=len(senders),
                    total_amount=device_amounts[dev],
                    risk_score=82,
                    summary=f"{len(senders)} tài khoản dùng chung thiết bị {dev}",
                )
            )

    for ip, senders in ip_senders.items():
        if len(senders) >= 2:
            ip_id = f"ip:{ip}"
            nodes[ip_id].risk_level = "HIGH"
            rings.append(
                FraudGraphRing(
                    ring_id=f"ring_ip_{ip}",
                    pattern="SHARED_IP",
                    hub_node_id=ip_id,
                    hub_label=nodes[ip_id].label,
                    member_count=len(senders),
                    total_amount=ip_amounts[ip],
                    risk_score=78,
                    summary=f"{len(senders)} tài khoản giao dịch từ cùng IP {ip}",
                )
            )

    rings.sort(key=lambda r: (-r.risk_score, -r.member_count))
    all_edges = list(edges.values())
    all_nodes = list(nodes.values())
    full_summary = FraudGraphSummary(
        total_nodes=len(all_nodes),
        total_edges=len(all_edges),
        suspect_rings_count=len(rings),
        fan_in_accounts_count=sum(1 for r in rings if r.pattern == "FAN_IN_MULE"),
        shared_infra_clusters_count=sum(
            1 for r in rings if r.pattern in ("SHARED_DEVICE", "SHARED_IP")
        ),
    )

    clean_focus = focus_node_id.strip() if focus_node_id and focus_node_id.strip() else None
    if clean_focus and clean_focus in nodes:
        ego_edges = [
            edge for edge in all_edges if edge.source == clean_focus or edge.target == clean_focus
        ]
        ego_node_ids = {clean_focus}
        for edge in ego_edges:
            ego_node_ids.add(edge.source)
            ego_node_ids.add(edge.target)
        ego_nodes = sorted(
            (nodes[nid] for nid in ego_node_ids),
            key=lambda n: (0 if n.id == clean_focus else 1, -int(n.blacklisted), -n.degree),
        )[:max_nodes]
        kept_ids = {n.id for n in ego_nodes}
        kept_edges = [
            edge for edge in ego_edges if edge.source in kept_ids and edge.target in kept_ids
        ]
        return FraudGraphResponse(
            window_hours=window_hours,
            nodes=ego_nodes,
            edges=kept_edges,
            suspect_rings=rings,
            summary=full_summary,
        )

    hub_ids = {ring.hub_node_id for ring in rings}
    risk_rank = {"CRITICAL": 0, "HIGH": 1, "MEDIUM": 2, "LOW": 3}
    prioritized_nodes = sorted(
        all_nodes,
        key=lambda n: (
            0 if n.id in hub_ids else 1,
            0 if n.blacklisted else 1,
            risk_rank.get(n.risk_level, 3),
            -n.degree,
            n.id,
        ),
    )[:max_nodes]
    kept_ids = {n.id for n in prioritized_nodes}
    kept_edges = [
        edge for edge in all_edges if edge.source in kept_ids and edge.target in kept_ids
    ]
    return FraudGraphResponse(
        window_hours=window_hours,
        nodes=prioritized_nodes,
        edges=kept_edges,
        suspect_rings=rings,
        summary=full_summary,
    )
