# Kịch bản demo waterpeach — làm theo từng bước & chụp màn hình

Dành cho người làm slide, quay video hoặc kiểm thử, **không cần biết lập trình**. Mỗi kịch bản ghi rõ: mở tab nào, bấm gì, thấy gì, nên chụp ảnh nào. Ảnh mẫu trong thư mục `img/` để đối chiếu xem mình làm đúng chưa.

Chưa mở được app? Xem [HUONG_DAN_SU_DUNG.md](HUONG_DAN_SU_DUNG.md), mục 2 (chạy trên máy bằng Docker).

---

## 0. Chuẩn bị (5 phút)

1. **Dữ liệu sạch:** mở http://localhost:3000/demo, bấm **Reset Demo** ở thanh trên cùng. Số dư Bác Minh trở về 85.000.000 ₫.
2. **Mở 3 tab mới** (Ctrl+T, gõ `localhost:3000`), mỗi tab đăng nhập một người bằng **Đăng nhập nhanh**:

   | Tab | Đăng nhập | Ghi chú |
   |---|---|---|
   | Tab 1 | Bác Minh | Giao diện điện thoại |
   | Tab 2 | Anh Nam | Giao diện điện thoại |
   | Tab 3 | Chị Linh | Giao diện máy tính, nên để cửa sổ to |

3. **Cỡ ảnh đẹp:** để trình duyệt zoom 100% (Ctrl+0), cửa sổ toàn màn hình. Ảnh mẫu chụp ở cỡ 1440×900.
4. **Cách chụp màn hình trên Windows:**
   - Một vùng: **Win + Shift + S**, kéo chọn vùng, ảnh nằm sẵn trong clipboard (dán vào slide bằng Ctrl+V).
   - Cả trang dài: trong Chrome/Edge bấm **F12 → Ctrl+Shift+P**, gõ `full size screenshot`, Enter.

> Muốn trình bày cảnh "2 điện thoại cạnh nhau" cho đẹp, dùng trang **/demo** (Split-View) thay cho 2 tab riêng.

---

## Kịch bản 1 — Lừa đảo giả danh Công an (chặn kịp thời)

**Câu chuyện:** Bác Minh nhận cuộc gọi tự xưng công an, bị yêu cầu chuyển 25 triệu "tạm giữ để xác minh hồ sơ". waterpeach giữ tiền lại, Anh Nam bấm chặn, Chị Linh xác nhận lừa đảo và khóa tài khoản kẻ gian.

| # | Tab | Làm gì | Thấy gì | Chụp |
|---|---|---|---|---|
| 1 | Bác Minh | Bấm **Chuyển tiền** | Form "Chuyển tiền an toàn" | |
| 2 | Bác Minh | Nhập tài khoản `190388889999` → bấm **Tra cứu người nhận** | Hiện *Đây là người nhận mới · NGUYEN VAN A* | |
| 3 | Bác Minh | Ngân hàng **Techcombank**, số tiền `25000000`, nội dung `Nop tien tam giu xac minh ho so`, đánh dấu ☑ **Đang nghe điện thoại trong lúc chuyển** | Form đã điền đủ | 📸 [05](img/05-transfer-filled.jpg) |
| 4 | Bác Minh | Bấm **Kiểm tra & tiếp tục** | Khung **"Giao dịch đang tạm giữ để xác minh"**, đồng hồ *Còn 14:5x*, lời giải thích dễ hiểu; số dư còn 60.000.000 ₫ | 📸 [06](img/06-cooling-off.jpg) |
| 5 | Anh Nam | (Không cần làm gì, cảnh báo tự đến) | Chuông có số **1**, thẻ **NGUY CƠ CAO**: 25.000.000 ₫, NGUYEN VAN A, điểm rủi ro, lý do AI, 3 nút | 📸 [07](img/07-guardian-alert.jpg), [08](img/08-guardian-alert-card.jpg) |
| 6 | Anh Nam | Bấm 🔴 **Báo lừa đảo** | Thông báo *"Đã chặn giao dịch và chuyển vụ việc tới Fraud Ops"*, thẻ chuyển sang Lịch sử | |
| 7 | Bác Minh | Bấm **Tổng quan** | Giao dịch NGUYEN VAN A hiện **Đã chặn**, tiền đã trả lại (85.000.000 ₫) | 📸 [09](img/09-victim-after-block.jpg) |
| 8 | Chị Linh | **Hàng đợi vụ việc** → bấm vụ NGUYEN VAN A (điểm 100) | Vụ việc mới nằm đầu hàng đợi | 📸 [11](img/11-ops-incident.jpg) |
| 9 | Chị Linh | Cuộn xuống **Tóm tắt vụ việc bằng AI** | Điểm 100/100, độ tin cậy, tóm tắt, *Phản hồi gia đình: ĐÃ BÁO LỪA ĐẢO*, kịch bản gọi điện trấn an Bác Minh, câu hỏi xác minh | 📸 [12](img/12-ops-ai-brief.jpg) |
| 10 | Chị Linh | Bấm **Chặn & theo dõi** | Hộp **Xác nhận chặn giao dịch** | 📸 [13](img/13-ops-confirm-block.jpg) |
| 11 | Chị Linh | Bấm **Xác nhận chặn** | Vụ việc được xác nhận lừa đảo, tài khoản `190388889999` vào danh sách đen | |
| 12 | Chị Linh | Mở **Tình báo gian lận** | `190388889999` có trong bảng, trạng thái *Đã xác nhận* | 📸 [20](img/20-ops-threat-intel.jpg) |

