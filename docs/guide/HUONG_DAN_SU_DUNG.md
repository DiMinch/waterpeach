# Hướng dẫn sử dụng waterpeach

Tài liệu này dành cho người **không cần biết lập trình**: cách mở app trên máy của mình, đăng nhập và dùng từng màn hình của 3 vai trò. Muốn đi theo từng kịch bản để chụp màn hình, xem [KICH_BAN_DEMO.md](KICH_BAN_DEMO.md).

Ảnh minh họa trong tài liệu được chụp từ app chạy trên máy (localhost) ngày 02/12/2026.

---

## 1. waterpeach là gì, có những ai

waterpeach là "cầu dao xã hội" gắn vào app ngân hàng: khi người lớn tuổi chuẩn bị chuyển tiền có dấu hiệu bị lừa, giao dịch được **tạm giữ** và **người thân** được báo để xác nhận; nhân viên **chống gian lận** của ngân hàng thấy toàn bộ vụ việc kèm phân tích của AI.

| Vai trò | Nhân vật mẫu | Dùng để |
|---|---|---|
| Người được bảo vệ | **Bác Minh** | Xem số dư, chuyển tiền, kiểm tra tin nhắn lừa đảo, quản lý người thân |
| Người giám hộ | **Anh Nam** (con trai Bác Minh) | Nhận cảnh báo, bấm Báo lừa đảo / Hỏi thêm / An toàn |
| Nhân viên chống gian lận | **Chị Linh** | Xem hàng đợi vụ việc, đọc tóm tắt AI, chặn giao dịch, quản lý danh sách đen |

Mọi tài khoản dùng chung mật khẩu **`waterpeach-demo`**. Tất cả tên, số điện thoại, số tài khoản đều là **dữ liệu giả lập**.

---

## 2. Mở app

### Cách 1: Dùng bản online (không cần cài gì)

Mở https://waterpeach-web.vercel.app bằng Chrome hoặc Edge. Bỏ qua phần 2 còn lại, đi thẳng tới [phần 3](#3-đăng-nhập).

### Cách 2: Chạy trên máy của mình (localhost)

Dùng cách này khi cần chụp màn hình mà không ảnh hưởng dữ liệu thật, hoặc khi bản online chậm.

**Cần cài một lần:**
1. **Docker Desktop**: tải tại https://www.docker.com/products/docker-desktop/, cài xong mở lên và chờ đến khi biểu tượng cá voi báo *Docker Desktop is running*.
2. **Mã nguồn waterpeach**: trên trang GitHub của repo bấm **Code → Download ZIP**, giải nén (ví dụ vào `D:\waterpeach`). Ai đã quen Git thì dùng `git clone`.

**Chạy app** (mở **PowerShell**: bấm phím Windows, gõ `PowerShell`, Enter). Gõ lần lượt từng dòng, đổi `D:\waterpeach` thành thư mục bạn đã giải nén:

```powershell
cd D:\waterpeach
Copy-Item .env.example .env
docker compose up --build -d
```

Lần đầu mất khoảng 5–10 phút để tải và dựng app. Xong thì nạp dữ liệu mẫu:

```powershell
docker compose exec waterpeach-api uv run --no-dev python scripts/seed_db.py --reset
```

Thấy dòng `Done.` cùng bảng `users 11 · transactions 36…` là xong. Mở trình duyệt vào **http://localhost:3000**.

> ⚠️ Chỉ dùng file `.env` vừa copy từ `.env.example`. Nếu file `.env` của bạn có `DATABASE_URL` trỏ tới **supabase**, app trên máy sẽ ghi thẳng vào **dữ liệu thật** trên cloud.

**Tắt app** khi không dùng nữa:
```powershell
docker compose down
```
Lần sau chỉ cần `docker compose up -d` (không cần `--build`, không cần nạp lại dữ liệu).

**Gặp sự cố:**

