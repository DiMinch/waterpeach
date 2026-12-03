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
| **Hướng dẫn chạy local** | [Mục 5](#5-hướng-dẫn-cài-đặt--khởi-chạy) |

**Tài khoản dùng thử** — mật khẩu chung: **`waterpeach-demo`**

| Vai trò | Nhân vật | Số điện thoại đăng nhập |
|---|---|---|
| Người được bảo vệ (`victim`) | Bác Minh | `0901234567` |
| Người giám hộ (`guardian`) | Anh Nam (con trai Bác Minh) | `0987001122` |
| Nhân viên Fraud Ops (`fraud_ops`) | Chị Linh | `0909888777` |

Danh sách đủ 11 tài khoản (5 gia đình) nằm trong [`waterpeach-api/app/seed_data/README.md`](waterpeach-api/app/seed_data/README.md). Toàn bộ là **dữ liệu giả lập** (xem [Mục 8.3](#83-dữ-liệu-sử-dụng-điều-124)).

**Thử 3 kịch bản trong 3 phút:** đăng nhập Bác Minh → bấm kịch bản mẫu 1 (lừa đảo giả danh Công an) → mở **tab trắng mới** (`Ctrl+T`, **không** bấm *"Nhân bản tab / Duplicate Tab"* vì mỗi tab giữ phiên riêng trong `sessionStorage`; hoặc mở thẳng `/demo` để xem 2 điện thoại cạnh nhau) đăng nhập Anh Nam để thấy cảnh báo realtime và bấm Chặn → mở thêm 1 tab mới đăng nhập Chị Linh để xem AI Case Brief và đưa STK vào Blacklist. Ảnh chụp thực tế từng màn hình xem ở [Mục 6](#6-hình-ảnh-giao-diện-thực-tế-khi-sử-dụng-hệ-thống) và hướng dẫn từng bước tại **[KICH_BAN_DEMO.md](docs/guide/KICH_BAN_DEMO.md)**.

Người không rành kỹ thuật: xem **[Hướng dẫn nhanh (không hình: luồng, tài khoản, biến môi trường)](docs/guide/HUONG_DAN_NHANH.md)**, **[Hướng dẫn sử dụng có ảnh](docs/guide/HUONG_DAN_SU_DUNG.md)** (chạy app trên máy bằng Docker, từng màn hình của 3 vai trò) và **[Kịch bản demo từng bước để chụp màn hình](docs/guide/KICH_BAN_DEMO.md)**.

---

## 1. Tổng quan & Định vị Sản phẩm

> **Làm sao để những người thân trong gia đình có thể biết và ngăn chặn nhau khỏi nguy cơ bị lừa đảo, đồng thời hỗ trợ đội ngũ Fintech phát hiện và can thiệp kịp thời các giao dịch đáng ngờ liên quan đến các thành viên trong gia đình?**

**waterpeach** trả lời câu hỏi này bằng mô hình **"Cầu dao xã hội" (Social Circuit Breaker)** đóng gói dạng **B2B2C Embedded SDK/API** nhúng trực tiếp vào ứng dụng Ngân hàng & Ví điện tử. Thay vì chỉ hiển thị popup cảnh báo đơn lẻ trên màn hình nạn nhân đang bị thao túng tâm lý, hệ thống dùng **3 động cơ Google Gemini AI** để nhận diện dấu hiệu cưỡng chế, tạm giữ hạ nhiệt giao dịch nghi vấn và kết nối hai chiều thời gian thực giữa **Vòng tròn Gia đình (Privacy-First)** với **Future Workspace của đội ngũ Fraud Ops**.

- **Chặn đứng thất thoát trước khi tiền tẩu tán:** Kích hoạt khoảng đệm hạ nhiệt (`cooling_off`) đúng lúc để phá vỡ trạng thái cô lập tâm lý của nạn nhân.
- **Giảm mạnh cảnh báo giả (False Positives):** Xác nhận *"An toàn"* 1-chạm từ người thân mở khóa giao dịch hợp lệ tức thì, tự động đóng case phía Fintech (đạt **25%** trên tập seed ban đầu, hướng tới **70–80%** khi mở rộng mạng lưới).
- **Bảo vệ quyền riêng tư & tăng gắn kết hệ sinh thái:** Người thân không thấy số dư hay chi tiêu thường ngày; liên kết gia đình giúp tăng tỷ lệ giữ chân khách hàng (Family Lock-in) mà không cần cài thêm ứng dụng mới.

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
- **AI Case Brief & Network Threat Intelligence:** Tổng hợp bức tranh vụ việc (giao dịch, hành vi bất thường, bằng chứng đa phương thức, phản hồi giám hộ, đồ thị dòng tiền `fan-in/fan-out`) và đối chiếu chéo số tài khoản/SĐT/URL với báo cáo lừa đảo của các gia đình khác.
- **AI De-escalation Copilot:** Sinh kịch bản gọi điện trấn an (Call Script), tin nhắn hướng dẫn và trả lời câu hỏi của nhân viên theo ngữ cảnh vụ việc, cá nhân hóa theo độ tuổi và kịch bản lừa đảo.
- **Hành động 1-Chạm (1-Click Containment):** Hủy & hoàn tiền, đưa tài khoản nhận vào Threat Blacklist toàn hệ thống, xuất Incident Report; tra cứu Threat Blacklist, rà soát khiếu nại hộ kinh doanh và kho báo cáo lừa đảo.

---

## 3. Kiến trúc AI Cốt lõi & Cơ sở Nghiên cứu Khoa học

Bài toán trọng tâm của `waterpeach` thuộc nhóm **Authorized Push Payment (APP) Fraud Detection** — phát hiện gian lận khi **chính chủ tài khoản vượt qua đầy đủ xác thực sinh trắc học/OTP nhưng thực hiện giao dịch dưới sự cưỡng chế và thao túng tâm lý**. Toàn bộ cơ sở toán học và danh mục tài liệu tham khảo chi tiết được trình bày đầy đủ tại **[docs/AI_ARCHITECTURE.md](docs/AI_ARCHITECTURE.md)**.

### 3.1. Kiến trúc Đa tầng & Độ tin cậy Thời gian thực (Zero-Blocking AI Pipeline)

```mermaid
flowchart TD
    subgraph Input["Tín hiệu Đầu vào Đa kênh"]
        TX["Giao dịch chuyển khoản\n(RFM, Payee, In-Call Telemetry, Note)"]
        MM["Bằng chứng đa phương thức\n(Ảnh chụp Zalo/SMS, Công văn, Text, Audio)"]
        OPS["Hồ sơ vụ việc & Đồ thị mạng lưới\n(AI Score + Tín hiệu Gia đình + IOCs)"]
    end

    subgraph Guard["Tiền xử lý, Bảo vệ & Làm giàu Ngữ cảnh"]
        SEC["Prompt Injection Guard + Magic-Byte Validator\n+ Chuẩn hóa tiếng Việt chống lách chữ (Homoglyph/Zero-width)"]
        VEL["Sliding-Window RFM & Structuring Detector\n(Redis Sorted Set)"]
        FOR["Digital Image Forensics\n(ELA Pixel Variance + EXIF Software Signature)"]
        OSINT["VietQR Business MST API + PhishVN URL Analyzer\n+ Google Search Grounding"]
    end

    subgraph Core["3 Động cơ Google Gemini (Interactions API + Structured JSON)"]
        E1["Động cơ 1: Contextual Transaction Risk Engine"]
        E2["Động cơ 2: Multimodal Scam Analyzer"]
        E3["Động cơ 3: Agentic Fraud Ops Copilot"]
        FB["Deterministic Heuristic Fallback (< 5ms)"]
    end

    TX --> SEC --> VEL --> OSINT --> E1
    MM --> SEC --> FOR --> OSINT --> E2
    OPS --> OSINT --> E3
    E1 & E2 & E3 -.->|"Timeout > 8s / Hết Quota / Không có API Key"| FB
```

- **Chuỗi Model Chủ động & Dự phòng (`waterpeach-api/app/ai/client.py`):** Sử dụng SDK chính thức `google-genai` (Interactions API `client.aio.interactions.create`) với **Structured Outputs** ép kiểu trực tiếp theo JSON Schema của Pydantic v2. Model chính `GEMINI_MODEL=gemini-4-hydrogen` tự động xoay vòng sang chuỗi dự phòng (`gemini-3.5-flash-lite` → `gemini-3.5-flash` → `gemini-2.5-flash` → `gemini-3.6-flash`) kèm cơ chế cách ly tạm thời 60 giây (*circuit-breaker cooldown* trên Redis) với model lỗi.
- **Đảm bảo SLA Chuyển tiền (`AI_TIMEOUT_SECONDS=8`):** Mọi lời gọi LLM đều bọc trong `asyncio.wait_for`. Nếu mạng chậm, hết quota hoặc chạy local không cấu hình API key, hệ thống lập tức chuyển sang **bộ luật Heuristic tiếng Việt tốc độ cao (`< 5ms`, `app/ai/fallbacks.py`)** kèm cờ minh bạch `used_fallback=true`, tuyệt đối không làm nghẽn luồng thanh toán.

### 3.2. Động cơ 1 — Contextual Transaction Risk Engine & Ma trận Chấm điểm 5 Chiều

Các hệ thống rule-based đơn thuần dễ mắc hai cực đoan: hoặc **bỏ lọt** khi kẻ gian dặn nạn nhân ghi nội dung chuyển khoản bình thường, hoặc **báo động giả hàng loạt** khi bạn bè chuyển tiền ăn trưa nhưng ghi chú đùa (*"nop phat tien dien"*). Để khắc phục, `risk_engine.py` loại bỏ các trường nhiễu như `sender_name` và đánh giá đồng thời **5 chiều tín hiệu độc lập**:

| Chiều phân tích | Tín hiệu kỹ thuật trích xuất | Cơ sở nghiên cứu & Quy chuẩn ngành |
| :--- | :--- | :--- |
| **1. RFM & Cửa sổ trượt (Sliding-Window Velocity)** | • Tỷ lệ `amount / protection_threshold`, tỷ lệ rút cạn số dư `amount / balance >= 70%`<br>• Tổng tiền chuyển cho người lạ trong 60 phút (`cumulative_unfamiliar_amount_60m`)<br>• Số lệnh trong 15 phút (`tx_count_15m`), khoảng cách giữa 2 lệnh (`< 180s`), khung giờ nhạy cảm `22h–06h` | • **Whitrow et al. (2009)** (*Data Mining and Knowledge Discovery*): chứng minh tổng hợp giao dịch theo cửa sổ trượt vượt trội so với xét từng giao dịch rời rạc, đặc biệt bắt hành vi **Structuring/Smurfing** (kẻ gian xúi chia nhỏ `3tr + 2,5tr` để lách ngưỡng `5tr` — hệ thống cộng `+40` điểm khi phát hiện $\ge 2$ giao dịch sát ngưỡng `60%–99%` trong 30 phút).<br>• **Bahnsen et al. (2016)** (*Expert Systems with Applications*): mô hình hóa đặc trưng chu kỳ thời gian và đánh giá theo chi phí bất đối xứng (*cost-sensitive fraud detection*).<br>• **Quyết định 2345/QĐ-NHNN (2023)** & **Thông tư 50/2024/TT-NHNN**: tham chiếu ngưỡng kiểm soát giao dịch giá trị lớn (`> 10 triệu/lần`, cộng dồn `> 20 triệu/ngày`). |
| **2. Đồ thị Quan hệ & Xác thực Pháp nhân (Payee Graph)** | • Lịch sử giao dịch thành công trước đó (`prior_tx_count == 0` → `FIRST_TIME_PAYEE`)<br>• Phân loại `recipient_name` từ NAPAS (`INDIVIDUAL` / `MERCHANT_HKD` / `CORPORATION`)<br>• Đối chiếu Mã số thuế trực tuyến qua **VietQR Business API** | • **UK Payment Systems Regulator (PSR — Mandatory APP Scams Reimbursement & Confirmation of Payee)** và **MAS Singapore (E-Payments User Protection Guidelines / Shared Responsibility Framework)**: xác định giao dịch tới *người thụ hưởng mới lần đầu (`first-time payee`)* là tín hiệu trọng tâm cần tăng cường xác minh và áp dụng thời gian chờ (`cooling-off`).<br>• Phân biệt chuyển khoản mua hàng tại hộ kinh doanh/doanh nghiệp đang hoạt động hợp pháp với chuyển tiền vào tài khoản cá nhân lạ (*mule account*). |
| **3. Sinh trắc Hành vi Cưỡng chế (Coercion Telemetry)** | • `in_active_call`: đang giữ cuộc gọi thoại/Zalo trong lúc thao tác chuyển tiền<br>• `is_copy_pasted_account`: dán số tài khoản trực tiếp từ clipboard thay vì chọn danh bạ quen | • **BioCatch Active Call & Vishing Behavioral Biometrics**: nghiên cứu thực tiễn ngành ngân hàng chỉ ra tổ hợp *Đang trong cuộc gọi thoại* $\cap$ *Người nhận mới* $\cap$ *Dán STK từ ứng dụng chat* là chữ ký hành vi đặc trưng của nạn nhân đang bị kẻ gian hướng dẫn từng bước (*voice coaching*). |
| **4. Ngữ nghĩa Tiếng Việt & Độ lệch Ngữ cảnh (Semantic NLP)** | • Phân tích ngữ nghĩa tiếng Việt có dấu, không dấu, viết tắt, leetspeak trong `transfer_note`<br>• Phát hiện ngôn ngữ hành chính/cưỡng chế (*tạm giữ, xác minh hồ sơ, điều tra, nộp phạt, làm nhiệm vụ hoàn tiền*) | • **Stajano & Wilson (2011)** (*Communications of the ACM*) & **Ferreira, Coventry & Lenzini (2015)** (*HAS / HCI International — PPSE Framework*) về các nguyên lý thao túng tâm lý.<br>• Đối chiếu tri thức từ ***Cẩm nang nhận diện và phòng chống lừa đảo trực tuyến*** (24 hình thức — Cục ATTT, Bộ TT&TT) và **Vietnamese SMS Dataset** (*Trần Nguyễn Thái Tuấn et al.*). |
| **5. Tình báo Mạng lưới (Network Threat Intel)** | • Tra cứu `threat_blacklist` liên gia đình (`suspected` / `confirmed_blacklisted`)<br>• Điểm bất thường từ đồ thị dòng tiền (`fan-in` nhiều nạn nhân cùng chuyển về 1 STK hoặc chung thiết bị/IP) | • **Đồng thuận đa nguồn (Multi-family Consensus):** Chỉ tự động phong tỏa cứng khi thực thể được xác nhận bởi Fraud Ops hoặc xuất hiện độc lập từ **$\ge 3$ hộ gia đình**, ngăn chặn việc lợi dụng báo cáo ảo để khóa tài khoản đối thủ kinh doanh. |

Điểm rủi ro cuối cùng được tính theo mô hình **Hybrid Explainable Scoring** kết hợp tương tác phi tuyến và giảm trừ uy tín:

$$S_{\text{total}} = \operatorname{clamp}_{0}^{100}\left( \sum_{i=1}^{5} S_i(\mathbf{x}) + \Phi_{\text{interaction}}(\mathbf{x}) - \Psi_{\text{trust}}(\mathbf{x}) \right)$$

- **Hệ số Cộng hưởng Phi tuyến $\Phi_{\text{interaction}}(\mathbf{x})$ (Bắt đúng điểm mù thao túng):**
  1. *Mâu thuẫn Pháp nhân — Ngữ cảnh (`ENTITY_CONTEXT_MISMATCH`, `+35` điểm):* Nội dung mang tính chất nộp phạt/tạm giữ/cơ quan nhà nước nhưng người nhận lại là **cá nhân lạ** (`INDIVIDUAL`, `prior_tx_count == 0`) với số tiền $\ge 2.000.000\text{đ}$. Cơ quan Công an, Thuế hay Tòa án không bao giờ thu tiền qua tài khoản cá nhân.
  2. *Chữ ký Cưỡng chế Trực tiếp (`ACTIVE_CALL_COERCION_SIGNATURE`, `+25` điểm):* Vừa nghe điện thoại (`in_active_call = true`), vừa chuyển khoản lần đầu cho người lạ với giá trị $\ge 50\%$ ngưỡng bảo vệ gia đình.
- **Hệ số Giảm trừ Uy tín $\Psi_{\text{trust}}(\mathbf{x})$ (Triệt tiêu cảnh báo giả):**
  1. *Người nhận quen thuộc (`FAMILIAR_PAYEE_TRUST_MITIGATION`, `-20` đến `-30` điểm):* Đã có $\ge 2$ giao dịch thành công trước đó và không trong cuộc gọi ép buộc — giúp các giao dịch chuyển tiền nhà, chia hóa đơn bạn bè đi qua mượt mà dù ghi chú có chứa từ khóa nhạy cảm.
  2. *Hộ kinh doanh xác thực MST (`VERIFIED_MERCHANT_HIGH_VALUE`, ghìm trần $\le 62$ điểm):* Khi mua hàng giá trị lớn (VD: mua xe máy 18 triệu) tại cửa hàng có MST `"NNT đang hoạt động"` trên VietQR và không có dấu hiệu ép buộc, hệ thống không gán nhãn lừa đảo `CRITICAL` mà giữ ở ngưỡng xác nhận nhẹ để người thân bấm **Nút Xanh mở khóa trong vài giây**.

### 3.3. Cơ sở Phân chia 4 Mức Độ Rủi Ro (`Risk Level`) & Thời gian Hạ nhiệt 15 Phút

Trong thanh toán số, mọi rào cản không cần thiết (friction) đều làm giảm tỷ lệ chuyển đổi và gây ức chế người dùng, nhưng nếu ngưỡng quá lỏng thì tiền đã tẩu tán qua nhiều tầng tài khoản chỉ trong vài chục giây. Dựa trên ma trận đánh đổi **Độ trễ Trải nghiệm — Tỷ lệ Cảnh báo giả — Khả năng Thu hồi Dòng tiền**, hệ thống phân chia `S_total` thành **4 dải hành động tách biệt**:

| Mức rủi ro (`risk_level`) | Dải điểm | Trạng thái giao dịch | Cơ sở thiết kế ngưỡng & Hành vi hệ thống |
| :--- | :---: | :---: | :--- |
| **`LOW`** | **`0 – 34`** | `completed` *(0 giây)* | **Tối ưu trải nghiệm không ma sát:** Bao phủ đại đa số giao dịch chi tiêu hàng ngày, chuyển tiền người quen hoặc khoản nhỏ không có tín hiệu cưỡng chế (`FIRST_TIME_PAYEE` đơn lẻ chỉ `+15` điểm vẫn nằm an toàn trong vùng này). Không gửi thông báo làm phiền người giám hộ, bảo đảm nguyên tắc Privacy-First. |
| **`MEDIUM`** | **`35 – 59`** | `completed` hoặc `cooling_off` *(có điều kiện)* | **Vùng xám ngữ cảnh — Phân tách "chi tiêu lớn" khỏi "lừa đảo":** Xảy ra khi có từ 1–2 yếu tố đơn lẻ (VD: chuyển vượt hạn mức gia đình cho người nhận mới). Chỉ kích hoạt `cooling_off` nếu **đồng thời là người lạ và vượt hạn mức bảo vệ do chính gia đình cài đặt**, với thông điệp nhẹ nhàng (*xác nhận khoản chi lớn*) thay vì cảnh báo lừa đảo gây hoang mang. |
| **`HIGH`** | **`60 – 79`** | `cooling_off` *(900 giây / 15 phút)* | **Ngưỡng kích hoạt Cầu dao xã hội bắt buộc:** Đạt tới khi xuất hiện hành vi cố tình lách ngưỡng (`Structuring` chia nhỏ giao dịch), giao dịch ban đêm `22h–06h` rút phần lớn số dư sang tài khoản lạ, hoặc trúng thực thể `suspected` đang chờ xác minh. Tạm giữ tiền, gửi cảnh báo khẩn cấp qua WebSocket + FCM Web Push tới Người giám hộ và đưa vào hàng đợi theo dõi của Fraud Ops. |
| **`CRITICAL`** | **`80 – 100`** | `blocked` *(tức thì)* hoặc `cooling_off` *(ưu tiên số 1)* | **Chữ ký cưỡng chế tâm lý rõ rệt hoặc trúng Danh sách đen:**<br>• Nếu trúng **Confirmed Threat Blacklist** (`+85` điểm nền): **Chặn cứng tức thì (`blocked`, không trừ tiền)** ngay tại cổng kiểm tra.<br>• Nếu là kịch bản thao túng mới (VD: giả danh Công an + đang nghe điện thoại): Kích hoạt `cooling_off` khẩn cấp và gắn nhãn ưu tiên cao nhất trên Fraud Ops Workspace để nhân viên gọi can thiệp và khóa tài khoản nhận cho toàn mạng lưới. |

> **Tại sao khoảng thời gian hạ nhiệt (`cooling_off`) mặc định là 15 phút (`900 giây`) và cho phép gia hạn lên 30 phút?**  
> Theo lý thuyết hai hệ thống tư duy của **Kahneman (2011, *Thinking, Fast and Slow* — System 1 vs. System 2)** và nghiên cứu bảo mật hướng con người của **Stajano & Wilson (2011, *CACM*)**, kẻ gian luôn tạo áp lực thời gian cực ngắn (*"phải chuyển ngay trong vài phút nếu không sẽ bị bắt giam/khóa tài khoản"*) để giam nạn nhân trong trạng thái phản xạ cảm xúc cấp tính (*System 1*), làm tê liệt tư duy phản biện (*System 2*) và ngăn họ liên hệ gia đình. Khoảng đệm **15 phút** được thiết kế vừa đủ dài để cơn hoảng loạn tức thời lắng xuống và để người thân kịp nhận thông báo đẩy phản hồi 1-chạm (hoặc bấm nút Vàng gia hạn **30 phút** để gọi điện kiểm tra), nhưng đủ ngắn để không làm đổ vỡ các giao dịch mua bán hợp pháp trong ngày. Khi hết 15 phút mà chưa có quyết định, khoản tiền vẫn được **giữ an toàn ở trạng thái tạm khóa** thay vì tự động chuyển đi cho kẻ gian.

### 3.4. Động cơ 2 — Multimodal Scam Analyzer (Giám định Ảnh Kỹ thuật số + 5 Nguyên lý PPSE)

Kẻ gian ngày càng sử dụng hình ảnh biên lai chuyển khoản giả, lệnh bắt giữ/công văn đóng dấu đỏ cắt ghép hoặc đường link giả mạo tinh vi. Các mô hình Vision-Language (VLM) rất giỏi đọc hiểu bố cục và văn bản nhưng dễ bỏ sót dấu vết chỉnh sửa ở mức điểm ảnh. Vì vậy, `scam_analyzer.py` thiết kế kiến trúc **3 tầng kiểm chứng chéo**:

1. **Giám định Ảnh Kỹ thuật số Mức Điểm ảnh (`image_forensics.py`, `< 150ms` trên CPU):**
   - Dựa trên phương pháp **Error Level Analysis — ELA (Krawetz, 2007)** và các nghiên cứu phát hiện giả mạo văn bản **DocTamper / TruFor (CVPR 2023)**: nén lại ảnh ở chuẩn JPEG 90%, tính độ lệch tuyệt đối $|I_{\text{gốc}} - I_{\text{nén lại}}|$ và phân tích tỷ lệ phương sai giữa các vùng cục bộ để phát hiện chữ/con dấu/số tiền bị dán đè có mức nén khác nền gốc, kết hợp quét metadata **EXIF/XMP** bắt chữ ký phần mềm chỉnh sửa (`Photoshop`, `Canva`, `PicsArt`, `GIMP`).
2. **Suy luận Đa phương thức Gemini VLM & Audio:**
   - Nhận đồng thời ảnh chụp màn hình, văn bản hoặc file ghi âm cuộc gọi (`WAV`/`MP3`) để nhận diện lỗi thể thức hành chính, thanh cảnh báo *"Người lạ"* trên Zalo, giọng điệu đe dọa trong cuộc gọi và phân loại theo **5 nguyên lý thao túng tâm lý PPSE** (*Ferreira, Coventry & Lenzini, 2015*): **`AUTHORITY`** (mạo danh quyền lực), **`URGENCY`** (thúc ép khẩn cấp), **`FEAR`** (đe dọa hình sự/khóa tài sản), **`GREED`** (lợi nhuận/hoa hồng phi thực tế) và **`RECIPROCITY_COMMITMENT`** (bẫy chi phí chìm — nạp thêm tiền để rút gốc).
3. **Hậu kiểm Thực thể Độc hại (`IOCs`) & Phân tích URL PhishVN:**
   - Kết hợp trích xuất của Gemini OCR với bộ lọc Regex tất định để thu thập không sót số tài khoản, SĐT Việt Nam và chấm điểm tên miền lừa đảo dựa trên **21 đặc trưng từ bộ dữ liệu PhishVN (*Vu, T. N. — Mendeley Data*)** (đuôi `.xyz`, `.top`, `.vip`, `.icu`, giả mạo thương hiệu ngân hàng/thuế/chuyển phát). Kết quả được phân ngưỡng rõ ràng: `SAFE` (`< 40`), `SUSPICIOUS` (`40–69`) và `HIGH_RISK_SCAM` (`>= 70`).

### 3.5. Động cơ 3 — Agentic Fraud Ops Copilot & Cá nhân hóa theo Độ tuổi (`PersonaContext`)

- **Làm giàu Ngữ cảnh Thực tế (OSINT Grounding):** Kết hợp tra cứu trực tiếp **VietQR Business API** và công cụ **Google Search Grounding** (`tools=[{"type": "google_search"}]`) của Gemini để kiểm chứng nhanh xem số điện thoại, tên miền hay pháp nhân đang xét đã từng bị báo chí hoặc cổng cảnh báo công an phản ánh hay chưa (kèm link trích dẫn nguồn minh bạch).
- **Cá nhân hóa Ngôn ngữ theo Hồ sơ Động (`PersonaContext`):** Thay vì dùng một mẫu câu cảnh báo cứng nhắc, cả 3 động cơ AI tự động điều chỉnh cách xưng hô, lý giải và **Kịch bản gọi điện trấn an (Call Script)** theo cặp `(victim_age_group, guardian_relationship)`:
  - *Người cao tuổi (`55_plus_senior`, con cái bảo vệ):* Giọng văn lễ phép, bình tĩnh (*Bác / Cô / Chú*), nhấn mạnh quy tắc cơ quan nhà nước chỉ làm việc trực tiếp bằng giấy mời tại trụ sở, tuyệt đối không thu tiền xác minh qua điện thoại.
  - *Học sinh — Sinh viên (`under_18` / `18_25_student`, phụ huynh bảo vệ):* Giọng văn gần gũi (*Bạn / Em*), bóc tách trực diện bẫy *"làm nhiệm vụ hoàn tiền TMĐT"*, *"nạp thêm để rút tiền gốc"* hoặc *"bắt cóc online tự cô lập"*.
  - *Người trưởng thành (`26_55_adult`, vợ chồng/người thân):* Giọng văn tôn trọng, khách quan (*Anh / Chị*), tập trung vào dấu hiệu bất thường của pháp nhân nhận tiền và rủi ro đầu tư tài chính giả mạo.

---

## 4. Công nghệ Sử dụng & Kiến trúc Hệ thống

### 4.1. Ngăn xếp Công nghệ Trọng tâm AI (AI-Centric Technology Stack)

| Lớp công nghệ | Thành phần sử dụng | Vai trò trong `waterpeach` |
| :--- | :--- | :--- |
| **Core Generative AI & Multimodal** | **Google Gemini API** qua SDK `google-genai` (`gemini-4-hydrogen` + 4 model fallback), **Interactions API**, **Structured Outputs (JSON Schema)** | Suy luận ngữ nghĩa giao dịch tiếng Việt, đọc ảnh chụp màn hình/công văn & nghe file ghi âm lừa đảo, tổng hợp AI Case Brief và hội thoại nhiều lượt cho Fraud Ops Copilot. |
| **Digital Forensics & Threat Analytics** | **NumPy** + **Pillow** (ELA & EXIF Forensics), **Google Search Grounding**, **VietQR Business API**, **PhishVN URL Heuristics** | Giám định cắt ghép ảnh ở mức điểm ảnh (`< 150ms`), kiểm chứng Mã số thuế doanh nghiệp theo thời gian thực, tìm kiếm cảnh báo nguồn mở có trích dẫn và phát hiện tên miền giả mạo. |
| **AI Safety, Caching & Anti-Abuse** | **Prompt Injection Guard** (cách ly thẻ XML `<untrusted_user_content>`), **Vietnamese Homoglyph Normalizer**, **Redis SHA-256 Deduplication Cache** | Chống tiêm lệnh phá điểm rủi ro, chống lách từ khóa bằng ký tự ẩn/leetspeak, khử trùng lặp lời gọi LLM trong `< 2ms` để tiết kiệm chi phí token và tự động chuyển sang Heuristic Fallback khi quá tải. |
| **Unified Backend & Realtime** | **Python 3.12**, **FastAPI**, **Pydantic v2**, **SQLAlchemy 2.0 Async (`asyncpg`)**, **Alembic**, **WebSockets + SSE**, **Redis 7** (`Pub/Sub`, `Sorted Sets`) | Gộp Core Banking SDK API và AI Engine trên cùng tiến trình async để loại bỏ độ trễ network hop; đồng bộ trạng thái `cooling_off`, Velocity cửa sổ trượt, khóa phân tán `Idempotency-Key` và phát sự kiện tức thời giữa 3 vai trò. |
| **Frontend & Out-of-band Alerting** | **Next.js 16 (App Router)**, **React 19**, **TypeScript 5 (Strict)**, **Tailwind CSS 4**, **Lucide React**, **Service Worker Web Push (FCM)** | Giao diện Mobile-in-Web cho Bác Minh & Anh Nam, Desktop Future Workspace kèm đồ thị mạng lưới gian lận cho Chị Linh, trang Split-View `/demo` và thông báo đẩy ngoài trình duyệt. |
| **Cloud & DevSecOps** | **Supabase PostgreSQL**, **AWS ECS/Fargate** + **Amazon ECR** + **Secrets Manager**, **Vercel**, **Terraform**, **Docker Compose**, **GitHub Actions (OIDC)** | Triển khai tự động có cổng kiểm tra chất lượng (`Ruff`, `Pytest >= 80% coverage`, `ESLint`, `Next build`), chạy migration độc lập trước khi cập nhật dịch vụ. |

### 4.2. Kiến trúc Triển khai Hợp nhất

Monorepo gồm 2 ứng dụng chính: **`waterpeach-web`** (Next.js trên Vercel) và **`waterpeach-api`** (máy chủ FastAPI gộp Core Backend + AI Engine trên AWS ECS/Fargate), kết nối **PostgreSQL** (Supabase trên cloud, container Postgres khi chạy local) và **Redis 7**. Đặc tả chi tiết toàn bộ REST endpoints, B2B Risk Webhook và sự kiện realtime nằm tại **[docs/API_CONTRACT.md](docs/API_CONTRACT.md)**.

```mermaid
flowchart LR
    User["3 Vai trò\n(Bác Minh / Anh Nam / Chị Linh)"] -->|HTTPS| Web["waterpeach-web\nNext.js App Router + TypeScript + Tailwind\n(Vercel)"]
    Web -->|"REST + WebSocket/SSE"| Api["waterpeach-api\nFastAPI: Core BE + AI Engine\n(AWS ECS/Fargate)"]
    Partner["Core Banking / Fintech Partner"] -->|"B2B Risk API + X-API-Key\n/api/v1/risk/evaluate"| Api
    Api -->|"SQLAlchemy Async (asyncpg)"| DB[("PostgreSQL\nSupabase")]
    Api -.->|"Blacklist cache, Velocity & Pub/Sub\n(tùy chọn)"| Redis[("Redis 7")]
    Api -->|"google-genai\nStructured Outputs + Grounding"| Gemini["Google Gemini API"]
    Api -->|"Tra cứu MST"| VietQR["VietQR Business API"]
```

---

## 5. Hướng dẫn Cài đặt & Khởi chạy

### Yêu cầu Tiên quyết
- **Docker & Docker Compose** (khuyên dùng), hoặc chạy trực tiếp: **Node.js >= 20**, **pnpm**, **Python >= 3.12**, **uv**.
- **Google Gemini API Key** (Google AI Studio). Không có key thì AI chạy bộ luật dự phòng heuristic, mọi luồng vẫn dùng được.

### Cách 1: Local bằng Docker Compose (khuyên dùng)

1. Tạo file `.env` từ file mẫu ở thư mục gốc, điền `GEMINI_API_KEY` thật (hoặc để trống `GEMINI_API_KEY=` để chạy thẳng bộ luật dự phòng heuristic):
   ```bash
   cp .env.example .env      # Windows CMD: copy .env.example .env
   ```
   *(Nếu máy đang chạy sẵn PostgreSQL `5432`, Redis `6379`, hoặc trùng cổng `8000` / `3000`, chỉ cần đổi `POSTGRES_PORT`, `REDIS_PORT`, `API_PORT`, `WEB_PORT` trong `.env`.)*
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
- **End-to-end 3 kịch bản (HTTP + WebSocket):** `uv --directory waterpeach-api run python scripts/e2e_scenarios.py --base-url http://127.0.0.1:8000 --out ../docs/test-reports`. Không có Docker thì chạy API trên SQLite tạm bằng `uv --directory waterpeach-api run python scripts/e2e_server.py --port 8765` (rồi trỏ `--base-url http://127.0.0.1:8765`). Kết quả lưu ở [`docs/test-reports/`](docs/test-reports/README.md).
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

## 6. Hình ảnh Giao diện Thực tế khi Sử dụng Hệ thống

Toàn bộ ảnh dưới đây được chụp trực tiếp từ hệ thống `waterpeach` đang vận hành thực tế theo 3 vai trò và các kịch bản kiểm thử (xem hướng dẫn thao tác chi tiết từng bước tại **[HUONG_DAN_SU_DUNG.md](docs/guide/HUONG_DAN_SU_DUNG.md)** và **[KICH_BAN_DEMO.md](docs/guide/KICH_BAN_DEMO.md)**).

### 6.1. Đăng nhập Nhanh & Chế độ Trình diễn Song song (`/demo` Split-View)

| Màn hình đăng nhập theo SĐT | Chọn nhanh 3 nhân vật dùng thử |
| :---: | :---: |
| ![Trang đăng nhập](docs/guide/img/01-login.jpg) | ![Đăng nhập nhanh](docs/guide/img/02-quick-login.jpg) |

**Chế độ Split-View & B2B SDK Playground (`/demo`):** Đặt 2 điện thoại của Bác Minh (trái) và Anh Nam (phải) cạnh nhau để quan sát trực diện hiệu ứng *"Cầu dao xã hội"* truyền cảnh báo tức thời qua WebSocket, kèm bộ nút kích hoạt 3 kịch bản mẫu 1-chạm:

![Split-View Demo 2 điện thoại cạnh nhau](docs/guide/img/14-demo-splitview.jpg)

### 6.2. Phân hệ 1 — Bác Minh (Ứng dụng Ngân hàng Nhúng `waterpeach` SDK)

| Trang chủ Ví & Ngân hàng (số dư chỉ chính chủ thấy) | Luồng chuyển tiền phát hiện cuộc gọi đáng ngờ |
| :---: | :---: |
| ![Trang chủ Bác Minh](docs/guide/img/03-victim-home.jpg) | ![Form chuyển tiền điền sẵn](docs/guide/img/05-transfer-filled.jpg) |

| Cầu dao xã hội kích hoạt tạm giữ hạ nhiệt 15 phút | Giao dịch bị chặn & hoàn trả đủ số dư sau khi con xác nhận |
| :---: | :---: |
| ![Giao dịch đang tạm giữ hạ nhiệt](docs/guide/img/06-cooling-off.jpg) | ![Hoàn tiền sau khi chặn lừa đảo](docs/guide/img/09-victim-after-block.jpg) |

| AI Kiểm tra Lừa đảo Đa phương thức (bóc tách thủ đoạn & IOCs) | Vòng tròn tin cậy chuẩn Privacy-First (*Chỉ xem cảnh báo*) |
| :---: | :---: |
| ![Kết quả AI kiểm tra tin nhắn lừa đảo](docs/guide/img/19-scam-check-result.jpg) | ![Vòng tròn tin cậy của Bác Minh](docs/guide/img/21-victim-family.jpg) |

### 6.3. Phân hệ 2 — Anh Nam (Family Guardian Hub & Giảm Cảnh báo Giả)

| Trung tâm Cảnh báo thời gian thực (ẩn hoàn toàn số dư của bố) | Thẻ Quyết định 1-Chạm (Đỏ: Chặn · Vàng: Hỏi thêm · Xanh: An toàn) |
| :---: | :---: |
| ![Màn hình cảnh báo của Anh Nam](docs/guide/img/07-guardian-alert.jpg) | ![Thẻ cảnh báo với 3 nút hành động](docs/guide/img/08-guardian-alert-card.jpg) |

| Kịch bản 2 — Giao dịch mua xe hợp lệ được tạm giữ xác nhận | Anh Nam bấm *An toàn* → Giải ngân tức thì & tự đóng cảnh báo giả |
| :---: | :---: |
| ![Cảnh báo giao dịch mua xe máy hợp lệ](docs/guide/img/15-kb2-alert.jpg) | ![Mở khóa tức thì khi người thân xác nhận an toàn](docs/guide/img/16-kb2-approved.jpg) |

**Bảng tin An toàn Gia đình (Family Safety Feed):** Tự động chia sẻ các mẫu tin nhắn/đường link lừa đảo đã quét để cả gia đình cùng cảnh giác:

![Bảng tin an toàn gia đình](docs/guide/img/18-guardian-feed.jpg)

### 6.4. Phân hệ 3 — Chị Linh (Fintech Fraud Ops Future Workspace)

**Dashboard Tổng quan Vận hành:** Theo dõi trực quan tổng số vụ việc, phân bố mức độ rủi ro, số vụ tự động đóng nhờ gia đình xác nhận an toàn và chỉ số giảm cảnh báo giả:

![Tổng quan Fraud Ops Workspace](docs/guide/img/10-ops-overview.jpg)

**Hàng đợi Ưu tiên Thông minh (AI-Triaged Incident Queue):** Vụ việc có người giám hộ bấm *Báo lừa đảo* được đẩy thẳng lên đầu hàng đợi kèm điểm rủi ro `100/100`:

![Hàng đợi vụ việc Fraud Ops](docs/guide/img/11-ops-incident.jpg)

**AI Case Brief & De-escalation Copilot:** Tự động tổng hợp hồ sơ vụ việc, tín hiệu gia đình và sinh sẵn **Kịch bản gọi điện trấn an (Call Script)** phù hợp với tâm lý người cao tuổi:

![Tóm tắt vụ việc và kịch bản gọi điện bằng AI](docs/guide/img/12-ops-ai-brief.jpg)

| Xác nhận chặn giao dịch & khóa tài khoản nhận 1-chạm | Trung tâm Tình báo Gian lận & Tra cứu Pháp nhân (Threat Blacklist) |
| :---: | :---: |
| ![Hộp thoại xác nhận chặn giao dịch](docs/guide/img/13-ops-confirm-block.jpg) | ![Tình báo gian lận và Threat Blacklist](docs/guide/img/20-ops-threat-intel.jpg) |

---

## 7. Bảo mật & Quyền riêng tư

- **Đăng nhập & Phân quyền RBAC / Anti-IDOR:** SĐT + mật khẩu (PBKDF2-SHA256 có salt); token Bearer ký HMAC-SHA256 (`AUTH_SECRET` >= 32 ký tự trên cloud), hạn 24 giờ. Toàn bộ endpoint nghiệp vụ (`/users/*`, `/transactions/*`, `/family/*`, `/guardian/*`, `/scam-check/*`, `/ops/*`, WebSocket/SSE) bắt buộc Bearer token hợp lệ và đối chiếu khớp danh tính (`sub` & `role`) chống IDOR; riêng `/ai/*` chấp nhận Bearer token hoặc `X-API-Key`.
- **Trạng thái phân tán trên Redis:** Blacklist cache, Velocity Tracker (`Sorted Set`), AI dedup cache/rate-limit/cooldown, VietQR cache và khóa phân tán `Idempotency-Key` đều đồng bộ qua Redis (tự động fallback in-memory khi chạy đơn node/test không bật Redis).
- **Privacy-First & Nhật ký Minh bạch:** API cho người giám hộ không bao giờ trả số dư hay giao dịch bình thường; tra cứu SĐT chỉ trả tên và vai trò. Mọi lượt người giám hộ xem hoặc xử lý cảnh báo đều ghi vào `PrivacyAuditLog` để người được bảo vệ kiểm tra tại `/api/v1/family/privacy-audit`.
- **Đồng thuận Đa nguồn & Kháng khiếu nại:** Thực thể từ báo cáo cá nhân chỉ dừng ở `suspected` cho tới khi đủ `>= 3` gia đình độc lập hoặc Fraud Ops xác nhận; hỗ trợ hộ kinh doanh gửi khiếu nại mở khóa kèm tra cứu MST VietQR.
- **Rate-limit & Kiểm soát Payload:** Giới hạn tần suất theo cửa sổ trượt (`180 req/phút` toàn cục, `15 req/phút` cho `/auth/*`, `10 req/phút` cho chuyển tiền, `30 req/phút` cho AI); giới hạn kích thước JSON body (`256 KB`), tệp tải lên (`5 MB`) kèm kiểm tra magic-bytes định dạng ảnh/âm thanh và chống Prompt Injection.
- **B2B API & Webhook bảo mật:** Bắt buộc `X-API-Key`; Webhook callback chống SSRF (chặn IP nội bộ/loopback), tự động retry và ký `X-Waterpeach-Signature` (`v1=<hmac_sha256>`).
- **Secret:** chỉ nằm trong biến môi trường / AWS Secrets Manager / Vercel, không có trong mã nguồn.
- **Phạm vi bản demo:** Endpoint `/demo/*` mở phục vụ chấm thi trực tiếp và `/demo` Split-View tự đăng nhập phiên mẫu. Bản thương mại bổ sung OTP/2FA, Step-up Biometric (QĐ 2345/QĐ-NHNN & TT 50/2024/TT-NHNN) và khóa tài khoản tạm thời (account lockout) khi nhập sai mật khẩu liên tiếp.

---

## 8. Khai báo theo Thể lệ: Tài sản có sẵn, Mã nguồn mở, Dữ liệu, Công cụ AI

### 8.1. Tài sản có sẵn (Điều 28.1)

Repository được khởi tạo ngày **25/11/2026** (commit đầu tiên `d8a776e`). Ngoài các mục liệt kê dưới đây, toàn bộ mã nguồn, tài liệu và dữ liệu demo được nhóm tự phát triển trong thời gian thi.

| Tài sản | Nguồn | Ghi chú |
|---|---|---|
| Khung dự án Next.js (`waterpeach-web` khởi tạo bằng `create-next-app`) | Vercel / Next.js (MIT) | Cấu hình và trang mặc định ban đầu; đã được thay bằng giao diện của nhóm |
| `waterpeach-web/src/app/favicon.ico` | Tạo từ logo waterpeach của nhóm (thay favicon mặc định của Next.js) | |
| Font **Quicksand** (5 file `.ttf` trong `waterpeach-web/src/app/fonts/`) | Andrew Paglinawan — *The Quicksand Project Authors*, SIL Open Font License 1.1 | Kèm giấy phép tại `waterpeach-web/src/app/fonts/OFL.txt` |
| Logo `waterpeach-web/public/waterpeach_logo.png` & bộ icon PWA `pwa-icon-*.png` | Nhóm tự thiết kế trong thời gian thi | |

### 8.2. Thư viện mã nguồn mở (Điều 28.3)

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
| httpx | 0.28.1 | BSD-3-Clause | Async HTTP client (tra cứu VietQR, gửi B2B Webhook, FCM Push & kiểm thử) |
| supabase (Python) | 2.34.1 | MIT | Supabase client |
| *Dev:* pytest 9.2.0 (MIT), pytest-asyncio 1.5.0 (Apache-2.0), pytest-cov 7.1.0 (MIT), aiosqlite 0.22.1 (MIT), Ruff 0.17.6 (MIT) | | | Kiểm thử & lint |

**Frontend (`waterpeach-web`)**

| Thư viện | Phiên bản | Giấy phép | Dùng cho |
|---|---|---|---|
| Next.js | 16.4.6 | MIT | Framework React, App Router |
| React, React DOM | 19.3.0 | MIT | UI |
| Lucide React | 1.79.0 | ISC | Icon |
| *Dev:* TypeScript 5.9.3 (Apache-2.0), Tailwind CSS 4.3.3 (MIT), `@tailwindcss/turbopack` 4.3.3 (MIT), ESLint 9.39.5 (MIT), `eslint-config-next` 16.4.6 (MIT), `@types/*` (MIT) | | | Build, style & lint |

**Hạ tầng & dịch vụ:** PostgreSQL 16 (PostgreSQL License), Redis 7 (image `redis:7-alpine`), Docker, Terraform (AWS ECS/Fargate, ALB, ECR), GitHub Actions; dịch vụ đám mây Supabase, AWS, Vercel.

### 8.3. Dữ liệu sử dụng (Điều 12.4)

Sản phẩm **không dùng dữ liệu cá nhân thật**. Các nguồn dữ liệu:

| Dữ liệu | Nguồn | Phạm vi sử dụng | Căn cứ được phép dùng |
|---|---|---|---|
| **Dữ liệu demo** `waterpeach-api/app/seed_data/demo_seed.json`: 11 người dùng, 36 giao dịch, 10 báo cáo lừa đảo, 15 thực thể trong blacklist | Nhóm tự tạo | Dữ liệu mẫu cho demo và kiểm thử | **Hoàn toàn giả lập**: tên, số điện thoại, số tài khoản, nội dung tin nhắn đều hư cấu; trùng khớp với người hoặc tài khoản thật (nếu có) là ngẫu nhiên |
| **Bộ từ khóa & mẫu lừa đảo** `waterpeach-api/app/ai/knowledge_base.py` | Nhóm tổng hợp, tham khảo: (1) *Cẩm nang nhận diện và phòng chống lừa đảo trực tuyến* (24 hình thức) — Cục An toàn thông tin (Bộ TT&TT); (2) [Vietnamese SMS Dataset](https://huggingface.co/datasets/trannguyenthaituan/vietnamese_sms_dataset) — Trần Nguyễn Thái Tuấn et al. (HuggingFace); (3) [PhishVN: A Time-Stamped Vietnamese URL Phishing Dataset](https://doi.org/10.17632/b97hxbxtpd) — Thai Nguyen Vu (Mendeley Data) | Danh sách cụm từ, TLD và thương hiệu hay bị giả mạo, dùng trong bộ luật chấm điểm và phân tích URL; không đưa dữ liệu gốc vào repo | (1) Tài liệu tuyên truyền công khai của cơ quan nhà nước, có trích nguồn; (2) giấy phép **CC BY 4.0**; (3) giấy phép **CC BY 4.0** (cả hai đã kiểm tra trên trang gốc, yêu cầu ghi nguồn như trên) |
| **VietQR Business API** (`https://api.vietqr.io/v2/business/{mã số thuế}`) | VietQR.io (Casso) | Tra tên, địa chỉ, tình trạng hoạt động của doanh nghiệp theo mã số thuế khi giao dịch có MST, để phân biệt người nhận là doanh nghiệp hay cá nhân; chỉ gọi khi cần, không lưu kết quả | API công khai, miễn phí, không cần API key, được VietQR.io công bố trong danh sách *Public APIs*. Dữ liệu là thông tin đăng ký thuế công khai của doanh nghiệp (không phải dữ liệu cá nhân). Nhóm chưa tìm thấy văn bản điều khoản sử dụng riêng cho API này; khi thương mại hóa cần ký thỏa thuận với nhà cung cấp |
| **Google Gemini API & Google Search grounding** | Google | Nội dung giao dịch, text/ảnh/audio người dùng tải lên khi kiểm tra lừa đảo được gửi tới Gemini API để phân tích; Ops Copilot có thể tìm kiếm Google để đối chiếu thông tin | Điều khoản Gemini API của Google. Bản demo chỉ dùng dữ liệu mẫu ở trên; người dùng thử không nên tải lên dữ liệu cá nhân thật |

### 8.4. Công cụ AI đã dùng (Điều 28.4)

- **Trong sản phẩm:** Google Gemini API qua SDK `google-genai` (model và danh sách dự phòng ở [Mục 3](#3-kiến-trúc-ai-cốt-lõi--cơ-sở-nghiên-cứu-khoa-học)) cho chấm điểm rủi ro giao dịch, phân tích bằng chứng đa phương thức và Ops Copilot.
- **Trong quá trình làm sản phẩm:**
  - **Antigravity / Gemini:** khởi tạo cấu trúc monorepo, tài liệu kỹ thuật, hỗ trợ viết mã nguồn.
  - **Claude (Anthropic, giao diện web):** brainstorm đề tài, viết Product Vision, phản biện Proposal, lập kế hoạch triển khai, rà soát hồ sơ nộp.
  - **Claude Code (Anthropic):** hỗ trợ viết mã backend (dữ liệu demo, auth, realtime qua Redis), kiểm thử end-to-end, Postman collection và tài liệu.
- Kiến trúc, quyết định nghiệp vụ và kiểm thử chất lượng do nhóm trực tiếp thiết kế, rà soát và chịu trách nhiệm.

---
*Phiên bản tài liệu: `README.md v2.2` — cập nhật 03/12/2026 theo yêu cầu hồ sơ nộp bài MoMo TechDay 2026.*
