# API Contract — `waterpeach` (v1)

Tài liệu đặc tả giao thức giao tiếp giữa **Frontend (`waterpeach-web`)**, **Core Banking Partners (B2B SDK/API)** và **Unified Backend & AI Server (`waterpeach-api`)**.

- **Base URL (Local):** `http://localhost:8000`
- **API Prefix:** `/api/v1`
- **Swagger / OpenAPI UI:** `http://localhost:8000/docs`
- **Realtime Transport:** WebSocket (`ws://localhost:8000/api/v1/ws/events`) hoặc SSE (`GET /api/v1/events/stream`) + Supabase Realtime.

---

## 1. Quy ước Chung & Enums

### 1.1. Headers
- `Content-Type: application/json` (trừ endpoint upload ảnh sử dụng `multipart/form-data`; giới hạn body JSON tối đa `256 KB`, vượt quá trả `413 PAYLOAD_TOO_LARGE`)
- `X-API-Key: <B2B_API_KEY>` (bắt buộc cho nhóm endpoint B2B Partner `/api/v1/risk/*`)
- `Authorization: Bearer <access_token>` (bắt buộc cho toàn bộ các endpoint nghiệp vụ người dùng `/users/*`, `/transactions/*`, `/family/*`, `/guardian/*`, `/scam-check/*`, `/ops/*`, WebSocket/SSE và `/auth/me`, kèm kiểm tra khớp `sub` & `role` chống IDOR; `/ai/*` chấp nhận Bearer token hoặc `X-API-Key`)
- `Idempotency-Key: <uuid>` (tùy chọn trên `POST /transactions/transfer` và `POST /risk/evaluate`, dài 1–128 ký tự: gửi lặp lại cùng payload sẽ replay kết quả kèm header `X-Idempotency-Replayed: true`, không trừ tiền lại; dùng lại key cho payload khác trả `409 IDEMPOTENCY_KEY_REUSED`).
- **Rate Limiting & Anti-DDoS:** Mọi API `/api/v1/*` đính kèm `X-RateLimit-Limit`, `X-RateLimit-Remaining`, `X-RateLimit-Reset`; vượt ngưỡng trả `429 RATE_LIMITED` kèm `Retry-After` (chuyển tiền: 10 req/phút, auth: 15 req/phút, AI: 30 req/phút, chung: 180 req/phút).

### 1.2. Chuẩn Trạng thái & Enum
- **`UserRole`**: `"victim"` | `"guardian"` | `"fraud_ops"`
- **`RiskLevel`**: `"LOW"` | `"MEDIUM"` | `"HIGH"` | `"CRITICAL"`
- **`TransactionStatus`**: `"completed"` | `"cooling_off"` | `"blocked"` | `"released"`
- **`GuardianDecision`**: `"pending"` | `"flag_scam"` | `"approve_safe"` | `"hold_verify"`
- **`OpsDecision`**: `"pending"` | `"confirmed_fraud"` | `"false_positive"`
- **`PsychologicalTactic`**: `"AUTHORITY"` | `"URGENCY"` | `"FEAR"` | `"GREED"` | `"RECIPROCITY_COMMITMENT"`
- **`VictimAgeGroup`**: `"under_18"` | `"18_25_student"` | `"26_55_adult"` | `"55_plus_senior"`
- **`GuardianRelationship`**: `"parent_of_victim"` | `"child_of_victim"` | `"spouse"` | `"other"`
- **`RecipientEntityType`**: `"INDIVIDUAL"` | `"MERCHANT_HKD"` | `"CORPORATION"` | `"UNKNOWN"`
- **`EntityType`**: `"bank_account"` | `"phone"` | `"url"`

### 1.3. Chuẩn Lỗi HTTP
```json
{
  "detail": "Transaction not found",
  "error_code": "TX_NOT_FOUND"
}
```

---

## 2. Health & System

### `GET /health`
Liveness: server đang chạy (không kiểm tra DB/Redis).
- **Response `200 OK`:**
```json
{
  "status": "ok",
  "service": "waterpeach-api"
}
```

### `GET /health/ready`
Readiness: kiểm tra Database và Redis (Redis `skipped` khi `REDIS_URL` rỗng). Trả `503` + `"status": "degraded"` nếu có thành phần lỗi.
```json
{ "status": "ok", "env": "local", "checks": { "database": "ok", "redis": "ok" } }
```

---

## 3. B2B Partner Risk API (Core Banking Integration)

### `POST /api/v1/risk/evaluate`
Endpoint chuẩn B2B cho phép Core Banking / Ví điện tử gửi payload giao dịch để chấm điểm rủi ro ngữ cảnh trước khi giải ngân.
- **Headers:** `X-API-Key: <B2B_API_KEY>`
- **Request Body:**
```json
{
  "partner_tx_ref": "MOMO-20261125-001",
  "sender_id": "usr_minh_01",
  "recipient_name": "NGUYEN VAN A",
  "recipient_account": "190388889999",
  "recipient_bank": "Techcombank",
  "amount": 25000000,
  "transfer_note": "Nop tien tam giu xac minh ho so",
  "device_id": "dev_iphone_minh",
  "timestamp": "2026-11-25T14:30:00+07:00",
  "in_active_call": false,
  "is_copy_pasted_account": false,
  "webhook_url": "https://partner-bank.example/webhooks/waterpeach"
}
```
*(`in_active_call`, `is_copy_pasted_account`: telemetry tùy chọn, mặc định `false`. `webhook_url` tùy chọn: URL HTTPS nhận callback khi trạng thái `cooling_off` đổi sang `blocked`/`released`/`hold_extended`, có kiểm tra chống SSRF. `sender_id` phải là tài khoản `victim` đã có trong hệ thống.)*
- **Response `200 OK`:**
```json
{
  "tx_id": "tx_9f8a7b6c",
  "partner_tx_ref": "MOMO-20261125-001",
  "status": "cooling_off",
  "cooling_off_seconds": 900,
  "blacklist_hit": false,
  "ai_analysis": {
    "risk_score": 94,
    "risk_level": "CRITICAL",
    "scam_category": "POLICE_IMPERSONATION",
    "reasoning_for_victim": "Giao dịch này có nội dung giống kịch bản mạo danh cơ quan chức năng yêu cầu chuyển tiền xác minh. Hệ thống đã tạm giữ 15 phút để người thân kiểm tra giúp bác.",
    "reasoning_for_guardian": "Phát hiện nội dung chuyển khoản chứa dấu hiệu giả danh cơ quan công an yêu cầu nộp tiền xác minh, vượt ngưỡng giao dịch 5.000.000đ.",
    "detected_signals": ["FIRST_TIME_PAYEE", "ENTITY_CONTEXT_MISMATCH"],
    "used_fallback": false
  },
  "guardian_notified": true,
  "webhook_registered": true
}
```
- **Lỗi:** `401` thiếu/sai `X-API-Key`; `400 INVALID_WEBHOOK_URL`; `400 INSUFFICIENT_BALANCE`; `403 ROLE_NOT_ALLOWED`; `404 USER_NOT_FOUND`.

