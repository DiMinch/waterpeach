"""End-to-end backend scenario run against a live waterpeach API (HTTP + WebSocket).

Usage (from waterpeach-api/, with the API already running):
    python scripts/e2e_scenarios.py --base-url http://127.0.0.1:8765 --out ../docs/test-reports

Walks the 3 demo scenarios from the Proposal across all 3 roles (Bác Minh, Anh Nam, Chị Linh),
plus B2B, Trusted Circle, Privacy-First and error cases. Realtime events are captured on two
WebSocket connections (all roles, guardian only). Writes ``<out>/backend-e2e-<label>.json`` and
``.md`` and exits non-zero if any check fails. The run resets demo data first and last.
"""

import argparse
import asyncio
import json
import sys
import time
from dataclasses import asdict, dataclass, field
from datetime import datetime
from pathlib import Path
from typing import Any

import httpx
import websockets

VICTIM, GUARDIAN, OPS = "usr_minh_01", "usr_nam_02", "usr_linh_03"
SEED_BALANCE = 85_000_000
FAMILIAR_ACCOUNT = "1903456789012"  # seeded completed recipient
SCENARIO1_ACCOUNT = "190388889999"
B2B_KEY_DEFAULT = "wp_dev_b2b_api_key"


@dataclass
class Check:
    section: str
    name: str
    passed: bool
    detail: str = ""


@dataclass
class Call:
    method: str
    path: str
    status: int
    ms: float


@dataclass
class Run:
    base_url: str
    label: str
    started_at: str
    checks: list[Check] = field(default_factory=list)
    calls: list[Call] = field(default_factory=list)
    events_all: list[dict[str, Any]] = field(default_factory=list)
    events_guardian: list[dict[str, Any]] = field(default_factory=list)
    ai_fallback: dict[str, bool] = field(default_factory=dict)
    samples: dict[str, Any] = field(default_factory=dict)


