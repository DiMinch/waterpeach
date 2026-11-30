# Danh mục thông tin giao diện Waterpeach

**Mục đích:** Tài liệu này thống kê đầy đủ các màn hình, thông tin, thao tác và luồng dữ liệu thực tế của frontend Waterpeach để đội ngũ tiện demo, kiểm thử và đối chiếu với đặc tả Proposal.

**Phạm vi:** Các route xác thực (`/login`, `/register`), ba khu vực người dùng (`/victim`, `/guardian`, `/fraud-ops`) và màn trình diễn hợp nhất (`/demo` — Split-View & B2B SDK Playground).

## 1. Tổng quan cấu trúc

| Khu vực | Route | Component chính | Mục đích |
|---|---|---|---|
| Đăng nhập | `/login`, `/login/victim`, `/login/guardian`, `/login/fraud-ops` | `LoginPage` + các page theo vai trò | Xác thực qua `POST /api/v1/auth/login` bằng SĐT & mật khẩu, lưu token + `AuthUser` |
| Đăng ký tự phục vụ | `/register` | `RegisterPage` | Đăng ký tài khoản bảo vệ mới (`POST /api/v1/auth/register`) theo nhóm tuổi |
| Người được bảo vệ | `/victim` | `VictimPanel` trong `workspace.tsx` | Số dư thật, tra cứu STK, chuyển tiền có Cầu dao xã hội, kiểm tra lừa đảo & Vòng tròn tin cậy |
| Người giám hộ | `/guardian`, `/guardian/feed`, `/guardian/family`, `/guardian/profile` | `GuardianPanel` trong `workspace.tsx` | Nhận cảnh báo real-time, quyết định 1-chạm (Đỏ/Vàng/Xanh), xem Bảng tin & người thân được bảo vệ |
| Fraud Ops | `/fraud-ops`, `/overview`, `/queue`, `/threats`, `/scams`, `/copilot`, `/reports` | `FraudOpsWorkspace` | Hàng đợi ưu tiên AI, Case Brief & De-escalation Copilot, Threat Blacklist, Entity Verifier, Báo cáo lừa đảo |
| Live Demo & B2B SDK | `/demo` | `DemoSplitViewPage` | Split-View 2 điện thoại song song (Victim + Guardian), 3 kịch bản 1-chạm, Reset Demo & B2B Risk API Playground |

Các route xác thực đặt trong route group `(auth)`; các workspace và `/demo` đặt trong `(workspace)`. Toàn bộ các vai trò kết nối WebSocket (`WS /api/v1/ws/events?role=...`) để đồng bộ sự kiện thời gian thực.

## 2. Đăng nhập & Đăng ký

| Thành phần | Hành vi hiện tại |
|---|---|
| Xác thực thật | Cả `/login` và `/login/{victim,guardian,fraud-ops}` đều gọi `POST /api/v1/auth/login`, lưu `waterpeach-access-token` và `waterpeach-user` vào `sessionStorage` |
| Đăng nhập nhanh | Điền sẵn SĐT seed (`0901 234 567`, `0987 001 122`, `0909 888 777`) và gọi `/auth/login` thật khi bấm Đăng nhập |
| Đăng ký mới (`/register`) | Tạo user vai trò `victim` kèm `age_group` (`55_plus_senior`, `26_55_adult`, `18_25_student`, `under_18`) qua `POST /api/v1/auth/register` |
| Dữ liệu động | Mọi workspace đọc `user_id` và tên từ `AuthUser` đang đăng nhập (chỉ fallback về tài khoản mặc định khi mở trực tiếp chưa qua login) |

## 3. Victim App (`/victim`)

### Navigation
Tổng quan, Chuyển tiền, Người thân và Hồ sơ (Cài đặt bảo mật truy cập từ Hồ sơ).

### Màn hình & Tính năng End-to-End
- **Tổng quan:** Hiển thị số dư khả dụng thật (`GET /users/{user_id}/profile`), banner cảnh báo + đồng hồ đếm ngược (`CountdownBadge`) khi có giao dịch đang `cooling_off`, và danh sách giao dịch gần đây kèm lý do từ AI.
- **Chuyển tiền an toàn:**
  - Nút **Tra cứu người nhận** gọi `GET /transactions/lookup-account`, hiển thị tên chủ tài khoản nhận (`account_holder_name`), trạng thái người quen/lạ và cảnh báo Threat Blacklist.
  - Checkbox **"Đang nghe điện thoại trong lúc chuyển"** (`in_active_call`) gửi kèm telemetry vào `POST /transactions/transfer`.
  - Khi kích hoạt Cầu dao xã hội (`cooling_off`), đồng hồ đếm ngược hiển thị trực tiếp thời gian còn lại theo `cooling_off_expires_at`.
- **Kiểm tra lừa đảo đa phương thức (`ScamCard`):**
  - Gửi ảnh chụp màn hình, đoạn ghi âm (`WAV`/`MP3`) hoặc văn bản tới `POST /scam-check/analyze`.
  - Hiển thị điểm rủi ro, phân loại kịch bản, thủ thuật thao túng tâm lý (`tactics_detected`), thực thể trích xuất (`IOCs`), kết quả **Giám định ảnh kỹ thuật số (`forensic_analysis`: điểm ELA, dấu hiệu chỉnh sửa, phần mềm như Canva/Photoshop)** và **Lời khuyên cho gia đình (`advice_for_family`)**.
- **Vòng tròn tin cậy (`Trusted Circle`):**
  - Kiểm tra SĐT người thân trước khi mời qua `GET /users/search` (gợi ý tên nếu đã có tài khoản hoặc trạng thái hợp lệ).
  - Thêm/gỡ thành viên qua `POST /family/members` và `DELETE /family/members/{link_id}`.