### `GET /api/v1/risk/webhooks/deliveries`
Tra cứu lịch sử gửi B2B Webhook callback (`X-API-Key`), lọc tùy chọn theo `tx_id`, `partner_tx_ref`, `limit`.
- **Headers Webhook gửi đi:** `X-Waterpeach-Event`, `X-Waterpeach-Delivery-Id`, `X-Waterpeach-Timestamp`, `X-Waterpeach-Signature: v1=<hmac_sha256_hex(secret, "{timestamp}.{body}")>`.

### `POST /api/v1/risk/webhooks/deliveries/{delivery_id}/retry`
Gửi lại một bản ghi webhook callback (`X-API-Key`).

### `POST /api/v1/risk/webhooks/verify-signature`
Helper đối chiếu chữ ký `X-Waterpeach-Signature` HMAC-SHA256 (`{ "payload": "...", "timestamp": 1733150000, "signature": "v1=..." }` → `{ "valid": true }`).

---

## 3A. Auth nhẹ & Tra cứu người dùng

Auth dành cho demo: số điện thoại + mật khẩu, token ký HMAC (`AUTH_SECRET`), hạn `AUTH_TOKEN_TTL_HOURS` (mặc định 24 giờ). Mọi tài khoản seed dùng mật khẩu `waterpeach-demo`. SĐT được chuẩn hóa trước khi so khớp (`"0901 234 567"`, `"+84901234567"` → `"0901234567"`).

### `POST /api/v1/auth/register`
Người dùng tự đăng ký với vai trò `victim` (Người được bảo vệ) hoặc `guardian` (Người giám hộ); tài khoản `fraud_ops` do tổ chức tài chính cấp nội bộ (`400 INVALID_ROLE`). Đăng ký xong được đăng nhập luôn.
- **Request Body:**
```json
{ "name": "Bà Tư", "phone": "0933 111 222", "password": "matkhau123", "role": "victim", "birth_year": 1962 }
```
- `password` tối thiểu 6 ký tự; `role` mặc định `victim` (`victim` hoặc `guardian`). Nếu truyền `birth_year`, hệ thống tự động phân loại `age_group` (`<18` → `under_18`, `18..25` → `18_25_student`, `26..54` → `26_55_adult`, `≥55` → `55_plus_senior`); ngược lại dùng `age_group` (mặc định `55_plus_senior`). Tài khoản `victim` mới có `bank_name: "MoMo"`, số tài khoản 10 số ngẫu nhiên và số dư demo `REGISTER_STARTING_BALANCE` (mặc định 20.000.000đ).
- **Response `201 Created`:** `AuthResponse`.
- **Lỗi:** `400 INVALID_PHONE`, `400 INVALID_ROLE`, `409 PHONE_IN_USE`, `422` (thiếu trường / mật khẩu quá ngắn).

### `POST /api/v1/auth/login`
Đăng nhập cho cả 3 vai trò.
- **Request Body:** `{ "phone": "0901234567", "password": "waterpeach-demo", "role": "victim" }`. `role` tùy chọn: trang đăng nhập của từng vai trò gửi kèm để chặn đăng nhập nhầm trang.
- **Response `200 OK` (`AuthResponse`):**
```json
{
  "access_token": "eyJzdWIiOi....Sm9k",
  "token_type": "bearer",
  "expires_at": "2026-12-01T09:00:00+07:00",
  "user": {
    "user_id": "usr_minh_01", "name": "Bác Minh", "role": "victim", "phone": "0901234567",
    "avatar": "/waterpeach_logo.png", "account_number": "1012345678", "bank_name": "MoMo / Vietcombank"
  }
}
```
- Không bao giờ trả `balance` hay mật khẩu. Số dư lấy qua `GET /users/{user_id}/profile`.
- **Lỗi:** `401 INVALID_CREDENTIALS` (sai SĐT hoặc mật khẩu, cùng một thông báo), `403 ROLE_MISMATCH`, `403 ACCOUNT_NOT_ACTIVATED` (người giám hộ được thêm qua `POST /family/members` nhưng chưa có mật khẩu).

### `GET /api/v1/auth/me`
Header `Authorization: Bearer <access_token>`. **Response `200 OK`:** `AuthUser` (đối tượng `user` ở trên).
- **Lỗi:** `401 NOT_AUTHENTICATED` (thiếu header), `401 INVALID_TOKEN`, `401 TOKEN_EXPIRED`.

### `GET /api/v1/users/search?phone={phone}&victim_id={victim_id}&guardian_id={guardian_id}`
Hỗ trợ UX: gõ SĐT là biết số đó của ai trước khi bấm thêm người thân. `victim_id` tùy chọn (luồng người được bảo vệ thêm người giám hộ); `guardian_id` tùy chọn (luồng người giám hộ tra cứu SĐT tài khoản `victim` sẵn có để gửi yêu cầu liên kết). Luôn trả `200`, kể cả khi không tìm thấy.
- **Response `200 OK` (`UserSearchResponse`):**
```json
{
  "phone": "0987001122",
  "valid_phone": true,
  "found": true,
  "user": { "user_id": "usr_nam_02", "name": "Anh Nam", "role": "guardian", "avatar": "/waterpeach_logo.png" },
  "can_add_as_guardian": false,
  "can_link_as_victim": false,
  "already_in_circle": true,
  "hint": "Anh Nam đã ở trong Vòng tròn tin cậy"
}
```
- Chỉ trả tên, vai trò, avatar; không trả số dư hay số tài khoản. `can_add_as_guardian = true` khi số chưa có tài khoản (sẽ được tạo khi gọi `POST /family/members`) hoặc là tài khoản `guardian` chưa ở trong vòng tròn. `can_link_as_victim = true` khi truyền `guardian_id` và tìm thấy tài khoản `victim` chưa liên kết. `hint` là câu ngắn để hiện ngay dưới ô nhập.

---

## 4. Phân hệ 1: Embedded Banking UI (Mobile Banking & Trusted Circle)

### `GET /api/v1/users/{user_id}/profile`
Lấy hồ sơ tài khoản Mobile Banking của Thành viên được bảo vệ (Bác Minh) để hiển thị màn hình Home: số dư ví thật (`balance`), số tài khoản, cấu hình ngưỡng bảo vệ và lịch sử giao dịch gần đây.
- **Ràng buộc Privacy-First:** Endpoint này chỉ phục vụ màn hình Mobile Banking của chính chủ tài khoản (`victim`), tuyệt đối không dùng cho vai trò `guardian` (user khác `victim` → `403 PROFILE_VICTIM_ONLY`).
- **Response `200 OK`:**
```json
{
  "user_id": "usr_minh_01",
  "name": "Bác Minh",
  "role": "victim",
  "phone": "0901234567",
  "account_number": "1012345678",
  "bank_name": "MoMo / Vietcombank",
  "balance": 85000000,
  "protection_threshold": 5000000,
  "sensitive_hours_enabled": true,
  "recent_transactions": [
    {
      "tx_id": "tx_seed_01",
      "recipient_name": "Siêu thị Co.opmart",
      "amount": 450000,
      "status": "completed",
      "created_at": "2026-11-24T09:15:00+07:00"
    }
  ]
}
```

