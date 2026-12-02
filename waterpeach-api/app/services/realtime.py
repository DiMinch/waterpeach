"""Realtime event bus feeding WebSocket and SSE subscribers (contract 9.2).

Without Redis, events reach subscribers of the same process only. When Redis is reachable at
startup, :class:`RedisRelay` fans every event out through the ``wp:events`` pub/sub channel, so
all API instances (and therefore all screens) see every event. If Redis drops, the bus falls
back to in-process delivery until the relay reconnects.
"""

import asyncio
import contextlib
import logging
from collections.abc import Iterable
from enum import StrEnum
from typing import Any

from redis.asyncio import Redis

from app.models.base import utcnow
from app.schemas.common import UserRole
from app.schemas.ops import RealtimeEvent

logger = logging.getLogger(__name__)

ALL_ROLES: tuple[UserRole, ...] = (UserRole.VICTIM, UserRole.GUARDIAN, UserRole.FRAUD_OPS)
_QUEUE_SIZE = 100


class EventType(StrEnum):
    TX_COOLING_OFF_TRIGGERED = "TX_COOLING_OFF_TRIGGERED"
    GUARDIAN_DECISION_MADE = "GUARDIAN_DECISION_MADE"
    OPS_INCIDENT_ESCALATED = "OPS_INCIDENT_ESCALATED"
    OPS_CONTAINMENT_EXECUTED = "OPS_CONTAINMENT_EXECUTED"
    FAMILY_SCAM_ALERT_SHARED = "FAMILY_SCAM_ALERT_SHARED"
    FAMILY_LINK_UPDATED = "FAMILY_LINK_UPDATED"
    OPS_APPEAL_SUBMITTED = "OPS_APPEAL_SUBMITTED"
    DEMO_DATA_RESET = "DEMO_DATA_RESET"


class Subscription:
    def __init__(self, role: UserRole | None) -> None:
        self.role = role
        self.queue: asyncio.Queue[RealtimeEvent] = asyncio.Queue(maxsize=_QUEUE_SIZE)

    def wants(self, event: RealtimeEvent) -> bool:
        return self.role is None or self.role in event.target_roles


EVENTS_CHANNEL = "wp:events"
_RECONNECT_SECONDS = 2.0


class EventBus:
    def __init__(self) -> None:
        self._subscriptions: set[Subscription] = set()
        self.relay: RedisRelay | None = None

    @property
    def subscriber_count(self) -> int:
        return len(self._subscriptions)

    def subscribe(self, role: UserRole | None = None) -> Subscription:
        sub = Subscription(role)
        self._subscriptions.add(sub)
        return sub

    def unsubscribe(self, sub: Subscription) -> None:
        self._subscriptions.discard(sub)

    def publish(
        self,
        event: EventType,
        payload: dict[str, Any],
        target_roles: Iterable[UserRole] = ALL_ROLES,
    ) -> RealtimeEvent:
        message = RealtimeEvent(
            event=event.value,
            timestamp=utcnow(),
            target_roles=list(target_roles),
            payload=payload,
        )
        if self.relay is not None and self.relay.active:
            self.relay.enqueue(message)
        else:
            self.deliver(message)
        return message

    def deliver(self, message: RealtimeEvent) -> None:
        """Push an event to this process's matching subscribers."""
        for sub in list(self._subscriptions):
            if not sub.wants(message):
                continue
            if sub.queue.full():  # slow consumer: drop the oldest event
                sub.queue.get_nowait()
                logger.warning("Realtime subscriber queue full; dropped oldest event")
            sub.queue.put_nowait(message)


class RedisRelay:
    """Bridges the local bus to a Redis pub/sub channel shared by every API instance.

    A single publisher task keeps events in order; the listener re-delivers channel messages
    to local subscribers (including this instance's own events). ``active`` is True only while
    the channel subscription is live, otherwise the bus delivers in-process.
    """

    def __init__(self, bus: EventBus, client: Redis) -> None:
        self._bus = bus
        self._client = client
        self._outbox: asyncio.Queue[RealtimeEvent] = asyncio.Queue()
        self._tasks: list[asyncio.Task[None]] = []
        self.active = False

    def enqueue(self, message: RealtimeEvent) -> None:
        self._outbox.put_nowait(message)

    async def start(self) -> None:
        self._tasks = [
            asyncio.create_task(self._listen(), name="realtime-listen"),
            asyncio.create_task(self._publish_loop(), name="realtime-publish"),
        ]

    async def stop(self) -> None:
        self.active = False
        for task in self._tasks:
            task.cancel()
        for task in self._tasks:
            with contextlib.suppress(asyncio.CancelledError):
                await task
        self._tasks = []
        while not self._outbox.empty():  # do not lose events queued during shutdown
            self._bus.deliver(self._outbox.get_nowait())

    async def _publish_loop(self) -> None:
        while True:
            message = await self._outbox.get()
            try:
                await self._client.publish(EVENTS_CHANNEL, message.model_dump_json())
            except Exception as exc:
                logger.warning("Realtime publish to Redis failed, delivering locally: %s", exc)
                self.active = False
                self._bus.deliver(message)

    async def _listen(self) -> None:
        while True:
            pubsub = self._client.pubsub()
            try:
                await pubsub.subscribe(EVENTS_CHANNEL)
                self.active = True
                while True:
                    raw = await pubsub.get_message(ignore_subscribe_messages=True, timeout=1.0)
                    if raw is None or raw.get("type") != "message":
                        continue
                    try:
                        self._bus.deliver(RealtimeEvent.model_validate_json(raw["data"]))
                    except ValueError as exc:
                        logger.warning("Dropped malformed realtime message: %s", exc)
            except asyncio.CancelledError:
                raise
            except Exception as exc:
                self.active = False
                logger.warning("Realtime Redis channel lost, retrying: %s", exc)
                await asyncio.sleep(_RECONNECT_SECONDS)
            finally:
                self.active = False
                with contextlib.suppress(Exception):
                    await pubsub.aclose()


_bus = EventBus()


def get_event_bus() -> EventBus:
    return _bus


async def start_redis_relay(client: Redis | None) -> RedisRelay | None:
    """Attach a Redis relay to the shared bus; None when Redis is disabled."""
    if client is None:
        return None
    relay = RedisRelay(_bus, client)
    _bus.relay = relay
    await relay.start()
    return relay


async def stop_redis_relay() -> None:
    relay = _bus.relay
    if relay is not None:
        _bus.relay = None
        await relay.stop()
