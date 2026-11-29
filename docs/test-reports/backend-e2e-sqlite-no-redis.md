# Backend E2E scenario run: sqlite-no-redis

- Started: 2026-11-29T13:27:08+07:00
- Target: `http://127.0.0.1:8765` (guardian socket: `ws://127.0.0.1:8765/api/v1/ws/events`)
- Result: **74/74 checks passed**
- HTTP calls: 45; slowest 44 ms
- Realtime events captured: 13 (all roles), 12 (guardian socket)

## AI engines: used fallback?

| Engine | used_fallback |
|---|---|
| risk_engine (scenario 1) | True |
| ops_copilot (brief) | True |
| scam_analyzer (scenario 3) | True |
| entity_verifier | None |

## Checks

### 0. Health

| | Check | Detail |
|---|---|---|
| ✅ | GET /health -> 200 ok |  |
| ✅ | GET /health/ready -> database ok |  |

### 1. Demo reset

| | Check | Detail |
|---|---|---|
| ✅ | reset returns 3 users / 3 transactions |  |
| ✅ | victim balance back to seed 85,000,000 |  |
| ✅ | DEMO_DATA_RESET broadcast |  |

### 2. Scenario 1 - police impersonation scam (block)

| | Check | Detail |
|---|---|---|
| ✅ | transfer enters cooling_off |  |
| ✅ | risk level HIGH/CRITICAL |  |
| ✅ | guardian notified |  |
| ✅ | cooling-off expiry set |  |
| ✅ | funds held from balance |  |
| ✅ | TX_COOLING_OFF_TRIGGERED broadcast |  |
| ✅ | no Ops escalation yet (guardian decides first) |  |
| ✅ | Anh Nam sees the alert |  |
| ✅ | Privacy-First: no 'balance' in guardian alerts |  |
| ✅ | Privacy-First: no normal completed tx in guardian alerts |  |
| ✅ | flag_scam -> blocked |  |
| ✅ | held funds refunded |  |
| ✅ | GUARDIAN_DECISION_MADE broadcast |  |
| ✅ | flag_scam escalates to Ops (OPS_INCIDENT_ESCALATED) |  |
| ✅ | Chị Linh's queue has the incident |  |
| ✅ | AI Case Brief has summary |  |
| ✅ | De-escalation Copilot has call script + questions |  |
| ✅ | ops action -> confirmed_fraud |  |
| ✅ | recipient confirmed_blacklisted |  |
| ✅ | incident report generated |  |
| ✅ | OPS_CONTAINMENT_EXECUTED broadcast |  |
| ✅ | export_report keeps status blocked |  |
| ✅ | non-Ops action -> 403 ROLE_NOT_ALLOWED |  |
| ✅ | repeat transfer to blacklisted account blocked instantly |  |
| ✅ | blocked transfer debits nothing |  |
| ✅ | blacklist block escalates to Ops |  |

### 3. Scenario 2 - legitimate purchase (false-positive reduction)

| | Check | Detail |
|---|---|---|
| ✅ | large new-recipient transfer enters cooling_off |  |
| ✅ | approve_safe -> released |  |
| ✅ | Ops case auto-closed (false_positive) |  |
| ✅ | money settled to recipient |  |
| ✅ | auto_resolved_count increased |  |
| ✅ | false_positive_reduction_pct > 0 |  |
| ✅ | GUARDIAN_DECISION_MADE broadcast |  |
| ✅ | decision on released tx -> 409 TX_NOT_PENDING |  |
| ✅ | Ops cancel on released tx -> 409 TX_ALREADY_RESOLVED |  |

### 4. Scenario 3 - shipper/tax SMS scam check

| | Check | Detail |
|---|---|---|
| ✅ | verdict is scam/suspicious |  |
| ✅ | risk_score >= 70 |  |
| ✅ | entities extracted (url/phone/account) |  |
| ✅ | entities pushed to blacklist |  |
| ✅ | shared to family |  |
| ✅ | FAMILY_SCAM_ALERT_SHARED broadcast |  |
| ✅ | Anh Nam's safety feed shows the report |  |
| ✅ | phone 0987654321 is suspected in blacklist |  |
| ✅ | benign message not flagged as scam |  |
| ✅ | empty scam check -> 400 |  |

### 5. Hold-verify, low-risk transfer and Privacy-First