### `GET /api/v1/users/{user_id}/transactions?limit={15}&offset={0}&status={status}&q={q}`
Lấy toàn bộ lịch sử giao dịch có phân trang (`limit` 1..50, `offset` >= 0), lọc theo trạng thái (`completed`, `cooling_off`, `blocked`, `released`) và tìm kiếm theo mã giao dịch / tên người nhận / STK / ngân hàng (phục vụ màn hình Xem tất cả & infinite scroll của chủ tài khoản).
- **Ràng buộc Privacy-First:** Chỉ chính chủ tài khoản (`victim`) mới được truy cập (`403 PROFILE_VICTIM_ONLY` hoặc `403 FORBIDDEN_ACTOR_MISMATCH` cho vai trò khác).
- **Response `200 OK` (`UserTransactionsResponse`):**
```json
{
  "items": [
    {
      "tx_id": "tx_seed_01",
      "recipient_name": "Siêu thị Co.opmart",
      "recipient_account": "0451000654321",
      "recipient_bank": "Vietcombank",
      "amount": 450000,
      "status": "completed",
      "ai_risk_score": 12,
      "cooling_off_expires_at": null,
      "reasoning_for_victim": "Giao dịch thanh toán quen thuộc.",
      "created_at": "2026-11-24T09:15:00+07:00"
    }
  ],
  "total_count": 10,
  "limit": 15,
  "offset": 0,
  "has_more": false
}
```

### `POST /api/v1/users/{user_id}/topup`
Nạp thêm tiền vào ví Mobile Banking của Thành viên được bảo vệ (chỉ dành cho vai trò `victim`, phục vụ luồng demo chuyển tiền liên tục không bị gián đoạn khi hết số dư). Không chèn giao dịch chuyển tiền đi vào bảng `transactions`.
- **Ràng buộc Privacy-First:** Chỉ chính chủ tài khoản (`victim`) mới được nạp (`403 PROFILE_VICTIM_ONLY` hoặc `403 FORBIDDEN_ACTOR_MISMATCH` cho vai trò khác).
- **Request Body (`TopupRequest`):**
```json
{
  "amount": 10000000,
  "source": "Vietcombank •••• 5678"
}
```
  *(Ràng buộc: `10_000 <= amount <= 500_000_000` VND).*
- **Response `200 OK` (`TopupResponse`):**
```json
{
  "user_id": "usr_minh_01",
  "added_amount": 10000000,
  "new_balance": 95000000,
  "source": "Vietcombank •••• 5678",
  "created_at": "2026-12-03T17:30:00+07:00"
}
```
- **Lỗi:** `403 PROFILE_VICTIM_ONLY` / `403 FORBIDDEN_ACTOR_MISMATCH`, `404 USER_NOT_FOUND`, `422 Validation Error`.

### `GET /api/v1/transactions/lookup-account?bank={bank}&account={account}&sender_id={sender_id}`
Tra cứu tên chủ tài khoản nhận theo thời gian thực khi người dùng nhập STK trên màn hình chuyển tiền Mobile Banking, đồng thời kiểm tra xem người nhận là người quen, người lạ mới, hay đã nằm trong `threat_blacklist`.
- **Response `200 OK`:**
```json
{
  "account_number": "190388889999",
  "bank_name": "Techcombank",
  "account_holder_name": "NGUYEN VAN A",
  "is_familiar_recipient": false,
  "blacklist_status": "none",
  "warning_banner": null
}
```
*(Nếu `blacklist_status` là `"suspected"` hoặc `"confirmed_blacklisted"`, trả về `warning_banner` để hiển thị cảnh báo ngay trên form chuyển tiền.)*

### `POST /api/v1/transactions/transfer`
Khởi tạo giao dịch chuyển tiền từ giao diện Embedded Banking UI (Bác Minh). Gọi qua cùng lõi Risk Engine + Social Circuit Breaker, trừ/tạm giữ số dư thật trên tài khoản `balance`.
- **Request Body:** Tương tự `POST /api/v1/risk/evaluate` (không bắt buộc `X-API-Key` cho demo web client).
- **Response `201 Created`:** Trả về object `TransactionDetail` kèm `cooling_off_expires_at` (ISO-8601) nếu bị tạm giữ.
- **Máy trạng thái & số dư:** `completed` trừ tiền ngay; `cooling_off` tạm giữ (trừ khỏi `balance`); `blocked` hoàn lại phần tạm giữ; `released` giải ngân phần tạm giữ. Tài khoản nhận đã `confirmed_blacklisted` → `blocked` ngay, không trừ tiền.
- **Hết giờ cooling-off mà chưa ai quyết định:** giao dịch vẫn ở `cooling_off` (tiền vẫn tạm giữ) cho tới khi người giám hộ hoặc Fraud Ops xử lý.
- **Lỗi:** `400 INSUFFICIENT_BALANCE`, `403 ROLE_NOT_ALLOWED`, `404 USER_NOT_FOUND`.

### `GET /api/v1/transactions/{tx_id}`
Lấy trạng thái mới nhất của giao dịch (bao gồm đếm ngược cooling-off, phản hồi của người giám hộ và Fraud Ops).
- **Response `200 OK`:**
```json
{
  "tx_id": "tx_9f8a7b6c",
  "sender_id": "usr_minh_01",
  "sender_name": "Bác Minh",
  "recipient_name": "NGUYEN VAN A",
  "recipient_account": "190388889999",
  "recipient_bank": "Techcombank",
  "amount": 25000000,
  "transfer_note": "Nop tien tam giu xac minh ho so",
  "status": "cooling_off",
  "cooling_off_expires_at": "2026-11-25T14:45:00+07:00",
  "ai_risk_score": 94,
  "ai_analysis": {
    "risk_level": "CRITICAL",
    "scam_category": "POLICE_IMPERSONATION",
    "reasoning_for_victim": "...",
    "reasoning_for_guardian": "..."
  },
  "guardian_decision": "pending",
  "ops_decision": "pending",
  "blacklist_hit": false,
  "guardian_notified": false,
  "created_at": "2026-11-25T14:30:00+07:00"
}
```
*(`ai_analysis` còn có `risk_score`, `detected_signals`, `used_fallback`. `guardian_notified` chỉ có giá trị đúng trong response tạo giao dịch.)*

### `GET /api/v1/family/trusted-circle?victim_id={victim_id}`
Lấy danh sách thành viên trong Vòng tròn tin cậy (nhóm gia đình) và cấu hình ngưỡng bảo vệ (Privacy-First).
- **Response `200 OK`:** `{ "victim_id", "victim_name", "members": FamilyLink[], "settings": { "protection_threshold", "sensitive_hours_enabled", "auto_trigger_high_risk" }, "privacy_commitment" }`.

