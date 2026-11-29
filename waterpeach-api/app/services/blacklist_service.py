"""Threat Blacklist (Network Threat Intelligence) lookups and upserts.

``get_status`` sits on the transfer hot path, so it is cached in Redis (cache-aside, short TTL).
Writes delete the cached key; any Redis failure falls back to the database silently.
"""

import logging
import re

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.redis import get_redis
from app.models import ThreatBlacklist, new_id
from app.schemas.ai import ExtractedEntities
from app.schemas.common import BlacklistStatus, EntityType
from app.schemas.ops import BlacklistEntry

logger = logging.getLogger(__name__)

CACHE_PREFIX = "wp:bl:"
CACHE_TTL_SECONDS = 60

_STATUS_RANK = {
    BlacklistStatus.NONE: 0,
    BlacklistStatus.SUSPECTED: 1,
    BlacklistStatus.CONFIRMED_BLACKLISTED: 2,
}


def normalize_entity(entity_type: EntityType, value: str) -> str:
    value = value.strip()
    if entity_type == EntityType.URL:
        return value.lower().rstrip("/")
    digits = re.sub(r"\D", "", value)
    if entity_type == EntityType.PHONE and digits.startswith("84"):
        digits = "0" + digits[2:]
    return digits


def to_entry(row: ThreatBlacklist) -> BlacklistEntry:
    return BlacklistEntry(
        id=row.id,
        entity_type=EntityType(row.entity_type),
        entity_value=row.entity_value,
        report_count=row.report_count,
        scam_pattern=row.scam_pattern,
        status=BlacklistStatus(row.status),
        created_at=row.created_at,
        updated_at=row.updated_at,
    )


async def find(
    db: AsyncSession, entity_type: EntityType, value: str
) -> ThreatBlacklist | None:
    return await db.scalar(
        select(ThreatBlacklist).where(
            ThreatBlacklist.entity_type == entity_type.value,
            ThreatBlacklist.entity_value == normalize_entity(entity_type, value),
        )
    )


def cache_key(entity_type: EntityType, value: str) -> str:
    return f"{CACHE_PREFIX}{entity_type.value}:{normalize_entity(entity_type, value)}"


async def _cache_get(key: str) -> BlacklistStatus | None:
    client = get_redis()
    if client is None:
        return None
    try:
        cached = await client.get(key)
        return BlacklistStatus(cached) if cached else None
    except Exception as exc:  # cache must never break a transfer
        logger.warning("Blacklist cache read failed: %s", exc)
        return None


async def _cache_set(key: str, status: BlacklistStatus) -> None:
    client = get_redis()
    if client is None:
        return
    try:
        await client.set(key, status.value, ex=CACHE_TTL_SECONDS)
    except Exception as exc:
        logger.warning("Blacklist cache write failed: %s", exc)


async def _cache_delete(key: str) -> None:
    client = get_redis()
    if client is None:
        return
    try:
        await client.delete(key)
    except Exception as exc:
        logger.warning("Blacklist cache invalidation failed: %s", exc)


async def clear_cache() -> None:
    """Drop every cached blacklist status (used by the demo reset)."""
    client = get_redis()
    if client is None:
        return
    try:
        keys = [key async for key in client.scan_iter(match=f"{CACHE_PREFIX}*")]
        if keys:
            await client.delete(*keys)
    except Exception as exc:
        logger.warning("Blacklist cache clear failed: %s", exc)


async def get_status(db: AsyncSession, entity_type: EntityType, value: str) -> BlacklistStatus:
    key = cache_key(entity_type, value)
    cached = await _cache_get(key)
    if cached is not None:
        return cached
    row = await find(db, entity_type, value)
    status = BlacklistStatus(row.status) if row else BlacklistStatus.NONE
    await _cache_set(key, status)
    return status


async def upsert(
    db: AsyncSession,
    entity_type: EntityType,
    value: str,
    *,
    scam_pattern: str,
    status: BlacklistStatus,
    count_report: bool = True,
) -> ThreatBlacklist:
    """Insert or update an entity; status only ever escalates (suspected -> confirmed)."""
    row = await find(db, entity_type, value)
    if row is None:
        row = ThreatBlacklist(
            id=new_id("bl"),
            entity_type=entity_type.value,
            entity_value=normalize_entity(entity_type, value),
            report_count=1,
            scam_pattern=scam_pattern,
            status=status.value,
        )
        db.add(row)
    else:
        if count_report:
            row.report_count += 1
        if _STATUS_RANK[status] > _STATUS_RANK[BlacklistStatus(row.status)]:
            row.status = status.value
        row.scam_pattern = scam_pattern or row.scam_pattern
    await db.flush()
    await _cache_delete(cache_key(entity_type, value))
    return row


async def upsert_entities(
    db: AsyncSession, entities: ExtractedEntities, *, scam_pattern: str
) -> int:
    pairs = (
        [(EntityType.BANK_ACCOUNT, v) for v in entities.bank_accounts]
        + [(EntityType.PHONE, v) for v in entities.phones]
        + [(EntityType.URL, v) for v in entities.urls]
    )
    seen: set[tuple[EntityType, str]] = set()
    for entity_type, value in pairs:
        key = (entity_type, normalize_entity(entity_type, value))
        if not key[1] or key in seen:
            continue
        seen.add(key)
        await upsert(
            db, entity_type, value, scam_pattern=scam_pattern, status=BlacklistStatus.SUSPECTED
        )
    return len(seen)


async def list_entries(
    db: AsyncSession,
    *,
    entity_type: EntityType | None = None,
    status: BlacklistStatus | None = None,
    q: str | None = None,
) -> list[BlacklistEntry]:
    stmt = select(ThreatBlacklist).order_by(
        ThreatBlacklist.report_count.desc(), ThreatBlacklist.updated_at.desc()
    )
    if entity_type:
        stmt = stmt.where(ThreatBlacklist.entity_type == entity_type.value)
    if status:
        stmt = stmt.where(ThreatBlacklist.status == status.value)
    if q:
        stmt = stmt.where(ThreatBlacklist.entity_value.contains(q.strip().lower()))
    rows = (await db.scalars(stmt)).all()
    return [to_entry(r) for r in rows]