class Scenarios:
    def __init__(
        self, client: httpx.AsyncClient, run: Run, b2b_key: str, tokens: dict[str, str]
    ) -> None:
        self.c = client
        self.run = run
        self.b2b_key = b2b_key
        self.tokens = tokens
        self.section = ""

    def hdr(self, role: str) -> dict[str, str]:
        return {"Authorization": f"Bearer {self.tokens[role]}"}

    # ------------------------------------------------------------------ helpers
    def check(self, name: str, ok: bool, detail: Any = "") -> bool:
        self.run.checks.append(Check(self.section, name, bool(ok), str(detail)[:300]))
        print(f"  [{'PASS' if ok else 'FAIL'}] {name}" + (f" -- {detail}" if not ok else ""))
        return bool(ok)

    async def req(self, method: str, path: str, **kw: Any) -> httpx.Response:
        t0 = time.perf_counter()
        r = await self.c.request(method, path, **kw)
        self.run.calls.append(Call(method, path, r.status_code, (time.perf_counter() - t0) * 1000))
        return r

    async def get(self, path: str, **kw: Any) -> httpx.Response:
        return await self.req("GET", path, **kw)

    async def post(self, path: str, **kw: Any) -> httpx.Response:
        return await self.req("POST", path, **kw)

    def events_since(self, mark: int) -> list[str]:
        return [e["event"] for e in self.run.events_all[mark:]]

    async def settle(self) -> None:
        await asyncio.sleep(0.4)  # let WebSocket frames arrive

    async def balance(self) -> int:
        return (
            await self.get(f"/api/v1/users/{VICTIM}/profile", headers=self.hdr("victim"))
        ).json()["balance"]

    async def transfer(self, account: str, amount: int, **extra: Any) -> dict[str, Any]:
        body = {
            "sender_id": VICTIM,
            "recipient_name": extra.pop("name", "NGUOI NHAN"),
            "recipient_account": account,
            "recipient_bank": "Techcombank",
            "amount": amount,
            "transfer_note": extra.pop("note", "chuyen tien"),
            **extra,
        }
        r = await self.post("/api/v1/transactions/transfer", json=body, headers=self.hdr("victim"))
        return {"status_code": r.status_code, **r.json()}

    # ------------------------------------------------------------------ sections
    async def health(self) -> None:
        self.section = "0. Health"
        r = await self.get("/health")
        self.check("GET /health -> 200 ok", r.status_code == 200 and r.json()["status"] == "ok")
        r = await self.get("/health/ready")
        body = r.json()
        self.check("GET /health/ready -> database ok", body["checks"]["database"] == "ok", body)
        self.run.samples["ready"] = body

    async def reset(self) -> None:
        self.section = "1. Demo reset"
        mark = len(self.run.events_all)
        body = (await self.post("/api/v1/demo/reset")).json()
        self.check(
            "reset returns seed counts",
            body.get("reset") is True and body.get("users", 0) >= 3 and body.get("transactions", 0) >= 3,
            body,
        )
        self.check("victim balance back to seed 85,000,000", await self.balance() == SEED_BALANCE)
        await self.settle()
        self.check("DEMO_DATA_RESET broadcast", "DEMO_DATA_RESET" in self.events_since(mark))

    async def scenario1(self) -> None:
        self.section = "2. Scenario 1 - police impersonation scam (block)"
        mark = len(self.run.events_all)
        r = await self.post("/api/v1/demo/scenario/1")
        tx = r.json()["transaction"]
        tx_id = tx["tx_id"]
        self.run.ai_fallback["risk_engine (scenario 1)"] = tx["ai_analysis"].get("used_fallback")
        self.run.samples["scenario1_transaction"] = tx
        self.check("transfer enters cooling_off", tx["status"] == "cooling_off", tx["status"])
        self.check(
            "risk level HIGH/CRITICAL",
            tx["ai_analysis"]["risk_level"] in {"HIGH", "CRITICAL"},
            tx["ai_analysis"]["risk_level"],
        )
        self.check("guardian notified", tx["guardian_notified"] is True)
        self.check("cooling-off expiry set", tx["cooling_off_expires_at"] is not None)
        self.check("funds held from balance", await self.balance() == SEED_BALANCE - 25_000_000)
        await self.settle()
        ev = self.events_since(mark)
        self.check("TX_COOLING_OFF_TRIGGERED broadcast", "TX_COOLING_OFF_TRIGGERED" in ev, ev)
        self.check(
            "no Ops escalation yet (guardian decides first)",
            "OPS_INCIDENT_ESCALATED" not in ev,
            ev,
        )

        r = await self.get(
            "/api/v1/guardian/alerts", params={"guardian_id": GUARDIAN}, headers=self.hdr("guardian")
        )
        alerts = r.json()["alerts"]
        self.run.samples["guardian_alerts"] = alerts
        self.check("Anh Nam sees the alert", any(a["tx_id"] == tx_id for a in alerts))
        self.check("Privacy-First: no 'balance' in guardian alerts", "balance" not in r.text)
        self.check(
            "Privacy-First: no normal completed tx in guardian alerts",
            all(a["status"] != "completed" for a in alerts),
        )

        mark = len(self.run.events_all)
        r = await self.post(
            f"/api/v1/guardian/transactions/{tx_id}/decision",
            json={"guardian_id": GUARDIAN, "decision": "flag_scam", "note": "Bố đang bị lừa"},
            headers=self.hdr("guardian"),
        )
        d = r.json()
        self.check("flag_scam -> blocked", d["status"] == "blocked", d)
        self.check("held funds refunded", await self.balance() == SEED_BALANCE)
        await self.settle()
        ev = self.events_since(mark)
        self.check("GUARDIAN_DECISION_MADE broadcast", "GUARDIAN_DECISION_MADE" in ev, ev)
        self.check("flag_scam escalates to Ops (OPS_INCIDENT_ESCALATED)", "OPS_INCIDENT_ESCALATED" in ev, ev)

        q = (await self.get("/api/v1/ops/incidents", headers=self.hdr("fraud_ops"))).json()
        self.check("Chị Linh's queue has the incident", any(i["tx_id"] == tx_id for i in q["incidents"]))
        brief = (
            await self.get(f"/api/v1/ops/incidents/{tx_id}/brief", headers=self.hdr("fraud_ops"))
        ).json()
        self.run.ai_fallback["ops_copilot (brief)"] = brief.get("used_fallback")
        self.run.samples["scenario1_brief"] = brief
        self.check("AI Case Brief has summary", bool(brief["case_summary"]))
        cop = brief["deescalation_copilot"]
        self.check(
            "De-escalation Copilot has call script + questions",
            bool(cop.get("call_script")) and len(cop.get("verification_questions", [])) >= 1,
        )

        mark = len(self.run.events_all)
        r = await self.post(
            f"/api/v1/ops/incidents/{tx_id}/action",
            json={
                "ops_id": OPS,
                "action": "blacklist_recipient",
                "add_to_blacklist": True,
                "notes": "Xác nhận giả danh công an",
            },
            headers=self.hdr("fraud_ops"),
        )
        a = r.json()
        self.check("ops action -> confirmed_fraud", a["transaction"]["ops_decision"] == "confirmed_fraud", a.get("transaction"))
        self.check(
            "recipient confirmed_blacklisted",
            (a.get("blacklist_entry") or {}).get("status") == "confirmed_blacklisted",
            a.get("blacklist_entry"),
        )
        self.check("incident report generated", bool(a["incident_report"].get("report_id")))
        await self.settle()
        self.check("OPS_CONTAINMENT_EXECUTED broadcast", "OPS_CONTAINMENT_EXECUTED" in self.events_since(mark))

        r = await self.post(
            f"/api/v1/ops/incidents/{tx_id}/action",
            json={"ops_id": OPS, "action": "export_report"},
            headers=self.hdr("fraud_ops"),
        )
        self.check("export_report keeps status blocked", r.json()["transaction"]["status"] == "blocked")
        r = await self.post(
            f"/api/v1/ops/incidents/{tx_id}/action",
            json={"ops_id": GUARDIAN, "action": "cancel_and_refund"},
            headers=self.hdr("guardian"),
        )
        self.check("non-Ops action -> 403 ROLE_NOT_ALLOWED", r.status_code == 403, r.status_code)

        mark = len(self.run.events_all)
        retry = await self.transfer(SCENARIO1_ACCOUNT, 5_000_000, name="NGUYEN VAN A")
        self.check(
            "repeat transfer to blacklisted account blocked instantly",
            retry["status"] == "blocked" and retry.get("blacklist_hit") is True,
            {k: retry.get(k) for k in ("status", "blacklist_hit")},
        )
        self.check("blocked transfer debits nothing", await self.balance() == SEED_BALANCE)
        await self.settle()
        ev = self.events_since(mark)
        self.check("blacklist block escalates to Ops", "OPS_INCIDENT_ESCALATED" in ev, ev)

    async def scenario2(self) -> None:
        self.section = "3. Scenario 2 - legitimate purchase (false-positive reduction)"
        before = (await self.get("/api/v1/ops/incidents", headers=self.hdr("fraud_ops"))).json()["stats"]
        tx = (await self.post("/api/v1/demo/scenario/2")).json()["transaction"]
        tx_id = tx["tx_id"]
        self.run.samples["scenario2_transaction"] = tx
        self.check("large new-recipient transfer enters cooling_off", tx["status"] == "cooling_off", tx["status"])

        mark = len(self.run.events_all)
        r = await self.post(
            f"/api/v1/guardian/transactions/{tx_id}/decision",
            json={"guardian_id": GUARDIAN, "decision": "approve_safe"},
            headers=self.hdr("guardian"),
        )
        d = r.json()
        self.check("approve_safe -> released", d["status"] == "released", d)
        self.check("Ops case auto-closed (false_positive)", d["ops_decision"] == "false_positive", d)
        self.check("money settled to recipient", await self.balance() == SEED_BALANCE - 18_000_000)
        after = (await self.get("/api/v1/ops/incidents", headers=self.hdr("fraud_ops"))).json()["stats"]
        self.run.samples["ops_stats"] = after
        self.check(
            "auto_resolved_count increased",
            after["auto_resolved_count"] == before["auto_resolved_count"] + 1,
            {"before": before, "after": after},
        )
        self.check("false_positive_reduction_pct > 0", after["false_positive_reduction_pct"] > 0, after)
        await self.settle()
        self.check("GUARDIAN_DECISION_MADE broadcast", "GUARDIAN_DECISION_MADE" in self.events_since(mark))

        r = await self.post(
            f"/api/v1/guardian/transactions/{tx_id}/decision",
            json={"guardian_id": GUARDIAN, "decision": "flag_scam"},
            headers=self.hdr("guardian"),
        )
        self.check("decision on released tx -> 409 TX_NOT_PENDING", r.status_code == 409, r.text)
        r = await self.post(
            f"/api/v1/ops/incidents/{tx_id}/action",
            json={"ops_id": OPS, "action": "cancel_and_refund"},
            headers=self.hdr("fraud_ops"),
        )
        self.check("Ops cancel on released tx -> 409 TX_ALREADY_RESOLVED", r.status_code == 409, r.text)

    async def scenario3(self) -> None:
        self.section = "4. Scenario 3 - shipper/tax SMS scam check"
        mark = len(self.run.events_all)
        rep = (await self.post("/api/v1/demo/scenario/3")).json()["scam_report"]
        self.run.ai_fallback["scam_analyzer (scenario 3)"] = rep.get("used_fallback")
        self.run.samples["scenario3_report"] = rep
        self.check("verdict is scam/suspicious", rep["verdict"] != "SAFE", rep["verdict"])
        self.check("risk_score >= 70", rep["risk_score"] >= 70, rep["risk_score"])
        ents = rep["extracted_entities"]
        self.check(
            "entities extracted (url/phone/account)",
            bool(ents.get("urls")) and bool(ents.get("phones")) and bool(ents.get("bank_accounts")),
            ents,
        )
        self.check("entities pushed to blacklist", rep["blacklisted_entities_count"] >= 1, rep["blacklisted_entities_count"])
        self.check("shared to family", rep["shared_to_family"] is True)
        await self.settle()
        self.check("FAMILY_SCAM_ALERT_SHARED broadcast", "FAMILY_SCAM_ALERT_SHARED" in self.events_since(mark))

        feed = (
            await self.get(
                "/api/v1/family/safety-feed",
                params={"family_member_id": GUARDIAN},
                headers=self.hdr("guardian"),
            )
        ).json()
        self.check(
            "Anh Nam's safety feed shows the report",
            any(rep["report_id"] in json.dumps(i) for i in feed["items"]),
        )
        bl = (
            await self.get(
                "/api/v1/ops/blacklist", params={"status": "suspected"}, headers=self.hdr("fraud_ops")
            )
        ).json()
        values = {e["entity_value"] for e in bl["entries"]}
        self.check("phone 0987654321 is suspected in blacklist", "0987654321" in values, sorted(values))

        r = await self.post(
            "/api/v1/scam-check/analyze",
            data={"submitted_by": VICTIM, "raw_text": "Chúc mừng sinh nhật bố, tối nay cả nhà ăn cơm nhé!"},
            headers=self.hdr("victim"),
        )
        benign = r.json()
        self.run.samples["benign_scam_check"] = {k: benign.get(k) for k in ("verdict", "risk_score", "used_fallback")}
        self.check("benign message not flagged as scam", benign.get("verdict") != "SCAM", benign.get("verdict"))
        r = await self.post(
            "/api/v1/scam-check/analyze", data={"submitted_by": VICTIM}, headers=self.hdr("victim")
        )
        self.check("empty scam check -> 400", r.status_code == 400, r.status_code)

    async def hold_and_low_risk(self) -> None:
        self.section = "5. Hold-verify, low-risk transfer and Privacy-First"
        tx = await self.transfer("0451000999888", 12_000_000, name="TRAN VAN B", note="Chuyen gap")
        if self.check("new 12M transfer enters cooling_off", tx["status"] == "cooling_off", tx.get("status")):
            r = await self.post(
                f"/api/v1/guardian/transactions/{tx['tx_id']}/decision",
                json={"guardian_id": GUARDIAN, "decision": "hold_verify"},
                headers=self.hdr("guardian"),
            )
            d = r.json()
            self.check("hold_verify keeps cooling_off", d["status"] == "cooling_off", d)
            self.check(
                "hold_verify extends expiry",
                d["cooling_off_expires_at"] > tx["cooling_off_expires_at"],
                (tx["cooling_off_expires_at"], d["cooling_off_expires_at"]),
            )
            self.check("hold_verify returns verification questions", len(d["suggested_verification_questions"]) >= 1)
        small = await self.transfer(FAMILIAR_ACCOUNT, 200_000, name="NGUYEN THI LAN", note="tien cho")
        self.check("small familiar transfer completes immediately", small["status"] == "completed", small.get("status"))
        alerts = (
            await self.get(
                "/api/v1/guardian/alerts",
                params={"guardian_id": GUARDIAN},
                headers=self.hdr("guardian"),
            )
        ).json()["alerts"]
        self.check(
            "completed transfer hidden from guardian",
            all(a["tx_id"] != small.get("tx_id") for a in alerts),
        )
        r = await self.post(
            f"/api/v1/guardian/transactions/{tx['tx_id']}/decision",
            json={"guardian_id": OPS, "decision": "approve_safe"},
            headers=self.hdr("fraud_ops"),
        )
        self.check("non-guardian decision rejected (403)", r.status_code == 403, r.status_code)
        big = await self.transfer(FAMILIAR_ACCOUNT, 10_000_000_000)
        self.check("insufficient balance -> 400", big["status_code"] == 400, big)

    async def lookup_and_circle(self) -> None:
        self.section = "6. Account lookup and Trusted Circle"
        r = await self.get(
            "/api/v1/transactions/lookup-account",
            params={"bank": "Techcombank", "account": SCENARIO1_ACCOUNT, "sender_id": VICTIM},
            headers=self.hdr("victim"),
        )
        lk = r.json()
        self.check("lookup flags blacklisted account", lk["blacklist_status"] == "confirmed_blacklisted", lk)
        self.check("lookup shows warning banner", bool(lk.get("warning_banner")))

        circle = (
            await self.get(
                "/api/v1/family/trusted-circle",
                params={"victim_id": VICTIM},
                headers=self.hdr("victim"),
            )
        ).json()
        self.check("trusted circle lists Anh Nam", any(m["guardian_id"] == GUARDIAN for m in circle["members"]))
        r = await self.post(
            "/api/v1/family/members",
            json={"victim_id": VICTIM, "guardian_name": "Chị Hoa", "guardian_phone": "0912345678", "relationship": "Con gái"},
            headers=self.hdr("victim"),
        )
        self.check("add member -> 201", r.status_code == 201, r.text)
        link_id = r.json().get("link_id") or r.json().get("id")
        r = await self.post(
            "/api/v1/family/members",
            json={"victim_id": VICTIM, "guardian_name": "Chị Hoa", "guardian_phone": "0912345678", "relationship": "Con gái"},
            headers=self.hdr("victim"),
        )
        self.check("duplicate member -> 409", r.status_code == 409, r.status_code)
        r = await self.req("DELETE", f"/api/v1/family/members/{link_id}", headers=self.hdr("victim"))
        self.check("remove member -> 200", r.status_code == 200, r.text)
        r = await self.req(
            "PUT",
            "/api/v1/family/settings",
            json={"victim_id": VICTIM, "protection_threshold": 3_000_000, "sensitive_hours_enabled": False},
            headers=self.hdr("victim"),
        )
        s = r.json()
        self.check(
            "settings updated",
            s.get("protection_threshold") == 3_000_000 and s.get("sensitive_hours_enabled") is False,
            s,
        )

    async def b2b(self) -> None:
        self.section = "7. B2B Partner Risk API"
        body = {
            "partner_tx_ref": "PARTNER-0001",
            "sender_id": VICTIM,
            "recipient_name": "NGUYEN VAN A",
            "recipient_account": SCENARIO1_ACCOUNT,
            "recipient_bank": "Techcombank",
            "amount": 9_000_000,
            "transfer_note": "nop tien xac minh",
        }
        r = await self.post("/api/v1/risk/evaluate", json=body)
        self.check("no X-API-Key -> 401", r.status_code == 401, r.status_code)
        r = await self.post("/api/v1/risk/evaluate", json=body, headers={"X-API-Key": "wrong"})
        self.check("wrong X-API-Key -> 401", r.status_code == 401, r.status_code)
        r = await self.post("/api/v1/risk/evaluate", json=body, headers={"X-API-Key": self.b2b_key})
        ev = r.json()
        self.run.samples["b2b_evaluate"] = ev
        self.check("valid key -> 200", r.status_code == 200, r.text)
        self.check("partner ref echoed", ev.get("partner_tx_ref") == "PARTNER-0001")
        self.check("blacklisted recipient -> blocked + blacklist_hit", ev.get("status") == "blocked" and ev.get("blacklist_hit") is True, ev)

    async def ai_direct(self) -> None:
        self.section = "8. AI direct endpoints"
        r = await self.post(
            "/api/v1/ai/verify-entity",
            json={"phone": "0987654321", "url": "http://thue-xacminh-vn.xyz"},
            headers=self.hdr("fraud_ops"),
        )
        self.check("POST /ai/verify-entity -> 200", r.status_code == 200, r.text[:200])
        if r.status_code == 200:
            self.run.ai_fallback["entity_verifier"] = r.json().get("used_fallback")

    def realtime_filter(self) -> None:
        self.section = "9. Realtime role filtering"
        names = [e["event"] for e in self.run.events_all]
        self.run.samples["event_counts"] = {n: names.count(n) for n in sorted(set(names))}
        self.check(
            "all 6 contract events observed",
            {
                "TX_COOLING_OFF_TRIGGERED",
                "GUARDIAN_DECISION_MADE",
                "OPS_INCIDENT_ESCALATED",
                "OPS_CONTAINMENT_EXECUTED",
                "FAMILY_SCAM_ALERT_SHARED",
                "DEMO_DATA_RESET",
            }
            <= set(names),
            sorted(set(names)),
        )
        self.check(
            "guardian socket only got guardian-targeted events",
            bool(self.run.events_guardian)
            and all("guardian" in e["target_roles"] for e in self.run.events_guardian),
        )
        self.check(
            "guardian socket missed fraud_ops-only events",
            len(self.run.events_guardian) < len(self.run.events_all),
            (len(self.run.events_guardian), len(self.run.events_all)),
        )