- **Cài đặt bảo vệ:** Cập nhật ngưỡng bảo vệ & giờ nhạy cảm xuống DB qua `PUT /family/settings`.

## 4. Guardian Hub (`/guardian`)

### Navigation
Cảnh báo (`/guardian`), Bảng tin (`/guardian/feed`), Gia đình (`/guardian/family`) và Hồ sơ (`/guardian/profile`).

### Tính năng End-to-End
- **Tóm tắt & Danh sách người thân được bảo vệ:** Tải từ `GET /guardian/protected-members`, hiển thị đúng số lượng, tên, quan hệ và số cảnh báo đang chờ (tuyệt đối không hiển thị số dư hoặc giao dịch `completed` thường ngày theo chuẩn Privacy-First).
- **Cảnh báo & Quyết định 1-chạm (`POST /guardian/transactions/{tx_id}/decision`):**
  - Hiển thị đồng hồ đếm ngược `CountdownBadge`.
  - **Nút Đỏ (`flag_scam`):** Chặn & hoàn tiền, đẩy case lên Fraud Ops qua WebSocket.
  - **Nút Vàng (`hold_verify`):** Gia hạn thêm 30 phút và hiển thị **3 câu hỏi xác minh nhẹ nhàng (`suggested_verification_questions`)** ngay trên thẻ cảnh báo; thẻ vẫn giữ mở để người giám hộ bấm Đỏ/Xanh tiếp.
  - **Nút Xanh (`approve_safe`):** Giải ngân giao dịch tức thì và tự đóng cảnh báo giả phía Fraud Ops.
- **Bảng tin an toàn gia đình:** Hiển thị các cảnh báo lừa đảo được chia sẻ từ `GET /family/safety-feed`.

## 5. Fraud Ops Future Workspace (`/fraud-ops`)

### Các khu vực & Tích hợp Backend
- **Overview (`/fraud-ops`):** KPI real-time từ `GET /ops/incidents`, phân bố rủi ro, hoạt động Threat Blacklist và tóm tắt vận hành AI.
- **Incident Queue (`/fraud-ops/queue`):**
  - Hàng đợi ưu tiên AI + tín hiệu gia đình; xem `GET /ops/incidents/{tx_id}/brief` (Case Summary, Network Threat Intel).
  - **AI De-escalation Copilot:** Tự động nạp `call_script`, trạng thái tâm lý (`victim_psychological_state`), tin nhắn hướng dẫn (`guidance_sms`) và 3 câu hỏi xác minh (`verification_questions`) từ AI backend.
  - **Hành động ngăn chặn 1-chạm (`POST /ops/incidents/{tx_id}/action`):** Hỗ trợ đầy đủ **Chặn & theo dõi** (`blacklist_recipient` — hoạt động cho cả case `cooling_off` và `blocked` đang chờ `ops_decision === "pending"`), **Mở khóa** (`release_transaction`) và **Xuất báo cáo tra soát** (`export_report` tải JSON).
- **Tình báo gian lận (`/fraud-ops/threats`):**
  - Bảng Threat Blacklist (`GET /ops/blacklist`).
  - Form bổ sung thủ công thực thể vào Blacklist (`POST /ops/blacklist`).
  - Công cụ **Tra cứu Pháp nhân** (`POST /ai/verify-entity`) kết hợp VietQR MST, PhishVN URL Lexical Check và Google Search Grounding.
- **Báo cáo lừa đảo (`/fraud-ops/scams`):** Bảng báo cáo đa phương thức toàn hệ thống từ `GET /ops/scam-reports` kèm thực thể IOC trích xuất.
- **AI Copilot (`/fraud-ops/copilot`):** Trò chuyện nhiều lượt có ngữ cảnh (`chat_history`) qua `POST /ai/ops-copilot`, hiển thị rõ nhãn khi chạy chế độ dự phòng (`used_fallback`).

## 6. Live Demo & B2B SDK Playground (`/demo`)

- **Top Control Bar:** 3 nút chạy nhanh **Kịch bản mẫu (`POST /demo/scenario/{1|2|3}`)** và nút **Reset Demo (`POST /demo/reset`)**.
- **Split-View:** Đặt 2 khung điện thoại **Bác Minh** và **Anh Nam** cạnh nhau, cập nhật đồng bộ qua WebSocket để quan sát Cầu dao xã hội theo thời gian thực.
- **B2B SDK Playground:** Gửi request `POST /api/v1/risk/evaluate` kèm header `X-API-Key` và xem payload `RiskEvaluateResponse` trả về trực tiếp.

## 7. File nguồn tham chiếu

- `waterpeach-web/src/app/(auth)/login/page.tsx` & `waterpeach-web/src/app/(auth)/register/page.tsx`
- `waterpeach-web/src/lib/auth-session.ts` & `waterpeach-web/src/lib/api-client.ts`
- `waterpeach-web/src/app/(workspace)/workspace.tsx` & `waterpeach-web/src/app/(workspace)/countdown-badge.tsx`
- `waterpeach-web/src/app/(workspace)/victim/victim-panel.tsx`
- `waterpeach-web/src/app/(workspace)/guardian/guardian-panel.tsx`
- `waterpeach-web/src/app/(workspace)/fraud-ops/fraud-ops-workspace.tsx`
- `waterpeach-web/src/app/(workspace)/demo/page.tsx`
- `waterpeach-web/src/types/api.ts` & `docs/API_CONTRACT.md`