### `POST /api/v1/family/members`
Tạo / mời thêm thành viên giám hộ vào Nhóm Gia đình (Trusted Circle) của người được bảo vệ.
- **Request Body:**
```json
{
  "victim_id": "usr_minh_01",
  "guardian_name": "Chị Lan",
  "guardian_phone": "0912345678",
  "relationship": "Con gái"
}
```
- **Response `201 Created`:** Trả về đối tượng `FamilyLink` vừa tạo (`link_id`, `guardian_id`, `guardian_name`, `guardian_phone`, `relationship`, `privacy_mode: "alert_only"`, `status`).
- SĐT chưa có tài khoản sẽ được tạo user vai trò `guardian` với `status: "active"`. Nếu SĐT đã có tài khoản `guardian` đã kích hoạt, liên kết tạo ở trạng thái `"invite_guardian"` chờ người giám hộ xác nhận. `relationship` là quan hệ của người giám hộ với người được bảo vệ (VD "Con gái"); hệ thống suy ra `GuardianRelationship` để AI chọn giọng văn.
- **Lỗi:** `409 MEMBER_EXISTS`, `409 PHONE_IN_USE`, `403 ROLE_NOT_ALLOWED`, `404 LINK_NOT_FOUND` (khi xóa).

### `POST /api/v1/family/members/{link_id}/request-unlink`
Người được bảo vệ gửi yêu cầu gỡ người giám hộ khỏi Vòng tròn tin cậy (nếu là lời mời chờ hoặc tài khoản chưa kích hoạt sẽ xóa ngay; nếu đang `active`, chuyển sang `unlink_pending` và vẫn giữ bảo vệ giao dịch tới khi người giám hộ xác nhận).
- **Request Body:** `{ "victim_id": "usr_minh_01" }`
- **Response `200 OK`:** `{ "link_id", "status": "unlink_pending" | "deleted", "deleted": boolean, "message" }`.

### `POST /api/v1/family/members/{link_id}/respond`
Phản hồi lời mời liên kết 2 chiều (`invite_guardian` -> người giám hộ đồng ý/từ chối; `invite_victim` -> người được bảo vệ đồng ý/từ chối) hoặc xác nhận yêu cầu gỡ (`unlink_pending` -> người giám hộ đồng ý gỡ hay từ chối để giữ bảo vệ).
- **Request Body:** `{ "actor_id": "usr_nam_02", "accept": true }`
- **Response `200 OK`:** `{ "link_id", "status": "active" | "deleted", "deleted": boolean, "message" }`.

### `DELETE /api/v1/family/members/{link_id}`
Gỡ bỏ một thành viên giám hộ khỏi Nhóm Gia đình (`Trusted Circle`).
- **Response `200 OK`:**
```json
{
  "deleted": true,
  "link_id": "lnk_02"
}
```

### `PUT /api/v1/family/settings`
Cập nhật ngưỡng bảo vệ cho người được bảo vệ (`protection_threshold`, `sensitive_hours_enabled`, `auto_trigger_high_risk`).
- **Request Body:**
```json
{
  "victim_id": "usr_minh_01",
  "protection_threshold": 5000000,
  "sensitive_hours_enabled": true
}
```
- Các trường cấu hình đều tùy chọn (chỉ cập nhật trường được gửi). **Response `200 OK`:** `ProtectionSettings`.
- Khung giờ nhạy cảm: 22:00–06:00 giờ Việt Nam.

---

## 5. Phân hệ 2: Family Guardian Hub (Người giám hộ)

### `GET /api/v1/guardian/protected-members?guardian_id={guardian_id}`
Danh sách người thân mà người giám hộ đang bảo vệ (trang "Gia đình" của Anh Nam).
- **Response `200 OK`:**
```json
{
  "guardian_id": "usr_nam_02",
  "guardian_name": "Anh Nam",
  "members": [
    {
      "link_id": "lnk_01", "victim_id": "usr_minh_01", "victim_name": "Bác Minh", "relationship": "Con trai",
      "age_group": "55_plus_senior", "avatar": "/waterpeach_logo.png", "status": "active",
      "pending_alerts": 1, "linked_at": "2026-11-30T09:00:00+07:00"
    }
  ],
  "privacy_commitment": "Anh/chị chỉ thấy cảnh báo cần xác minh. ..."
}
```
- Privacy-First: không có số dư hay lịch sử giao dịch. `relationship` là quan hệ của người giám hộ với người được bảo vệ (như ở Trusted Circle). `pending_alerts` = số giao dịch đang `cooling_off` chờ quyết định.
- **Lỗi:** `403 ROLE_NOT_ALLOWED` (không phải `guardian`), `404 USER_NOT_FOUND`.

### `POST /api/v1/guardian/protected-members`
Người giám hộ chủ động tạo tài khoản mới cho người thân cần bảo vệ (`victim`).
- **Request Body:** `{ "guardian_id": "usr_nam_02", "victim_name": "Bà Lan", "victim_phone": "0919 222 333", "birth_year": 1958, "relationship": "Con trai", "password": "matkhau123" }`
- Tự động phân loại `age_group` theo `birth_year` và kích hoạt liên kết `FamilyLink` ở trạng thái `active` ngay lập tức.
- **Response `201 Created`:** `ProtectedMember`.
- **Lỗi:** `400 INVALID_PHONE`, `403 ROLE_NOT_ALLOWED`, `409 ROLE_MISMATCH`, `409 ALREADY_LINKED`.

### `POST /api/v1/guardian/protected-members/link`
Người giám hộ gửi yêu cầu liên kết qua SĐT tới tài khoản `victim` đã tồn tại (không cần tạo tài khoản mới; liên kết ở trạng thái `invite_victim` chờ người thân xác nhận qua `/family/members/{link_id}/respond`).
- **Request Body:** `{ "guardian_id": "usr_nam_02", "victim_phone": "0901 234 567", "relationship": "Con trai" }`
- **Response `201 Created`:** `ProtectedMember` (`status: "invite_victim"`).
- **Lỗi:** `400 INVALID_PHONE`, `404 USER_NOT_FOUND`, `409 ROLE_MISMATCH`, `409 ALREADY_LINKED`.

### `GET /api/v1/guardian/alerts?guardian_id={guardian_id}`
Lấy danh sách cảnh báo khẩn cấp dành cho Người giám hộ (Anh Nam).
- **Ràng buộc Privacy-First:** Response **KHÔNG** trả về số dư tài khoản (`balance`) hoặc các giao dịch `completed` thông thường.
- **Response `200 OK`:**
```json
{
  "alerts": [
    {
      "tx_id": "tx_9f8a7b6c",
      "victim_id": "usr_minh_01",
      "victim_name": "Bác Minh",
      "relationship": "Con trai",
      "recipient_name": "NGUYEN VAN A",
      "amount": 25000000,
      "recipient_account": "190388889999",
      "recipient_bank": "Techcombank",
      "is_new_recipient": true,
      "status": "cooling_off",
      "cooling_off_expires_at": "2026-11-25T14:45:00+07:00",
      "ai_risk_score": 94,
      "risk_level": "CRITICAL",
      "reasoning_for_guardian": "Phát hiện nội dung chuyển khoản chứa dấu hiệu giả danh cơ quan công an...",
      "guardian_decision": "pending",
      "created_at": "2026-11-25T14:30:00+07:00"
    }
  ]
}
```

