# waterpeach — Mạng lưới Bảo vệ Tài chính Gia đình & Future Workspace cho Đội ngũ Chống gian lận

> **Human Centered. AI Powered.**  
> *Giải pháp B2B2C Embedded SDK/API ("Cầu dao xã hội" — Social Circuit Breaker) tích hợp trực tiếp vào hệ sinh thái Ứng dụng Ngân hàng & Ví điện tử.*  
> **Dự thi:** MoMo Tech Contest — MoMo TechDay 2026

---

## 0. Dùng thử nhanh

| | Địa chỉ |
|---|---|
| **Web App (3 vai trò)** | https://waterpeach-web.vercel.app |
| **API + Swagger UI** | https://wa-7aa3ad11549d4d17895e9e28bd5e61ce.ecs.us-east-1.on.aws/docs (health: https://wa-7aa3ad11549d4d17895e9e28bd5e61ce.ecs.us-east-1.on.aws/health/ready) |
| **Split-View Demo & B2B SDK Playground** | https://waterpeach-web.vercel.app/demo (2 điện thoại Bác Minh + Anh Nam cạnh nhau, tab gọi B2B Risk API) |
| **Hướng dẫn chạy local** | [Mục 8](#8-hướng-dẫn-cài-đặt--khởi-chạy) |

**Tài khoản dùng thử** — mật khẩu chung: **`waterpeach-demo`**

| Vai trò | Nhân vật | Số điện thoại đăng nhập |
|---|---|---|
| Người được bảo vệ (`victim`) | Bác Minh | `0901234567` |
| Người giám hộ (`guardian`) | Anh Nam (con trai Bác Minh) | `0987001122` |
| Nhân viên Fraud Ops (`fraud_ops`) | Chị Linh | `0909888777` |

Danh sách đủ 11 tài khoản (5 gia đình) nằm trong [`waterpeach-api/app/seed_data/README.md`](waterpeach-api/app/seed_data/README.md). Toàn bộ là **dữ liệu giả lập** (xem [Mục 10.3](#103-dữ-liệu-sử-dụng-điều-124)).

**Thử 3 kịch bản trong 3 phút:** đăng nhập Bác Minh → bấm kịch bản mẫu 1 (lừa đảo giả danh Công an) → đăng nhập Anh Nam ở tab khác để thấy cảnh báo realtime và bấm Chặn → đăng nhập Chị Linh để xem AI Case Brief và đưa STK vào Blacklist. Kịch bản 2 (giao dịch hợp lệ, người thân bấm An toàn) và 3 (quét tin nhắn lừa đảo) xem ở [Mục 7](#7-trải-nghiệm-mobile-banking-thực-chiến--zero-friction-demo-ux).

Người không rành kỹ thuật: xem **[Hướng dẫn nhanh (không hình: luồng, tài khoản, biến môi trường)](docs/guide/HUONG_DAN_NHANH.md)**, **[Hướng dẫn sử dụng có ảnh](docs/guide/HUONG_DAN_SU_DUNG.md)** (chạy app trên máy bằng Docker, từng màn hình của 3 vai trò) và **[Kịch bản demo từng bước để chụp màn hình](docs/guide/KICH_BAN_DEMO.md)**.

---

## 1. Tổng quan & Định vị Sản phẩm

Trong hệ sinh thái tài chính số tại Việt Nam, hệ thống AI phát hiện gian lận truyền thống đã làm rất tốt việc cảnh báo tự động. Tuy nhiên, **điểm mù nguy hiểm nhất** vẫn tồn tại ở nhóm nạn nhân bị **thao túng tâm lý (Social Engineering)** — nơi kẻ gian giả danh cơ quan công an, tòa án, điện lực hoặc shipper để cô lập tâm lý nạn nhân, khiến họ chủ động bỏ qua cảnh báo popup trên app để chuyển toàn bộ tiền tiết kiệm. Đồng thời, đội ngũ vận hành (**Fraud Ops**) phải xử lý hàng ngàn cảnh báo mỗi ngày trong tình trạng **mù ngữ cảnh xã hội**, thiếu thông tin xác thực từ người thân.

**waterpeach** giải quyết bài toán kép này bằng cách chuyển dịch từ mô hình *cảnh báo đơn lẻ* sang **"Cầu dao xã hội" (Social Circuit Breaker)**: kết nối hai chiều giữa **Vòng tròn Gia đình (Privacy-First)** và **Future Workspace của đội ngũ Fraud Ops**, dưới sự điều phối của 3 động cơ AI chuyên biệt.

### Giá trị thương mại cho Ngân hàng & Fintech (ROI)
- **Giảm cảnh báo giả (False Positives):** Xác nhận *"An toàn"* từ người thân giúp giải phóng giao dịch hợp lệ ngay lập tức, giảm tải chi phí nhân sự gọi điện xác minh. Dashboard Fraud Ops đo chỉ số này trực tiếp qua `false_positive_reduction_pct` (tỉ lệ vụ việc tự đóng nhờ người thân); trên bộ dữ liệu giả lập ban đầu đạt **25%**, mục tiêu tối ưu vận hành hướng tới **70–80%** khi mở rộng mạng lưới gia đình.
- **Ngăn chặn thất thoát tiền & khiếu nại pháp lý:** Chặn đứng giao dịch lừa đảo ngay trong giai đoạn **hạ nhiệt (Cooling-off)** trước khi tiền bị tẩu tán qua các tài khoản rác.
- **Tăng độ gắn kết hệ sinh thái (Family Lock-in):** Khi con cái liên kết *Vòng tròn tin cậy* để bảo vệ bố mẹ trên cùng một nền tảng ngân hàng/ví điện tử, tỷ lệ giữ chân khách hàng (Retention) tăng cho cả hộ gia đình.
- **Tích hợp B2B2C không cần cài app mới:** Đóng gói dạng Embedded SDK/Widget + REST API cho phép ngân hàng và siêu ứng dụng nhúng trực tiếp vào luồng chuyển tiền sẵn có.

---

## 2. Đặc tả 3 Phân hệ Liên thông Thời gian thực

Hệ thống gồm **3 phân hệ** tương tác thời gian thực qua **WebSocket** (`/api/v1/ws/events`, có **SSE** `/api/v1/events/stream` dự phòng). Khi chạy nhiều instance API, sự kiện được chuyển giữa các instance qua **Redis Pub/Sub**. Ba phân hệ đại diện cho 3 vai trò người dùng:

### 2.1. Phân hệ 1: Embedded Banking UI — Thành viên được bảo vệ (VD: Bác Minh, 65 tuổi)
Giao diện mô phỏng ứng dụng Ngân hàng/Ví điện tử đã tích hợp **waterpeach SDK**:
- **Thiết lập Vòng tròn tin cậy (Trusted Circle):** Liên kết người giám hộ (gõ SĐT là thấy ngay tên người đó); cài đặt ngưỡng bảo vệ linh hoạt (VD: chuyển cho người lạ trên 5.000.000 VNĐ, khung giờ nhạy cảm 22h–6h, hoặc tự động kích hoạt khi điểm rủi ro AI cao).
- **Cam kết Privacy-First:** Người giám hộ **KHÔNG** thấy số dư tài khoản và **KHÔNG** thấy lịch sử chi tiêu bình thường — chỉ nhận thông báo khi *"Cầu dao xã hội"* được kích hoạt.
- **Luồng Chuyển tiền có Cầu dao xã hội (Protected Transfer Flow):**
  - Rủi ro **Thấp**: Giao dịch đi qua bình thường, không gây cản trở trải nghiệm.
  - Rủi ro **Cao / Nghiêm trọng**: Giao dịch chuyển sang trạng thái **Tạm giữ hạ nhiệt (`cooling_off`)** kèm đồng hồ đếm ngược và giải thích bằng ngôn ngữ bình dân, dễ hiểu.
  - STK đã bị xác nhận lừa đảo trong Threat Blacklist: chặn ngay, không trừ tiền.
- **Trợ lý Kiểm tra Lừa đảo Đa phương thức (Multimodal Scam Check):** Tải lên ảnh chụp màn hình tin nhắn Zalo/SMS, công văn/hóa đơn giả, đoạn text hoặc audio cuộc gọi đáng ngờ để AI khoanh vùng dấu hiệu thao túng tâm lý và gửi cảnh báo nhanh cho cả nhà.

### 2.2. Phân hệ 2: Family Guardian Hub — Người giám hộ (VD: Anh Nam, con trai)
- **Cảnh báo Khẩn cấp Thời gian thực (Real-time Alert Card):** Hiển thị tối giản theo chuẩn Privacy-First (tên người thân, số tiền, tài khoản nhận, bản tóm tắt rủi ro do AI giải thích).
- **Quyền Quyết định 1-Chạm (Social Verification Actions):**
  - **Nút Đỏ — *"Nghi ngờ lừa đảo! Chặn & Báo Fintech"*:** Chặn giao dịch, hoàn tiền tạm giữ và đẩy hồ sơ lên mức *Critical* tại Fraud Ops Workspace.
  - **Nút Xanh — *"An toàn, tôi đã xác nhận"*:** Mở khóa giao dịch ngay lập tức và tự động đóng cảnh báo giả phía Fintech.
  - **Nút Vàng — *"Cần gọi xác minh thêm"*:** Gia hạn tạm giữ và gợi ý câu hỏi kiểm tra nhanh không gây hoảng loạn.
- **Danh sách người thân đang bảo vệ** và **Bảng tin An toàn Gia đình (Family Safety Feed)** lưu các mẫu tin nhắn/cuộc gọi lừa đảo đã kiểm tra để cả gia đình cùng nâng cao cảnh giác.

### 2.3. Phân hệ 3: Fintech Fraud Ops Future Workspace — Đội ngũ Vận hành (VD: Chị Linh)
Trọng tâm thể hiện chủ đề *"Imagine the Future Workspace"*:
- **Hàng đợi Ưu tiên Thông minh (AI-Triaged Incident Queue):** Tự động phân hạng vụ việc dựa trên **Điểm rủi ro AI + Tín hiệu từ Gia đình** (case có người thân báo lừa đảo đẩy lên đầu; case người thân xác nhận an toàn chuyển vào *Auto-Resolved*).
- **AI Case Brief & Network Threat Intelligence:** Tổng hợp bức tranh vụ việc (giao dịch, hành vi bất thường, bằng chứng đa phương thức, phản hồi giám hộ) và đối chiếu chéo số tài khoản/SĐT/URL với báo cáo lừa đảo của các gia đình khác.
- **AI De-escalation Copilot:** Sinh kịch bản gọi điện trấn an (Call Script), tin nhắn hướng dẫn và trả lời câu hỏi của nhân viên theo ngữ cảnh vụ việc, cá nhân hóa theo độ tuổi và kịch bản lừa đảo.
- **Hành động 1-Chạm (1-Click Containment):** Hủy & hoàn tiền, đưa tài khoản nhận vào Threat Blacklist toàn hệ thống, xuất Incident Report; tra cứu Threat Blacklist và kho báo cáo lừa đảo.

---

## 3. Kiến trúc AI Cốt lõi (AI-Native Core — Google Gemini)

`waterpeach` vận hành dựa trên **3 động cơ AI** gọi **Google Gemini API** qua SDK chính thức `google-genai` với **Structured Outputs (JSON)**, kết hợp **Ma trận Chấm điểm Đa chiều**, **Giám định Ảnh Kỹ thuật số (ELA/EXIF)** và **Google Search Grounding** (chi tiết học thuật & công thức tại **[docs/AI_ARCHITECTURE.md](docs/AI_ARCHITECTURE.md)**).

**Cấu hình model** (`waterpeach-api/app/core/config.py`, đổi được qua biến môi trường):
- Model chính `GEMINI_MODEL=gemini-4-hydrogen`; danh sách dự phòng `GEMINI_FALLBACK_MODELS` thử lần lượt `gemini-3.5-flash-lite`, `gemini-3.5-flash`, `gemini-2.5-flash`, `gemini-3.6-flash` khi model chính lỗi hoặc hết quota.
- Mỗi lời gọi có timeout `AI_TIMEOUT_SECONDS=8`. Hết timeout, lỗi mạng hoặc không có API key thì hệ thống dùng **bộ luật heuristic dự phòng** (`app/ai/fallbacks.py`) để luồng chuyển tiền không bị nghẽn; response có cờ `used_fallback`.

1. **Động cơ 1 — Contextual Transaction Risk Engine (`/api/v1/ai/analyze-tx`):**
   - *Đầu vào:* Payload giao dịch (số tiền, `recipient_name` & MST nếu có, lịch sử quan hệ, cửa sổ trượt RFM/tần suất, tín hiệu cuộc gọi `in_active_call`, nội dung chuyển khoản) + `PersonaContext` (độ tuổi & quan hệ gia đình).
   - *Xử lý:* Ma trận Chấm điểm 5 chiều (RFM & Structuring Detection + Payee Relationship Graph + Behavioral Coercion Telemetry + Semantic NLP + Threat Intel) — phân biệt bạn bè chuyển tiền điện với kẻ gian giả danh, bắt hành vi chia nhỏ giao dịch lách hạn mức.
   - *Đầu ra:* `risk_score` (0–100), `risk_level` (`LOW` | `MEDIUM` | `HIGH` | `CRITICAL`), `scam_category`, `reasoning_for_victim` (thích ứng giọng văn theo hồ sơ), `reasoning_for_guardian`.
2. **Động cơ 2 — Multimodal Scam Analyzer (`/api/v1/ai/analyze-scam`, `/analyze-scam/upload`):**
   - *Đầu vào:* Hình ảnh chụp màn hình tin nhắn, công văn/hóa đơn giả, text hoặc audio hội thoại.
   - *Xử lý:* Giám định ảnh mức điểm ảnh (**ELA Error Level Analysis** + quét **EXIF Software Signature**) kết hợp Gemini đa phương thức, bộ phân tích URL theo đặc trưng **PhishVN**, và nhận diện 5 thủ thuật thao túng tâm lý PPSE (*Authority, Urgency, Fear, Greed, Reciprocity/Commitment*).
   - *Đầu ra:* Kết luận rủi ro, báo cáo giám định ảnh, dấu hiệu thao túng cụ thể và trích xuất thực thể nguy hiểm (`IOCs`: STK, SĐT, URL).
3. **Động cơ 3 — Agentic Fraud Ops Copilot (`/api/v1/ai/ops-copilot`) & Entity Verifier (`/api/v1/ai/verify-entity`):**
   - *Xử lý & Đầu ra:* Tra cứu MST qua **VietQR Business API**, đối chiếu thông tin trên Google (`google_search` grounding), tổng hợp Case Summary, sinh Call Script hạ nhiệt và trả lời hội thoại nhiều lượt với nhân viên theo `PersonaContext`.

---

## 4. Kiến trúc Hệ thống Monorepo & Ngăn xếp Công nghệ

Monorepo gồm **2 ứng dụng**: Frontend **Next.js** (`waterpeach-web`) và một máy chủ **FastAPI** (`waterpeach-api`) gộp **Core Backend** và **AI Engine**, dùng **PostgreSQL** (Supabase khi lên cloud, container Postgres khi chạy local) và **Redis** (tùy chọn).

- **Lợi thế khi gộp BE + AI trên FastAPI:** Loại bỏ độ trễ network hop giữa tầng nghiệp vụ và tầng suy luận AI; đồng nhất kiểu dữ liệu **Pydantic** giữa B2B Risk API (`/api/v1/risk/evaluate`), SQLAlchemy Async ORM và Gemini Structured Outputs; giữ ranh giới module rõ ràng (`app/api`, `app/services`, `app/ai`) để sẵn sàng tách worker/scale độc lập khi cần.
- **Triển khai production:** Web trên **Vercel**; API trên **AWS ECS** (vùng `us-east-1`; hạ tầng và CI/CD bằng GitHub Actions + OIDC trong [`infra/`](infra/README.md)); database trên **Supabase**.

```mermaid
flowchart LR
    User["3 Vai trò\n(Bác Minh / Anh Nam / Chị Linh)"] -->|HTTPS| Web["waterpeach-web\nNext.js App Router + TypeScript + Tailwind\n(Vercel)"]
    Web -->|"REST + WebSocket/SSE"| Api["waterpeach-api\nFastAPI: Core BE + AI Engine\n(AWS ECS/Fargate)"]
    Partner["Core Banking / Fintech Partner"] -->|"B2B Risk API + X-API-Key\n/api/v1/risk/evaluate"| Api
    Api -->|"SQLAlchemy Async (asyncpg)"| DB[("PostgreSQL\nSupabase")]
    Api -.->|"Blacklist cache & Pub/Sub\n(tùy chọn)"| Redis[("Redis 7")]
    Api -->|"google-genai\nStructured Outputs"| Gemini["Google Gemini API"]
    Api -->|"Tra cứu MST"| VietQR["VietQR Business API"]
```

### Cấu trúc Thư mục Monorepo & Trách nhiệm Tầng Code

```text
waterpeach/
├── AGENTS.md                       # Quy chuẩn Harness Engineering (Git branching, separation of concerns, verify gate)
├── docs/
│   ├── AI_ARCHITECTURE.md          # Kiến trúc AI, Ma trận 5 chiều, Giám định ELA, tài liệu tham khảo
│   ├── API_CONTRACT.md             # Đặc tả REST endpoints, JSON schemas, B2B Risk API & realtime events
│   ├── CLOUD_SETUP.md              # Thiết lập Supabase & biến môi trường cloud
│   ├── UI_INTERFACE_INVENTORY.md   # Danh mục màn hình, thông tin & thao tác của frontend
│   ├── postman/                    # Postman collection 3 kịch bản demo + Auth + B2B
│   └── test-reports/               # Kết quả kiểm thử end-to-end & Newman
├── infra/                          # Terraform AWS (ECS/Fargate, ALB, ECR) + GitHub OIDC cho deploy API
├── .github/workflows/              # CI (ruff, pytest, eslint, next build), deploy API (AWS), deploy Web (Vercel)
├── waterpeach-web/                 # Frontend (Next.js App Router + TypeScript + Tailwind CSS + pnpm)
│   ├── src/
│   │   ├── app/                    # Route (auth)/login và (workspace)/victim | guardian | fraud-ops | demo
│   │   ├── components/             # fraud-ops/, guardian/, shared/
│   │   ├── lib/                    # Typed API client
│   │   └── types/                  # TypeScript interfaces (ánh xạ 1-1 với docs/API_CONTRACT.md)
│   └── public/                     # Logo
├── waterpeach-api/                 # Unified Backend & AI Server (Python FastAPI + uv)
│   ├── alembic/                    # Database migrations (dùng DIRECT_URL cổng 5432)
│   ├── app/
│   │   ├── main.py                 # FastAPI entrypoint, CORS, routers, /health
│   │   ├── core/                   # Settings, auth (PBKDF2 + token ký HMAC), B2B X-API-Key, lỗi chuẩn
│   │   ├── db/                     # AsyncSession (asyncpg), Supabase client, Redis client
│   │   ├── models/                 # ORM models (users, family_links, transactions, scam_reports, threat_blacklist)
│   │   ├── schemas/                # Pydantic v2 DTOs (Single Source of Truth cho API & Gemini Structured Outputs)
│   │   ├── api/v1/                 # Tầng HTTP/WS (không chứa SQL hay business logic)
│   │   ├── services/               # Nghiệp vụ: state machine giao dịch, Trusted Circle, blacklist cache, realtime relay
│   │   ├── ai/                     # 3 động cơ AI + fallback heuristic + knowledge base
│   │   └── seed_data/              # demo_seed.json (dữ liệu giả lập) + README
│   ├── scripts/                    # seed_db.py, e2e_scenarios.py, e2e_server.py
│   ├── tests/                      # pytest + httpx
│   └── pyproject.toml
├── docker-compose.yml              # Môi trường local: Postgres, Redis, API, Web
└── .env.example                    # Biến môi trường mẫu cho local
```

### Thiết kế Cơ sở Dữ liệu
- **`users`**: `id`, `name`, `role` (`victim` | `guardian` | `fraud_ops`), `phone`, `account_number`, `bank_name`, `balance` (chỉ trả cho chính chủ tài khoản `victim`, không bao giờ trả cho `guardian`), `age_group`, `avatar`, `protection_threshold`, `sensitive_hours_enabled`, `auto_trigger_high_risk`, `password_hash`.
- **`family_links`**: `id`, `victim_id`, `guardian_id`, `relationship`, `guardian_relationship`, `privacy_mode` (`alert_only`), `status`.
- **`transactions`**: `id`, `sender_id`, `recipient_name`, `recipient_account`, `recipient_bank`, `amount`, `transfer_note`, `status` (`completed` | `cooling_off` | `blocked` | `released`), `cooling_off_expires_at`, `ai_risk_score`, `ai_analysis_json`, `guardian_decision` (`pending` | `flag_scam` | `approve_safe` | `hold_verify`), `ops_decision` (`pending` | `confirmed_fraud` | `false_positive`), `partner_tx_ref`, `created_at`.
- **`scam_reports`**: `id`, `submitted_by`, `image_url`, `raw_text`, `ai_verdict`, `risk_score`, `scam_category`, `tactics_detected`, `extracted_entities_json` (SĐT, STK, URL), `shared_to_family`, `created_at`.
- **`threat_blacklist`**: `id`, `entity_type` (`bank_account` | `phone` | `url`), `entity_value`, `report_count`, `scam_pattern`, `status` (`suspected` | `confirmed_blacklisted`).

---

## 5. API Contract Tóm tắt

Chi tiết payload, mã lỗi và sự kiện realtime: **[docs/API_CONTRACT.md](docs/API_CONTRACT.md)**. Swagger UI tự sinh tại `/docs` khi chạy `waterpeach-api`.

| Nhóm | Method & Path | Mục đích |
| :--- | :--- | :--- |
| **System** | `GET /health`, `GET /health/ready` | Liveness; readiness (Database + Redis) |
| **Auth & tra cứu** | `POST /api/v1/auth/register` | Tự đăng ký tài khoản (người được bảo vệ hoặc người giám hộ) |
| | `POST /api/v1/auth/login` | Đăng nhập bằng SĐT + mật khẩu, trả token Bearer |
| | `GET /api/v1/auth/me` | Thông tin tài khoản từ token |
| | `GET /api/v1/users/search` | Tra SĐT để biết là ai trước khi thêm người thân (không trả số dư) |
| **B2B Partner API** | `POST /api/v1/risk/evaluate` | Core Banking gửi giao dịch để chấm điểm rủi ro (`X-API-Key`, tùy chọn `webhook_url`) |
| | `GET /api/v1/risk/webhooks/deliveries`, `POST .../retry`, `POST .../verify-signature` | Nhật ký B2B Webhook callback ký HMAC-SHA256, gửi lại & kiểm chứng chữ ký |
| **Mobile Banking** | `GET /api/v1/users/{user_id}/profile` | Số dư, hồ sơ & giao dịch gần đây của chính chủ |
| | `GET /api/v1/transactions/lookup-account` | Tra tên người nhận & kiểm tra Blacklist |
| | `POST /api/v1/transactions/transfer` | Chuyển tiền có Cầu dao xã hội |
| | `GET /api/v1/transactions/{tx_id}` | Trạng thái & đồng hồ đếm ngược cooling-off |
| **Trusted Circle** | `GET /api/v1/family/trusted-circle` | Thành viên nhóm gia đình & ngưỡng bảo vệ |
| | `POST /api/v1/family/members`, `DELETE /api/v1/family/members/{link_id}` | Thêm / gỡ người giám hộ |
| | `PUT /api/v1/family/settings` | Hạn mức & khung giờ nhạy cảm |
| | `GET /api/v1/family/safety-feed` | Bảng tin An toàn Gia đình |
| | `GET /api/v1/family/privacy-audit` | Nhật ký minh bạch ai đã xem cảnh báo nào lúc nào (Privacy-First Audit) |
| **Guardian Hub** | `GET`, `POST /api/v1/guardian/protected-members` | Danh sách người thân đang bảo vệ; thêm người thân cần bảo vệ |
| | `GET /api/v1/guardian/alerts` | Cảnh báo tối giản chuẩn Privacy-First |
| | `POST /api/v1/guardian/transactions/{tx_id}/decision` | Quyết định 1-chạm (`flag_scam` / `approve_safe` / `hold_verify`) |
| **Web Push (FCM)** | `POST`, `DELETE`, `GET /api/v1/notifications/push/*` | Đăng ký/hủy FCM Web Push nhận `TX_COOLING_OFF_TRIGGERED` ngoài app |
| **Scam Check & Appeals** | `POST /api/v1/scam-check/analyze` | Quét ảnh/text/audio, lưu báo cáo, đẩy IOCs theo đồng thuận >= 3 gia đình |
| | `POST /api/v1/appeals`, `GET /api/v1/appeals/{appeal_id}` | Hộ kinh doanh/shop gửi và tra cứu khiếu nại mở khóa Blacklist |
| **Fraud Ops** | `GET /api/v1/ops/incidents` | Hàng đợi ưu tiên + chỉ số (critical, auto-resolved, % giảm cảnh báo giả) |
| | `GET /api/v1/ops/incidents/{tx_id}/brief` | AI Case Brief + Network Intel + Call Script |
| | `POST /api/v1/ops/incidents/{tx_id}/action` | Hủy & hoàn tiền, blacklist, thả giao dịch, xuất báo cáo |
| | `GET`, `POST /api/v1/ops/blacklist` | Tra cứu & bổ sung Threat Blacklist (hiển thị đồng thuận `>= 3` gia đình) |
| | `GET /api/v1/ops/appeals`, `POST /api/v1/ops/appeals/{appeal_id}/review` | Rà soát & phê duyệt khiếu nại mở khóa cho shop |
| | `GET /api/v1/ops/fraud-graph` | Đồ thị đường dây lừa đảo (`fan-in` / `fan-out` / chung thiết bị & IP) |
| | `GET /api/v1/ops/scam-reports` | Kho báo cáo lừa đảo từ các gia đình |
| **AI Engines** | `POST /api/v1/ai/analyze-tx`, `/analyze-scam`, `/analyze-scam/upload`, `/ops-copilot`, `/verify-entity` | Gọi trực tiếp các động cơ AI |
| **Demo** | `POST /api/v1/demo/scenario/{1\|2\|3}`, `POST /api/v1/demo/reset` | Kịch bản mẫu 1-chạm & khôi phục dữ liệu demo |
| **Realtime** | `WS /api/v1/ws/events`, `GET /api/v1/events/stream` | Sự kiện realtime giữa 3 vai trò (WebSocket; SSE dự phòng) |

---

## 6. Nguyên tắc Làm việc & Quy chuẩn Coding (Harness Engineering)

Đọc chi tiết tại **[AGENTS.md](AGENTS.md)**. Tóm tắt các quy tắc bắt buộc:
- **Chiến lược Git Branch:** `main` luôn ổn định (deployable). Mọi tính năng mới tách nhánh theo quy chuẩn `feat/<fe|be|ai>-<tên-ngắn>` hoặc `fix/<scope>-<vấn-đề>`, commit theo Conventional Commits (`feat(api): ...`, `feat(web): ...`).
- **Contract-First:** Mọi thay đổi API cập nhật đồng bộ `docs/API_CONTRACT.md`, `waterpeach-api/app/schemas/` (Pydantic v2) và `waterpeach-web/src/types/` (TypeScript strict).
- **Separation of Concerns:** Router trong `app/api/v1/` chỉ xử lý HTTP/WS transport; nghiệp vụ nằm ở `app/services/`; AI inference + fallback nằm ở `app/ai/`.
- **Verification Gate trước khi merge** (chạy tự động trong CI):
  ```bash
  uv --directory waterpeach-api run ruff check .
  uv --directory waterpeach-api run pytest
  pnpm --dir waterpeach-web lint
  pnpm --dir waterpeach-web build
  ```

---

## 7. Trải nghiệm Mobile Banking Thực chiến & Zero-Friction Demo UX

Sản phẩm được thiết kế như một **ứng dụng Mobile Banking hoàn chỉnh** để Ban Giám khảo trải nghiệm cách **waterpeach SDK** vận hành bên trong app Ngân hàng / Ví điện tử:
- **Mobile-in-Web Shell (Bác Minh & Anh Nam):** Khung điện thoại với số dư, lịch sử giao dịch và thanh điều hướng. Các tính năng cốt lõi (**Chuyển tiền**, **Nhóm Gia đình**, **Kiểm tra Lừa đảo AI**, **Xác thực 1-chạm**) gọi API thật và Gemini AI; các tiện ích phụ trợ (nạp ĐT, hóa đơn...) chỉ để hoàn thiện giao diện.
- **Desktop Future Workspace (Chị Linh — Fraud Ops):** Giao diện vận hành toàn màn hình, kèm chế độ xem song song và tab B2B API.
- **Bộ Kịch bản Mẫu 1-Chạm:**
  1. *Kịch bản 1 (Lừa đảo mạo danh Công an):* Chuyển 25.000.000 VNĐ kèm nội dung *"Nop tien tam giu xac minh ho so"* khi đang nghe điện thoại → Cầu dao xã hội kích hoạt → Người giám hộ bấm Chặn → Fraud Ops nhận cảnh báo đỏ, sinh kịch bản gọi điện và đưa STK vào Blacklist.
  2. *Kịch bản 2 (Giao dịch hợp lệ — Giảm cảnh báo giả):* Chuyển 18.000.000 VNĐ cho cửa hàng xe máy → Tạm giữ → Người giám hộ bấm An toàn → Giải ngân tức thì, Fraud Ops tự động đóng case.
  3. *Kịch bản 3 (Quét tin nhắn lừa đảo):* Quét tin nhắn giả mạo shipper/thuế → AI phân tích dấu hiệu thao túng → Trích xuất STK/SĐT/URL vào Threat Blacklist và gửi cảnh báo cho cả nhà.
- **Reset Demo Data:** Khôi phục số dư và dữ liệu ban đầu bằng 1 lần gọi `POST /api/v1/demo/reset`.

---

## 8. Hướng dẫn Cài đặt & Khởi chạy

### Yêu cầu Tiên quyết
- **Docker & Docker Compose** (khuyên dùng), hoặc chạy trực tiếp: **Node.js >= 20**, **pnpm**, **Python >= 3.12**, **uv**.
- **Google Gemini API Key** (Google AI Studio). Không có key thì AI chạy bộ luật dự phòng heuristic, mọi luồng vẫn dùng được.

### Cách 1: Local bằng Docker Compose (khuyên dùng)

1. Tạo file `.env` từ file mẫu ở thư mục gốc, điền `GEMINI_API_KEY` (tùy chọn):
   ```bash
   cp .env.example .env
   ```
2. Khởi chạy `postgres`, `redis`, `waterpeach-api`, `waterpeach-web`:
   ```bash
   docker compose up --build -d
   ```
3. Tạo bảng và nạp dữ liệu demo (lần đầu, hoặc thêm `--reset` để làm lại):
   ```bash
   docker compose exec waterpeach-api uv run --no-dev python scripts/seed_db.py
   ```
4. Truy cập:
   - **Web App:** http://localhost:3000
   - **API Swagger UI:** http://localhost:8000/docs
   - **Readiness (Database + Redis):** http://localhost:8000/health/ready

### Cách 2: Chạy trực tiếp để phát triển

```bash
# 1. Postgres + Redis
docker compose up -d postgres redis

# 2. Backend & AI
cd waterpeach-api
cp .env.example .env
uv sync
uv run python scripts/seed_db.py          # migrate + nạp dữ liệu demo (thêm --reset để làm lại)
uv run uvicorn app.main:app --reload --port 8000

# 3. Frontend (terminal khác)
cd waterpeach-web
cp .env.example .env.local
pnpm install
pnpm dev
```

Seed thẳng lên Supabase bằng biến môi trường tạm: xem [`waterpeach-api/app/seed_data/README.md`](waterpeach-api/app/seed_data/README.md).

### Kiểm thử
- **Unit & integration:** `uv --directory waterpeach-api run pytest` (độ phủ yêu cầu >= 80%).
- **End-to-end 3 kịch bản (HTTP + WebSocket):** `uv run python scripts/e2e_scenarios.py --base-url http://127.0.0.1:8000`. Không có Docker thì chạy API trên SQLite tạm bằng `uv run python scripts/e2e_server.py --port 8765`. Kết quả lưu ở [`docs/test-reports/`](docs/test-reports/README.md).
- **Postman / Newman:** [`docs/postman/`](docs/postman/README.md).

### Triển khai cloud
- **API → AWS ECS/Fargate:** [`infra/README.md`](infra/README.md) (Terraform + GitHub Actions OIDC). Migration chạy thành bước riêng khi deploy; seed dữ liệu demo nạp một lần bằng `scripts/seed_db.py`.
- **Web → Vercel:** workflow `.github/workflows/deploy-web.yml`.
- **Database → Supabase:** cấu hình chuỗi kết nối và secret theo [`docs/CLOUD_SETUP.md`](docs/CLOUD_SETUP.md).
- Không commit `.env`, `.env.cloud` hay bất kỳ secret nào.

### Đóng gói file nộp
Dùng `git archive` để file `.zip` chỉ chứa mã nguồn đã commit (không dính `.venv`, `node_modules`, `.next` hay file `.env` chứa API key):
```bash
git archive --format=zip --output=waterpeach.zip HEAD
```

---

## 9. Bảo mật & Quyền riêng tư

- **Đăng nhập & Phân quyền RBAC / Anti-IDOR:** SĐT + mật khẩu (PBKDF2-SHA256 có salt); token Bearer ký HMAC-SHA256 (`AUTH_SECRET` >= 32 ký tự trên cloud), hạn 24 giờ. Toàn bộ endpoint nghiệp vụ (`/users/*`, `/transactions/*`, `/family/*`, `/guardian/*`, `/scam-check/*`, `/ops/*`, WebSocket/SSE) bắt buộc Bearer token hợp lệ và đối chiếu khớp danh tính (`sub` & `role`) chống IDOR; riêng `/ai/*` chấp nhận Bearer token hoặc `X-API-Key`.
- **Trạng thái phân tán trên Redis:** Blacklist cache, Velocity Tracker (`Sorted Set`), AI dedup cache/rate-limit/cooldown, VietQR cache và khóa phân tán `Idempotency-Key` đều đồng bộ qua Redis (tự động fallback in-memory khi chạy đơn node/test không bật Redis).
- **Privacy-First & Nhật ký Minh bạch:** API cho người giám hộ không bao giờ trả số dư hay giao dịch bình thường; tra cứu SĐT chỉ trả tên và vai trò. Mọi lượt người giám hộ xem hoặc xử lý cảnh báo đều ghi vào `PrivacyAuditLog` để người được bảo vệ kiểm tra tại `/api/v1/family/privacy-audit`.
- **Đồng thuận Đa nguồn & Kháng khiếu nại:** Thực thể từ báo cáo cá nhân chỉ dừng ở `suspected` cho tới khi đủ `>= 3` gia đình độc lập hoặc Fraud Ops xác nhận; hỗ trợ hộ kinh doanh gửi khiếu nại mở khóa kèm tra cứu MST VietQR.
- **B2B API & Webhook bảo mật:** Bắt buộc `X-API-Key`; Webhook callback chống SSRF (chặn IP nội bộ/loopback), tự động retry và ký `X-Waterpeach-Signature` (`v1=<hmac_sha256>`).
- **Secret:** chỉ nằm trong biến môi trường / AWS Secrets Manager / Vercel, không có trong mã nguồn.
- **Phạm vi bản demo:** Endpoint `/demo/*` mở phục vụ chấm thi trực tiếp và `/demo` Split-View tự đăng nhập phiên mẫu. Bản thương mại bổ sung OTP/2FA, Step-up Biometric (QĐ 2345) và khóa rate-limit đăng nhập sai.

---

## 10. Khai báo theo Thể lệ: Tài sản có sẵn, Mã nguồn mở, Dữ liệu, Công cụ AI

### 10.1. Tài sản có sẵn (Điều 28.1)

Repository được khởi tạo ngày **25/11/2026** (commit đầu tiên `d8a776e`). Ngoài các mục liệt kê dưới đây, toàn bộ mã nguồn, tài liệu và dữ liệu demo được nhóm tự phát triển trong thời gian thi.

| Tài sản | Nguồn | Ghi chú |
|---|---|---|
| Khung dự án Next.js (`waterpeach-web` khởi tạo bằng `create-next-app`) | Vercel / Next.js (MIT) | Cấu hình và trang mặc định ban đầu; đã được thay bằng giao diện của nhóm |
| `waterpeach-web/src/app/favicon.ico` | Tạo từ logo waterpeach của nhóm (thay favicon mặc định của Next.js) | |
| Font **Quicksand** (5 file `.ttf` trong `waterpeach-web/src/app/fonts/`) | Andrew Paglinawan — *The Quicksand Project Authors*, SIL Open Font License 1.1 | Kèm giấy phép tại `waterpeach-web/src/app/fonts/OFL.txt` |
| Logo `waterpeach-web/public/waterpeach_logo.png` | Nhóm tự thiết kế trong thời gian thi | |

### 10.2. Thư viện mã nguồn mở (Điều 28.3)

Giấy phép đọc từ metadata của gói đã cài (phiên bản theo `uv.lock` / `pnpm-lock.yaml` tại thời điểm nộp).

**Backend & AI (`waterpeach-api`)**

| Thư viện | Phiên bản | Giấy phép | Dùng cho |
|---|---|---|---|
| FastAPI (`fastapi[standard]`) | 0.165.0 | MIT | Web framework, OpenAPI |
| Uvicorn (`uvicorn[standard]`) | 0.54.0 | BSD-3-Clause | ASGI server |
| Pydantic | 2.14.4 | MIT | DTO, validate, Structured Outputs |
| pydantic-settings | 2.16.3 | MIT | Đọc cấu hình từ biến môi trường |
| SQLAlchemy (`sqlalchemy[asyncio]`) | 2.1.9 | MIT | ORM async |
| Alembic | 1.20.1 | MIT | Migration |
| asyncpg | 0.32.0 | Apache-2.0 | Driver PostgreSQL |
| redis-py (`redis`) | 8.2.0 | MIT | Cache blacklist, Pub/Sub realtime |
| websockets | 15.0.1 | BSD-3-Clause | WebSocket server |
| python-multipart | 0.0.34 | Apache-2.0 | Upload ảnh/audio |
| Google GenAI SDK (`google-genai`) | 3.6.1 | Apache-2.0 | Gọi Gemini API |
| NumPy | 2.5.5 | BSD-3-Clause | Tính toán ELA |
| Pillow | 13.0.0 | MIT-CMU | Xử lý ảnh, EXIF |
| supabase (Python) | 2.34.1 | MIT | Supabase client |
| *Dev:* pytest 9.2.0 (MIT), pytest-asyncio 1.5.0 (Apache-2.0), pytest-cov 7.1.0 (MIT), httpx 0.28.1 (BSD-3-Clause), aiosqlite 0.22.1 (MIT), Ruff 0.17.6 (MIT) | | | Kiểm thử & lint |

**Frontend (`waterpeach-web`)**

| Thư viện | Phiên bản | Giấy phép | Dùng cho |
|---|---|---|---|
| Next.js | 16.4.6 | MIT | Framework React, App Router |
| React, React DOM | 19.3.0 | MIT | UI |
| Lucide React | 1.79.0 | ISC | Icon |
| *Dev:* TypeScript 5.9.3 (Apache-2.0), Tailwind CSS 4.3.3 (MIT), `@tailwindcss/turbopack` 4.3.3 (MIT), ESLint 9.39.5 (MIT), `eslint-config-next` 16.4.6 (MIT), `@types/*` (MIT) | | | Build, style & lint |

**Hạ tầng & dịch vụ:** PostgreSQL 16 (PostgreSQL License), Redis 7 (image `redis:7-alpine`), Docker, Terraform (AWS ECS/Fargate, ALB, ECR), GitHub Actions; dịch vụ đám mây Supabase, AWS, Vercel.

### 10.3. Dữ liệu sử dụng (Điều 12.4)

Sản phẩm **không dùng dữ liệu cá nhân thật**. Các nguồn dữ liệu:

| Dữ liệu | Nguồn | Phạm vi sử dụng | Căn cứ được phép dùng |
|---|---|---|---|
| **Dữ liệu demo** `waterpeach-api/app/seed_data/demo_seed.json`: 11 người dùng, 36 giao dịch, 10 báo cáo lừa đảo, 15 thực thể trong blacklist | Nhóm tự tạo | Dữ liệu mẫu cho demo và kiểm thử | **Hoàn toàn giả lập**: tên, số điện thoại, số tài khoản, nội dung tin nhắn đều hư cấu; trùng khớp với người hoặc tài khoản thật (nếu có) là ngẫu nhiên |
| **Bộ từ khóa & mẫu lừa đảo** `waterpeach-api/app/ai/knowledge_base.py` | Nhóm tổng hợp, tham khảo: (1) *Cẩm nang nhận diện 24 hình thức lừa đảo trên không gian mạng* — Cục An toàn thông tin (Bộ TT&TT); (2) [Vietnamese SMS Dataset](https://huggingface.co/datasets/trannguyenthaituan/vietnamese_sms_dataset) (HuggingFace); (3) [PhishVN — Time-Stamped Vietnamese URL Phishing Dataset](https://doi.org/10.17632/b97hxbxtpd.5) (Mendeley Data) | Danh sách cụm từ, TLD và thương hiệu hay bị giả mạo, dùng trong bộ luật chấm điểm và phân tích URL; không đưa dữ liệu gốc vào repo | (1) Tài liệu tuyên truyền công khai của cơ quan nhà nước, có trích nguồn; (2) giấy phép **CC BY 4.0**; (3) giấy phép **CC BY 4.0** (cả hai đã kiểm tra trên trang gốc, yêu cầu ghi nguồn như trên) |
| **VietQR Business API** (`https://api.vietqr.io/v2/business/{mã số thuế}`) | VietQR.io (Casso) | Tra tên, địa chỉ, tình trạng hoạt động của doanh nghiệp theo mã số thuế khi giao dịch có MST, để phân biệt người nhận là doanh nghiệp hay cá nhân; chỉ gọi khi cần, không lưu kết quả | API công khai, miễn phí, không cần API key, được VietQR.io công bố trong danh sách *Public APIs*. Dữ liệu là thông tin đăng ký thuế công khai của doanh nghiệp (không phải dữ liệu cá nhân). Nhóm chưa tìm thấy văn bản điều khoản sử dụng riêng cho API này; khi thương mại hóa cần ký thỏa thuận với nhà cung cấp |
| **Google Gemini API & Google Search grounding** | Google | Nội dung giao dịch, text/ảnh/audio người dùng tải lên khi kiểm tra lừa đảo được gửi tới Gemini API để phân tích; Ops Copilot có thể tìm kiếm Google để đối chiếu thông tin | Điều khoản Gemini API của Google. Bản demo chỉ dùng dữ liệu mẫu ở trên; người dùng thử không nên tải lên dữ liệu cá nhân thật |

### 10.4. Công cụ AI đã dùng (Điều 28.4)

- **Trong sản phẩm:** Google Gemini API qua SDK `google-genai` (model và danh sách dự phòng ở [Mục 3](#3-kiến-trúc-ai-cốt-lõi-ai-native-core--google-gemini)) cho chấm điểm rủi ro giao dịch, phân tích bằng chứng đa phương thức và Ops Copilot.
- **Trong quá trình làm sản phẩm:**
  - **Antigravity / Gemini:** khởi tạo cấu trúc monorepo, tài liệu kỹ thuật, hỗ trợ viết mã nguồn.
  - **Claude (Anthropic, giao diện web):** brainstorm đề tài, viết Product Vision, phản biện Proposal, lập kế hoạch triển khai, rà soát hồ sơ nộp.
  - **Claude Code (Anthropic):** hỗ trợ viết mã backend (dữ liệu demo, auth, realtime qua Redis), kiểm thử end-to-end, Postman collection và tài liệu.
- Kiến trúc, quyết định nghiệp vụ và kiểm thử chất lượng do nhóm trực tiếp thiết kế, rà soát và chịu trách nhiệm.

---
*Phiên bản tài liệu: `README.md v2` — cập nhật 01/12/2026 theo yêu cầu hồ sơ nộp bài MoMo TechDay 2026.*
