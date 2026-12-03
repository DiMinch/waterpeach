"""Transfer & B2B idempotency key store (Redis with in-memory fallback)."""

import asyncio
import hashlib
import json
import logging
import time
from collections.abc import Awaitable, Callable
from typing import Any

from app.core.config import get_settings
from app.core.errors import bad_request, conflict
from app.db.redis import get_redis

logger = logging.getLogger(__name__)

_INFLIGHT: dict[str, tuple[str, asyncio.Task[tuple[int, dict[str, Any]]]]] = {}
_MEMORY_STORE: dict[str, tuple[str, int, dict[str, Any], float]] = {}
_LOCK = asyncio.Lock()


def clear_idempotency_cache() -> None:
    """Clear in-memory idempotency records (used by tests and demo reset)."""
    _INFLIGHT.clear()
    _MEMORY_STORE.clear()


async def clear_idempotency_cache_async() -> None:
    """Clear both in-memory and Redis idempotency keys & distributed locks."""
    clear_idempotency_cache()
    client = get_redis()
    if client is not None and hasattr(client, "scan_iter"):
        try:
            for pattern in ("wp:idem:*", "wp:idem_lock:*"):
                keys = [key async for key in client.scan_iter(match=pattern)]
                if keys:
                    await client.delete(*keys)
        except Exception as exc:
            logger.warning("Redis idempotency clear failed: %s", exc)


def _fingerprint(payload: dict[str, Any]) -> str:
    canonical = json.dumps(payload, sort_keys=True, ensure_ascii=False, default=str)
    return hashlib.sha256(canonical.encode("utf-8")).hexdigest()


def _storage_key(scope: str, key: str) -> str:
    return f"wp:idem:{scope}:{key}"


async def _load_record(composite_key: str) -> tuple[str, int, dict[str, Any]] | None:
    client = get_redis()
    if client is not None:
        try:
            raw = await client.get(composite_key)
            if raw:
                data = json.loads(raw)
                return (
                    str(data["hash"]),
                    int(data["status"]),
                    dict(data["body"]),
                )
        except Exception as exc:
            logger.warning("Redis idempotency read fallback to memory: %s", exc)

    cached = _MEMORY_STORE.get(composite_key)
    if cached is None:
        return None
    req_hash, status_code, body, expires_at = cached
    if time.time() > expires_at:
        _MEMORY_STORE.pop(composite_key, None)
        return None
    return (req_hash, status_code, body)


async def _save_record(
    composite_key: str, req_hash: str, status_code: int, body: dict[str, Any]
) -> None:
    ttl = get_settings().IDEMPOTENCY_TTL_SECONDS
    _MEMORY_STORE[composite_key] = (req_hash, status_code, body, time.time() + ttl)
    client = get_redis()
    if client is not None:
        try:
            encoded = json.dumps(
                {"hash": req_hash, "status": status_code, "body": body},
                ensure_ascii=False,
                default=str,
            )
            await client.set(composite_key, encoded, ex=ttl)
        except Exception as exc:
            logger.warning("Redis idempotency write fallback to memory: %s", exc)


async def execute_idempotent(
    scope: str,
    key: str | None,
    payload: dict[str, Any],
    compute: Callable[[], Awaitable[tuple[int, dict[str, Any]]]],
) -> tuple[int, dict[str, Any], bool]:
    """Execute ``compute`` once per ``(scope, key)``, replaying matching responses."""
    if key is None:
        status_code, body = await compute()
        return (status_code, body, False)

    clean_key = key.strip()
    if not clean_key or len(clean_key) > 128:
        raise bad_request(
            "INVALID_IDEMPOTENCY_KEY",
            "Idempotency-Key phải có độ dài từ 1 đến 128 ký tự.",
        )

    composite = _storage_key(scope, clean_key)
    lock_key = f"wp:idem_lock:{scope}:{clean_key}"
    req_hash = _fingerprint(payload)
    redis_client = get_redis()
    redis_locked = False
    inflight_wait_task: asyncio.Task[tuple[int, dict[str, Any]]] | None = None

    async def _run_and_persist() -> tuple[int, dict[str, Any]]:
        status_code, body = await compute()
        await _save_record(composite, req_hash, status_code, body)
        return (status_code, body)

    async with _LOCK:
        existing = await _load_record(composite)
        if existing is not None:
            saved_hash, saved_status, saved_body = existing
            if saved_hash != req_hash:
                raise conflict(
                    "IDEMPOTENCY_KEY_REUSED",
                    "Idempotency-Key đã được sử dụng cho một giao dịch khác.",
                )
            return (saved_status, saved_body, True)
        if composite in _INFLIGHT:
            inflight_hash, inflight_task = _INFLIGHT[composite]
            if inflight_hash != req_hash:
                raise conflict(
                    "IDEMPOTENCY_KEY_REUSED",
                    "Idempotency-Key đã được sử dụng cho một giao dịch khác.",
                )
            inflight_wait_task = inflight_task
        else:
            if redis_client is not None and hasattr(redis_client, "set"):
                try:
                    acquired = await redis_client.set(lock_key, "1", ex=15, nx=True)
                    if not acquired:
                        raise conflict(
                            "IDEMPOTENCY_IN_PROGRESS",
                            "Giao dịch đang được xử lý, vui lòng không gửi lặp lại.",
                        )
                    redis_locked = True
                except Exception as exc:
                    if getattr(exc, "error_code", None) == "IDEMPOTENCY_IN_PROGRESS":
                        raise
                    logger.warning("Redis idempotency lock fallback to memory: %s", exc)
            owner_task = asyncio.create_task(_run_and_persist())
            _INFLIGHT[composite] = (req_hash, owner_task)

    if inflight_wait_task is not None:
        status_code, body = await asyncio.shield(inflight_wait_task)
        return (status_code, body, True)

    try:
        status_code, body = await asyncio.shield(owner_task)
        return (status_code, body, False)
    finally:
        async with _LOCK:
            _INFLIGHT.pop(composite, None)
        if redis_locked and redis_client is not None and hasattr(redis_client, "delete"):
            try:
                await redis_client.delete(lock_key)
            except Exception as exc:
                logger.warning("Redis idempotency lock release failed: %s", exc)
