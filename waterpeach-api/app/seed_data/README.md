# Seed data — dữ liệu demo waterpeach

`demo_seed.json` là **nguồn dữ liệu demo duy nhất**. Ba nơi cùng nạp file này nên dữ liệu luôn giống nhau:

| Ai nạp | Khi nào |
|---|---|
| `scripts/seed_db.py` | Bạn chạy tay, nhắm vào DB bất kỳ (local hoặc Supabase) |
| `POST /api/v1/demo/reset` | Nút "Reset Demo Data" trên web, hoặc gọi API |
| `python -m app.seed` | Container API tự chạy lúc khởi động (chỉ nạp khi DB trống) |

## Có gì trong dữ liệu

| Bảng | Số dòng | Nội dung |
|---|---:|---|
| `users` | 11 | 3 nhân vật chính (Bác Minh `usr_minh_01`, Anh Nam `usr_nam_02`, Chị Linh `usr_linh_03`) + 4 gia đình khác: Cô Hạnh / Anh Tuấn, Ông Bảy / Chị Thu, Bà Sáu / Anh Phong, Chú Tám / Chị Mai |
| `family_links` | 6 | Mỗi người cao tuổi có ít nhất 1 người giám hộ; Chị Thu bảo vệ cả Ông Bảy và Cô Hạnh |
| `transactions` | 36 | 24 giao dịch thường ngày rải trong 14 ngày (Bác Minh có 10) + 12 vụ việc cho Fraud Ops: 5 lừa đảo đã xác nhận, 4 cảnh báo giả (3 do người giám hộ bấm An toàn, 1 do Ops xác minh), **3 vụ đang chờ Chị Linh xử lý** |
| `scam_reports` | 10 | Đầu tư, phí vay, trúng thưởng, giả ngân hàng, việc nhẹ lương cao, giả người thân, giả điện lực, thừa kế, 1 tin an toàn (SAFE) |
| `threat_blacklist` | 15 | 7 `confirmed_blacklisted`, 8 `suspected` (STK, SĐT, link) |

Khi chưa bấm kịch bản nào, dashboard Fraud Ops đã có: 12 vụ việc, 3 vụ ưu tiên cao, tỉ lệ giảm cảnh báo giả 25%.

Số dư ban đầu của Bác Minh là **85.000.000đ**; các assert trong test, Postman và E2E dựa vào con số này.

### Tài khoản đăng nhập demo

Mọi tài khoản seed dùng mật khẩu **`waterpeach-demo`** (`POST /api/v1/auth/login`, nhập SĐT có khoảng trắng cũng được):

| Vai trò | Tên | Số điện thoại |
|---|---|---|
| victim | Bác Minh | `0901234567` |
| guardian | Anh Nam | `0987001122` |
| fraud_ops | Chị Linh | `0909888777` |
| victim | Cô Hạnh | `0938112233` |
| guardian | Anh Tuấn | `0977445566` |
| victim | Ông Bảy | `0965778899` |
| guardian | Chị Thu | `0944556677` |
| victim | Bà Sáu | `0918223344` |
| guardian | Anh Phong | `0983667788` |
| victim | Chú Tám | `0939445566` |
| guardian | Chị Mai | `0976112233` |

Trường `password` trong JSON là bản rõ chỉ dành cho dữ liệu demo; khi nạp sẽ được băm (PBKDF2) vào cột `password_hash`. User không có `password` thì không đăng nhập được (`403 ACCOUNT_NOT_ACTIVATED`).

**Cố ý để trống** (kịch bản demo cần tự tạo ra): STK `190388889999`, SĐT `0987654321`, link `thue-xacminh-vn.xyz`. Kịch bản 3 quét tin nhắn sẽ đưa chúng vào blacklist, rồi kịch bản 1 mới thấy cảnh báo mạng lưới. Đừng thêm chúng vào seed.

## Seed thẳng vào database

Script đọc `DATABASE_URL` / `DIRECT_URL` từ **biến môi trường của terminal** (ưu tiên) hoặc từ `--env-file`. Nó chạy `alembic upgrade head` rồi nạp dữ liệu.

```bash
cd waterpeach-api
uv run python scripts/seed_db.py --check     # chỉ kiểm tra file JSON, không đụng DB
uv run python scripts/seed_db.py             # migrate + nạp nếu DB còn trống
uv run python scripts/seed_db.py --reset     # migrate + XÓA dữ liệu demo + nạp lại
```