### `POST /api/v1/guardian/transactions/{tx_id}/decision`
Người giám hộ thực hiện quyết định 1-chạm:
- **`flag_scam` (Nút Đỏ):** Chuyển giao dịch sang `blocked`, đẩy hồ sơ lên mức `CRITICAL` ở Fraud Ops Workspace, gửi thông điệp trấn an cho nạn nhân.
- **`approve_safe` (Nút Xanh):** Chuyển giao dịch sang `released`, tự động đóng cảnh báo giả (`false_positive`) phía Fraud Ops.
- **`hold_verify` (Nút Vàng):** Gia hạn `cooling_off_expires_at` thêm 30 phút và trả về danh sách câu hỏi gợi ý xác minh nhẹ nhàng. Giao dịch vẫn `cooling_off`, người giám hộ vẫn bấm Đỏ/Xanh được sau đó.
- Chỉ áp dụng cho giao dịch đang `cooling_off` của người trong Trusted Circle. **Lỗi:** `403 ROLE_NOT_ALLOWED`, `403 NOT_GUARDIAN_OF_SENDER`, `409 TX_NOT_PENDING`, `409 INVALID_DECISION`.
- **Request Body:**
```json
{
  "guardian_id": "usr_nam_02",
  "decision": "flag_scam",
  "note": "Bố đang bị gọi điện giả danh công an, chặn giúp tôi!"
}
```
- **Response `200 OK`:**
```json
{
  "tx_id": "tx_9f8a7b6c",
  "status": "blocked",
  "guardian_decision": "flag_scam",
  "ops_decision": "pending",
  "cooling_off_expires_at": "2026-11-25T14:45:00+07:00",
  "suggested_verification_questions": []
}
```

*(`relationship` trong cảnh báo là nhãn quan hệ lưu trên `FamilyLink`, tức quan hệ của người giám hộ với người được bảo vệ.)*

### `GET /api/v1/family/safety-feed?family_member_id={user_id}`
Lấy Bảng tin An toàn Gia đình gồm các báo cáo lừa đảo đã được chia sẻ cho cả nhà (cùng báo cáo riêng của chính người xem).
- **Response `200 OK`:** `{ "items": [{ "report_id", "submitted_by", "submitted_by_name", "verdict", "risk_score", "scam_category", "summary", "advice_for_family", "tactics_detected", "created_at" }] }`. Vai trò `fraud_ops` → `403`.

### `GET /api/v1/family/privacy-audit?victim_id={user_id}&limit=50`
Nhật ký minh bạch quyền riêng tư (**Privacy-First Alert Access Audit Trail**) dành riêng cho người được bảo vệ (`victim`), cho biết chính xác người giám hộ nào đã xem cảnh báo nào hoặc thực hiện quyết định nào và vào lúc nào (`viewed_alerts_feed`, `viewed_tx_detail`, `decided_flag_scam`, `decided_approve_safe`, `decided_hold_verify`), cùng trường dữ liệu tối giản đã hiển thị. Lượt xem được chống nhiễu (dedup 60 giây). Vai trò `guardian` hoặc người khác → `403`.
- **Response `200 OK`:** `{ "victim_id", "privacy_commitment", "entries": [{ "audit_id", "guardian_id", "guardian_name", "relationship", "tx_id", "recipient_name", "amount", "tx_status", "action", "action_label", "fields_exposed", "created_at" }] }`.

### Web Push (FCM HTTP v1) cho Người giám hộ (`/api/v1/notifications/push/*`)
Cho phép người giám hộ nhận thông báo đẩy ngoài ứng dụng ngay khi phát sinh `TX_COOLING_OFF_TRIGGERED` (kể cả khi không mở app giữ WebSocket). Payload tuân thủ **Privacy-First** (không bao giờ chứa `balance`).
- `POST /api/v1/notifications/push/subscribe`: Body `{ "fcm_token", "platform": "web" | "android" | "ios", "device_label" }` → `201 PushSubscriptionOut`.
- `GET /api/v1/notifications/push/subscriptions`: Trả về `{ "subscriptions": PushSubscriptionOut[] }` của người dùng hiện tại.
- `DELETE /api/v1/notifications/push/subscribe?fcm_token=...`: Hủy đăng ký token → `{ "removed": bool, "fcm_token": string }`.
- Khi cấu hình `FCM_PROJECT_ID` + `FCM_ACCESS_TOKEN` (hoặc `FCM_ENDPOINT_OVERRIDE`), backend gửi qua FCM HTTP v1; token `404`/`UNREGISTERED` tự động bị vô hiệu hóa (`active = false`). Khi chưa cấu hình FCM cloud, hệ thống chạy chế độ mô phỏng cục bộ an toàn không chặn luồng chuyển tiền.

---

## 6. Multimodal Scam Check & Threat Intelligence

### `POST /api/v1/scam-check/analyze`
Phân tích ảnh chụp màn hình tin nhắn Zalo/SMS, công văn giả, hoặc đoạn text/audio cuộc gọi đáng ngờ bằng Gemini Multimodal.
- **Request (`multipart/form-data`):**
  - `submitted_by` (string, required)
  - `raw_text` (string, optional)
  - `file` (UploadFile image/audio, optional — phải có ít nhất `file` hoặc `raw_text`)
  - `share_to_family` (boolean, default `false`)
- **Response `200 OK`:**
```json
{
  "report_id": "rep_4421a",
  "verdict": "HIGH_RISK_SCAM",
  "risk_score": 91,
  "scam_category": "FAKE_SHIPPER_OR_TAX",
  "summary": "Tin nhắn giả mạo đơn vị vận chuyển/thuế yêu cầu truy cập đường link lạ và chuyển khoản phí xác thực.",
  "tactics_detected": [
    {
      "tactic": "URGENCY",
      "evidence": "Yêu cầu hoàn tất trong 2 giờ trước khi khóa mã vận đơn"
    },
    {
      "tactic": "AUTHORITY",
      "evidence": "Sử dụng con dấu/logo cắt ghép sai quy chuẩn"
    }
  ],
  "extracted_entities": {
    "bank_accounts": ["190388889999"],
    "phones": ["0987654321"],
    "urls": ["http://thue-xacminh-vn.xyz"]
  },
  "forensic_analysis": null,
  "advice_for_family": "Tuyệt đối không chuyển tiền hoặc bấm vào đường link trong tin nhắn này.",
  "blacklisted_entities_count": 3,
  "shared_to_family": true,
  "used_fallback": false,
  "created_at": "2026-11-25T14:35:00+07:00"
}
```
- Verdict khác `SAFE`: mọi thực thể trích xuất được đưa vào `threat_blacklist` ở trạng thái `suspected` và ghi nhận `distinct_family_count` theo gia đình gốc độc lập (các thành viên cùng Vòng tròn tin cậy chỉ tính 1 gia đình). Chỉ khi `distinct_family_count >= BLACKLIST_CONSENSUS_FAMILIES` (mặc định `3`) hoặc được Fraud Ops xác nhận (`verified_by_ops=true`), thực thể mới tự động nâng lên `confirmed_blacklisted`. `share_to_family = true` phát sự kiện `FAMILY_SCAM_ALERT_SHARED`.
- **Lỗi:** `400 INVALID_SCAM_INPUT` (không có text lẫn file, file sai định dạng), `400 FILE_TOO_LARGE` (> 5 MB). Ảnh chưa được lưu lên storage nên chưa có `image_url`.

