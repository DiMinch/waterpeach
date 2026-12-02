# waterpeach — Hướng dẫn nhanh

Bản rút gọn, không hình: luồng sử dụng, tài khoản dùng thử, link sản phẩm và cấu hình biến môi trường. Bản đầy đủ có ảnh: [HUONG_DAN_SU_DUNG.md](HUONG_DAN_SU_DUNG.md) · kịch bản từng bước để chụp màn hình: [KICH_BAN_DEMO.md](KICH_BAN_DEMO.md).

---

## 1. Link sản phẩm

| | Địa chỉ |
|---|---|
| Web app (3 vai trò) | https://waterpeach-web.vercel.app |
| Đăng ký tài khoản | https://waterpeach-web.vercel.app/register |
| Split-View Demo & B2B SDK Playground | https://waterpeach-web.vercel.app/demo |
| API — Swagger UI | https://wa-7aa3ad11549d4d17895e9e28bd5e61ce.ecs.us-east-1.on.aws/docs |
| API — kiểm tra hệ thống | https://wa-7aa3ad11549d4d17895e9e28bd5e61ce.ecs.us-east-1.on.aws/health/ready |
| Chạy trên máy | Web http://localhost:3000 · API http://localhost:8000/docs |

## 2. Tài khoản dùng thử

Mật khẩu chung: **`waterpeach-demo`**. Số điện thoại nhập có hay không có khoảng trắng đều được. Toàn bộ là dữ liệu giả lập.

| Vai trò | Tên | Số điện thoại | Ghi chú |
|---|---|---|---|
| Người được bảo vệ | **Bác Minh** | `0901 234 567` | Nhân vật chính, số dư 85.000.000 ₫ |
| Người giám hộ | **Anh Nam** | `0987 001 122` | Con trai, bảo vệ Bác Minh |
| Nhân viên chống gian lận | **Chị Linh** | `0909 888 777` | Fraud Ops |
| Người được bảo vệ | Cô Hạnh | `0938 112 233` | Được Anh Tuấn và Chị Thu bảo vệ |
| Người giám hộ | Anh Tuấn | `0977 445 566` | Con trai Cô Hạnh |
| Người được bảo vệ | Ông Bảy | `0965 778 899` | |
| Người giám hộ | Chị Thu | `0944 556 677` | Con gái Ông Bảy, cháu Cô Hạnh |
| Người được bảo vệ | Bà Sáu | `0918 223 344` | |
| Người giám hộ | Anh Phong | `0983 667 788` | Con trai Bà Sáu |
| Người được bảo vệ | Chú Tám | `0939 445 566` | |
| Người giám hộ | Chị Mai | `0976 112 233` | Con gái Chú Tám |

Demo chính chỉ cần 3 tài khoản in đậm.

---

## 3. Đăng nhập & đăng ký

### Đăng nhập
- Nhập **số điện thoại + mật khẩu**, bấm **Đăng nhập**. App tự đưa vào đúng giao diện theo vai trò: Bác Minh vào `/victim`, Anh Nam vào `/guardian`, Chị Linh vào `/fraud-ops`.
- **Đăng nhập nhanh (Chọn tài khoản thử nghiệm)**: chọn 1 trong 3 nhân vật chính, số điện thoại và mật khẩu được điền sẵn.
- **Xem nhiều vai trò cùng lúc**: mỗi tab trình duyệt giữ một phiên riêng. Mở tab mới (Ctrl+T) cho từng người, không dùng "Nhân bản tab".
- Phiên đăng nhập có hạn 24 giờ. Đăng xuất ở mục **Hồ sơ**.
- Đăng nhập sai quá nhiều lần trong 1 phút sẽ bị tạm chặn (giới hạn 15 lần/phút), chờ 1 phút rồi thử lại.

### Đăng ký (`/register`)
1. Chọn loại tài khoản:
   - **Người được bảo vệ (Bố mẹ / Cá nhân)**: mở ví an toàn cho bản thân. Tài khoản mới có sẵn **20.000.000 ₫** để thử chuyển tiền.
   - **Người giám hộ (Con cháu / Người thân)**: để tạo hoặc liên kết tài khoản cho bố mẹ và nhận cảnh báo.
