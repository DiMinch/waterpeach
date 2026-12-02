"""Redis blacklist cache and the cross-instance realtime relay (in-memory fake Redis)."""

import asyncio
import fnmatch
from collections.abc import AsyncIterator, Callable
from typing import Any

import pytest
from httpx import AsyncClient, Response

from app.core.auth import issue_token
from app.schemas.common import BlacklistStatus, EntityType, UserRole
from app.services import blacklist_service
from app.services.realtime import (
    EVENTS_CHANNEL,
    EventBus,
    EventType,
    RedisRelay,
    get_event_bus,
    start_redis_relay,
    stop_redis_relay,
)

API = "/api/v1"
VICTIM = "usr_minh_01"
SEEDED_SCAM_ACCOUNT = "0123456789999"


class FakePubSub:
    def __init__(self, server: "FakeRedis") -> None:
        self._server = server
        self._queue: asyncio.Queue[dict[str, Any]] = asyncio.Queue()

    async def subscribe(self, channel: str) -> None:
        if self._server.fail_subscribe:
            raise ConnectionError("redis down")
        self._server.subscribers.setdefault(channel, []).append(self._queue)

    async def get_message(
        self, ignore_subscribe_messages: bool = True, timeout: float = 1.0
    ) -> dict[str, Any] | None:
        try:
            return await asyncio.wait_for(self._queue.get(), timeout)
        except TimeoutError:
            return None

    async def aclose(self) -> None:
        for queues in self._server.subscribers.values():
            if self._queue in queues:
                queues.remove(self._queue)


class FakeRedis:
    """Just enough of redis.asyncio.Redis for the cache and the pub/sub relay."""

    def __init__(self) -> None:
        self.store: dict[str, str] = {}
        self.subscribers: dict[str, list[asyncio.Queue[dict[str, Any]]]] = {}
        self.fail = False
        self.fail_subscribe = False

    def _check(self) -> None:
        if self.fail:
            raise ConnectionError("redis down")

    async def get(self, key: str) -> str | None:
        self._check()
        return self.store.get(key)

    async def set(self, key: str, value: str, ex: int | None = None) -> None:
        self._check()
        self.store[key] = value

    async def delete(self, *keys: str) -> None:
        self._check()
        for key in keys:
            self.store.pop(key, None)

    async def scan_iter(self, match: str) -> AsyncIterator[str]:
        self._check()
        for key in list(self.store):
            if fnmatch.fnmatch(key, match):
                yield key

    async def publish(self, channel: str, data: str) -> int:
        self._check()
        queues = self.subscribers.get(channel, [])
        for queue in queues:
            queue.put_nowait({"type": "message", "channel": channel, "data": data})
        return len(queues)

    def pubsub(self) -> FakePubSub:
        return FakePubSub(self)


@pytest.fixture
def fake_redis(monkeypatch: pytest.MonkeyPatch) -> FakeRedis:
    fake = FakeRedis()
    monkeypatch.setattr(blacklist_service, "get_redis", lambda: fake)
    return fake


async def _wait_until(predicate: Callable[[], bool], timeout: float = 2.0) -> None:
    async def poll() -> None:
        while not predicate():
            await asyncio.sleep(0.01)

    await asyncio.wait_for(poll(), timeout)


# --------------------------------------------------------------------------- blacklist cache


async def test_blacklist_status_is_cached_and_invalidated(
    api: AsyncClient, fake_redis: FakeRedis
) -> None:
    v_headers = {"Authorization": f"Bearer {issue_token(VICTIM, 'victim')[0]}"}
    o_headers = {"Authorization": f"Bearer {issue_token('usr_linh_03', 'fraud_ops')[0]}"}

    async def lookup(account: str) -> Response:
        return await api.get(
            f"{API}/transactions/lookup-account",
            params={"bank": "Techcombank", "account": account, "sender_id": VICTIM},
            headers=v_headers,
        )

    key = blacklist_service.cache_key(EntityType.BANK_ACCOUNT, SEEDED_SCAM_ACCOUNT)
    first = (await lookup(SEEDED_SCAM_ACCOUNT)).json()
    assert first["blacklist_status"] == "confirmed_blacklisted"
    assert fake_redis.store[key] == "confirmed_blacklisted"

    # Cached value wins over the database (proves the hot path reads Redis).
    fake_redis.store[key] = "suspected"
    assert (await lookup(SEEDED_SCAM_ACCOUNT)).json()["blacklist_status"] == "suspected"

    # A write invalidates the key, so a new blacklist entry is visible immediately.
    new_account = "9988776655"
    new_key = blacklist_service.cache_key(EntityType.BANK_ACCOUNT, new_account)
    assert (await lookup(new_account)).json()["blacklist_status"] == "none"
    assert fake_redis.store[new_key] == "none"
    created = await api.post(
        f"{API}/ops/blacklist",
        json={"entity_type": "bank_account", "entity_value": new_account},
        headers=o_headers,
    )
    assert created.status_code == 201
    assert new_key not in fake_redis.store
    assert (await lookup(new_account)).json()["blacklist_status"] == "confirmed_blacklisted"

    # Demo reset wipes every cached status but leaves other keys alone.
    fake_redis.store["unrelated"] = "keep"
    assert (await api.post(f"{API}/demo/reset")).status_code == 200
    assert not [k for k in fake_redis.store if k.startswith(blacklist_service.CACHE_PREFIX)]
    assert fake_redis.store["unrelated"] == "keep"


