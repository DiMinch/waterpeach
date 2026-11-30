import asyncio
import hashlib
import logging
import time
from collections import defaultdict, deque
from typing import Any, TypeVar

from google import genai
from pydantic import BaseModel

from app.core.config import Settings, get_settings
from app.schemas.ai import CitationItem, WebGroundingIntel

logger = logging.getLogger(__name__)
SchemaT = TypeVar("SchemaT", bound=BaseModel)
_MODEL_COOLDOWN_SECONDS = 60.0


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

    def _get_client(self) -> genai.Client | None:
        settings = get_settings()
        if not settings.GEMINI_API_KEY:
            return None
        if self._sdk_client is None:
            self._sdk_client = genai.Client(api_key=settings.GEMINI_API_KEY)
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

    def _set_cached(self, cache_key: str, value: BaseModel) -> None:
        self._cache[cache_key] = (time.monotonic(), value)

    async def generate_structured(
        self,
        *,
        system_instruction: str,
        input_content: str | list[dict[str, Any]],
        schema_cls: type[SchemaT],
        cache_key: str | None = None,
        rate_limit_key: str = "global",
        timeout_seconds: float | None = None,
    ) -> SchemaT | None:
        """Call Gemini Generate Content with structured output; return None on fallback trigger."""
        if cache_key:
            cached = self._get_cached(cache_key, schema_cls)
            if cached is not None:
                return cached

        if self._is_rate_limited(rate_limit_key):
            return None

        client = self._get_client()
        if client is None:
            return None

        settings = get_settings()
        models = self._ordered_models(settings)
        for idx, model in enumerate(models):
            has_more = idx < len(models) - 1
            attempt_timeout = (
                min(settings.AI_TIMEOUT_SECONDS, 6.0) if has_more else settings.AI_TIMEOUT_SECONDS
            )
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
                    self._degraded_models[model] = time.monotonic() + _MODEL_COOLDOWN_SECONDS
                    logger.warning("Gemini structured call returned empty output_text for model=%s", model)
                    continue
                parsed = schema_cls.model_validate_json(output_text)
                self._degraded_models.pop(model, None)
                if cache_key:
                    self._set_cached(cache_key, parsed)
                return parsed
            except Exception as exc:
                self._degraded_models[model] = time.monotonic() + _MODEL_COOLDOWN_SECONDS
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
        cached = self._get_cached(cache_key, WebGroundingIntel)
        if cached is not None:
            return cached

        if self._is_rate_limited(rate_limit_key):
            return WebGroundingIntel(searched=False, summary="", citations=[])

        client = self._get_client()
        if client is None:
            return WebGroundingIntel(searched=False, summary="", citations=[])

        settings = get_settings()
        prompt = (
            "Tìm kiếm và tóm tắt ngắn gọn (tối đa 3 câu tiếng Việt) thông tin uy tín hoặc "
            f"cảnh báo lừa đảo liên quan đến thực thể sau tại Việt Nam: {query}"
        )
        models = self._ordered_models(settings)
        for idx, model in enumerate(models):
            has_more = idx < len(models) - 1
            attempt_timeout = (
                min(settings.AI_TIMEOUT_SECONDS, 6.0) if has_more else settings.AI_TIMEOUT_SECONDS
            )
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
                self._degraded_models.pop(model, None)
                self._set_cached(cache_key, result)
                return result
            except Exception as exc:
                self._degraded_models[model] = time.monotonic() + _MODEL_COOLDOWN_SECONDS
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


_gemini_client = GeminiAIClient()


def get_gemini_client() -> GeminiAIClient:
    """Return global GeminiAIClient singleton."""
    return _gemini_client