async def listen(url: str, sink: list[dict[str, Any]], ready: asyncio.Event) -> None:
    async with websockets.connect(url) as ws:
        ready.set()
        async for frame in ws:
            sink.append(json.loads(frame))


def write_reports(run: Run, out: Path) -> tuple[Path, Path]:
    out.mkdir(parents=True, exist_ok=True)
    stem = out / f"backend-e2e-{run.label}"
    data = asdict(run)
    stem.with_suffix(".json").write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")

    passed = sum(c.passed for c in run.checks)
    lines = [
        f"# Backend E2E scenario run: {run.label}",
        "",
        f"- Started: {run.started_at}",
        f"- Target: `{run.base_url}` (guardian socket: `{run.samples.get('guardian_socket')}`)",
        f"- Result: **{passed}/{len(run.checks)} checks passed**",
        f"- HTTP calls: {len(run.calls)}; slowest {max(c.ms for c in run.calls):.0f} ms",
        f"- Realtime events captured: {len(run.events_all)} (all roles), {len(run.events_guardian)} (guardian socket)",
        "",
        "## AI engines: used fallback?",
        "",
        "| Engine | used_fallback |",
        "|---|---|",
        *[f"| {k} | {v} |" for k, v in run.ai_fallback.items()],
        "",
        "## Checks",
    ]
    section = None
    for c in run.checks:
        if c.section != section:
            section = c.section
            lines += ["", f"### {section}", "", "| | Check | Detail |", "|---|---|---|"]
        detail = "" if c.passed else c.detail.replace("|", "\\|")
        lines.append(f"| {'✅' if c.passed else '❌'} | {c.name} | {detail} |")
    lines += [
        "",
        "## Realtime event counts",
        "",
        *[f"- `{k}`: {v}" for k, v in run.samples.get("event_counts", {}).items()],
        "",
        "## Sample AI output",
        "",
        "Scenario 1 risk analysis:",
        "```json",
        json.dumps(run.samples.get("scenario1_transaction", {}).get("ai_analysis", {}), ensure_ascii=False, indent=2),
        "```",
        "Scenario 3 scam report summary:",
        "```json",
        json.dumps(
            {k: run.samples.get("scenario3_report", {}).get(k) for k in ("verdict", "risk_score", "scam_category", "summary", "advice_for_family")},
            ensure_ascii=False,
            indent=2,
        ),
        "```",
        "",
        "## Slowest calls",
        "",
        "| Method | Path | Status | ms |",
        "|---|---|---|---|",
        *[f"| {c.method} | `{c.path}` | {c.status} | {c.ms:.0f} |" for c in sorted(run.calls, key=lambda c: -c.ms)[:10]],
        "",
    ]
    stem.with_suffix(".md").write_text("\n".join(lines), encoding="utf-8")
    return stem.with_suffix(".json"), stem.with_suffix(".md")