2. Nhập **họ tên**, **số điện thoại**, **năm sinh** (app tự chọn giọng văn cảnh báo theo độ tuổi: dưới 18, 18–25, 26–54, từ 55), **mật khẩu** (tối thiểu 6 ký tự).
3. Đăng ký xong được đăng nhập luôn.

Lưu ý:
- Không tự đăng ký được tài khoản **nhân viên chống gian lận**.
- Nếu người thân đã **thêm số điện thoại của bạn vào gia đình** từ trước, đăng ký bằng đúng số đó để **kích hoạt** tài khoản đã được tạo sẵn.
- Số điện thoại đã có tài khoản thì báo *"đã có tài khoản, vui lòng đăng nhập"*.

---

## 4. Chức năng chính

### Người được bảo vệ (Bác Minh) — menu: Tổng quan · Chuyển tiền · Người thân · Hồ sơ
- **Tổng quan**: số dư, nút nhanh, lịch sử giao dịch (*Hoàn tất / Đang tạm giữ / Đã chặn / Đã mở khóa*).
- **Chuyển tiền**: nhập số tài khoản → **Tra cứu người nhận** (báo tên, người nhận mới, cảnh báo nếu tài khoản bị báo lừa đảo) → chọn ngân hàng, số tiền, nội dung → đánh dấu *Đang nghe điện thoại* nếu có → **Kiểm tra & tiếp tục**. Kết quả:
  - Bình thường: chuyển ngay.
  - Rủi ro cao: **tạm giữ 15 phút**, đồng hồ đếm ngược, người thân nhận cảnh báo.
  - Tài khoản nhận đã bị xác nhận lừa đảo: **chặn ngay**, không trừ tiền.
- **Kiểm tra lừa đảo**: dán tin nhắn/link hoặc tải ảnh chụp màn hình, file ghi âm → **Phân tích cùng AI** → điểm rủi ro, thủ đoạn thao túng, số điện thoại/link/tài khoản đáng ngờ, lời khuyên; chia sẻ cho cả nhà.
- **Người thân (Vòng tròn tin cậy)**: tối đa 3 người giám hộ, họ **chỉ thấy cảnh báo**, không thấy số dư hay giao dịch thường ngày. Thêm người bằng số điện thoại; **Yêu cầu gỡ** để bỏ một người.
- **Hồ sơ**: mục **Bảo mật** (bật/tắt bảo vệ, hạn mức cần người thân xác minh), đăng xuất.

### Người giám hộ (Anh Nam) — menu: Cảnh báo · Bảng tin · Gia đình · Hồ sơ
- **Cảnh báo**: thẻ giao dịch cần kiểm tra (người thân, số tiền, tài khoản nhận, mức rủi ro, lý do AI, đồng hồ đếm ngược) với 3 nút:
  - 🔴 **Báo lừa đảo**: chặn giao dịch, trả tiền lại, đẩy vụ việc lên nhân viên chống gian lận.
  - 🟡 **Hỏi thêm**: giữ thêm 30 phút, kèm câu hỏi gợi ý để gọi điện xác minh.
  - 🟢 **An toàn**: mở khóa, tiền chuyển đi ngay, ngân hàng tự đóng cảnh báo giả.
- **Bảng tin**: quét tin nhắn lừa đảo cùng AI; bảng tin an toàn của cả gia đình.
- **Gia đình**: danh sách người đang bảo vệ; **Thêm người thân cần bảo vệ** (tạo tài khoản mới cho bố mẹ, hoặc liên kết tài khoản có sẵn bằng số điện thoại).
- **Hồ sơ**: thông tin, đăng xuất.

