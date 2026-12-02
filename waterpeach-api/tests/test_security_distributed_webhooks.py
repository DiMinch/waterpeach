"""Tests for RBAC/anti-IDOR enforcement, Redis-distributed state, and B2B webhooks."""

import fnmatch
import time
from collections.abc import AsyncIterator
from typing import Any
from unittest.mock import AsyncMock, MagicMock, patch

import httpx
import pytest
from httpx import AsyncClient
from pydantic import BaseModel
from starlette.testclient import TestClient
from starlette.websockets import WebSocketDisconnect

from app.ai import client as ai_client_module
from app.ai import entity_verifier, velocity_tracker
from app.ai.client import GeminiAIClient
from app.ai.velocity_tracker import InMemoryVelocityTracker
from app.core import idempotency, rate_limit
from app.core.auth import issue_token
from app.core.config import DEV_B2B_API_KEY, get_settings
from app.core.errors import AppError
from app.main import app
from app.schemas.ai import RelationshipContext
from app.services import webhook_service

API = "/api/v1"
VICTIM = "usr_minh_01"
VICTIM_2 = "usr_hanh_04"
GUARDIAN = "usr_nam_02"
GUARDIAN_2 = "usr_tuan_05"
OPS = "usr_linh_03"


def _hdr(user_id: str, role: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {issue_token(user_id, role)[0]}"}


class FullFakeRedis:
    """In-memory fake Redis supporting strings, counters, NX locks, sorted sets & scan."""

    def __init__(self) -> None:
        self.kv: dict[str, str] = {}
        self.zsets: dict[str, dict[str, float]] = {}
        self.fail = False

    def _check(self) -> None:
        if self.fail:
            raise ConnectionError("redis down")

    async def get(self, key: str) -> str | None:
        self._check()
        return self.kv.get(key)

    async def set(self, key: str, value: str, ex: int | None = None, nx: bool = False) -> bool:
        self._check()
        if nx and key in self.kv:
            return False
        self.kv[key] = value
        return True

    async def incr(self, key: str) -> int:
        self._check()
        val = int(self.kv.get(key, "0")) + 1
        self.kv[key] = str(val)
        return val

    async def expire(self, key: str, seconds: int) -> bool:
        self._check()
        return True

    async def delete(self, *keys: str) -> int:
        self._check()
        removed = 0
        for key in keys:
            if key in self.kv:
                del self.kv[key]
                removed += 1
            if key in self.zsets:
                del self.zsets[key]
                removed += 1
        return removed

    async def scan_iter(self, match: str) -> AsyncIterator[str]:
        self._check()
        for key in list(self.kv) + list(self.zsets):
            if fnmatch.fnmatch(key, match):
                yield key

    async def zadd(self, key: str, mapping: dict[str, float]) -> int:
        self._check()
        bucket = self.zsets.setdefault(key, {})
        bucket.update({k: float(v) for k, v in mapping.items()})
        return len(mapping)

    async def zremrangebyscore(self, key: str, min_score: float | str, max_score: float | str) -> int:
        self._check()
        bucket = self.zsets.get(key, {})
        lo = float("-inf") if min_score == "-inf" else float(min_score)
        hi = float("inf") if max_score == "+inf" else float(max_score)
        to_del = [m for m, s in bucket.items() if lo <= s <= hi]
        for m in to_del:
            del bucket[m]
        return len(to_del)

    async def zrangebyscore(
        self,
        key: str,
        min_score: float | str,
        max_score: float | str,
        withscores: bool = False,
    ) -> list[Any]:
        self._check()
        bucket = self.zsets.get(key, {})
        lo = float("-inf") if min_score == "-inf" else float(min_score)
        hi = float("inf") if max_score == "+inf" else float(max_score)
        items = sorted(((m, s) for m, s in bucket.items() if lo <= s <= hi), key=lambda x: x[1])
        return items if withscores else [m for m, _ in items]


# ----------------------------------------------------------------------------- RBAC & Anti-IDOR


async def test_unauthenticated_and_idor_are_blocked(api: AsyncClient) -> None:
    # Missing Bearer token -> 401 across user/ops/ai/stream routes
    for method, path in (
        ("GET", f"{API}/users/{VICTIM}/profile"),
        ("GET", f"{API}/transactions/lookup-account?bank=VCB&account=1234&sender_id={VICTIM}"),
        ("GET", f"{API}/guardian/alerts?guardian_id={GUARDIAN}"),
        ("GET", f"{API}/ops/incidents"),
        ("GET", f"{API}/events/stream?role=victim"),
    ):
        res = await api.request(method, path)
        assert res.status_code == 401, (path, res.text)

    ai_no_auth = await api.post(f"{API}/ai/analyze-tx", json={"amount": 1000})
    assert ai_no_auth.status_code == 401
    ai_bad_key = await api.post(
        f"{API}/ai/analyze-tx", json={"amount": 1000}, headers={"X-API-Key": "wrong"}
    )
    assert ai_bad_key.json()["error_code"] == "INVALID_API_KEY"

    # Cross-user IDOR: Bác Minh cannot read Cô Hạnh's profile or transfer as Cô Hạnh
    idor_profile = await api.get(f"{API}/users/{VICTIM_2}/profile", headers=_hdr(VICTIM, "victim"))
    assert (idor_profile.status_code, idor_profile.json()["error_code"]) == (
        403,
        "FORBIDDEN_ACTOR_MISMATCH",
    )
    idor_transfer = await api.post(
        f"{API}/transactions/transfer",
        json={
            "sender_id": VICTIM_2,
            "recipient_name": "X",
            "recipient_account": "9999000011",
            "recipient_bank": "VCB",
            "amount": 100_000,
        },
        headers=_hdr(VICTIM, "victim"),
    )
    assert (idor_transfer.status_code, idor_transfer.json()["error_code"]) == (
        403,
        "FORBIDDEN_ACTOR_MISMATCH",
    )

    # Cross-role RBAC: victim/guardian cannot touch /ops/*
    ops_forbidden = await api.get(f"{API}/ops/incidents", headers=_hdr(GUARDIAN, "guardian"))
    assert (ops_forbidden.status_code, ops_forbidden.json()["error_code"]) == (
        403,
        "ROLE_NOT_ALLOWED",
    )

    # Unrelated guardian cannot inspect Bác Minh's transaction detail
    tx = (await api.post(f"{API}/demo/scenario/1")).json()["transaction"]
    unlinked_tx = await api.get(
        f"{API}/transactions/{tx['tx_id']}", headers=_hdr(GUARDIAN_2, "guardian")
    )
    assert (unlinked_tx.status_code, unlinked_tx.json()["error_code"]) == (
        403,
        "FORBIDDEN_TX_ACCESS",
    )
    # Linked guardian Anh Nam and Fraud Ops CAN view it
    assert (
        await api.get(f"{API}/transactions/{tx['tx_id']}", headers=_hdr(GUARDIAN, "guardian"))
    ).status_code == 200
    assert (
        await api.get(f"{API}/transactions/{tx['tx_id']}", headers=_hdr(OPS, "fraud_ops"))
    ).status_code == 200

    # Outsider cannot delete someone else's family link
    circle = (
        await api.get(
            f"{API}/family/trusted-circle",
            params={"victim_id": VICTIM},
            headers=_hdr(VICTIM, "victim"),
        )
    ).json()
    link_id = circle["members"][0]["link_id"]
    del_forbidden = await api.delete(
        f"{API}/family/members/{link_id}", headers=_hdr(GUARDIAN_2, "guardian")
    )
    assert (del_forbidden.status_code, del_forbidden.json()["error_code"]) == (403, "FORBIDDEN")

    # SSE role mismatch -> 403
    sse_mismatch = await api.get(
        f"{API}/events/stream",
        params={"role": "fraud_ops"},
        headers=_hdr(VICTIM, "victim"),
    )
    assert (sse_mismatch.status_code, sse_mismatch.json()["error_code"]) == (403, "ROLE_MISMATCH")


def test_websocket_rejects_missing_or_mismatched_role_token() -> None:
    with TestClient(app) as client:
        with pytest.raises(WebSocketDisconnect) as missing_exc:
            with client.websocket_connect(f"{API}/ws/events?role=victim"):
                pass
        assert missing_exc.value.code == 4401

        victim_token, _ = issue_token(VICTIM, "victim")
        with pytest.raises(WebSocketDisconnect) as role_exc:
            with client.websocket_connect(f"{API}/ws/events?role=fraud_ops&token={victim_token}"):
                pass
        assert role_exc.value.code == 4403


# ----------------------------------------------------------------------------- Redis-distributed state


class _DummyDTO(BaseModel):
    label: str


async def test_redis_distributed_velocity_ai_tax_and_idempotency(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    fake = FullFakeRedis()
    monkeypatch.setattr(velocity_tracker, "get_redis", lambda: fake)
    monkeypatch.setattr(ai_client_module, "get_redis", lambda: fake)
    monkeypatch.setattr(entity_verifier, "get_redis", lambda: fake)
    monkeypatch.setattr(idempotency, "get_redis", lambda: fake)
    monkeypatch.setattr(rate_limit, "get_redis", lambda: fake)

    # 1. Velocity tracker across two separate instances shares structuring state via Redis
    t1 = InMemoryVelocityTracker()
    t2 = InMemoryVelocityTracker()
    now = time.time()
    v1 = await t1.record_and_summarize_async(VICTIM, 3_000_000, "9999111122", False, now=now)
    v2 = await t2.record_and_summarize_async(VICTIM, 2_500_000, "9999111122", False, now=now + 30)
    assert v1.cumulative_unfamiliar_amount_60m == 3_000_000
    assert v2.cumulative_unfamiliar_amount_60m == 5_500_000
    assert v2.tx_count_15m == 2
    assert v2.seconds_since_last_tx == 30

    _, signals = velocity_tracker.evaluate_velocity_and_structuring(
        2_500_000, RelationshipContext(prior_tx_count=0, protection_threshold=5_000_000), v2
    )
    assert "STRUCTURING_SPLIT_TX_DETECTED" in signals
    await t1.clear_async()
    assert not [k for k in fake.zsets if k.startswith("wp:vel:")]

    # 2. GeminiAIClient shares cache, rate limits, and model cooldown across instances via Redis
    c1 = GeminiAIClient()
    c2 = GeminiAIClient()
    await c1._set_cached_async("k1", _DummyDTO(label="cached-via-redis"))
    c2._cache.clear()
    got = await c2._get_cached_async("k1", _DummyDTO)
    assert got is not None and got.label == "cached-via-redis"

    await c1._mark_degraded_async("gemini-4-hydrogen")
    ordered = await c2._ordered_models_async(get_settings())
    assert ordered[-1] == "gemini-4-hydrogen"
    await c1._clear_degraded_async("gemini-4-hydrogen")
    await c1.reset_state_async()

    # 3. VietQR tax cache hits Redis without a second HTTP call
    entity_verifier._TAX_CACHE.clear()
    mock_http = MagicMock(spec=httpx.AsyncClient)
    mock_http.get = AsyncMock(
        return_value=httpx.Response(
            200,
            json={
                "code": "00",
                "data": {"name": "CONG TY ABC", "status": "NNT đang hoạt động", "address": "HCM"},
            },
        )
    )
    first_tax = await entity_verifier.lookup_vietqr_tax_code("0101248141", http_client=mock_http)
    assert first_tax.found is True
    entity_verifier._TAX_CACHE.clear()
    second_tax = await entity_verifier.lookup_vietqr_tax_code("0101248141", http_client=mock_http)
    assert second_tax.legal_name == "CONG TY ABC"
    assert mock_http.get.await_count == 1

    # 4. Distributed idempotency lock rejects concurrent duplicate in Redis
    await fake.set("wp:idem_lock:transfer:busy-key", "1", ex=30, nx=True)
    with pytest.raises(AppError) as exc:
        await idempotency.execute_idempotent(
            "transfer", "busy-key", {"a": 1}, lambda: AsyncMock(return_value=(201, {}))()
        )
    assert exc.value.error_code == "IDEMPOTENCY_IN_PROGRESS"

    await idempotency.clear_idempotency_cache_async()
    await rate_limit.reset_rate_limits_async()

    # 5. Graceful fallback when Redis fails mid-flight
    fake.fail = True
    v_fb = await t1.record_and_summarize_async("u_fb", 500_000, "12345678", False, now=100.0)
    assert v_fb.cumulative_unfamiliar_amount_60m == 500_000


# ----------------------------------------------------------------------------- B2B Webhook callbacks


async def test_b2b_webhook_ssrf_signing_retry_and_lifecycle(
    api: AsyncClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(get_settings(), "B2B_WEBHOOK_SECRET", "wp_test_webhook_secret_123")

    # SSRF validation rejects private/loopback URLs
    for bad_url in (
        "ftp://example.com/hook",
        "http://127.0.0.1:8080/hook",
        "http://localhost/hook",
        "http://169.254.169.254/latest/meta-data",
        "http://10.0.0.1/hook",
    ):
        res = await api.post(
            f"{API}/risk/evaluate",
            json={
                "partner_tx_ref": f"SSRF-{hash(bad_url)}",
                "sender_id": VICTIM,
                "recipient_name": "NGUYEN VAN A",
                "recipient_account": "190388889999",
                "recipient_bank": "Techcombank",
                "amount": 25_000_000,
                "transfer_note": "Nop tien tam giu",
                "webhook_url": bad_url,
            },
            headers={"X-API-Key": DEV_B2B_API_KEY},
        )
        assert (res.status_code, res.json()["error_code"]) == (400, "INVALID_WEBHOOK_URL")

    # Register cooling_off B2B transaction with valid HTTPS webhook_url
    captured: list[dict[str, Any]] = []
    attempt_counter = {"n": 0}

    class _FakeAsyncClient:
        def __init__(self, *args: Any, **kwargs: Any) -> None:
            pass

        async def __aenter__(self) -> "_FakeAsyncClient":
            return self

        async def __aexit__(self, *args: Any) -> None:
            return None

        async def post(self, url: str, *, content: str, headers: dict[str, str], timeout: float):
            attempt_counter["n"] += 1
            captured.append({"url": url, "content": content, "headers": headers})
            # First attempt returns 500 to verify retry; second attempt returns 200 OK
            status_code = 500 if attempt_counter["n"] == 1 else 200
            return httpx.Response(status_code)

    with patch.object(webhook_service.httpx, "AsyncClient", _FakeAsyncClient):
        eval_res = await api.post(
            f"{API}/risk/evaluate",
            json={
                "partner_tx_ref": "PARTNER-WH-001",
                "sender_id": VICTIM,
                "recipient_name": "NGUYEN VAN A",
                "recipient_account": "190388889999",
                "recipient_bank": "Techcombank",
                "amount": 25_000_000,
                "transfer_note": "Nop tien tam giu xac minh ho so",
                "in_active_call": True,
                "webhook_url": "https://partner-bank.example/webhooks/waterpeach",
            },
            headers={"X-API-Key": DEV_B2B_API_KEY},
        )
        assert eval_res.status_code == 200
        ev_body = eval_res.json()
        assert ev_body["status"] == "cooling_off"
        assert ev_body["webhook_registered"] is True
        tx_id = ev_body["tx_id"]

        # Guardian flags scam -> triggers TX_BLOCKED webhook (retries 500 -> 200)
        dec = await api.post(
            f"{API}/guardian/transactions/{tx_id}/decision",
            json={"guardian_id": GUARDIAN, "decision": "flag_scam", "note": "Chặn lừa đảo"},
            headers=_hdr(GUARDIAN, "guardian"),
        )
        assert dec.status_code == 200
        assert attempt_counter["n"] == 2

    last_call = captured[-1]
    assert last_call["headers"]["X-Waterpeach-Event"] == "TX_BLOCKED"
    ts = int(last_call["headers"]["X-Waterpeach-Timestamp"])
    sig = last_call["headers"]["X-Waterpeach-Signature"]
    assert webhook_service.verify_webhook_signature(last_call["content"], ts, sig) is True

    # Partner verifies signature via API endpoint
    verify_res = await api.post(
        f"{API}/risk/webhooks/verify-signature",
        json={"payload": last_call["content"], "timestamp": ts, "signature": sig},
        headers={"X-API-Key": DEV_B2B_API_KEY},
    )
    assert verify_res.status_code == 200 and verify_res.json()["valid"] is True

    # List deliveries and test manual retry
    deliveries = (
        await api.get(
            f"{API}/risk/webhooks/deliveries",
            params={"tx_id": tx_id, "partner_tx_ref": "PARTNER-WH-001"},
            headers={"X-API-Key": DEV_B2B_API_KEY},
        )
    ).json()["deliveries"]
    assert len(deliveries) == 1
    assert deliveries[0]["status"] == "delivered"
    assert deliveries[0]["attempts"] == 2

    with patch.object(webhook_service.httpx, "AsyncClient", _FakeAsyncClient):
        retried = await api.post(
            f"{API}/risk/webhooks/deliveries/{deliveries[0]['delivery_id']}/retry",
            headers={"X-API-Key": DEV_B2B_API_KEY},
        )
        assert retried.status_code == 200
        assert retried.json()["attempts"] == 3

    missing = await api.post(
        f"{API}/risk/webhooks/deliveries/whk_missing/retry",
        headers={"X-API-Key": DEV_B2B_API_KEY},
    )
    assert missing.status_code == 404