| Hiện tượng | Cách xử lý |
|---|---|
| `docker: command not found` / lỗi `dockerDesktopLinuxEngine` | Docker Desktop chưa mở. Mở Docker Desktop, chờ chạy xong rồi gõ lại lệnh |
| Báo cổng `3000`, `8000`, `5432` hoặc `6379` đã bị dùng | Có app khác đang chiếm cổng. Tắt app đó (hoặc tắt máy ảo/Postgres/Redis khác) rồi chạy lại |
| Mở localhost:3000 không lên | Web còn đang khởi động, chờ 30 giây rồi tải lại trang |
| Đăng nhập báo sai mật khẩu hoặc không có dữ liệu | Chạy lại lệnh nạp dữ liệu mẫu ở trên |
| Dữ liệu đã bị "bấm loạn" sau nhiều lần thử | Vào trang Demo bấm **Reset Demo** (xem [mục 7](#7-trang-demo-split-view--b2b)), hoặc chạy lại lệnh nạp dữ liệu |

---

## 3. Đăng nhập

![Trang đăng nhập](img/01-login.jpg)

- Cách nhanh nhất: bấm **Đăng nhập nhanh (Chọn tài khoản thử nghiệm)**, chọn vai trò, rồi bấm **Đăng nhập**. Số điện thoại và mật khẩu được điền sẵn.

  ![Chọn tài khoản thử nghiệm](img/02-quick-login.jpg)

- Hoặc tự nhập số điện thoại và mật khẩu `waterpeach-demo`:

  | Nhân vật | Số điện thoại |
  |---|---|
  | Bác Minh | `0901 234 567` |
  | Anh Nam | `0987 001 122` |
  | Chị Linh | `0909 888 777` |

- **Chưa có tài khoản? Đăng ký ngay**: tự tạo tài khoản người được bảo vệ hoặc người giám hộ.
- **Split-View Demo & B2B SDK Playground**: trang dành cho trình diễn, xem [mục 7](#7-trang-demo-split-view--b2b).

**Mẹo xem nhiều vai trò cùng lúc:** mỗi tab trình duyệt giữ một phiên đăng nhập riêng. Mở **tab mới** (Ctrl+T, gõ lại `localhost:3000`) cho từng nhân vật: tab 1 Bác Minh, tab 2 Anh Nam, tab 3 Chị Linh. Không dùng "Nhân bản tab" (Duplicate) vì tab nhân bản mang theo phiên đăng nhập cũ.

---

## 4. Bác Minh — Người được bảo vệ

Giao diện dạng điện thoại, thanh điều hướng dưới cùng có 4 mục: **Tổng quan · Chuyển tiền · Người thân · Hồ sơ**.

### 4.1. Tổng quan
![Trang chủ của Bác Minh](img/03-victim-home.jpg)

- Thẻ xanh: **số dư khả dụng** (ban đầu 85.000.000 ₫).
- 4 nút nhanh: **Chuyển tiền**, **Thanh toán** (chỉ để trang trí), **Kiểm tra lừa đảo**, **Người thân**.
- **Giao dịch gần đây**: trạng thái *Hoàn tất*, *Đang tạm giữ*, *Đã chặn* hoặc *Đã mở khóa*.

### 4.2. Chuyển tiền
![Form chuyển tiền](img/04-transfer-form.jpg)

1. **Tài khoản người nhận**: nhập số tài khoản rồi bấm **Tra cứu người nhận**. App báo tên người nhận, có phải người nhận mới không, và cảnh báo nếu tài khoản nằm trong danh sách lừa đảo.
2. Chọn **Ngân hàng nhận**, nhập **Số tiền** (tối thiểu 10.000 ₫) và **Nội dung chuyển khoản**.
3. Đánh dấu **Đang nghe điện thoại trong lúc chuyển** nếu đang trong cuộc gọi. Đây là dấu hiệu thường gặp khi bị lừa.
4. Bấm **Kiểm tra & tiếp tục**.

Kết quả có 3 khả năng:
- **Hoàn tất**: giao dịch bình thường, tiền chuyển ngay.
- **Tạm giữ**: AI thấy rủi ro cao, tiền được giữ lại 15 phút, có đồng hồ đếm ngược và lời giải thích dễ hiểu; người thân nhận cảnh báo ngay.

  ![Giao dịch bị tạm giữ](img/06-cooling-off.jpg)

- **Chặn ngay**: tài khoản nhận đã bị xác nhận là lừa đảo, không trừ tiền.

### 4.3. Kiểm tra lừa đảo
Dán nội dung tin nhắn/đường link đáng ngờ, hoặc tải ảnh chụp màn hình/file ghi âm, rồi bấm **Phân tích cùng AI**. Kết quả gồm điểm rủi ro, thủ đoạn thao túng tâm lý, số điện thoại/link/tài khoản bị trích ra và lời khuyên cho gia đình.

![Kết quả kiểm tra lừa đảo](img/19-scam-check-result.jpg)

### 4.4. Người thân (Vòng tròn tin cậy)
![Vòng tròn tin cậy](img/21-victim-family.jpg)

- Danh sách người giám hộ (tối đa 3), ghi rõ *Chỉ xem cảnh báo*: người thân **không thấy số dư** và **không thấy giao dịch thường ngày**.
- Thêm người thân bằng số điện thoại; app cho biết số đó thuộc về ai trước khi gửi lời mời.
- **Yêu cầu gỡ** để bỏ một người giám hộ.

### 4.5. Hồ sơ
Thông tin tài khoản, mục **Bảo mật** (bật/tắt bảo vệ, chọn *hạn mức cần người thân xác minh*) và **Đăng xuất**.

---

## 5. Anh Nam — Người giám hộ

Thanh điều hướng: **Cảnh báo · Bảng tin · Gia đình · Hồ sơ**.

### 5.1. Cảnh báo
![Màn hình cảnh báo của Anh Nam](img/07-guardian-alert.jpg)

- Ô tổng quan: số cảnh báo **Chờ xử lý**, **Đã xử lý**, số **Người thân**.
- Mỗi thẻ cảnh báo: người thân nào, đồng hồ đếm ngược, số tiền, tài khoản nhận, mức rủi ro và lý do do AI giải thích.

![Thẻ cảnh báo với 3 nút](img/08-guardian-alert-card.jpg)

| Nút | Ý nghĩa | Điều xảy ra |
|---|---|---|
| 🔴 **Báo lừa đảo** | Chặn giao dịch | Tiền trả lại cho người thân, vụ việc chuyển lên Chị Linh với mức ưu tiên cao nhất |
| 🟡 **Hỏi thêm** | Giữ lại 30 phút | Kéo dài thời gian giữ tiền, gợi ý câu hỏi để gọi điện xác minh |
| 🟢 **An toàn** | Mở khóa chuyển tiền | Tiền được chuyển đi ngay, phía ngân hàng tự đóng cảnh báo giả |

Bấm xong thẻ chuyển sang tab **Lịch sử cảnh báo**.

### 5.2. Bảng tin
- Khung **Quét ảnh, tin nhắn hoặc ghi âm lừa đảo** (giống mục 4.3).
- **Bảng tin an toàn gia đình**: các tin nhắn lừa đảo mà cả nhà đã kiểm tra và chia sẻ.

![Bảng tin của Anh Nam](img/18-guardian-feed.jpg)

### 5.3. Gia đình
Danh sách người thân đang bảo vệ và **Thêm người thân cần bảo vệ** (liên kết bằng số điện thoại, hoặc tạo tài khoản mới cho bố mẹ/ông bà).

### 5.4. Hồ sơ
Thông tin tài khoản và **Đăng xuất**.

---

## 6. Chị Linh — Nhân viên chống gian lận

Giao diện máy tính, menu bên trái: **Tổng quan · Hàng đợi vụ việc · Tình báo gian lận · Báo cáo lừa đảo · Trợ lý AI · Báo cáo xử lý · Hồ sơ**.

### 6.1. Tổng quan
![Tổng quan Fraud Ops](img/10-ops-overview.jpg)

Các con số chính (tổng vụ việc, rủi ro nghiêm trọng, đã xác nhận gian lận, giao dịch đã chặn), biểu đồ phân bố rủi ro, tóm tắt của AI, các vụ việc và đối tượng bị cảnh báo gần đây.

### 6.2. Hàng đợi vụ việc
![Hàng đợi vụ việc](img/11-ops-incident.jpg)

- Lọc theo **Tất cả / Đang mở / Đã xử lý**, theo mức rủi ro, hoặc tìm theo mã vụ việc, số tài khoản, tên.
- Bấm một vụ việc để mở **Tóm tắt vụ việc bằng AI** ngay bên dưới:

![Tóm tắt vụ việc bằng AI](img/12-ops-ai-brief.jpg)

  - Tab **Tổng hợp AI**: điểm rủi ro, độ tin cậy, tóm tắt, phản hồi của gia đình, **kịch bản gọi điện trấn an** khách hàng (bấm **Sao chép kịch bản**), tin nhắn hướng dẫn và câu hỏi xác minh.
  - Tab **Diễn biến**: dòng thời gian của vụ việc.
  - Tab **Tình báo gian lận**: tài khoản nhận có xuất hiện trong báo cáo của gia đình khác không.
  - **Hỏi Trợ lý AI**: hỏi thêm về vụ việc bằng tiếng Việt.
- 3 nút hành động ở cuối:

| Nút | Điều xảy ra |
|---|---|
| **Chặn & theo dõi** | Hỏi xác nhận, sau đó chặn giao dịch và đưa tài khoản nhận vào danh sách đen |
| **Mở khóa** | Cho giao dịch đi tiếp (khi xác minh là hợp lệ) |
| **Xuất báo cáo** | Tải báo cáo của vụ việc này (file `.json`) |

![Hộp xác nhận chặn](img/13-ops-confirm-block.jpg)

### 6.3. Tình báo gian lận
![Tình báo gian lận](img/20-ops-threat-intel.jpg)

- **Thêm vào Threat Blacklist**: thêm tay số tài khoản, số điện thoại hoặc đường link nghi vấn.
- **Tra cứu Pháp nhân**: tra tên công ty theo mã số thuế (VietQR) và kiểm tra đường link lừa đảo.
- Bảng danh sách đen: đối tượng, loại, số lần bị báo cáo, kiểu lừa đảo, trạng thái (*Đang xác minh* / *Đã xác nhận*).

### 6.4. Các mục còn lại
- **Báo cáo lừa đảo**: kho tin nhắn/ảnh lừa đảo mà các gia đình đã gửi.
- **Trợ lý AI**: hỏi đáp với AI về vụ việc đang chọn.
- **Báo cáo xử lý**: tổng hợp kết quả xử lý, nút **Xuất báo cáo Excel (.xls)**.

---

## 7. Trang Demo (Split-View & B2B)

Mở từ link **Split-View Demo & B2B SDK Playground** ở trang đăng nhập, hoặc vào thẳng `/demo` (ví dụ http://localhost:3000/demo).

![Trang Split-View](img/14-demo-splitview.jpg)

- **Split-View (2 máy)**: điện thoại của Bác Minh (trái) và Anh Nam (phải) đặt cạnh nhau để thấy cảnh báo đi tức thì.
- **KB1 / KB2 / KB3**: bấm 1 lần để chạy sẵn kịch bản mẫu (chi tiết ở [KICH_BAN_DEMO.md](KICH_BAN_DEMO.md)).
- **Reset Demo**: đưa toàn bộ dữ liệu về như ban đầu.
- **B2B SDK Playground**: mô phỏng cách ngân hàng đối tác gọi API chấm điểm rủi ro.

---

## 8. Lưu ý

- **AI**: khi chạy trên máy mà chưa có `GEMINI_API_KEY`, app dùng bộ luật dự phòng thay cho Gemini. Mọi màn hình vẫn chạy, chỉ khác câu chữ phân tích.
- **Dữ liệu dùng chung**: trên bản online, mọi người thử cùng lúc sẽ thấy dữ liệu của nhau. Muốn chụp ảnh "sạch" thì dùng bản chạy trên máy.
- **Giao dịch tạm giữ** tự hết hạn đếm ngược sau 15 phút nhưng vẫn giữ tiền cho tới khi người thân hoặc Chị Linh quyết định.
