"""Tests for multi-family consensus + appeals, Web Push FCM, privacy audit, and fraud graph."""

from collections.abc import Callable
from unittest.mock import AsyncMock

import httpx
import pytest
from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.core.auth import issue_token
from app.core.config import get_settings
from app.models import PushSubscription, ThreatBlacklist, Transaction, User
from app.schemas.ai import TaxLookupResult
from app.services import appeal_service, push_service

API = "/api/v1"
VICTIM_1 = "usr_minh_01"
GUARDIAN_1 = "usr_nam_02"
VICTIM_2 = "usr_hanh_04"
VICTIM_3 = "usr_bay_06"
VICTIM_4 = "usr_sau_08"
OPS = "usr_linh_03"


def _hdr(user_id: str, role: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {issue_token(user_id, role)[0]}"}


# ---------------------------------------------------------------------------
# 1. Multi-family Consensus Blacklist & Merchant Appeals
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_blacklist_requires_multi_family_consensus_then_promotes(
    api: AsyncClient,
) -> None:
    target_acc = "998877665544"
    scam_text = f"Công an yêu cầu chuyển khoản gấp vào STK {target_acc} để xác minh hồ sơ"

    # Family 1 victim + Family 1 guardian -> counts as 1 distinct family -> stays suspected
    r1 = await api.post(
        f"{API}/scam-check/analyze",
        headers=_hdr(VICTIM_1, "victim"),
        data={"submitted_by": VICTIM_1, "raw_text": scam_text},
    )
    assert r1.status_code == 200

    r2 = await api.post(
        f"{API}/scam-check/analyze",
        headers=_hdr(GUARDIAN_1, "guardian"),
        data={"submitted_by": GUARDIAN_1, "raw_text": scam_text},
    )
    assert r2.status_code == 200

    bl = await api.get(
        f"{API}/ops/blacklist",
        headers=_hdr(OPS, "fraud_ops"),
        params={"q": target_acc},
    )
    assert bl.status_code == 200
    entry = bl.json()["entries"][0]
    assert entry["report_count"] == 2
    assert entry["distinct_family_count"] == 1
    assert entry["consensus_threshold"] == 3
    assert entry["status"] == "suspected"

    # Family 2 -> still suspected (2 < 3)
    r3 = await api.post(
        f"{API}/scam-check/analyze",
        headers=_hdr(VICTIM_2, "victim"),
        data={"submitted_by": VICTIM_2, "raw_text": scam_text},
    )
    assert r3.status_code == 200
    bl2 = await api.get(
        f"{API}/ops/blacklist",
        headers=_hdr(OPS, "fraud_ops"),
        params={"q": target_acc},
    )
    assert bl2.json()["entries"][0]["distinct_family_count"] == 2
    assert bl2.json()["entries"][0]["status"] == "suspected"

    # Family 3 -> reaches consensus >= 3 -> auto-promoted to confirmed_blacklisted
    r4 = await api.post(
        f"{API}/scam-check/analyze",
        headers=_hdr(VICTIM_3, "victim"),
        data={"submitted_by": VICTIM_3, "raw_text": scam_text},
    )
    assert r4.status_code == 200
    bl3 = await api.get(
        f"{API}/ops/blacklist",
        headers=_hdr(OPS, "fraud_ops"),
        params={"q": target_acc},
    )
    promoted = bl3.json()["entries"][0]
    assert promoted["distinct_family_count"] == 3
    assert promoted["status"] == "confirmed_blacklisted"


@pytest.mark.asyncio
async def test_ops_manual_blacklist_and_merchant_appeal_approve_reject(
    api: AsyncClient,
    events: Callable[[], list[str]],
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    # Unlisted entity appeal -> 404
    missing = await api.post(
        f"{API}/appeals",
        json={
            "entity_type": "bank_account",
            "entity_value": "777000111222",
            "merchant_name": "Shop Hoa Tuoi",
            "contact_phone": "0901112233",
            "reason": "Shop bán hàng hợp lệ bị báo nhầm",
        },
    )
    assert missing.status_code == 404
    assert missing.json()["error_code"] == "BLACKLIST_ENTRY_NOT_FOUND"

    # Ops confirms a merchant account directly (bypasses multi-family threshold)
    shop_acc = "555666777888"
    added = await api.post(
        f"{API}/ops/blacklist",
        headers=_hdr(OPS, "fraud_ops"),
        json={
            "entity_type": "bank_account",
            "entity_value": shop_acc,
            "scam_pattern": "MERCHANT_MISTAKEN_REPORT",
            "status": "confirmed_blacklisted",
        },
    )
    assert added.status_code == 201
    assert added.json()["status"] == "confirmed_blacklisted"

    monkeypatch.setattr(
        appeal_service,
        "lookup_vietqr_tax_code",
        AsyncMock(
            return_value=TaxLookupResult(
                found=True,
                tax_code="0312345678",
                legal_name="HO KINH DOANH SHOP HOA TUOI",
                status="NNT đang hoạt động",
                address="TP.HCM",
            )
        ),
    )

    # Submit appeal 1 and approve -> removes blacklist entry
    apl = await api.post(
        f"{API}/appeals",
        json={
            "entity_type": "bank_account",
            "entity_value": shop_acc,
            "merchant_name": "Shop Hoa Tuoi",
            "tax_code": "0312345678",
            "contact_phone": "0901112233",
            "reason": "Khách chuyển nhầm rồi bấm báo cáo nhầm",
            "evidence_note": "Có giấy ĐKKD & hóa đơn giao hàng",
        },
    )
    assert apl.status_code == 201
    apl_body = apl.json()
    assert apl_body["status"] == "pending"
    assert apl_body["tax_verification"]["found"] is True
    assert "OPS_APPEAL_SUBMITTED" in events()

    fetched = await api.get(f"{API}/appeals/{apl_body['appeal_id']}")
    assert fetched.status_code == 200
    assert fetched.json()["merchant_name"] == "Shop Hoa Tuoi"

    ops_list = await api.get(
        f"{API}/ops/appeals",
        headers=_hdr(OPS, "fraud_ops"),
        params={"status": "pending"},
    )
    assert ops_list.status_code == 200
    assert any(a["appeal_id"] == apl_body["appeal_id"] for a in ops_list.json()["appeals"])

    approved = await api.post(
        f"{API}/ops/appeals/{apl_body['appeal_id']}/review",
        headers=_hdr(OPS, "fraud_ops"),
        json={"decision": "approve", "review_notes": "MST hợp lệ, gỡ blacklist"},
    )
    assert approved.status_code == 200
    assert approved.json()["status"] == "approved"
    assert approved.json()["reviewed_by"] == OPS

    # Second review -> 409 APPEAL_ALREADY_REVIEWED
    again = await api.post(
        f"{API}/ops/appeals/{apl_body['appeal_id']}/review",
        headers=_hdr(OPS, "fraud_ops"),
        json={"decision": "reject"},
    )
    assert again.status_code == 409
    assert again.json()["error_code"] == "APPEAL_ALREADY_REVIEWED"

    # Entry removed from Threat Blacklist
    after_bl = await api.get(
        f"{API}/ops/blacklist",
        headers=_hdr(OPS, "fraud_ops"),
        params={"q": shop_acc},
    )
    assert after_bl.json()["entries"] == []

    # Reject branch keeps blacklist entry intact
    bad_acc = "444333222111"
    await api.post(
        f"{API}/ops/blacklist",
        headers=_hdr(OPS, "fraud_ops"),
        json={
            "entity_type": "bank_account",
            "entity_value": bad_acc,
            "scam_pattern": "CONFIRMED_SCAM",
            "status": "confirmed_blacklisted",
        },
    )
    apl2 = await api.post(
        f"{API}/appeals",
        json={
            "entity_type": "bank_account",
            "entity_value": bad_acc,
            "merchant_name": "Shop Ao Gia",
            "contact_phone": "0909998877",
            "reason": "Xin mo khoa tai khoan",
        },
    )
    assert apl2.status_code == 201
    rej = await api.post(
        f"{API}/ops/appeals/{apl2.json()['appeal_id']}/review",
        headers=_hdr(OPS, "fraud_ops"),
        json={"decision": "reject", "review_notes": "Không có chứng từ hợp lệ"},
    )
    assert rej.status_code == 200
    assert rej.json()["status"] == "rejected"
    still_bl = await api.get(
        f"{API}/ops/blacklist",
        headers=_hdr(OPS, "fraud_ops"),
        params={"q": bad_acc},
    )
    assert len(still_bl.json()["entries"]) == 1


# ---------------------------------------------------------------------------
# 2. Web Push (FCM HTTP v1) Out-of-band Alerting
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_web_push_subscribe_dispatch_and_unregistered_cleanup(
    api: AsyncClient,
    session_factory: async_sessionmaker[AsyncSession],
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    token_str = "fcm_web_token_guardian_nam_001"
    sub_res = await api.post(
        f"{API}/notifications/push/subscribe",
        headers=_hdr(GUARDIAN_1, "guardian"),
        json={"fcm_token": token_str, "platform": "web", "device_label": "Chrome Desktop"},
    )
    assert sub_res.status_code == 201
    assert sub_res.json()["active"] is True

    list_res = await api.get(
        f"{API}/notifications/push/subscriptions",
        headers=_hdr(GUARDIAN_1, "guardian"),
    )
    assert list_res.status_code == 200
    assert len(list_res.json()["subscriptions"]) == 1

    # Simulated local dispatch triggered by TX_COOLING_OFF_TRIGGERED transfer
    tx_res = await api.post(
        f"{API}/transactions/transfer",
        headers=_hdr(VICTIM_1, "victim"),
        json={
            "sender_id": VICTIM_1,
            "recipient_name": "NGUYEN VAN LẠ",
            "recipient_account": "666777888999",
            "recipient_bank": "VietinBank",
            "amount": 25_000_000,
            "transfer_note": "Nop tien tam giu xac minh ho so cong an",
            "in_active_call": True,
            "is_copy_pasted_account": True,
        },
    )
    assert tx_res.status_code == 201
    tx_data = tx_res.json()
    assert tx_data["status"] == "cooling_off"

    async with session_factory() as db:
        sub_row = await db.scalar(
            select(PushSubscription).where(PushSubscription.fcm_token == token_str)
        )
        assert sub_row is not None
        assert sub_row.last_sent_at is not None

        tx_row = await db.get(Transaction, tx_data["tx_id"])
        assert tx_row is not None
        fcm_payload = push_service.build_fcm_message(
            fcm_token=token_str,
            tx=tx_row,
            risk_level="CRITICAL",
        )
        assert "balance" not in fcm_payload["message"]["data"]
        assert "balance" not in fcm_payload["message"]["notification"]["body"].lower()

        # Test HTTP v1 branch: 200 -> sent, 404 UNREGISTERED -> failed & marks inactive
        monkeypatch.setattr(get_settings(), "FCM_PROJECT_ID", "waterpeach-demo-proj")
        monkeypatch.setattr(get_settings(), "FCM_ACCESS_TOKEN", "ya29.fake-access-token")

        from app.models import FamilyLink

        links = (
            await db.scalars(select(FamilyLink).where(FamilyLink.victim_id == VICTIM_1))
        ).all()

        def mock_ok(request: httpx.Request) -> httpx.Response:
            return httpx.Response(200, json={"name": "projects/waterpeach-demo-proj/messages/1"})

        async with httpx.AsyncClient(transport=httpx.MockTransport(mock_ok)) as mock_http_ok:
            ok_results = await push_service.send_cooling_off_push(
                db, tx_row, list(links), http_client=mock_http_ok
            )
            assert ok_results[0]["status"] == "sent"
            assert ok_results[0]["http_status"] == 200

        def mock_handler(request: httpx.Request) -> httpx.Response:
            return httpx.Response(
                404,
                json={"error": {"status": "NOT_FOUND", "message": "UNREGISTERED token"}},
            )

        async with httpx.AsyncClient(transport=httpx.MockTransport(mock_handler)) as mock_http:
            results = await push_service.send_cooling_off_push(
                db, tx_row, list(links), http_client=mock_http
            )
            assert results[0]["status"] == "failed"
            assert results[0]["http_status"] == 404

        await db.refresh(sub_row)
        assert sub_row.active is False

    # Unsubscribe removes token
    del_res = await api.delete(
        f"{API}/notifications/push/subscribe",
        headers=_hdr(GUARDIAN_1, "guardian"),
        params={"fcm_token": token_str},
    )
    assert del_res.status_code == 200
    assert del_res.json()["removed"] is True


# ---------------------------------------------------------------------------
# 3. Privacy-First Alert Access Audit Trail
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_privacy_audit_trail_records_guardian_views_and_decisions(
    api: AsyncClient,
) -> None:
    tx_res = await api.post(
        f"{API}/transactions/transfer",
        headers=_hdr(VICTIM_1, "victim"),
        json={
            "sender_id": VICTIM_1,
            "recipient_name": "CONG TY GIA MAO",
            "recipient_account": "333444555666",
            "recipient_bank": "MBBank",
            "amount": 18_000_000,
            "transfer_note": "Dong phi ho so cong an",
            "in_active_call": True,
        },
    )
    assert tx_res.status_code == 201
    tx_id = tx_res.json()["tx_id"]

    # Guardian views alerts feed, then views tx detail twice (second view deduped within 60s)
    alerts = await api.get(
        f"{API}/guardian/alerts",
        headers=_hdr(GUARDIAN_1, "guardian"),
        params={"guardian_id": GUARDIAN_1},
    )
    assert alerts.status_code == 200

    d1 = await api.get(f"{API}/transactions/{tx_id}", headers=_hdr(GUARDIAN_1, "guardian"))
    d2 = await api.get(f"{API}/transactions/{tx_id}", headers=_hdr(GUARDIAN_1, "guardian"))
    assert d1.status_code == 200
    assert d2.status_code == 200

    # Guardian chooses hold_verify
    dec = await api.post(
        f"{API}/guardian/transactions/{tx_id}/decision",
        headers=_hdr(GUARDIAN_1, "guardian"),
        json={"guardian_id": GUARDIAN_1, "decision": "hold_verify", "note": "Gọi hỏi bác đã"},
    )
    assert dec.status_code == 200

    # Victim inspects Privacy Audit Trail
    audit = await api.get(
        f"{API}/family/privacy-audit",
        headers=_hdr(VICTIM_1, "victim"),
        params={"victim_id": VICTIM_1},
    )
    assert audit.status_code == 200
    entries_for_tx = [e for e in audit.json()["entries"] if e["tx_id"] == tx_id]
    actions = [e["action"] for e in entries_for_tx]
    assert "viewed_alerts_feed" in actions
    assert actions.count("viewed_tx_detail") == 1
    assert "decided_hold_verify" in actions
    assert all("no_balance" in e["fields_exposed"] for e in entries_for_tx)
    assert all(e["guardian_name"] == "Anh Nam" for e in entries_for_tx)

    # Guardian / other victim cannot read Victim 1's audit trail
    forbidden_guardian = await api.get(
        f"{API}/family/privacy-audit",
        headers=_hdr(GUARDIAN_1, "guardian"),
        params={"victim_id": VICTIM_1},
    )
    assert forbidden_guardian.status_code == 403

    forbidden_other = await api.get(
        f"{API}/family/privacy-audit",
        headers=_hdr(VICTIM_2, "victim"),
        params={"victim_id": VICTIM_1},
    )
    assert forbidden_other.status_code == 403


# ---------------------------------------------------------------------------
# 4. Mule-Ring Fraud Graph Analytics
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_fraud_graph_detects_fan_in_shared_infra_and_blacklist_hop(
    api: AsyncClient,
    session_factory: async_sessionmaker[AsyncSession],
) -> None:
    mule_account = "889900112233"
    shared_device = "dev_mule_ring_emulator_09"
    shared_ip = "203.0.113.77"

    # Victim 1 & Victim 2 send small benign amounts to an unreported mule account
    for idx, victim_id in enumerate((VICTIM_1, VICTIM_2), start=1):
        res = await api.post(
            f"{API}/transactions/transfer",
            headers={**_hdr(victim_id, "victim"), "X-Forwarded-For": shared_ip},
            json={
                "sender_id": victim_id,
                "recipient_name": f"NGUYEN THI MULE {idx}",
                "recipient_account": mule_account,
                "recipient_bank": "VPBank",
                "amount": 400_000,
                "transfer_note": "Dat coc don hang online",
                "device_id": shared_device,
            },
        )
        assert res.status_code == 201

    # Victim 3 transfers to the SAME unreported account + shared device/IP ->
    # triggers GRAPH_FAN_IN_MULE_SUSPECTED + GRAPH_SHARED_INFRA_RING -> cooling_off!
    res3 = await api.post(
        f"{API}/transactions/transfer",
        headers={**_hdr(VICTIM_3, "victim"), "X-Forwarded-For": shared_ip},
        json={
            "sender_id": VICTIM_3,
            "recipient_name": "NGUYEN THI MULE 3",
            "recipient_account": mule_account,
            "recipient_bank": "VPBank",
            "amount": 500_000,
            "transfer_note": "Dat coc don hang online",
            "device_id": shared_device,
        },
    )
    assert res3.status_code == 201
    body3 = res3.json()
    signals3 = body3["ai_analysis"]["detected_signals"]
    assert "GRAPH_FAN_IN_MULE_SUSPECTED" in signals3
    assert "GRAPH_SHARED_INFRA_RING" in signals3
    assert body3["status"] == "cooling_off"

    # Also verify GRAPH_BLACKLIST_HOP_LINK when another account on the same shared IP is blacklisted
    async with session_factory() as db:
        db.add(
            ThreatBlacklist(
                id="bl_hop_test_01",
                entity_type="bank_account",
                entity_value=mule_account,
                report_count=3,
                distinct_family_count=3,
                reporting_families_json=["f1", "f2", "f3"],
                scam_pattern="MULE_RING",
                status="confirmed_blacklisted",
            )
        )
        # Ensure Victim 4 exists & has balance
        v4 = await db.get(User, VICTIM_4)
        assert v4 is not None
        await db.commit()

    res4 = await api.post(
        f"{API}/transactions/transfer",
        headers={**_hdr(VICTIM_4, "victim"), "X-Forwarded-For": shared_ip},
        json={
            "sender_id": VICTIM_4,
            "recipient_name": "TAI KHOAN TRUNG GIAN MOI",
            "recipient_account": "112200998877",
            "recipient_bank": "TPBank",
            "amount": 600_000,
            "transfer_note": "Thanh toan don hang",
            "device_id": shared_device,
        },
    )
    assert res4.status_code == 201
    assert "GRAPH_BLACKLIST_HOP_LINK" in res4.json()["ai_analysis"]["detected_signals"]

    # Ops Fraud Graph endpoint returns nodes, edges, and detected rings
    graph_res = await api.get(
        f"{API}/ops/fraud-graph",
        headers=_hdr(OPS, "fraud_ops"),
        params={"window_hours": 168},
    )
    assert graph_res.status_code == 200
    graph = graph_res.json()
    assert graph["summary"]["total_nodes"] > 0
    assert graph["summary"]["total_edges"] > 0
    assert graph["summary"]["suspect_rings_count"] >= 3
    patterns = {r["pattern"] for r in graph["suspect_rings"]}
    assert {"FAN_IN_MULE", "SHARED_DEVICE", "SHARED_IP"} <= patterns

    # Ego-network subgraph drilldown centered on mule account
    ego_res = await api.get(
        f"{API}/ops/fraud-graph",
        headers=_hdr(OPS, "fraud_ops"),
        params={
            "window_hours": 168,
            "focus_node_id": f"recipient:{mule_account}",
            "max_nodes": 20,
        },
    )
    assert ego_res.status_code == 200
    ego = ego_res.json()
    ego_ids = {n["id"] for n in ego["nodes"]}
    assert f"recipient:{mule_account}" in ego_ids
    assert len(ego["nodes"]) <= 20
    assert all(
        e["source"] == f"recipient:{mule_account}" or e["target"] == f"recipient:{mule_account}"
        for e in ego["edges"]
    )
    # Summary still reflects full window counts
    assert ego["summary"]["suspect_rings_count"] == graph["summary"]["suspect_rings_count"]
