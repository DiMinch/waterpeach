import asyncio
import hashlib
import logging
import time
from collections import defaultdict, deque
from typing import Any, TypeVar

from google import genai
from pydantic import BaseModel

from app.core.config import Settings, get_settings
from app.db.redis import get_redis
from app.schemas.ai import CitationItem, WebGroundingIntel

logger = logging.getLogger(__name__)
SchemaT = TypeVar("SchemaT", bound=BaseModel)
_MODEL_COOLDOWN_SECONDS = 60.0
_AI_CACHE_PREFIX = "wp:ai:cache:"
_AI_RL_PREFIX = "wp:ai:rl:"
_AI_DEGRADED_PREFIX = "wp:ai:degraded:"
_PLACEHOLDER_GEMINI_KEYS = {
    "",
    "your_google_gemini_api_key_here",
    "<google-gemini-api-key>",
}


class GeminiAIClient:
    """Async Gemini Interactions API wrapper with deduplication cache, rate limiting, and multi-model fallback."""

    def __init__(self) -> None:
        self._cache: dict[str, tuple[float, BaseModel]] = {}
        self._rate_windows: dict[str, deque[float]] = defaultdict(deque)
        self._degraded_models: dict[str, float] = {}
        self._sdk_client: genai.Client | None = None

    @staticmethod
    def _sanitize_error(exc: Exception, api_key: str) -> str:
        msg = str(exc) or repr(exc)
        if api_key:
            msg = msg.replace(api_key, "***")
        return msg[:300]

    def _ordered_models(self, settings: Settings) -> list[str]:
        """Return candidate models with healthy models first and recently failed ones last."""
        now = time.monotonic()
        candidates = settings.gemini_model_candidates()
        healthy: list[str] = []
        degraded: list[str] = []
        for model in candidates:
            cooldown_until = self._degraded_models.get(model, 0.0)
            if cooldown_until > now:
                degraded.append(model)
            else:
                self._degraded_models.pop(model, None)
                healthy.append(model)
        return [*healthy, *degraded]

    async def _ordered_models_async(self, settings: Settings) -> list[str]:
        """Return candidate models with healthy models first (checks Redis + memory)."""
        client = get_redis()
        if client is not None and hasattr(client, "get"):
            candidates = settings.gemini_model_candidates()
            healthy: list[str] = []
            degraded: list[str] = []
            now = time.monotonic()
            for model in candidates:
                in_cooldown = self._degraded_models.get(model, 0.0) > now
                if not in_cooldown:
                    try:
                        if await client.get(f"{_AI_DEGRADED_PREFIX}{model}"):
                            in_cooldown = True
                    except Exception:
                        pass
                if in_cooldown:
                    degraded.append(model)
                else:
                    healthy.append(model)
            return [*healthy, *degraded]
        return self._ordered_models(settings)

    async def _mark_degraded_async(self, model: str) -> None:
        self._degraded_models[model] = time.monotonic() + _MODEL_COOLDOWN_SECONDS
        client = get_redis()
        if client is not None and hasattr(client, "set"):
            try:
                await client.set(
                    f"{_AI_DEGRADED_PREFIX}{model}", "1", ex=int(_MODEL_COOLDOWN_SECONDS)
                )
            except Exception:
                pass

    async def _clear_degraded_async(self, model: str) -> None:
        self._degraded_models.pop(model, None)
        client = get_redis()
        if client is not None and hasattr(client, "delete"):
            try:
                await client.delete(f"{_AI_DEGRADED_PREFIX}{model}")
            except Exception:
                pass

    def _get_client(self) -> genai.Client | None:
        settings = get_settings()
        api_key = settings.GEMINI_API_KEY.strip()
        if api_key in _PLACEHOLDER_GEMINI_KEYS:
            return None
        if self._sdk_client is None:
            self._sdk_client = genai.Client(api_key=api_key)
        return self._sdk_client

    def _is_rate_limited(self, key: str) -> bool:
        settings = get_settings()
        now = time.monotonic()
        q = self._rate_windows[key]
        cutoff = now - 60.0
        while q and q[0] < cutoff:
            q.popleft()
        if len(q) >= settings.AI_RATE_LIMIT_PER_MIN:
            return True
        q.append(now)
        return False

    async def _is_rate_limited_async(self, key: str) -> bool:
        settings = get_settings()
        client = get_redis()
        if client is not None and hasattr(client, "incr"):
            window = int(time.time() // 60)
            redis_key = f"{_AI_RL_PREFIX}{key}:{window}"
            try:
                count = int(await client.incr(redis_key))
                if count == 1 and hasattr(client, "expire"):
                    await client.expire(redis_key, 65)
                return count > settings.AI_RATE_LIMIT_PER_MIN
            except Exception as exc:
                logger.warning("Redis AI rate-limit fallback to memory: %s", exc)
        return self._is_rate_limited(key)

    @staticmethod
    def compute_hash(payload: str | bytes) -> str:
        """Compute deterministic SHA-256 hash for content deduplication."""
        raw = payload.encode("utf-8") if isinstance(payload, str) else payload
        return hashlib.sha256(raw).hexdigest()

    def _get_cached(self, cache_key: str, schema_cls: type[SchemaT]) -> SchemaT | None:
        settings = get_settings()
        entry = self._cache.get(cache_key)
        if not entry:
            return None
        ts, value = entry
        if (time.monotonic() - ts) >= settings.AI_CACHE_TTL_SECONDS:
            self._cache.pop(cache_key, None)
            return None
        if isinstance(value, schema_cls):
            return value
        return None

    async def _get_cached_async(
        self, cache_key: str, schema_cls: type[SchemaT]
    ) -> SchemaT | None:
        local = self._get_cached(cache_key, schema_cls)
        if local is not None:
            return local
        client = get_redis()
        if client is not None and hasattr(client, "get"):
            try:
                raw = await client.get(f"{_AI_CACHE_PREFIX}{cache_key}")
                if raw:
                    parsed = schema_cls.model_validate_json(raw)
                    self._set_cached(cache_key, parsed)
                    return parsed
            except Exception as exc:
                logger.warning("Redis AI cache read fallback to memory: %s", exc)
        return None

    def _set_cached(self, cache_key: str, value: BaseModel) -> None:
        self._cache[cache_key] = (time.monotonic(), value)

    async def _set_cached_async(self, cache_key: str, value: BaseModel) -> None:
        self._set_cached(cache_key, value)
        client = get_redis()
        if client is not None and hasattr(client, "set"):
            try:
                await client.set(
                    f"{_AI_CACHE_PREFIX}{cache_key}",
                    value.model_dump_json(),
                    ex=get_settings().AI_CACHE_TTL_SECONDS,
                )
            except Exception as exc:
                logger.warning("Redis AI cache write failed: %s", exc)

    async def generate_structured(
        self,
        *,
        system_instruction: str,
        input_content: str | list[dict[str, Any]],
        schema_cls: type[SchemaT],
        cache_key: str | None = None,
        rate_limit_key: str = "global",
        timeout_budget: float | None = None,
    ) -> SchemaT | None:
        """Call Gemini Interactions API with structured output; return None on fallback trigger."""
        if cache_key:
            cached = await self._get_cached_async(cache_key, schema_cls)
            if cached is not None:
                return cached

        if await self._is_rate_limited_async(rate_limit_key):
            return None

        client = self._get_client()
        if client is None:
            return None

        settings = get_settings()
        total_budget = (
            timeout_budget
            if timeout_budget is not None
            else min(settings.AI_TIMEOUT_SECONDS, 10.0)
        )
        deadline = time.monotonic() + total_budget
        models = await self._ordered_models_async(settings)
        for idx, model in enumerate(models):
            remaining = deadline - time.monotonic()
            if remaining <= 0.35:
                break
            has_more = idx < len(models) - 1
            per_attempt_cap = min(3.5, max(0.8, total_budget * 0.6))
            attempt_timeout = min(remaining, per_attempt_cap) if has_more else remaining
            kwargs: dict[str, Any] = {
                "model": model,
                "system_instruction": system_instruction,
                "input": input_content,
                "response_format": {
                    "type": "text",
                    "mime_type": "application/json",
                    "schema": schema_cls.model_json_schema(),
                },
                "store": False,
            }
            if model.startswith("gemini-2.5"):
                kwargs["api_version"] = "v1beta"

            try:
                interaction = await asyncio.wait_for(
                    client.aio.interactions.create(**kwargs),
                    timeout=attempt_timeout,
                )
                output_text = getattr(interaction, "output_text", None)
                if not output_text:
                    await self._mark_degraded_async(model)
                    logger.warning("Gemini structured call returned empty output_text for model=%s", model)
                    continue
                parsed = schema_cls.model_validate_json(output_text)
                await self._clear_degraded_async(model)
                if cache_key:
                    await self._set_cached_async(cache_key, parsed)
                return parsed
            except Exception as exc:
                await self._mark_degraded_async(model)
                logger.warning(
                    "Gemini structured call failed for model=%s (%s): %s",
                    model,
                    type(exc).__name__,
                    self._sanitize_error(exc, settings.GEMINI_API_KEY),
                )

        logger.warning("All Gemini models failed for structured call; falling back to heuristic engine")
        return None

    async def search_grounding(self, query: str, rate_limit_key: str = "search") -> WebGroundingIntel:
        """Query Google Search grounding via Gemini Interactions API for entity/scam OSINT."""
        cache_key = f"search:{self.compute_hash(query)}"
        cached = await self._get_cached_async(cache_key, WebGroundingIntel)
        if cached is not None:
            return cached

        if await self._is_rate_limited_async(rate_limit_key):
            return WebGroundingIntel(searched=False, summary="", citations=[])

        client = self._get_client()
        if client is None:
            return WebGroundingIntel(searched=False, summary="", citations=[])

        settings = get_settings()
        prompt = (
            "Tìm kiếm và tóm tắt ngắn gọn (tối đa 3 câu tiếng Việt) thông tin uy tín hoặc "
            f"cảnh báo lừa đảo liên quan đến thực thể sau tại Việt Nam: {query}"
        )
        total_budget = min(settings.AI_TIMEOUT_SECONDS, 10.0)
        deadline = time.monotonic() + total_budget
        models = await self._ordered_models_async(settings)
        for idx, model in enumerate(models):
            remaining = deadline - time.monotonic()
            if remaining <= 0.5:
                break
            has_more = idx < len(models) - 1
            attempt_timeout = min(remaining, 6.0) if has_more else remaining
            kwargs: dict[str, Any] = {
                "model": model,
                "input": prompt,
                "tools": [{"type": "google_search"}],
                "store": False,
            }
            if model.startswith("gemini-2.5"):
                kwargs["api_version"] = "v1beta"
            try:
                interaction = await asyncio.wait_for(
                    client.aio.interactions.create(**kwargs),
                    timeout=attempt_timeout,
                )
                summary = getattr(interaction, "output_text", "") or ""
                citations: list[CitationItem] = []
                seen_urls: set[str] = set()

                for step in getattr(interaction, "steps", []) or []:
                    for block in getattr(step, "content", []) or []:
                        for ann in getattr(block, "annotations", []) or []:
                            url = getattr(ann, "url", None)
                            title = getattr(ann, "title", None) or "Nguồn tham khảo"
                            if url and url not in seen_urls:
                                seen_urls.add(url)
                                citations.append(CitationItem(title=title, url=url))

                result = WebGroundingIntel(
                    searched=True,
                    summary=summary.strip(),
                    citations=citations[:5],
                )
                await self._clear_degraded_async(model)
                await self._set_cached_async(cache_key, result)
                return result
            except Exception as exc:
                await self._mark_degraded_async(model)
                logger.warning(
                    "Gemini search grounding failed for model=%s (%s): %s",
                    model,
                    type(exc).__name__,
                    self._sanitize_error(exc, settings.GEMINI_API_KEY),
                )

        logger.warning("All Gemini models failed for search grounding")
        return WebGroundingIntel(searched=False, summary="", citations=[])

    def reset_state(self) -> None:
        """Clear in-memory cache, degraded models, and rate-limit windows (for tests)."""
        self._cache.clear()
        self._rate_windows.clear()
        self._degraded_models.clear()

    async def reset_state_async(self) -> None:
        """Clear both in-memory and Redis AI cache, degraded state, and rate-limit windows."""
        self.reset_state()
        client = get_redis()
        if client is not None and hasattr(client, "scan_iter"):
            try:
                keys = [key async for key in client.scan_iter(match="wp:ai:*")]
                if keys:
                    await client.delete(*keys)
            except Exception as exc:
                logger.warning("Redis AI state reset failed: %s", exc)


_gemini_client = GeminiAIClient()


def get_gemini_client() -> GeminiAIClient:
    """Return global GeminiAIClient singleton."""
    return _gemini_client
