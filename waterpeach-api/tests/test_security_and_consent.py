"""Tests for idempotency, rate-limiting/anti-DDoS, two-way family consent & queue date sort."""

from datetime import datetime

import pytest
from httpx import AsyncClient

from app.core.auth import issue_token
from app.core.config import DEV_B2B_API_KEY, get_settings
from app.core.rate_limit import reset_rate_limits

API = "/api/v1"
VICTIM = "usr_minh_01"
VICTIM_2 = "usr_hanh_04"
GUARDIAN = "usr_nam_02"
GUARDIAN_2 = "usr_tuan_05"
OPS = "usr_linh_03"


def _hdr(user_id: str, role: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {issue_token(user_id, role)[0]}"}


def _transfer_payload(**overrides: object) -> dict[str, object]:
    body: dict[str, object] = {
        "sender_id": VICTIM,
        "recipient_name": "NGUYEN THI LAN",
        "recipient_account": "1903456789012",
        "recipient_bank": "Techcombank",
        "amount": 250_000,
        "transfer_note": "Tien cho",
    }
    body.update(overrides)
    return body


# ----------------------------------------------------------------------------- idempotency


async def test_transfer_idempotency_replays_once_and_rejects_mismatch(
    api: AsyncClient,
) -> None:
    key = "idem-transfer-001"
    v_hdr = _hdr(VICTIM, "victim")
    first = await api.post(
        f"{API}/transactions/transfer",
        json=_transfer_payload(),
        headers={**v_hdr, "Idempotency-Key": key},
    )
    assert first.status_code == 201
    assert first.headers["X-Idempotency-Replayed"] == "false"
    tx_id = first.json()["tx_id"]

    replay = await api.post(
        f"{API}/transactions/transfer",
        json=_transfer_payload(),
        headers={**v_hdr, "Idempotency-Key": key},
    )
    assert replay.status_code == 201
    assert replay.headers["X-Idempotency-Replayed"] == "true"
    assert replay.json()["tx_id"] == tx_id

    # Balance is deducted only once despite two identical requests.
    profile = (await api.get(f"{API}/users/{VICTIM}/profile", headers=v_hdr)).json()
    assert profile["balance"] == 85_000_000 - 250_000

    reused = await api.post(
        f"{API}/transactions/transfer",
        json=_transfer_payload(amount=300_000),
        headers={**v_hdr, "Idempotency-Key": key},
    )
    assert reused.status_code == 409
    assert reused.json()["error_code"] == "IDEMPOTENCY_KEY_REUSED"

    invalid = await api.post(
        f"{API}/transactions/transfer",
        json=_transfer_payload(),
        headers={**v_hdr, "Idempotency-Key": "   "},
    )
    assert invalid.status_code == 400
    assert invalid.json()["error_code"] == "INVALID_IDEMPOTENCY_KEY"


async def test_inflight_idempotency_coalesces_duplicate_retry_without_409() -> None:
    """Concurrent identical requests share the in-flight computation instead of failing 409."""
    import asyncio

    from app.core import idempotency
    from app.core.errors import AppError

    calls = 0

    async def slow_compute() -> tuple[int, dict[str, object]]:
        nonlocal calls
        calls += 1
        await asyncio.sleep(0.15)
        return (201, {"tx_id": "tx_coalesced_01"})

    r1, r2 = await asyncio.gather(
        idempotency.execute_idempotent("transfer", "idem-inflight-1", {"amount": 500_000}, slow_compute),
        idempotency.execute_idempotent("transfer", "idem-inflight-1", {"amount": 500_000}, slow_compute),
    )
    assert calls == 1
    assert r1[0] == 201 and r2[0] == 201
    assert r1[1]["tx_id"] == "tx_coalesced_01"
    assert r2[1]["tx_id"] == "tx_coalesced_01"
    assert sorted([r1[2], r2[2]]) == [False, True]

    # Mismatched payload while another call is in-flight still raises IDEMPOTENCY_KEY_REUSED (409).
    gate = asyncio.Event()

    async def gated_compute() -> tuple[int, dict[str, object]]:
        await gate.wait()
        return (201, {"tx_id": "tx_gated"})

    owner = asyncio.create_task(
        idempotency.execute_idempotent("transfer", "idem-inflight-2", {"amount": 100_000}, gated_compute)
    )
    await asyncio.sleep(0.02)
    with pytest.raises(AppError) as exc:
        await idempotency.execute_idempotent(
            "transfer", "idem-inflight-2", {"amount": 999_000}, gated_compute
        )
    assert exc.value.error_code == "IDEMPOTENCY_KEY_REUSED"
    gate.set()
    await owner


async def test_b2b_evaluate_idempotency_uses_partner_tx_ref(api: AsyncClient) -> None:
    payload = _transfer_payload(partner_tx_ref="PARTNER-REF-999")
    headers = {"X-API-Key": DEV_B2B_API_KEY}

    first = await api.post(f"{API}/risk/evaluate", json=payload, headers=headers)
    assert first.status_code == 200
    assert first.headers["X-Idempotency-Replayed"] == "false"

    second = await api.post(f"{API}/risk/evaluate", json=payload, headers=headers)
    assert second.status_code == 200
    assert second.headers["X-Idempotency-Replayed"] == "true"
    assert second.json()["tx_id"] == first.json()["tx_id"]


# ----------------------------------------------------------------------------- anti-DDoS & limits


async def test_rate_limiting_and_payload_guard(
    api: AsyncClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(get_settings(), "RATE_LIMIT_TRANSFER_PER_MIN", 2)
    reset_rate_limits()
    v_hdr = _hdr(VICTIM, "victim")

    r1 = await api.post(
        f"{API}/transactions/transfer", json=_transfer_payload(amount=100_000), headers=v_hdr
    )
    assert r1.status_code == 201
    assert r1.headers["X-RateLimit-Limit"] == "2"
    assert r1.headers["X-RateLimit-Remaining"] == "1"

    r2 = await api.post(
        f"{API}/transactions/transfer", json=_transfer_payload(amount=100_000), headers=v_hdr
    )
    assert r2.status_code == 201
    assert r2.headers["X-RateLimit-Remaining"] == "0"

    r3 = await api.post(
        f"{API}/transactions/transfer", json=_transfer_payload(amount=100_000), headers=v_hdr
    )
    assert r3.status_code == 429
    assert r3.json()["error_code"] == "RATE_LIMITED"
    assert int(r3.headers["Retry-After"]) >= 1

    # Oversized non-multipart body is blocked at 413 before reaching the router.
    monkeypatch.setattr(get_settings(), "MAX_JSON_BODY_BYTES", 128)
    big = await api.post(
        f"{API}/transactions/transfer",
        json=_transfer_payload(transfer_note="x" * 200),
        headers=v_hdr,
    )
    assert big.status_code == 413
    assert big.json()["error_code"] == "PAYLOAD_TOO_LARGE"


# ----------------------------------------------------------------------------- two-way family consent


async def test_guardian_links_existing_victim_by_phone_requires_victim_consent(
    api: AsyncClient,
) -> None:
    v_hdr = _hdr(VICTIM, "victim")
    g2_hdr = _hdr(GUARDIAN_2, "guardian")
    # Bác Minh (usr_minh_01, 0901234567) is not yet linked to Anh Tuấn (usr_tuan_05).
    search_res = await api.get(
        f"{API}/users/search",
        params={"phone": "0901 234 567", "guardian_id": GUARDIAN_2},
        headers=g2_hdr,
    )
    assert search_res.status_code == 200
    search_body = search_res.json()
    assert search_body["found"] is True
    assert search_body["can_link_as_victim"] is True
    assert "balance" not in search_res.text

    invite = await api.post(
        f"{API}/guardian/protected-members/link",
        json={
            "guardian_id": GUARDIAN_2,
            "victim_phone": "0901 234 567",
            "relationship": "Cháu trai",
        },
        headers=g2_hdr,
    )
    assert invite.status_code == 201
    member = invite.json()
    assert member["victim_id"] == VICTIM
    assert member["status"] == "invite_victim"
    link_id = member["link_id"]

    # Pending invite must not expose Bác Minh's alerts to Anh Tuấn before consent.
    tx = (
        await api.post(
            f"{API}/transactions/transfer",
            json=_transfer_payload(
                recipient_name="LA VAN X",
                recipient_account="999900001111",
                amount=25_000_000,
                transfer_note="Nop tien tam giu xac minh",
                in_active_call=True,
            ),
            headers=v_hdr,
        )
    ).json()
    assert tx["status"] == "cooling_off"
    tuan_alerts = (
        await api.get(
            f"{API}/guardian/alerts", params={"guardian_id": GUARDIAN_2}, headers=g2_hdr
        )
    ).json()["alerts"]
    assert tx["tx_id"] not in [a["tx_id"] for a in tuan_alerts]

    # Victim accepts the link -> link becomes active and alerts become visible.
    accepted = await api.post(
        f"{API}/family/members/{link_id}/respond",
        json={"actor_id": VICTIM, "accept": True},
        headers=v_hdr,
    )
    assert accepted.status_code == 200
    assert accepted.json()["status"] == "active"

    tuan_alerts_after = (
        await api.get(
            f"{API}/guardian/alerts", params={"guardian_id": GUARDIAN_2}, headers=g2_hdr
        )
    ).json()["alerts"]
    assert tx["tx_id"] in [a["tx_id"] for a in tuan_alerts_after]


async def test_victim_unlink_requires_guardian_confirmation_and_keeps_protection(
    api: AsyncClient,
) -> None:
    v_hdr = _hdr(VICTIM, "victim")
    g_hdr = _hdr(GUARDIAN, "guardian")
    g2_hdr = _hdr(GUARDIAN_2, "guardian")
    circle = (
        await api.get(
            f"{API}/family/trusted-circle", params={"victim_id": VICTIM}, headers=v_hdr
        )
    ).json()
    nam_link = next(m for m in circle["members"] if m["guardian_id"] == GUARDIAN)

    # Bác Minh invites Anh Tuấn (registered guardian, 0977445566) -> invite_guardian.
    invited = await api.post(
        f"{API}/family/members",
        json={
            "victim_id": VICTIM,
            "guardian_name": "Anh Tuấn",
            "guardian_phone": "0977445566",
            "relationship": "Cháu trai",
        },
        headers=v_hdr,
    )
    assert invited.status_code == 201
    assert invited.json()["status"] == "invite_guardian"

    # Rejecting invite_guardian deletes the pending invite cleanly.
    tuan_reject = await api.post(
        f"{API}/family/members/{invited.json()['link_id']}/respond",
        json={"actor_id": GUARDIAN_2, "accept": False},
        headers=g2_hdr,
    )
    assert tuan_reject.status_code == 200
    assert tuan_reject.json()["deleted"] is True

    # Bác Minh requests to unlink Anh Nam -> unlink_pending (NOT deleted immediately).
    req_unlink = await api.post(
        f"{API}/family/members/{nam_link['link_id']}/request-unlink",
        json={"victim_id": VICTIM},
        headers=v_hdr,
    )
    assert req_unlink.status_code == 200
    assert req_unlink.json()["status"] == "unlink_pending"
    assert req_unlink.json()["deleted"] is False

    # While unlink_pending, cooling-off still protects Bác Minh and alerts Anh Nam!
    tx = (
        await api.post(
            f"{API}/transactions/transfer",
            json=_transfer_payload(
                recipient_name="LA VAN Y",
                recipient_account="888877776666",
                amount=20_000_000,
                transfer_note="Chuyen tien gap xac minh",
                in_active_call=True,
            ),
            headers=v_hdr,
        )
    ).json()
    assert tx["status"] == "cooling_off"
    assert tx["guardian_notified"] is True

    # Guardian rejects unlink (Giữ bảo vệ) -> restored to active.
    rejected = await api.post(
        f"{API}/family/members/{nam_link['link_id']}/respond",
        json={"actor_id": GUARDIAN, "accept": False},
        headers=g_hdr,
    )
    assert rejected.status_code == 200
    assert rejected.json()["status"] == "active"

    # Victim requests again and Guardian confirms removal -> deleted.
    await api.post(
        f"{API}/family/members/{nam_link['link_id']}/request-unlink",
        json={"victim_id": VICTIM},
        headers=v_hdr,
    )
    confirmed = await api.post(
        f"{API}/family/members/{nam_link['link_id']}/respond",
        json={"actor_id": GUARDIAN, "accept": True},
        headers=g_hdr,
    )
    assert confirmed.status_code == 200
    assert confirmed.json()["deleted"] is True


# ----------------------------------------------------------------------------- ops queue date sort


async def test_ops_incidents_sort_newest_and_oldest(api: AsyncClient) -> None:
    o_hdr = _hdr(OPS, "fraud_ops")
    newest = (
        await api.get(f"{API}/ops/incidents", params={"sort": "newest"}, headers=o_hdr)
    ).json()["incidents"]
    newest_ts = [datetime.fromisoformat(item["created_at"]).timestamp() for item in newest]
    assert newest_ts == sorted(newest_ts, reverse=True)

    oldest = (
        await api.get(f"{API}/ops/incidents", params={"sort": "oldest"}, headers=o_hdr)
    ).json()["incidents"]
    oldest_ts = [datetime.fromisoformat(item["created_at"]).timestamp() for item in oldest]
    assert oldest_ts == sorted(oldest_ts)
