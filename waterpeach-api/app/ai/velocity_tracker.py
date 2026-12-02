import logging
import time
import uuid
from collections import defaultdict, deque
from dataclasses import dataclass

from app.db.redis import get_redis
from app.schemas.ai import RelationshipContext, VelocityContext

logger = logging.getLogger(__name__)
VELOCITY_PREFIX = "wp:vel:"


@dataclass
class _TxRecord:
    timestamp: float
    amount: int
    recipient_account: str
    is_familiar: bool


class InMemoryVelocityTracker:
    """Sliding-window tracker backed by Redis Sorted Sets with in-memory fallback."""

    def __init__(self, window_seconds: int = 3600) -> None:
        self._window_seconds = window_seconds
        self._history: dict[str, deque[_TxRecord]] = defaultdict(deque)

    def _prune(self, sender_id: str, now: float) -> deque[_TxRecord]:
        q = self._history[sender_id]
        cutoff = now - self._window_seconds
        while q and q[0].timestamp < cutoff:
            q.popleft()
        return q

    def record_and_summarize(
        self,
        sender_id: str,
        amount: int,
        recipient_account: str,
        is_familiar: bool,
        now: float | None = None,
    ) -> VelocityContext:
        """Record a transaction in memory and return 15m/60m sliding-window velocity metrics."""
        ts = now if now is not None else time.monotonic()
        q = self._prune(sender_id, ts)

        seconds_since_last: int | None = None
        if q:
            seconds_since_last = max(0, int(ts - q[-1].timestamp))

        q.append(
            _TxRecord(
                timestamp=ts,
                amount=amount,
                recipient_account=recipient_account,
                is_familiar=is_familiar,
            )
        )

        cutoff_15m = ts - 900
        tx_count_15m = sum(1 for item in q if item.timestamp >= cutoff_15m and not item.is_familiar)
        cumulative_unfamiliar_60m = sum(item.amount for item in q if not item.is_familiar)

        return VelocityContext(
            tx_count_15m=tx_count_15m,
            cumulative_unfamiliar_amount_60m=cumulative_unfamiliar_60m,
            seconds_since_last_tx=seconds_since_last,
            is_sensitive_hours=False,
        )

    async def record_and_summarize_async(
        self,
        sender_id: str,
        amount: int,
        recipient_account: str,
        is_familiar: bool,
        now: float | None = None,
    ) -> VelocityContext:
        """Distributed sliding-window via Redis Sorted Sets; falls back to memory."""
        client = get_redis()
        if client is not None and all(
            hasattr(client, attr)
            for attr in ("zadd", "zrangebyscore", "zremrangebyscore", "expire")
        ):
            ts = now if now is not None else time.time()
            redis_key = f"{VELOCITY_PREFIX}{sender_id}"
            cutoff_60m = ts - self._window_seconds
            cutoff_15m = ts - 900
            member = f"{ts:.6f}:{uuid.uuid4().hex[:8]}:{amount}:{1 if is_familiar else 0}:{recipient_account}"
            try:
                await client.zremrangebyscore(redis_key, "-inf", cutoff_60m)
                prior_raw = await client.zrangebyscore(redis_key, cutoff_60m, "+inf", withscores=True)
                seconds_since_last: int | None = None
                if prior_raw:
                    last_score = max(float(score) for _, score in prior_raw)
                    seconds_since_last = max(0, int(ts - last_score))

                await client.zadd(redis_key, {member: ts})
                await client.expire(redis_key, self._window_seconds + 60)

                all_entries = [*prior_raw, (member, ts)]
                tx_count_15m = 0
                cumulative_unfamiliar_60m = 0
                for raw_member, score in all_entries:
                    m_str = (
                        raw_member.decode("utf-8")
                        if isinstance(raw_member, bytes)
                        else str(raw_member)
                    )
                    parts = m_str.split(":", 4)
                    if len(parts) < 4:
                        continue
                    entry_amount = int(parts[2])
                    entry_familiar = parts[3] == "1"
                    if not entry_familiar:
                        cumulative_unfamiliar_60m += entry_amount
                        if float(score) >= cutoff_15m:
                            tx_count_15m += 1

                return VelocityContext(
                    tx_count_15m=tx_count_15m,
                    cumulative_unfamiliar_amount_60m=cumulative_unfamiliar_60m,
                    seconds_since_last_tx=seconds_since_last,
                    is_sensitive_hours=False,
                )
            except Exception as exc:
                logger.warning("Redis velocity tracker fallback to memory: %s", exc)

        return self.record_and_summarize(
            sender_id=sender_id,
            amount=amount,
            recipient_account=recipient_account,
            is_familiar=is_familiar,
            now=now,
        )

    def clear(self) -> None:
        """Reset in-memory tracked history (useful for unit tests)."""
        self._history.clear()

    async def clear_async(self) -> None:
        """Reset both in-memory and Redis velocity history (for demo reset)."""
        self._history.clear()
        client = get_redis()
        if client is not None and hasattr(client, "scan_iter"):
            try:
                keys = [key async for key in client.scan_iter(match=f"{VELOCITY_PREFIX}*")]
                if keys:
                    await client.delete(*keys)
            except Exception as exc:
                logger.warning("Redis velocity clear failed: %s", exc)


_velocity_tracker = InMemoryVelocityTracker()


def get_velocity_tracker() -> InMemoryVelocityTracker:
    """Return global velocity tracker instance."""
    return _velocity_tracker


def evaluate_velocity_and_structuring(
    amount: int,
    relationship_ctx: RelationshipContext,
    velocity_ctx: VelocityContext,
) -> tuple[int, list[str]]:
    """Evaluate RFM sliding-window velocity and sub-threshold structuring (smurfing)."""
    score = 0
    signals: list[str] = []
    threshold = relationship_ctx.protection_threshold
    is_unfamiliar = relationship_ctx.prior_tx_count == 0

    cumulative_60m = max(velocity_ctx.cumulative_unfamiliar_amount_60m, amount if is_unfamiliar else 0)

    if is_unfamiliar and amount >= threshold:
        ratio = amount / threshold
        score += 30 if ratio >= 2.0 else 22
        signals.append("THRESHOLD_EXCEEDED")
    elif is_unfamiliar and cumulative_60m >= threshold:
        score += 30
        signals.append("CUMULATIVE_THRESHOLD_EXCEEDED")

    # Detect deliberate structuring just below threshold (e.g., 3M + 2.5M within 15-60 mins)
    is_sub_threshold_slice = (0.4 * threshold) <= amount < threshold
    if is_unfamiliar and is_sub_threshold_slice and (
        cumulative_60m >= threshold or velocity_ctx.tx_count_15m >= 2
    ):
        score += 35
        signals.append("STRUCTURING_SPLIT_TX_DETECTED")

    if (
        velocity_ctx.seconds_since_last_tx is not None
        and velocity_ctx.seconds_since_last_tx < 180
        and is_unfamiliar
    ) or velocity_ctx.tx_count_15m >= 3:
        score += 15
        signals.append("RAPID_BURST_VELOCITY")

    if velocity_ctx.is_sensitive_hours:
        score += 12
        signals.append("SENSITIVE_NIGHT_HOURS")

    return score, signals