### Khiếu nại mở khóa Blacklist cho Hộ kinh doanh / Shop (`/api/v1/appeals`)
- `POST /api/v1/appeals`: Cho phép hộ kinh doanh / shop bị báo nhầm gửi yêu cầu rà soát gỡ khỏi `threat_blacklist`.
  - Body: `{ "entity_type": "bank_account" | "phone" | "url", "entity_value", "merchant_name", "tax_code"?, "contact_phone", "reason", "evidence_note"? }` → `201 BlacklistAppealOut` (`status = "pending"`). Nếu có `tax_code`, backend đối chiếu tự động qua VietQR Tax API và đính kèm `tax_verification`. Phát sự kiện realtime `OPS_APPEAL_SUBMITTED`.
  - **Lỗi:** `404 BLACKLIST_ENTRY_NOT_FOUND` nếu thực thể không nằm trong danh sách đen.
- `GET /api/v1/appeals/{appeal_id}`: Tra cứu trạng thái xử lý khiếu nại → `200 BlacklistAppealOut`.

---

## 7. Phân hệ 3: Fintech Fraud Ops Future Workspace

### `GET /api/v1/ops/incidents`
Lấy Hàng đợi Ưu tiên Thông minh (AI-Triaged Incident Queue). Hỗ trợ lọc `?filter=all|active|auto_resolved`, sắp xếp `?sort=priority|newest|oldest|risk_desc` (mặc định `priority`: case `flag_scam` lên đầu, tiếp theo theo `ai_risk_score` giảm dần), tìm kiếm phía server `?q=...` và phân trang `?limit=50&offset=0`.
- **Response `200 OK`:**
```json
{
  "stats": {
    "critical_queue_count": 3,
    "auto_resolved_count": 12,
    "false_positive_reduction_pct": 75.0
  },
  "total_count": 15,
  "incidents": [
    {
      "tx_id": "tx_9f8a7b6c",
      "priority_badge": "CRITICAL_GUARDIAN_FLAGGED",
      "victim_name": "Bác Minh",
      "victim_age_group": "55_plus_senior",
      "amount": 25000000,
      "recipient_name": "NGUYEN VAN A",
      "recipient_account": "190388889999",
      "ai_risk_score": 94,
      "guardian_decision": "flag_scam",
      "ops_decision": "pending",
      "status": "blocked",
      "created_at": "2026-11-25T14:30:00+07:00"
    }
  ]
}
```

### `GET /api/v1/ops/incidents/{tx_id}/brief`
Lấy **AI Case Brief** tổng hợp + đối chiếu **Network Threat Intelligence** + **AI De-escalation Copilot** (Call Script cá nhân hóa).
- **Response `200 OK`:**
```json
{
  "tx_id": "tx_9f8a7b6c",
  "case_summary": "Khách hàng 65 tuổi thực hiện chuyển 25.000.000đ tới tài khoản lạ kèm nội dung 'Nop tien tam giu xac minh ho so'. Người giám hộ (con trai) đã bấm chặn khẩn cấp.",
  "recommended_action": "confirm_fraud_and_blacklist",
  "confidence_score": 0.96,
  "network_threat_intel": {
    "matched_reports_count": 2,
    "matched_entities": ["190388889999"],
    "cross_family_alert": true,
    "blacklist_status": "suspected"
  },
  "deescalation_copilot": {
    "victim_psychological_state": "Lo âu, bị cô lập bởi kịch bản đe dọa pháp lý",
    "call_script": "Chào bác Minh, cháu là Linh từ bộ phận Bảo vệ Khách hàng. Giao dịch 25 triệu đồng của bác đang được hệ thống và anh Nam tạm giữ để bảo vệ tài sản...",
    "guidance_sms": "Cảnh báo: Công an/Tòa án KHÔNG bao giờ yêu cầu chuyển tiền qua tài khoản cá nhân để xác minh hồ sơ.",
    "verification_questions": ["..."]
  },
  "priority_badge": "CRITICAL_GUARDIAN_FLAGGED",
  "used_fallback": false
}
```

### `POST /api/v1/ops/incidents/{tx_id}/action`
Thực hiện hành động 1-chạm (1-Click Containment Actions).
- **Request Body:**
```json
{
  "ops_id": "usr_linh_03",
  "action": "cancel_and_refund",
  "add_to_blacklist": true,
  "notes": "Xác nhận lừa đảo giả danh công an, hoàn tiền và khóa STK nhận."
}
```
*(Giá trị `action`: `"cancel_and_refund"` | `"blacklist_recipient"` | `"release_transaction"` | `"export_report"`)*
- **Response `200 OK`:** `{ "transaction": TransactionDetail, "blacklist_entry": BlacklistEntry | null, "incident_report": { "report_id", "generated_at", "ops_id", "ops_name", "action", "notes", "transaction", "network_threat_intel", "blacklist_entry" } }`.
- Hiệu lực: `cancel_and_refund` → `blocked` + hoàn tiền tạm giữ, `ops_decision = confirmed_fraud`; `blacklist_recipient` → như trên + STK nhận `confirmed_blacklisted`; `release_transaction` → `released`, `ops_decision = false_positive`; `export_report` không đổi trạng thái. `add_to_blacklist = true` đưa STK nhận vào blacklist với mọi hành động.
- **Lỗi:** `403 ROLE_NOT_ALLOWED` (không phải `fraud_ops`), `409 TX_NOT_AN_INCIDENT` (giao dịch `completed`), `409 TX_ALREADY_RESOLVED`.
- Hàng đợi: incident là mọi giao dịch khác `completed`; `active` = `cooling_off`/`blocked` và `ops_decision = pending`; `auto_resolved` = người giám hộ đã bấm `approve_safe`. `false_positive_reduction_pct` = tỉ lệ incident tự đóng nhờ người giám hộ.

### `GET /api/v1/ops/blacklist` & `POST /api/v1/ops/blacklist`
Tra cứu và bổ sung thủ công thực thể vào Threat Blacklist (`bank_account`, `phone`, `url`).
- **GET** query tùy chọn: `entity_type`, `status` (`suspected` | `confirmed_blacklisted`), `q` (tìm theo giá trị). Response `{ "entries": BlacklistEntry[] }`, `BlacklistEntry = { id, entity_type, entity_value, report_count, distinct_family_count, consensus_threshold, scam_pattern, status, created_at, updated_at }`.
- **POST** body `{ "entity_type", "entity_value", "scam_pattern"?, "status"? = "confirmed_blacklisted" }` → `201 BlacklistEntry`. Giá trị được chuẩn hóa (SĐT `+84` → `0`, STK chỉ giữ chữ số, URL chữ thường). Trạng thái chỉ tăng, không hạ.

### `GET /api/v1/ops/appeals` & `POST /api/v1/ops/appeals/{appeal_id}/review`
Quản lý và phê duyệt khiếu nại mở khóa từ hộ kinh doanh / shop:
- **GET** query tùy chọn: `?status=pending|approved|rejected` → `{ "appeals": BlacklistAppealOut[] }`.
- **POST `.../review`** body `{ "decision": "approve" | "reject", "review_notes"? }` → `200 BlacklistAppealOut`. Khi `approve`, hệ thống xóa thực thể khỏi `threat_blacklist` và xóa cache Redis tương ứng; khi `reject`, giữ nguyên trạng thái blacklist. Khiếu nại đã xử lý trước đó trả `409 APPEAL_ALREADY_REVIEWED`.