| | Check | Detail |
|---|---|---|
| ✅ | new 12M transfer enters cooling_off |  |
| ✅ | hold_verify keeps cooling_off |  |
| ✅ | hold_verify extends expiry |  |
| ✅ | hold_verify returns verification questions |  |
| ✅ | small familiar transfer completes immediately |  |
| ✅ | completed transfer hidden from guardian |  |
| ✅ | non-guardian decision rejected (403) |  |
| ✅ | insufficient balance -> 400 |  |

### 6. Account lookup and Trusted Circle

| | Check | Detail |
|---|---|---|
| ✅ | lookup flags blacklisted account |  |
| ✅ | lookup shows warning banner |  |
| ✅ | trusted circle lists Anh Nam |  |
| ✅ | add member -> 201 |  |
| ✅ | duplicate member -> 409 |  |
| ✅ | remove member -> 200 |  |
| ✅ | settings updated |  |

### 7. B2B Partner Risk API

| | Check | Detail |
|---|---|---|
| ✅ | no X-API-Key -> 401 |  |
| ✅ | wrong X-API-Key -> 401 |  |
| ✅ | valid key -> 200 |  |
| ✅ | partner ref echoed |  |
| ✅ | blacklisted recipient -> blocked + blacklist_hit |  |

### 8. AI direct endpoints

| | Check | Detail |
|---|---|---|
| ✅ | POST /ai/verify-entity -> 200 |  |

### 9. Realtime role filtering

| | Check | Detail |
|---|---|---|
| ✅ | all 6 contract events observed |  |
| ✅ | guardian socket only got guardian-targeted events |  |
| ✅ | guardian socket missed fraud_ops-only events |  |

## Realtime event counts

- `DEMO_DATA_RESET`: 1
- `FAMILY_SCAM_ALERT_SHARED`: 1
- `GUARDIAN_DECISION_MADE`: 3
- `OPS_CONTAINMENT_EXECUTED`: 1
- `OPS_INCIDENT_ESCALATED`: 3
- `TX_COOLING_OFF_TRIGGERED`: 3

## Sample AI output

Scenario 1 risk analysis:
```json
{
  "risk_score": 100,
  "risk_level": "CRITICAL",
  "scam_category": "POLICE_OR_AUTHORITY_IMPERSONATION",
  "reasoning_for_victim": "Bác ơi, nội dung chuyển khoản này có dấu hiệu giống kịch bản giả danh cơ quan chức năng yêu cầu nộp tiền xác minh. Hệ thống tạm giữ để gia đình cùng kiểm tra giúp nhé.",
  "reasoning_for_guardian": "Phát hiện nội dung chuyển khoản chứa cụm từ nhạy cảm (tam giu, xac minh ho so) thường gặp trong kịch bản giả danh cơ quan công quyền.",
  "detected_signals": [
    "FIRST_TIME_PAYEE",
    "THRESHOLD_EXCEEDED",
    "IN_ACTIVE_CALL",
    "COPY_PASTED_ACCOUNT",
    "ENTITY_CONTEXT_MISMATCH",
    "ACTIVE_CALL_COERCION_SIGNATURE"
  ],
  "used_fallback": true
}
```
Scenario 3 scam report summary:
```json
{
  "verdict": "HIGH_RISK_SCAM",
  "risk_score": 100,
  "scam_category": "IMPERSONATION_OR_PHISHING_SCAM",
  "summary": "Phát hiện dấu hiệu thao túng tâm lý hoặc tài liệu chỉnh sửa đáng ngờ.",
  "advice_for_family": "Bác và gia đình tuyệt đối không chuyển tiền hay bấm vào đường link lạ từ tin nhắn này."
}
```

## Slowest calls

| Method | Path | Status | ms |
|---|---|---|---|
| GET | `/health` | 200 | 44 |
| POST | `/api/v1/guardian/transactions/tx_1e5d90ea/decision` | 200 | 31 |
| POST | `/api/v1/demo/reset` | 200 | 28 |
| POST | `/api/v1/ops/incidents/tx_1e5d90ea/action` | 200 | 28 |
| POST | `/api/v1/demo/scenario/1` | 200 | 24 |
| POST | `/api/v1/guardian/transactions/tx_0ecdabb6/decision` | 200 | 23 |
| DELETE | `/api/v1/family/members/lnk_fe9e0fef` | 200 | 22 |
| POST | `/api/v1/transactions/transfer` | 201 | 22 |
| POST | `/api/v1/demo/scenario/2` | 200 | 22 |
| GET | `/api/v1/ops/incidents/tx_1e5d90ea/brief` | 200 | 22 |