### Nhân viên chống gian lận (Chị Linh) — menu bên trái
- **Tổng quan**: tổng vụ việc, rủi ro nghiêm trọng, đã xác nhận gian lận, giao dịch đã chặn, phân bố rủi ro, tóm tắt AI.
- **Hàng đợi vụ việc**: vụ ưu tiên cao lên đầu (người thân đã báo lừa đảo, điểm AI cao). Bấm một vụ để xem **Tóm tắt vụ việc bằng AI**: tóm tắt, phản hồi gia đình, **kịch bản gọi điện trấn an**, tin nhắn hướng dẫn, câu hỏi xác minh, diễn biến, đối chiếu mạng lưới; **Hỏi Trợ lý AI**. Hành động: **Chặn & theo dõi** (chặn + đưa tài khoản nhận vào danh sách đen) · **Mở khóa** · **Xuất báo cáo** (file `.json`).
- **Tình báo gian lận**: danh sách đen (tài khoản, số điện thoại, link); thêm tay; tra cứu tên công ty theo mã số thuế và kiểm tra link.
- **Báo cáo lừa đảo**: tin nhắn/ảnh lừa đảo các gia đình đã gửi.
- **Trợ lý AI**: hỏi đáp theo ngữ cảnh vụ việc.
- **Báo cáo xử lý**: thống kê, **Xuất báo cáo Excel (.xls)**.

### Trang Demo (`/demo`)
- **Split-View (2 máy)**: điện thoại Bác Minh và Anh Nam cạnh nhau để thấy cảnh báo đi tức thì.
- **KB1 / KB2 / KB3**: chạy sẵn 3 kịch bản mẫu bằng 1 lần bấm.
- **Reset Demo**: đưa toàn bộ dữ liệu về ban đầu.
- **B2B SDK Playground**: mô phỏng ngân hàng đối tác gửi giao dịch để waterpeach chấm điểm rủi ro.

---

## 5. Luồng liên kết gia đình (đồng ý hai chiều)

| Ai làm | Làm gì | Kết quả |
|---|---|---|
| Người được bảo vệ | Thêm số điện thoại **chưa có tài khoản** | Tạo sẵn tài khoản người giám hộ, liên kết ngay. Người đó đăng ký bằng đúng số này để kích hoạt và đăng nhập |
| Người được bảo vệ | Thêm số của **người giám hộ đã có tài khoản** | Gửi lời mời, người giám hộ **đồng ý / từ chối** |
| Người giám hộ | **Tạo tài khoản mới** cho bố mẹ (tên, số điện thoại, năm sinh, mật khẩu) | Liên kết ngay, bố mẹ đăng nhập bằng mật khẩu vừa đặt |
| Người giám hộ | Liên kết **tài khoản người được bảo vệ có sẵn** bằng số điện thoại | Gửi lời mời, người được bảo vệ **đồng ý / từ chối** |
| Người được bảo vệ | **Yêu cầu gỡ** một người giám hộ | Người giám hộ xác nhận mới gỡ hẳn; trong lúc chờ, bảo vệ vẫn giữ nguyên (để kẻ gian không ép người lớn tuổi tự gỡ bảo vệ) |

---

## 6. Ba kịch bản demo (tóm tắt)

| # | Kịch bản | Cách chạy nhanh | Điểm cần thấy |
|---|---|---|---|
| 1 | **Giả danh Công an**: Bác Minh chuyển 25.000.000 ₫ tới `190388889999` (Techcombank), nội dung `Nop tien tam giu xac minh ho so`, đang nghe điện thoại | Tự nhập ở **Chuyển tiền**, hoặc bấm **KB1** ở `/demo` | Tạm giữ + đếm ngược → Anh Nam nhận cảnh báo, bấm **Báo lừa đảo** → Chị Linh thấy vụ việc đầu hàng đợi, tóm tắt AI, bấm **Chặn & theo dõi** → tài khoản vào danh sách đen; chuyển lại vào số này bị chặn ngay |
| 2 | **Mua xe hợp lệ**: 18.000.000 ₫ cho cửa hàng xe máy | **KB2** ở `/demo` | Tạm giữ → Anh Nam bấm **An toàn** → tiền đi ngay, ngân hàng tự đóng cảnh báo giả |
| 3 | **Tin nhắn shipper/thuế** | **KB3** ở `/demo`, hoặc dán tin nhắn vào **Kiểm tra lừa đảo** | AI chỉ ra thủ đoạn, trích số điện thoại/link/tài khoản, cảnh báo vào bảng tin gia đình và danh sách theo dõi của Chị Linh |