**Phần thưởng (chặn tức thì):** quay lại tab Bác Minh, chuyển tiếp 5.000.000 ₫ vào đúng `190388889999`. Lần này giao dịch **bị chặn ngay**, không trừ tiền, vì tài khoản đã nằm trong danh sách đen.

**Cách nhanh:** ở trang **/demo**, bấm **KB1: Giả danh Công an** sẽ tạo sẵn giao dịch ở bước 4; tiếp tục từ bước 5.

---

## Kịch bản 2 — Mua xe hợp lệ (giảm cảnh báo giả)

**Câu chuyện:** Bác Minh trả 18 triệu mua xe máy cho cửa hàng mới. Vì số tiền lớn nên waterpeach tạm giữ, nhưng Anh Nam biết bố đang mua xe nên bấm **An toàn**: tiền đi ngay, ngân hàng không phải gọi xác minh.

| # | Ở đâu | Làm gì | Thấy gì | Chụp |
|---|---|---|---|---|
| 1 | /demo | Bấm **Split-View (2 máy)** rồi **KB2: Hợp lệ (Giảm FP)** | Bên trái: *Đang tạm giữ hạ nhiệt (18.000.000 ₫)*, số dư 67.000.000 ₫. Bên phải: thẻ cảnh báo mới của Anh Nam (CUA HANG XE MAY HONDA PHAT TIEN) | 📸 [15](img/15-kb2-alert.jpg) |
| 2 | /demo, bên phải | Cuộn thẻ cảnh báo, bấm 🟢 **An toàn** | Thông báo *"Đã xác nhận an toàn, giao dịch được mở khóa"*; giao dịch xe máy bên trái chuyển **Đã mở khóa** | 📸 [16](img/16-kb2-approved.jpg) |
| 3 | Chị Linh | **Tổng quan** | Vụ việc này được tự đóng (cảnh báo giả), không cần nhân viên gọi điện | |

---

## Kịch bản 3 — Quét tin nhắn lừa đảo shipper/thuế

**Câu chuyện:** Bác Minh nhận SMS giả shipper đòi "phí lưu kho" và dọa phạt theo quy định của Cục Thuế. Bác dán tin nhắn vào app; AI chỉ ra dấu hiệu lừa đảo, các số điện thoại/link/tài khoản trong tin được đưa vào danh sách theo dõi và cả nhà nhận được cảnh báo.

**Cách nhanh:** ở /demo bấm **KB3: Quét tin nhắn**, rồi mở **Bảng tin** của Anh Nam để thấy mục mới *"Vừa cập nhật"* 📸 [18](img/18-guardian-feed.jpg).

**Cách tự làm (đẹp hơn để chụp):**