| Tùy chọn | Ý nghĩa |
|---|---|
| `--check` | Kiểm tra file seed (field lạ, enum sai, id trùng, tham chiếu user) rồi thoát |
| `--reset` | Xóa toàn bộ 5 bảng demo rồi nạp lại. Không có cờ này thì DB đã có dữ liệu sẽ được giữ nguyên |
| `--env-file FILE` | Đọc biến từ file (vd `.env.cloud`); biến đã set trong terminal vẫn thắng |
| `--no-migrate` | Bỏ qua bước migration |
| `--yes` | Bỏ qua bước xác nhận khi DB không phải local (dùng cho CI) |

### Đẩy thẳng lên Supabase bằng biến môi trường tạm

Lấy 2 chuỗi kết nối ở Supabase → Project Settings → Database (xem `docs/CLOUD_SETUP.md` bước 2):
- `DATABASE_URL`: Transaction pooler, cổng **6543**
- `DIRECT_URL`: Session pooler hoặc Direct, cổng **5432** (bắt buộc để chạy migration)

Cả hai đều phải bắt đầu bằng `postgresql+asyncpg://`.

**PowerShell** (biến chỉ sống trong cửa sổ terminal này):
```powershell
cd waterpeach-api
$env:DATABASE_URL = "postgresql+asyncpg://postgres.<ref>:<password>@aws-0-ap-southeast-1.pooler.supabase.com:6543/postgres"
$env:DIRECT_URL   = "postgresql+asyncpg://postgres.<ref>:<password>@aws-0-ap-southeast-1.pooler.supabase.com:5432/postgres"
$env:REDIS_URL    = ""            # hoặc URL Upstash để xóa cache blacklist của API cloud
uv run python scripts/seed_db.py --reset
Remove-Item Env:DATABASE_URL, Env:DIRECT_URL, Env:REDIS_URL   # dọn biến sau khi xong
```

**Bash / Git Bash** (biến chỉ áp dụng cho đúng lệnh này):
```bash
cd waterpeach-api
DATABASE_URL="postgresql+asyncpg://...:6543/postgres" \
DIRECT_URL="postgresql+asyncpg://...:5432/postgres" \
REDIS_URL="" \
uv run python scripts/seed_db.py --reset
```

Khi DB không phải local (`localhost`, `127.0.0.1`, `postgres`…), script in ra host và bắt **gõ lại đúng host** mới ghi. Ví dụ output:

```
Seed file OK (demo_seed.json): {'users': 11, 'family_links': 6, 'transactions': 36, 'scam_reports': 10, 'threat_blacklist': 15}
Database (app):        aws-0-ap-southeast-1.pooler.supabase.com:6543/postgres
Database (migrations): aws-0-ap-southeast-1.pooler.supabase.com:5432/postgres
!! Target is NOT a local database: aws-0-ap-southeast-1.pooler.supabase.com
   Type the host (aws-0-ap-southeast-1.pooler.supabase.com) to continue:
-> alembic upgrade head
-> wiping demo tables and loading seed
-> rows now in database:
   users             11
   ...
Done.
```

Lưu ý:
- Mật khẩu có ký tự đặc biệt (`@`, `#`, `/`…) phải URL-encode trong chuỗi kết nối.
- `--reset` xóa **mọi** dữ liệu trong 5 bảng, kể cả giao dịch phát sinh lúc demo.
- API trên Cloud Run cache trạng thái blacklist trong Redis 60 giây. Nếu không truyền `REDIS_URL` của cloud, sau khi seed có thể phải đợi tối đa 60 giây, hoặc gọi `POST /api/v1/demo/reset` trên API cloud.
- Lần deploy đầu thì không cần script này: container Cloud Run tự migrate và nạp seed khi DB trống.

## Sửa dữ liệu seed

1. Sửa `demo_seed.json`. Thời gian ghi bằng `days_ago` / `hours_ago` (tính lùi từ lúc nạp), không ghi ngày cố định.
2. Tên field trùng tên cột trong `app/models/`, trừ `ai_analysis` (→ `ai_analysis_json`) và `extracted_entities` (→ `extracted_entities_json`).
3. Không seed giao dịch `cooling_off`: đồng hồ đếm ngược sẽ hết hạn ngay khi nạp.
4. Chạy `uv run python scripts/seed_db.py --check`, sau đó `uv run pytest`. Test đọc số lượng từ chính file này, nhưng vẫn giả định số dư 85tr của Bác Minh và 3 giá trị "cố ý để trống" ở trên.