Xong thì bấm **Reset Demo** để người sau có dữ liệu sạch. Chi tiết từng bước: [KICH_BAN_DEMO.md](KICH_BAN_DEMO.md).

---

## 7. Chạy trên máy & biến môi trường

### 7.1. Chạy bằng Docker (dễ nhất)
Cần Docker Desktop đang chạy. Trong thư mục gốc của repo (PowerShell):
```powershell
Copy-Item .env.example .env          # lần đầu
docker compose up --build -d         # dựng và chạy Postgres, Redis, API, Web
docker compose exec waterpeach-api uv run --no-dev python scripts/seed_db.py --reset   # nạp dữ liệu mẫu
```
Mở http://localhost:3000. Tắt: `docker compose down`. Lần sau: `docker compose up -d`.

### 7.2. Chạy trực tiếp để phát triển
Cần thêm: Python ≥ 3.12 + [uv](https://docs.astral.sh/uv/), Node.js ≥ 20 + pnpm.
```powershell
docker compose up -d postgres redis                 # chỉ DB + Redis
cd waterpeach-api; Copy-Item .env.example .env; uv sync
uv run python scripts/seed_db.py                    # migrate + nạp dữ liệu (thêm --reset để làm lại)
uv run uvicorn app.main:app --reload --port 8000
# terminal khác
cd waterpeach-web; Copy-Item .env.example .env.local; pnpm install; pnpm dev
```

### 7.3. File môi trường nào dùng khi nào

| File | Đọc bởi | Dùng khi | Lên git? |
|---|---|---|---|
| `.env` (thư mục gốc) | `docker compose` | Chạy cả app bằng Docker | Không (copy từ `.env.example`) |
| `waterpeach-api/.env` | API (FastAPI) | Chạy API trực tiếp bằng `uv run` | Không (copy từ `waterpeach-api/.env.example`) |
| `waterpeach-web/.env.local` | Web (Next.js) | Chạy web bằng `pnpm dev` | Không (copy từ `waterpeach-web/.env.example`) |
| `waterpeach-api/.env.cloud` | Bạn (bản nháp) | Ghi giá trị cloud trước khi đưa lên AWS / dùng với `seed_db.py --env-file` | Không |
| AWS Secrets Manager | API trên AWS ECS | Production | Không |
| Vercel → Environment Variables | Web trên Vercel | Production | Không |

Chạy kiểu nào thì chỉ cần điền file của kiểu đó. Không commit file `.env` thật lên git.

### 7.4. Các biến quan trọng

**API (`waterpeach-api`)**

| Biến | Ý nghĩa | Local | Cloud |
|---|---|---|---|
| `APP_ENV` | `local` hoặc `cloud`. Ở `cloud`, API từ chối khởi động nếu còn giá trị dev | `local` | `cloud` |
| `DATABASE_URL` | Chuỗi kết nối Postgres, bắt đầu bằng `postgresql+asyncpg://` | Postgres trong Docker (có sẵn trong file mẫu) | Supabase **Transaction pooler** cổng `6543` |
| `DIRECT_URL` | Kết nối dùng để chạy migration | Để trống | Supabase **Session pooler / Direct** cổng `5432` |
| `REDIS_URL` | Cache danh sách đen + chuyển sự kiện realtime giữa nhiều máy chủ. Để trống = tắt | `redis://redis:6379/0` (Docker) | Để trống nếu chỉ chạy 1 máy chủ |
| `GEMINI_API_KEY` | Khóa Google Gemini. Để trống thì AI dùng bộ luật dự phòng, app vẫn chạy | Tùy chọn | Nên có |
| `GEMINI_MODEL`, `GEMINI_FALLBACK_MODELS` | Model chính và danh sách model dự phòng | Giữ mặc định | Giữ mặc định |
| `B2B_API_KEY` | Khóa cho ngân hàng đối tác gọi `/risk/evaluate` (header `X-API-Key`) | `wp_dev_b2b_api_key` | Chuỗi ngẫu nhiên mạnh |
| `AUTH_SECRET` | Khóa ký phiên đăng nhập | Có giá trị mặc định | **Bắt buộc**, ≥ 32 ký tự ngẫu nhiên (`openssl rand -hex 32`). Đổi giá trị = mọi người bị đăng xuất |
| `AUTH_TOKEN_TTL_HOURS` | Thời hạn phiên đăng nhập | `24` | `24` |
| `REGISTER_STARTING_BALANCE` | Số dư tặng cho tài khoản tự đăng ký | `20000000` | `20000000` |
| `CORS_ORIGINS` | Địa chỉ web được phép gọi API | `["http://localhost:3000"]` | `["https://waterpeach-web.vercel.app"]` |
| `RATE_LIMIT_*` | Giới hạn số lần gọi mỗi phút (chung 180, chuyển tiền 10, đăng nhập 15, AI 30) | Giữ mặc định | Giữ mặc định |

**Web (`waterpeach-web`)**

| Biến | Ý nghĩa | Local | Cloud (Vercel) |
|---|---|---|---|
| `NEXT_PUBLIC_API_URL` | Địa chỉ API. Có hay không có đuôi `/api/v1` đều được (app tự thêm) | `http://localhost:8000` | `https://wa-7aa3ad11549d4d17895e9e28bd5e61ce.ecs.us-east-1.on.aws` |
| `NEXT_PUBLIC_WS_URL` | Không còn dùng (địa chỉ realtime tự suy ra từ `NEXT_PUBLIC_API_URL`) | Giữ nguyên | Không cần |

Biến `NEXT_PUBLIC_*` được nhúng lúc build: đổi giá trị thì phải **build lại** (Docker: `docker compose up --build -d`; Vercel: redeploy).

### 7.5. Lỗi thường gặp

| Hiện tượng | Nguyên nhân & cách xử lý |
|---|---|
| Web mở được nhưng không có dữ liệu / đăng nhập báo lỗi kết nối | API chưa chạy hoặc `NEXT_PUBLIC_API_URL` sai. Kiểm tra `http://localhost:8000/health/ready` |
| `/health/ready` báo `database: fail` | Postgres chưa chạy hoặc `DATABASE_URL` sai. Mật khẩu có ký tự đặc biệt (`@ # /`) phải URL-encode |
| Đăng nhập báo `ACCOUNT_NOT_ACTIVATED` | DB có dữ liệu cũ chưa có mật khẩu. Chạy lại `seed_db.py --reset` |
| `429 RATE_LIMITED` | Gọi quá nhanh, chờ 1 phút |
| Cổng `3000 / 8000 / 5432 / 6379` đã bị dùng | Tắt app khác đang chiếm cổng |
| Chạy local nhưng dữ liệu trên cloud bị đổi theo | File `.env` gốc đang trỏ `DATABASE_URL` tới Supabase. Đổi lại theo `.env.example` |
| API trên cloud không khởi động, log có `Invalid cloud configuration` | Thiếu hoặc sai biến theo đúng tên ghi trong log (thường là `AUTH_SECRET`, `B2B_API_KEY`, `CORS_ORIGINS`, `DEBUG`) |

### 7.6. Lệnh dữ liệu hay dùng
```powershell
# Làm sạch dữ liệu demo (chạy trên máy)
docker compose exec waterpeach-api uv run --no-dev python scripts/seed_db.py --reset
# Hoặc gọi API (cả local lẫn cloud; trên PowerShell gõ curl.exe, không gõ curl)
curl.exe -X POST http://localhost:8000/api/v1/demo/reset
```
Nạp dữ liệu thẳng lên Supabase bằng biến môi trường tạm: xem [`waterpeach-api/app/seed_data/README.md`](../../waterpeach-api/app/seed_data/README.md). Triển khai cloud: [`infra/README.md`](../../infra/README.md) (API trên AWS) và [`docs/CLOUD_SETUP.md`](../CLOUD_SETUP.md) (Supabase, biến môi trường).
