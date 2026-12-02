"""Pure-ASGI anti-DDoS shield: payload guard + tiered per-IP rate limiting."""

import json
import logging
import time
from collections.abc import Awaitable, Callable
from typing import Any

from app.core.config import get_settings
from app.db.redis import get_redis

logger = logging.getLogger(__name__)

Scope = dict[str, Any]
Receive = Callable[[], Awaitable[dict[str, Any]]]
Send = Callable[[dict[str, Any]], Awaitable[None]]

_SKIP_PATHS = frozenset({
    "/health",
    "/health/ready",
    "/docs",
    "/redoc",
    "/openapi.json",
    "/api/v1/events/stream",
})
_TRANSFER_PATHS = frozenset({"/api/v1/transactions/transfer", "/api/v1/risk/evaluate"})
_AUTH_PATHS = frozenset({"/api/v1/auth/login", "/api/v1/auth/register"})
_SCAM_CHECK_PATH = "/api/v1/scam-check/analyze"

_MEMORY_WINDOWS: dict[tuple[str, str, int], int] = {}
_WINDOW_SECONDS = 60


def reset_rate_limits() -> None:
    """Clear in-memory rate-limit counters (used by tests and demo reset)."""
    _MEMORY_WINDOWS.clear()


async def reset_rate_limits_async() -> None:
    """Clear both in-memory and Redis rate-limit counters."""
    reset_rate_limits()
    client = get_redis()
    if client is not None and hasattr(client, "scan_iter"):
        try:
            keys = [key async for key in client.scan_iter(match="wp:rl:*")]
            if keys:
                await client.delete(*keys)
        except Exception as exc:
            logger.warning("Redis rate-limit clear failed: %s", exc)


def _extract_client_ip(scope: Scope) -> str:
    for raw_name, raw_val in scope.get("headers") or ():
        if raw_name.lower() == b"x-forwarded-for":
            first_hop = raw_val.decode("latin-1").split(",")[0].strip()
            if first_hop:
                return first_hop
    client = scope.get("client")
    if isinstance(client, (tuple, list)) and client and client[0]:
        return str(client[0])
    return "127.0.0.1"


def _header_value(scope: Scope, name: bytes) -> str | None:
    target = name.lower()
    for raw_name, raw_val in scope.get("headers") or ():
        if raw_name.lower() == target:
            return raw_val.decode("latin-1")
    return None


def _select_bucket(method: str, path: str) -> tuple[str, int]:
    settings = get_settings()
    if method == "POST":
        if path in _TRANSFER_PATHS:
            return ("transfer", settings.RATE_LIMIT_TRANSFER_PER_MIN)
        if path in _AUTH_PATHS:
            return ("auth", settings.RATE_LIMIT_AUTH_PER_MIN)
        if path == _SCAM_CHECK_PATH or path.startswith("/api/v1/ai/"):
            return ("ai", settings.AI_RATE_LIMIT_PER_MIN)
    return ("global", settings.RATE_LIMIT_GLOBAL_PER_MIN)


async def _increment_window(bucket: str, client_ip: str, limit: int) -> tuple[int, int]:
    """Increment current 60s window counter and return ``(count, retry_after_seconds)``."""
    now = time.time()
    window = int(now // _WINDOW_SECONDS)
    retry_after = max(1, int(((window + 1) * _WINDOW_SECONDS) - now))

    client = get_redis()
    if client is not None and hasattr(client, "incr"):
        redis_key = f"wp:rl:{bucket}:{client_ip}:{window}"
        try:
            count = int(await client.incr(redis_key))
            if count == 1 and hasattr(client, "expire"):
                await client.expire(redis_key, _WINDOW_SECONDS + 5)
            return (count, retry_after)
        except Exception as exc:  # fail open to in-memory counter if Redis errors
            logger.warning("Redis rate limit fallback to memory: %s", exc)

    # Prune expired windows opportunistically to prevent unbounded growth.
    if len(_MEMORY_WINDOWS) > 4096:
        stale = [k for k in _MEMORY_WINDOWS if k[2] < window - 1]
        for k in stale:
            _MEMORY_WINDOWS.pop(k, None)

    mem_key = (bucket, client_ip, window)
    count = _MEMORY_WINDOWS.get(mem_key, 0) + 1
    _MEMORY_WINDOWS[mem_key] = count
    return (count, retry_after)


async def _send_json_error(
    send: Send,
    status_code: int,
    error_code: str,
    detail: str,
    extra_headers: list[tuple[bytes, bytes]] | None = None,
) -> None:
    payload = json.dumps({"detail": detail, "error_code": error_code}, ensure_ascii=False).encode(
        "utf-8"
    )
    headers: list[tuple[bytes, bytes]] = [
        (b"content-type", b"application/json; charset=utf-8"),
        (b"content-length", str(len(payload)).encode("ascii")),
    ]
    if extra_headers:
        headers.extend(extra_headers)
    await send({"type": "http.response.start", "status": status_code, "headers": headers})
    await send({"type": "http.response.body", "body": payload})


class SecurityShieldMiddleware:
    """Pure ASGI middleware enforcing JSON payload caps and tiered per-IP rate limits."""

    def __init__(self, app: Any) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope.get("type") != "http":
            await self.app(scope, receive, send)
            return

        method = str(scope.get("method", "GET")).upper()
        path = str(scope.get("path", ""))
        if method == "OPTIONS" or path in _SKIP_PATHS or not path.startswith("/api/v1/"):
            await self.app(scope, receive, send)
            return

        settings = get_settings()
        content_type = (_header_value(scope, b"content-type") or "").lower()
        content_length_raw = _header_value(scope, b"content-length")
        if content_length_raw and "multipart/form-data" not in content_type:
            try:
                content_length = int(content_length_raw)
            except ValueError:
                content_length = 0
            if content_length > settings.MAX_JSON_BODY_BYTES:
                await _send_json_error(
                    send,
                    413,
                    "PAYLOAD_TOO_LARGE",
                    "Dữ liệu gửi lên vượt quá giới hạn cho phép.",
                )
                return

        if not settings.RATE_LIMIT_ENABLED:
            await self.app(scope, receive, send)
            return

        bucket, limit = _select_bucket(method, path)
        client_ip = _extract_client_ip(scope)
        count, retry_after = await _increment_window(bucket, client_ip, limit)
        remaining = max(0, limit - count)
        rl_headers: list[tuple[bytes, bytes]] = [
            (b"x-ratelimit-limit", str(limit).encode("ascii")),
            (b"x-ratelimit-remaining", str(remaining).encode("ascii")),
            (b"x-ratelimit-reset", str(retry_after).encode("ascii")),
        ]

        if count > limit:
            rl_headers.append((b"retry-after", str(retry_after).encode("ascii")))
            await _send_json_error(
                send,
                429,
                "RATE_LIMITED",
                "Bạn thao tác quá nhanh. Vui lòng thử lại sau ít giây.",
                extra_headers=rl_headers,
            )
            return

        async def send_with_headers(message: dict[str, Any]) -> None:
            if message.get("type") == "http.response.start":
                headers = list(message.get("headers") or ())
                headers.extend(rl_headers)
                message = {**message, "headers": headers}
            await send(message)

        await self.app(scope, receive, send_with_headers)