async def test_blacklist_falls_back_to_db_when_redis_fails(
    api: AsyncClient, fake_redis: FakeRedis
) -> None:
    fake_redis.fail = True
    v_headers = {"Authorization": f"Bearer {issue_token(VICTIM, 'victim')[0]}"}
    o_headers = {"Authorization": f"Bearer {issue_token('usr_linh_03', 'fraud_ops')[0]}"}
    lookup = await api.get(
        f"{API}/transactions/lookup-account",
        params={"bank": "Techcombank", "account": SEEDED_SCAM_ACCOUNT, "sender_id": VICTIM},
        headers=v_headers,
    )
    assert lookup.json()["blacklist_status"] == "confirmed_blacklisted"
    created = await api.post(
        f"{API}/ops/blacklist",
        json={"entity_type": "phone", "entity_value": "0909000111"},
        headers=o_headers,
    )
    assert created.status_code == 201
    assert (await api.post(f"{API}/demo/reset")).status_code == 200


async def test_cache_helpers_are_noops_without_redis() -> None:
    assert blacklist_service.get_redis() is None
    await blacklist_service.clear_cache()
    await blacklist_service._cache_delete("wp:bl:x")
    await blacklist_service._cache_set("wp:bl:x", BlacklistStatus.NONE)
    assert await blacklist_service._cache_get("wp:bl:x") is None


# --------------------------------------------------------------------------- realtime relay


async def test_relay_fans_out_across_instances() -> None:
    redis = FakeRedis()
    bus_a, bus_b = EventBus(), EventBus()
    relay_a = RedisRelay(bus_a, redis)  # type: ignore[arg-type]
    relay_b = RedisRelay(bus_b, redis)  # type: ignore[arg-type]
    bus_a.relay, bus_b.relay = relay_a, relay_b
    await relay_a.start()
    await relay_b.start()
    try:
        await _wait_until(lambda: relay_a.active and relay_b.active)
        sub_a = bus_a.subscribe(None)
        sub_b = bus_b.subscribe(UserRole.GUARDIAN)

        bus_a.publish(EventType.GUARDIAN_DECISION_MADE, {"tx_id": "tx_1"})
        bus_a.publish(EventType.OPS_INCIDENT_ESCALATED, {"tx_id": "tx_1"}, [UserRole.FRAUD_OPS])

        await _wait_until(lambda: sub_a.queue.qsize() == 2 and sub_b.queue.qsize() == 1)
        assert [sub_a.queue.get_nowait().event for _ in range(2)] == [
            "GUARDIAN_DECISION_MADE",
            "OPS_INCIDENT_ESCALATED",
        ]
        received = sub_b.queue.get_nowait()
        assert received.event == "GUARDIAN_DECISION_MADE"
        assert received.payload == {"tx_id": "tx_1"}

        # Malformed channel data is dropped without killing the listener.
        await redis.publish(EVENTS_CHANNEL, "not-json")
        bus_a.publish(EventType.DEMO_DATA_RESET, {"users": 3})
        await _wait_until(lambda: sub_b.queue.qsize() == 1)
    finally:
        await relay_a.stop()
        await relay_b.stop()


async def test_relay_publish_failure_delivers_locally() -> None:
    redis = FakeRedis()
    bus = EventBus()
    relay = RedisRelay(bus, redis)  # type: ignore[arg-type]
    bus.relay = relay
    await relay.start()
    try:
        await _wait_until(lambda: relay.active)
        sub = bus.subscribe(None)
        redis.fail = True
        bus.publish(EventType.TX_COOLING_OFF_TRIGGERED, {"tx_id": "tx_2"})
        await _wait_until(lambda: sub.queue.qsize() == 1)
        assert relay.active is False
        # While inactive, the bus skips Redis entirely.
        bus.publish(EventType.DEMO_DATA_RESET, {})
        assert sub.queue.qsize() == 2
    finally:
        await relay.stop()


async def test_relay_retries_subscription_and_flushes_outbox_on_stop(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr("app.services.realtime._RECONNECT_SECONDS", 0.01)
    redis = FakeRedis()
    redis.fail_subscribe = True
    bus = EventBus()
    relay = RedisRelay(bus, redis)  # type: ignore[arg-type]
    bus.relay = relay
    await relay.start()
    await asyncio.sleep(0.05)
    assert relay.active is False
    redis.fail_subscribe = False
    await _wait_until(lambda: relay.active)

    sub = bus.subscribe(None)
    relay._tasks[1].cancel()  # stop the publisher so the next event stays in the outbox
    bus.publish(EventType.DEMO_DATA_RESET, {})
    await relay.stop()
    assert sub.queue.qsize() == 1


async def test_shared_bus_relay_lifecycle() -> None:
    assert await start_redis_relay(None) is None
    redis = FakeRedis()
    relay = await start_redis_relay(redis)  # type: ignore[arg-type]
    assert relay is not None and get_event_bus().relay is relay
    await stop_redis_relay()
    assert get_event_bus().relay is None
    await stop_redis_relay()  # idempotent