### `GET /api/v1/ops/fraud-graph?window_hours=168&focus_node_id=&max_nodes=80`
Phân tích đồ thị đường dây lừa đảo (**Mule-Ring Fraud Graph Analytics**) kết nối `transactions` + `threat_blacklist` qua 4 loại nút (`sender`, `recipient`, `device`, `ip`) và 3 loại cạnh (`TRANSFERRED_TO`, `USED_DEVICE`, `USED_IP`) để phát hiện sớm tài khoản nhận tiền rải rác từ nhiều nạn nhân hoặc cụm dùng chung thiết bị/IP trước cả khi có báo cáo (`FAN_IN_MULE`, `FAN_OUT_BURST`, `SHARED_DEVICE`, `SHARED_IP`). Hỗ trợ `?focus_node_id=...` để trích xuất nhanh mạng lưới 1-hop (Ego-network) quanh một nút nghi vấn và `?max_nodes=10..300` (ưu tiên hub, blacklist và bậc kết nối cao).
- **Response `200 OK`:** `{ "window_hours", "nodes": FraudGraphNode[], "edges": FraudGraphEdge[], "suspect_rings": FraudGraphRing[], "summary": { "total_nodes", "total_edges", "suspect_rings_count", "fan_in_accounts_count", "shared_infra_clusters_count" } }`.
- Đồng thời khi chấm điểm giao dịch thời gian thực (`POST /api/v1/transactions/transfer` hoặc `POST /api/v1/risk/evaluate`), engine đồ thị tự động cộng điểm rủi ro và gắn tín hiệu `GRAPH_FAN_IN_MULE_SUSPECTED`, `GRAPH_FAN_OUT_BURST`, `GRAPH_SHARED_INFRA_RING`, `GRAPH_BLACKLIST_HOP_LINK`.

### `GET /api/v1/ops/scam-reports`
Lấy danh sách báo cáo kiểm tra lừa đảo đa phương thức (`scam_reports`) trên toàn hệ thống cho đội ngũ Fraud Ops (mới nhất trước, tối đa 50 báo cáo).
- **Response `200 OK`:** `{ "items": [{ "report_id", "submitted_by", "submitted_by_name", "verdict", "risk_score", "scam_category", "summary", "advice_for_family", "tactics_detected", "extracted_entities", "shared_to_family", "created_at" }] }`.

---

## 8. AI Engine Direct Endpoints (Debugging & SDK Testing)

Chi tiết kiến trúc Ma trận Chấm điểm Đa chiều, thuật toán Giám định Ảnh (ELA) và cơ chế chống spam/tấn công xem tại **[docs/AI_ARCHITECTURE.md](AI_ARCHITECTURE.md)**. Các response dưới đây giữ nguyên định dạng thân thiện với người dùng cuối (không chứa `scientific_references`).

### `POST /api/v1/ai/analyze-tx`
Chấm điểm rủi ro ngữ cảnh đa chiều cho giao dịch (RFM/Structuring + Relationship Graph + Behavioral Telemetry + Semantic NLP + Entity/MST check).
- **Request Body:**
```json
{
  "amount": 25000000,
  "balance": 85000000,
  "recipient_name": "NGUYEN VAN A",
  "recipient_account": "190388889999",
  "recipient_bank": "Techcombank",
  "recipient_tax_code": null,
  "transfer_note": "Nop tien tam giu xac minh ho so",
  "persona_context": {
    "victim_age_group": "55_plus_senior",
    "guardian_relationship": "child_of_victim"
  },
  "relationship_context": {
    "prior_tx_count": 0,
    "protection_threshold": 5000000,
    "blacklist_hit": false
  },
  "velocity_context": {
    "tx_count_15m": 1,
    "cumulative_unfamiliar_amount_60m": 25000000,
    "seconds_since_last_tx": null,
    "is_sensitive_hours": false
  },
  "telemetry_context": {
    "in_active_call": true,
    "is_copy_pasted_account": true
  }
}
```
- **Response `200 OK`:**
```json
{
  "risk_score": 96,
  "risk_level": "CRITICAL",
  "recommended_status": "cooling_off",
  "cooling_off_seconds": 900,
  "scam_category": "POLICE_IMPERSONATION",
  "recipient_entity_type": "INDIVIDUAL",
  "merchant_verified": false,
  "detected_signals": [
    "FIRST_TIME_PAYEE",
    "ENTITY_CONTEXT_MISMATCH",
    "ACTIVE_CALL_COERCION_SIGNATURE",
    "THRESHOLD_EXCEEDED"
  ],
  "reasoning_for_victim": "Bác ơi, nội dung chuyển khoản này rất giống kịch bản giả danh cơ quan chức năng yêu cầu nộp tiền xác minh. Hệ thống tạm giữ 15 phút để người thân kiểm tra giúp bác nhé.",
  "reasoning_for_guardian": "Phát hiện chuyển 25.000.000đ tới tài khoản cá nhân mới trong lúc đang nghe điện thoại, nội dung có dấu hiệu giả danh công an tạm giữ hồ sơ.",
  "used_fallback": false
}
```

### `POST /api/v1/ai/analyze-scam`
Phân tích đa phương thức ảnh chụp màn hình tin nhắn Zalo/SMS, công văn giả hoặc đoạn text hội thoại (kết hợp Pixel-level ELA/EXIF Forensics + Gemini VLM + PhishVN URL Lexical Check + Regex IOC).
- Hỗ trợ JSON (`raw_text`, `image_base64`, `image_mime_type`) hoặc `multipart/form-data` (upload file tối đa `5 MB`, kiểm tra Magic Bytes).
- **Response `200 OK`:**
```json
{
  "verdict": "HIGH_RISK_SCAM",
  "risk_score": 92,
  "scam_category": "FAKE_AUTHORITY_DOCUMENT",
  "summary": "Công văn/tin nhắn có dấu hiệu giả mạo cơ quan chức năng nhằm đe dọa và yêu cầu chuyển tiền xác minh.",
  "forensic_analysis": {
    "software_signature": "Canva",
    "ela_anomaly_score": 78.4,
    "tampering_suspected": true,
    "forensic_note": "Phát hiện chữ ký phần mềm chỉnh sửa và bất thường mức nén điểm ảnh cục bộ tại vùng con dấu/số liệu."
  },
  "tactics_detected": [
    {
      "tactic": "AUTHORITY",
      "evidence": "Mạo danh cơ quan công an/thuế với văn phong đe dọa pháp lý"
    },
    {
      "tactic": "URGENCY",
      "evidence": "Yêu cầu chuyển tiền trong vòng 2 giờ"
    }
  ],
  "extracted_entities": {
    "bank_accounts": ["190388889999"],
    "phones": ["0987654321"],
    "urls": ["http://thue-xacminh-vn.xyz"]
  },
  "web_grounding_intel": {
    "searched": true,
    "summary": "Tên miền lạ không thuộc cổng thông tin chính thức của cơ quan nhà nước (.gov.vn).",
    "citations": []
  },
  "advice_for_family": "Tuyệt đối không chuyển tiền hoặc bấm vào đường link trong tin nhắn này."
}
```