async def main() -> int:
    sys.stdout.reconfigure(encoding="utf-8")  # type: ignore[union-attr]
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--base-url", default="http://127.0.0.1:8765")
    parser.add_argument("--b2b-key", default=B2B_KEY_DEFAULT)
    parser.add_argument("--label", default="local")
    parser.add_argument("--out", default="../docs/test-reports")
    parser.add_argument(
        "--guardian-ws",
        default=None,
        help="Base URL of ANOTHER API instance for the guardian socket (tests Redis fan-out)",
    )
    args = parser.parse_args()

    run = Run(args.base_url, args.label, datetime.now().astimezone().isoformat(timespec="seconds"))
    async with httpx.AsyncClient(base_url=args.base_url, timeout=60) as client:
        tokens: dict[str, str] = {}
        for role, phone in (
            ("victim", "0901234567"),
            ("guardian", "0987001122"),
            ("fraud_ops", "0909888777"),
        ):
            auth_res = await client.post(
                "/api/v1/auth/login",
                json={"phone": phone, "password": "waterpeach-demo", "role": role},
            )
            auth_res.raise_for_status()
            tokens[role] = auth_res.json()["access_token"]

        ws_base = args.base_url.replace("http", "ws", 1) + f"/api/v1/ws/events?token={tokens['fraud_ops']}"
        guardian_base = args.guardian_ws or args.base_url
        guardian_ws = (
            guardian_base.replace("http", "ws", 1)
            + f"/api/v1/ws/events?role=guardian&token={tokens['guardian']}"
        )
        run.samples["guardian_socket"] = guardian_ws.split("?")[0] + "?role=guardian"
        ready_all, ready_g = asyncio.Event(), asyncio.Event()
        listeners = [
            asyncio.create_task(listen(ws_base, run.events_all, ready_all)),
            asyncio.create_task(listen(guardian_ws, run.events_guardian, ready_g)),
        ]
        await asyncio.wait_for(asyncio.gather(ready_all.wait(), ready_g.wait()), 10)

        s = Scenarios(client, run, args.b2b_key, tokens)
        for step in (s.health, s.reset, s.scenario1, s.scenario2, s.scenario3, s.hold_and_low_risk, s.lookup_and_circle, s.b2b, s.ai_direct):
            print(f"\n== {step.__name__}")
            try:
                await step()
            except Exception as exc:  # keep going so the report shows every section
                s.check(f"{step.__name__} crashed", False, repr(exc))
        await asyncio.sleep(0.5)
        s.realtime_filter()
        await s.post("/api/v1/demo/reset")

        for task in listeners:
            task.cancel()
    json_path, md_path = write_reports(run, Path(args.out))
    failed = [c for c in run.checks if not c.passed]
    print(f"\n{len(run.checks) - len(failed)}/{len(run.checks)} checks passed -> {md_path}")
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(asyncio.run(main()))
