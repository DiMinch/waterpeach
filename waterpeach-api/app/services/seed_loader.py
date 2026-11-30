"""Load the demo dataset (``app/seed_data/demo_seed.json``) into ORM rows.

The JSON is the single source of truth for demo data: ``POST /demo/reset`` and
``scripts/seed_db.py`` both use it. Times are relative (``days_ago`` / ``hours_ago``) so the
data always looks recent. Unknown keys are rejected so typos fail loudly instead of silently
dropping a column.
"""

import json
from dataclasses import dataclass
from datetime import datetime, timedelta
from functools import lru_cache
from pathlib import Path
from typing import Any

from sqlalchemy.orm import DeclarativeBase

from app.core.auth import hash_password
from app.models import FamilyLink, ScamReport, ThreatBlacklist, Transaction, User, utcnow
from app.schemas.ai import GuardianDecision, ScamVerdict, TransactionStatus
from app.schemas.common import BlacklistStatus, EntityType, OpsDecision, UserRole

SEED_FILE = Path(__file__).resolve().parents[1] / "seed_data" / "demo_seed.json"

# JSON key -> model attribute, for keys whose names differ.
_RENAMES = {"ai_analysis": "ai_analysis_json", "extracted_entities": "extracted_entities_json"}
_TIME_KEYS = {"days_ago", "hours_ago"}
# Demo passwords are stored in plain text in the JSON and hashed on load.
_PASSWORD_KEY = "password"
_ENUMS: dict[str, dict[str, type]] = {
    "users": {"role": UserRole},
    "transactions": {
        "status": TransactionStatus,
        "guardian_decision": GuardianDecision,
        "ops_decision": OpsDecision,
    },
    "scam_reports": {"ai_verdict": ScamVerdict},
    "threat_blacklist": {"entity_type": EntityType, "status": BlacklistStatus},
}
# Insert order respects foreign keys; delete in reverse.
TABLES: tuple[tuple[str, type[DeclarativeBase]], ...] = (
    ("users", User),
    ("family_links", FamilyLink),
    ("transactions", Transaction),
    ("scam_reports", ScamReport),
    ("threat_blacklist", ThreatBlacklist),
)


class SeedDataError(ValueError):
    """The seed file is malformed (unknown key, bad enum, missing reference...)."""


@dataclass(frozen=True)
class SeedRows:
    rows: dict[str, list[Any]]

    def counts(self) -> dict[str, int]:
        return {name: len(items) for name, items in self.rows.items()}

    def all(self) -> list[Any]:
        return [row for name, _ in TABLES for row in self.rows[name]]


@lru_cache
def load_seed_file(path: Path = SEED_FILE) -> dict[str, Any]:
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as exc:
        raise SeedDataError(f"Cannot read seed file {path}: {exc}") from exc
    missing = [name for name, _ in TABLES if name not in data]
    if missing:
        raise SeedDataError(f"Seed file is missing sections: {missing}")
    return data


def _timestamp(record: dict[str, Any], now: datetime) -> datetime:
    return now - timedelta(
        days=float(record.get("days_ago", 0)), hours=float(record.get("hours_ago", 0))
    )


def _build(table: str, model: type[DeclarativeBase], record: dict[str, Any], now: datetime) -> Any:
    columns = set(model.__table__.columns.keys())
    where = f"{table}[{record.get('id', '?')}]"
    kwargs: dict[str, Any] = {}
    for key, value in record.items():
        if key in _TIME_KEYS:
            continue
        if key == _PASSWORD_KEY and table == "users":
            if not isinstance(value, str) or len(value) < 6:
                raise SeedDataError(f"{where}: password must be at least 6 characters")
            kwargs["password_hash"] = _demo_password_hash(value)
            continue
        attr = _RENAMES.get(key, key)
        if attr not in columns:
            raise SeedDataError(f"{where}: unknown field '{key}'")
        enum = _ENUMS.get(table, {}).get(attr)
        if enum is not None and value not in {member.value for member in enum}:
            raise SeedDataError(f"{where}: '{key}' must be one of {[m.value for m in enum]}")
        kwargs[attr] = value
    if "id" not in kwargs:
        raise SeedDataError(f"{table}: every record needs an 'id'")
    created_at = _timestamp(record, now)
    kwargs["created_at"] = created_at
    if "updated_at" in columns:
        kwargs["updated_at"] = created_at
    return model(**kwargs)


@lru_cache
def _demo_password_hash(password: str) -> str:
    """Hash each distinct demo password once per process (reset runs often in tests/demos)."""
    return hash_password(password)


def _check_references(data: dict[str, Any]) -> None:
    users = {u["id"]: u for u in data["users"]}
    for name, _ in TABLES:
        ids = [r.get("id") for r in data[name]]
        dupes = {i for i in ids if ids.count(i) > 1}
        if dupes:
            raise SeedDataError(f"{name}: duplicate ids {sorted(dupes)}")
    refs = (
        ("family_links", "victim_id"),
        ("family_links", "guardian_id"),
        ("transactions", "sender_id"),
        ("scam_reports", "submitted_by"),
    )
    for table, key in refs:
        for record in data[table]:
            if record.get(key) not in users:
                raise SeedDataError(
                    f"{table}[{record.get('id')}]: {key} '{record.get(key)}' is not a user"
                )
    for tx in data["transactions"]:
        if users[tx["sender_id"]].get("role") != UserRole.VICTIM.value:
            raise SeedDataError(f"transactions[{tx['id']}]: sender must be a victim")
        if tx.get("status") == TransactionStatus.COOLING_OFF.value:
            raise SeedDataError(
                f"transactions[{tx['id']}]: do not seed cooling_off (its countdown would be stale)"
            )


def build_seed_rows(data: dict[str, Any] | None = None, now: datetime | None = None) -> SeedRows:
    """Validate the dataset and turn it into fresh (unsaved) ORM objects."""
    data = data if data is not None else load_seed_file()
    _check_references(data)
    now = now or utcnow()
    return SeedRows(
        rows={
            name: [_build(name, model, record, now) for record in data[name]]
            for name, model in TABLES
        }
    )