| # | Tab | Làm gì | Thấy gì | Chụp |
|---|---|---|---|---|
| 1 | Bác Minh hoặc Anh Nam | **Kiểm tra lừa đảo** (Bác Minh) hoặc **Bảng tin** (Anh Nam) | Khung *Quét ảnh, tin nhắn hoặc ghi âm lừa đảo* | |
| 2 | | Dán một tin nhắn mẫu bên dưới vào ô văn bản, bấm **Phân tích cùng AI** | Điểm rủi ro (ví dụ *80/100 · Cần cảnh giác*), thủ đoạn (*Thúc giục xử lý gấp*…), số điện thoại và link bị trích ra, **Lời khuyên cho gia đình** | 📸 [19](img/19-scam-check-result.jpg) |
| 3 | Chị Linh | **Tình báo gian lận** | Số điện thoại/link vừa quét xuất hiện trong danh sách, trạng thái *Đang xác minh* | |

**Tin nhắn mẫu để copy:**

- Shipper / thuế (đúng kịch bản 3):
  ```
  [GHN] Don hang cua ban bi giu tai kho do sai dia chi. Vui long truy cap http://thue-xacminh-vn.xyz de cap nhat va thanh toan phi luu kho 25.000d trong vong 2 gio, neu khong don hang se bi huy va phat theo quy dinh cua Cuc Thue. Lien he 0987654321 hoac chuyen khoan STK 190388889999 Techcombank.
  ```
- Giả ngân hàng:
  ```
  [VCB] Tai khoan cua quy khach se bi khoa trong 24h. Vui long xac thuc ngay tai http://vcb-baomat-xacthuc.com hoac goi 0583999111 de duoc ho tro.
  ```
- Tin bình thường (để so sánh, AI sẽ không báo lừa đảo):
  ```
  Chuc mung sinh nhat bo, toi nay ca nha an com nhe!
  ```

---

## Kịch bản phụ (nếu còn thời gian)

| Kịch bản | Cách làm | Thấy gì |
|---|---|---|
| **Hỏi thêm (nút Vàng)** | /demo → **KB1**, rồi ở tab Anh Nam bấm 🟡 **Hỏi thêm** | Giao dịch được giữ thêm 30 phút, kèm gợi ý câu hỏi để gọi điện xác minh |
| **Dashboard Fraud Ops** | Tab Chị Linh → **Tổng quan** | Số liệu tổng, phân bố rủi ro, tóm tắt AI 📸 [10](img/10-ops-overview.jpg) |
| **Vòng tròn tin cậy** | Tab Bác Minh → **Người thân** | Anh Nam *Đã liên kết · Chỉ xem cảnh báo* 📸 [21](img/21-victim-family.jpg) |
| **Hỏi Trợ lý AI** | Tab Chị Linh → mở một vụ việc → **Hỏi Trợ lý AI** → gõ *"Nên hỏi khách hàng câu gì?"* | AI trả lời theo ngữ cảnh vụ việc |
| **B2B cho ngân hàng đối tác** | /demo → **B2B SDK Playground** | Mô phỏng ngân hàng gửi giao dịch để waterpeach chấm điểm rủi ro |

---

## Sau khi xong

Vào /demo bấm **Reset Demo** để người sau có dữ liệu sạch.

## Danh sách ảnh nên có cho slide/video

| Ý cần thể hiện | Ảnh mẫu |
|---|---|
| Đăng nhập đơn giản, có tài khoản thử | [01](img/01-login.jpg), [02](img/02-quick-login.jpg) |
| App ngân hàng quen thuộc của Bác Minh | [03](img/03-victim-home.jpg) |
| Cầu dao xã hội: tạm giữ + đếm ngược + lời lẽ dễ hiểu | [06](img/06-cooling-off.jpg) |
| Người thân nhận cảnh báo và quyết định 1 chạm | [08](img/08-guardian-alert-card.jpg) |
| Riêng tư: người thân chỉ thấy cảnh báo, không thấy số dư | [21](img/21-victim-family.jpg) |
| Fraud Ops: hàng đợi ưu tiên + tóm tắt AI + kịch bản gọi điện | [11](img/11-ops-incident.jpg), [12](img/12-ops-ai-brief.jpg) |
| Giảm cảnh báo giả (người thân bấm An toàn) | [15](img/15-kb2-alert.jpg), [16](img/16-kb2-approved.jpg) |
| AI phân tích tin nhắn lừa đảo | [19](img/19-scam-check-result.jpg) |
| Mạng lưới chặn kẻ gian (Threat Blacklist) | [20](img/20-ops-threat-intel.jpg) |
| Split-View 2 điện thoại | [14](img/14-demo-splitview.jpg) |