### `POST /api/v1/ai/ops-copilot`
Sinh phân tích vụ việc và phản hồi hội thoại cho nhân viên Fraud Ops. Gửi `operator_question` kèm tùy chọn `chat_history` (`[{ "role": "user" | "assistant", "content": "..." }]`, tối đa 20 lượt) để trợ lý trả lời câu hỏi nối tiếp theo ngữ cảnh giao dịch và lịch sử trao đổi. Phản hồi có `operator_answer`, `case_summary`, `recommended_action`, mức độ ưu tiên (`priority_badge`), `call_script` thích ứng theo `PersonaContext`, `guidance_sms`, `verification_questions` và `suggested_followups` (3 gợi ý tiếp theo tự cập nhật theo diễn biến chat).

### `POST /api/v1/ai/verify-entity`
Tra cứu pháp nhân & enrich ngữ cảnh bên ngoài cho `recipient_name`, `tax_code`, số điện thoại hoặc URL (kết hợp **VietQR Tax API `api.vietqr.io/v2/business/{taxCode}`** + **PhishVN URL Lexical Check** + **Google Search Grounding Agent**).
- **Request Body:**
```json
{
  "recipient_name": "CONG TY CO PHAN FPT",
  "tax_code": "0101248141",
  "url": null,
  "phone": null,
  "enable_web_search": true
}
```
- **Response `200 OK`:**
```json
{
  "recipient_entity_type": "CORPORATION",
  "tax_lookup": {
    "found": true,
    "tax_code": "0101248141",
    "legal_name": "CÔNG TY CỔ PHẦN FPT",
    "status": "NNT đang hoạt động",
    "address": "Số 10 phố Phạm Văn Bạch, Phường Cầu Giấy, TP Hà Nội"
  },
  "url_risk": null,
  "web_grounding_intel": {
    "searched": true,
    "summary": "Doanh nghiệp công nghệ niêm yết hợp pháp tại Việt Nam, không ghi nhận cảnh báo lừa đảo.",
    "citations": [
      {
        "title": "FPT Corporation",
        "url": "https://fpt.com"
      }
    ]
  }
}
```

---

## 9. Zero-Friction Demo & Realtime Event Contract

### 9.1. Demo Endpoints
- `POST /api/v1/demo/scenario/{scenario_id}` (`1`, `2`, hoặc `3`): Kích hoạt nhanh 1 trong 3 kịch bản mẫu từ Proposal.
- `POST /api/v1/demo/reset`: Khôi phục dữ liệu sạch về trạng thái demo ban đầu (xóa dữ liệu phát sinh, nạp lại `waterpeach-api/app/seed_data/demo_seed.json`: Bác Minh `usr_minh_01`, Anh Nam `usr_nam_02`, Chị Linh `usr_linh_03` cùng 4 gia đình phụ và lịch sử vụ việc cho Fraud Ops). Response `{ "reset": true, "users": 11, "transactions": 36 }` (số đếm theo file seed).
- Response của `scenario`: `{ "scenario_id", "title", "next_step", "transaction": TransactionDetail | null, "scam_report": ScamCheckResponse | null }` (kịch bản 1, 2 trả `transaction`; kịch bản 3 trả `scam_report`).

### 9.2. Realtime Event Payload (`ws://localhost:8000/api/v1/ws/events`)
- Lọc theo vai trò: `?role=victim|guardian|fraud_ops` (bỏ trống = nhận tất cả). SSE dự phòng: `GET /api/v1/events/stream?role=...`, mỗi sự kiện gửi dạng `event: <EVENT>` + `data: <envelope JSON>`, keep-alive mỗi 15 giây.
- Payload giao dịch: `{ tx_id, status, risk_level, victim_id, amount, guardian_decision, ops_decision }` (+ `action` cho `OPS_CONTAINMENT_EXECUTED`). `FAMILY_SCAM_ALERT_SHARED`: `{ report_id, submitted_by, submitted_by_name, verdict, risk_score, summary }`. `DEMO_DATA_RESET`: `{ users, transactions }`.
- Có Redis (`REDIS_URL`): sự kiện đi qua kênh pub/sub `wp:events`, mọi instance API đều nhận nên có thể chạy nhiều instance. Không có Redis hoặc Redis mất kết nối: sự kiện chỉ phát trong tiến trình hiện tại, khi đó chạy 1 instance (Cloud Run `--max-instances 1`).

Mọi sự kiện real-time phát tới 3 phân hệ tuân theo cấu trúc envelope:
```json
{
  "event": "TX_COOLING_OFF_TRIGGERED",
  "timestamp": "2026-11-25T14:30:01+07:00",
  "target_roles": ["victim", "guardian", "fraud_ops"],
  "payload": {
    "tx_id": "tx_9f8a7b6c",
    "status": "cooling_off",
    "risk_level": "CRITICAL"
  }
}
```
Danh sách `event` chuẩn:
- `TX_COOLING_OFF_TRIGGERED`
- `GUARDIAN_DECISION_MADE`
- `OPS_INCIDENT_ESCALATED`
- `OPS_CONTAINMENT_EXECUTED`
- `OPS_APPEAL_SUBMITTED`
- `FAMILY_SCAM_ALERT_SHARED`
- `FAMILY_LINK_UPDATED`
- `DEMO_DATA_RESET`

---

## 10. Đặc tả UX: Mobile Banking Shell & Chế độ Xem Song Song (Split-View)

Để sản phẩm thể hiện đúng mô hình **Embedded SDK trong Ứng dụng Mobile Banking** thay vì một trang form demo đơn thuần:
- **Khung điện thoại Mobile-in-Web (`victim` & `guardian`):**
  - **Các luồng chạy thật 100% end-to-end (DB + AI + Realtime):** Màn hình Home hiển thị số dư thật (`balance`) & lịch sử giao dịch; luồng chuyển tiền + tra cứu STK người nhận (`lookup-account`) + Cầu dao xã hội (`cooling_off`); tạo/thêm/xóa thành viên nhóm gia đình (`Trusted Circle`) và cấu hình hạn mức; quét ảnh/tin nhắn lừa đảo đa phương thức (`scam-check`); xác nhận 1-chạm từ điện thoại người giám hộ.
  - **Các tiện ích ngân hàng phụ trợ (Visual Shell):** Nạp điện thoại, thanh toán hóa đơn, quét QR nhận tiền... hiển thị để hoàn thiện trải nghiệm Mobile Banking chân thực (khi nhấn hiện toast thông báo phạm vi demo).
- **Chế độ hiển thị (Role Switcher Bar):** Hỗ trợ chuyển đổi từng vai trò (*Bác Minh* / *Anh Nam* / *Chị Linh*) hoặc bật **Split-View (2 điện thoại cạnh nhau)** để quan sát giao dịch từ Bác Minh kích hoạt cảnh báo real-time trên máy Anh Nam ngay lập tức.
