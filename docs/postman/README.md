# Postman: kịch bản demo waterpeach

| File | Nội dung |
|---|---|
| `waterpeach-scenarios.postman_collection.json` | 36 request, 94 assert: Reset, 3 kịch bản demo, B2B Risk API, Auth & tra cứu SĐT, Cleanup |
| `waterpeach-local.postman_environment.json` | `base_url = http://localhost:8000`, `b2b_key` = key dev mặc định trong `.env.example` |
| `waterpeach-cloud.postman_environment.json` | Mẫu cho Cloud Run: điền `base_url` và `b2b_key` thật **trong Postman**, không commit key vào file |

## Dùng trong Postman

1. Import cả 3 file (File → Import).
2. Chọn environment `waterpeach - local` (hoặc `cloud`).
3. Bấm **Run collection** để chạy hết, hoặc mở từng thư mục và bấm Send lần lượt từ trên xuống.

Chạy đúng thứ tự: bước sau dùng `tx1_id`, `tx2_id`, `report_id` do bước trước lưu vào biến collection, và các assert số dư (85tr → 60tr → 85tr → 67tr) giả định đã Reset ở đầu. Muốn chạy riêng một kịch bản thì chạy `00. Health & Reset` trước.

| Thư mục | Luồng |
|---|---|
| 00. Health & Reset | Health, readiness (DB + Redis), reset dữ liệu demo |
| 01. Kịch bản 1 | Chuyển 25tr đang nghe điện thoại → tạm giữ → Anh Nam bấm Đỏ → Chị Linh xác nhận lừa đảo + Blacklist → chuyển lại bị chặn ngay |
| 02. Kịch bản 2 | Mua xe 18tr → tạm giữ → Anh Nam bấm Xanh → giải ngân, Fraud Ops tự đóng case |
| 03. Kịch bản 3 | Quét tin nhắn shipper/thuế → đẩy thực thể vào Blacklist → bảng tin gia đình |
| 04. B2B | `X-API-Key` thiếu → 401; có key → đánh giá rủi ro |
| 05. Auth & tra cứu | Đăng nhập (lưu `access_token`), `/auth/me`, sai vai trò / sai mật khẩu, đăng ký, tìm SĐT, người thân của Anh Nam |
| 99. Cleanup | Reset lại dữ liệu demo |

## Chạy bằng dòng lệnh (Newman)

```bash
npx newman run docs/postman/waterpeach-scenarios.postman_collection.json \
  -e docs/postman/waterpeach-local.postman_environment.json
```

Với cloud: `--env-var base_url=https://<cloud-run-url> --env-var b2b_key=<key>` thay cho file environment.

Realtime (WebSocket/SSE) không chạy tự động được trong collection; phần đó do `waterpeach-api/scripts/e2e_scenarios.py` kiểm tra.
