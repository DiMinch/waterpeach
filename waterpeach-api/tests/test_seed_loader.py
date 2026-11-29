"""Validation of app/seed_data/demo_seed.json (people edit it by hand)."""

import copy
import json
from datetime import timedelta
from pathlib import Path
from typing import Any

import pytest

from app.models import utcnow
from app.services.seed_loader import SeedDataError, build_seed_rows, load_seed_file


def seed() -> dict[str, Any]:
    return copy.deepcopy(load_seed_file())


def test_bundled_seed_is_valid_and_keeps_demo_invariants() -> None:
    data = seed()
    rows = build_seed_rows(data)
    assert rows.counts() == {name: len(data[name]) for name in rows.counts()}
    minh = next(u for u in data["users"] if u["id"] == "usr_minh_01")
    assert minh["balance"] == 85_000_000
    # Scenario 3 must discover these itself; seeding them would change the demo story.
    blob = json.dumps(data)
    for reserved in ("190388889999", "0987654321", "thue-xacminh-vn.xyz"):
        assert reserved not in blob


def test_relative_times_become_timestamps() -> None:
    now = utcnow()
    rows = build_seed_rows(seed(), now=now)
    by_id = {t.id: t for t in rows.rows["transactions"]}
    assert by_id["tx_seed_01"].created_at == now - timedelta(days=2)
    assert by_id["tx_hist_03"].created_at == now - timedelta(hours=20)
    assert by_id["tx_hist_03"].updated_at == by_id["tx_hist_03"].created_at
    assert by_id["tx_hist_01"].ai_analysis_json["risk_level"] == "CRITICAL"


@pytest.mark.parametrize(
    ("mutate", "message"),
    [
        (lambda d: d["users"][0].update(nickname="x"), "unknown field 'nickname'"),
        (lambda d: d["users"][2].update(role="admin"), "'role' must be one of"),
        (lambda d: d["transactions"][0].update(status="cooling_off"), "do not seed cooling_off"),
        (lambda d: d["transactions"][0].update(sender_id="usr_nam_02"), "sender must be a victim"),
        (lambda d: d["family_links"][0].update(guardian_id="usr_ghost"), "is not a user"),
        (lambda d: d["threat_blacklist"].append(dict(d["threat_blacklist"][0])), "duplicate ids"),
        (lambda d: d["scam_reports"][0].pop("id"), "needs an 'id'"),
        (lambda d: d.pop("scam_reports"), "missing sections"),
    ],
)
def test_invalid_seed_is_rejected(mutate: Any, message: str, tmp_path: Path) -> None:
    data = seed()
    mutate(data)
    with pytest.raises(SeedDataError, match=message):
        if "scam_reports" not in data:  # section checks happen when the file is read
            path = tmp_path / "seed.json"
            path.write_text(json.dumps(data), encoding="utf-8")
            load_seed_file(path)
        else:
            build_seed_rows(data)


def test_unreadable_seed_file(tmp_path: Path) -> None:
    bad = tmp_path / "bad.json"
    bad.write_text("{not json", encoding="utf-8")
    with pytest.raises(SeedDataError, match="Cannot read seed file"):
        load_seed_file(bad)
