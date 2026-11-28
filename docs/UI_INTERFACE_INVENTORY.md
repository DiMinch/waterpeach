# Danh mục thông tin giao diện Waterpeach

**Mục đích:** Tài liệu này thống kê các màn hình, thông tin, thao tác và nguồn dữ liệu đang có trong frontend Waterpeach để đội ngũ tiện demo, rà soát và phát triển tiếp.

**Phạm vi:** Các route đăng nhập và ba khu vực Victim, Guardian, Fraud Ops. Ghi nhận theo source frontend hiện tại; trường nào chưa có dữ liệu thật được đánh dấu rõ.

## 1. Tổng quan cấu trúc

| Khu vực | Route | Component chính | Mục đích |
|---|---|---|---|
| Chọn vai trò / đăng nhập | `/login`, `/login/victim`, `/login/guardian`, `/login/fraud-ops` | `LoginScreen` | Chọn vai trò và vào workspace demo |
| Người được bảo vệ | `/victim` | `VictimPanel` trong `workspace.tsx` | Xem số dư demo, chuyển khoản, quản lý bảo vệ và người thân |
| Người thân | `/guardian` | `GuardianPanel` trong `workspace.tsx` | Xem cảnh báo giao dịch và bảng tin an toàn gia đình |
| Fraud Ops | `/fraud-ops` | `FraudOpsWorkspace` | Theo dõi incident, tra cứu entity và hỗ trợ xử lý gian lận |

Các route login được đặt trong route group `(auth)`; ba workspace được đặt trong `(workspace)`. Route group không xuất hiện trong URL. Fraud Ops có component và stylesheet riêng; Victim và Guardian dùng workspace chung.

## 2. Đăng nhập và chọn vai trò

| Thành phần | Thông tin / hành vi |
|---|---|
| Chọn role | Người được bảo vệ, Người giám hộ, Nhân viên giám sát |
| Trường đăng nhập | Tài khoản (điện thoại/email), mật khẩu |
| Tiện ích | Hiện/ẩn mật khẩu, ghi nhớ đăng nhập, link quên mật khẩu |
| Xác thực demo | Kiểm tra các trường không rỗng, lưu role vào `sessionStorage`, chuyển tới route workspace tương ứng |
| Giới hạn hiện tại | Chưa có xác thực tài khoản thật; quên mật khẩu chỉ báo tài khoản demo chưa hỗ trợ |

## 3. Victim App

### Navigation

Tổng quan, Chuyển tiền, Người thân và Hồ sơ. Cài đặt bảo mật được truy cập từ mục Hồ sơ.

### Màn hình và thông tin

| Màn hình / khu vực | Nội dung |
|---|---|
| Tổng quan | Số dư khả dụng, tài khoản ngân hàng, trạng thái bảo vệ, thao tác nhanh, giao dịch gần đây |
| Chuyển tiền | Tài khoản nhận, số tiền, nội dung chuyển khoản; gửi yêu cầu chuyển tiền qua API khi kết nối |
| Kiểm tra lừa đảo | Nhập nội dung hoặc tải ảnh, xem điểm rủi ro, verdict, phân loại, thủ đoạn, thực thể trích xuất và lời khuyên |
| Vòng tròn tin cậy | Danh sách người thân, thêm thành viên, thông tin quyền riêng tư |
| Bảo mật trong Hồ sơ | Bật/tắt bảo vệ, chọn hạn mức cần xác minh, hiển thị thông tin bảo vệ gia đình |
| Hồ sơ | Hồ sơ của tôi, Bảo mật, Thay đổi mật khẩu, Chính sách, Đăng xuất |

### Hành động chính

- Tạo giao dịch chuyển tiền.
- Kiểm tra nội dung/ảnh có dấu hiệu lừa đảo và gửi cảnh báo cho gia đình.
- Thêm người thân vào vòng tròn tin cậy.
- Thay đổi mức bảo vệ và hạn mức trong giao diện.

### Dữ liệu

Hồ sơ và giao dịch gần đây có thể tải từ API. Khi API không khả dụng, workspace dùng dữ liệu demo lưu trong `localStorage`. Một số thao tác cài đặt hiện chỉ cập nhật state giao diện; đổi mật khẩu chưa được hỗ trợ với tài khoản demo.

## 4. Guardian Hub

### Navigation

Cảnh báo, Bảng tin, Gia đình và Hồ sơ.

### Màn hình và thông tin

| Khu vực | Nội dung |
|---|---|
| Tóm tắt | Số cảnh báo đang chờ, số vụ đã xử lý và thông tin người thân được bảo vệ |
| Cảnh báo | Người được bảo vệ, người nhận, số tiền, điểm/mức rủi ro, lý do cảnh báo, trạng thái và thời gian xử lý |
| Bảng tin an toàn | Tóm tắt báo cáo lừa đảo được chia sẻ trong gia đình |
| Quyền riêng tư | Cam kết chỉ nhận cảnh báo cần xác minh; không xem số dư hay giao dịch thường ngày |
| Hồ sơ | Hồ sơ của tôi, Bảo mật, Thay đổi mật khẩu, Chính sách, Đăng xuất |

### Hành động cảnh báo

| Quyết định | Ý nghĩa nghiệp vụ |
|---|---|
| Báo lừa đảo | Yêu cầu chặn giao dịch và chuyển vụ việc tới Fraud Ops |
| Xác nhận an toàn | Xác nhận giao dịch hợp lệ |
| Cần xác minh thêm | Gia hạn thời gian xác minh |

Thông tin guardian được thiết kế theo nguyên tắc privacy-first; giao diện không trình bày số dư của người được bảo vệ.

## 5. Fraud Ops Dashboard

### Bố cục

- Sidebar desktop: Overview, Incident Queue, Threat Intelligence, Scam Reports, AI Copilot, Incident Reports; trạng thái hệ thống và hồ sơ operator.
- Header quản trị: breadcrumb, tìm kiếm, trạng thái AI, thông báo và avatar.
- Tablet/mobile: sidebar thu gọn thành drawer; bảng có thể cuộn ngang khi cần.

### Các khu vực

| Trang | Thông tin và tương tác |
|---|---|
| Overview | KPI tổng incident, critical threats, pending review, confirmed fraud, blocked transactions; phân bố mức rủi ro; recent incidents; threat activity; AI operations summary |
| Incident Queue | KPI queue, lọc trạng thái, lọc risk level, tìm kiếm, danh sách incident và chi tiết case cạnh bên |
| Incident Detail | Tóm tắt vụ việc, điểm/mức rủi ro, thông tin giao dịch, quyết định guardian, AI brief, timeline, threat intelligence và copilot script |
| Threat Intelligence | Danh sách entity bị gắn cờ, loại entity suy ra từ giá trị và trạng thái hiện có |
| Scam Reports | Danh sách incident hiện có với người báo cáo hiển thị theo dữ liệu demo, loại/tóm tắt, điểm rủi ro và trạng thái |
| AI Copilot | Context incident đang chọn, gợi ý bước rà soát và ô nhập câu hỏi demo |
| Incident Reports | Tổng incident, confirmed fraud, false positives, blocked transactions và phân bố risk score |
| Hồ sơ | Hồ sơ của tôi, Bảo mật, Thay đổi mật khẩu, Chính sách, Đăng xuất |

### Mức risk score trên giao diện

| Mức | Ngưỡng đang dùng trong UI |
|---|---:|
| Critical | 85 trở lên |
| High | 60–84 |
| Medium | 35–59 |
| Low | Dưới 35 |

### Thao tác an toàn

Thao tác “Chặn & theo dõi” hiển thị hộp thoại xác nhận trước khi cập nhật trạng thái demo. Copilot chỉ đưa gợi ý; các hành động vận hành vẫn cần người dùng xác nhận.

### Giới hạn dữ liệu hiện tại

- KPI được tính từ incident trong workspace; không có chuỗi thời gian để tính xu hướng.
- Entity trong danh sách blacklist demo chưa có report count, first/last seen và lịch sử xác minh đầy đủ; giao diện dùng dấu gạch hoặc ghi chưa có dữ liệu.
- Scam Reports hiện hiển thị incident có sẵn, chưa phải kho báo cáo scam riêng.
- Copilot hiện phản hồi demo theo mẫu, chưa gọi AI backend.
- Hành động chặn ở luồng đang có cập nhật state demo; chưa đại diện cho quyết định xử lý giao dịch production.

## 6. Trạng thái dữ liệu và giao diện chung

| Trạng thái | Hành vi hiện tại |
|---|---|
| API khả dụng | Có thể tải hồ sơ, cảnh báo, bảng tin, incident queue và gửi một số request theo API |
| API ngoại tuyến | Hiển thị trạng thái demo và dùng dữ liệu seed/localStorage ở các phần workspace hỗ trợ fallback |
| Danh sách trống | Một số màn hình có thông báo rỗng; kiểm tra dữ liệu theo từng khu vực trước demo |
| Xử lý form | Có state bận ở một số luồng như chuyển tiền và scam check |
| Thành công/lỗi | Toast hoặc thông báo theo từng tương tác; chưa có một component trạng thái dùng chung toàn bộ app |

## 7. Design system và responsive

- Tokens màu, spacing, radius, shadow được khai báo trong `globals.css`.
- Font hiện có trong dự án là Quicksand; Fraud Ops khai báo ưu tiên `Be Vietnam Pro` và fallback về system font. Be Vietnam Pro chưa được đóng gói trong repo.
- Victim/Guardian sử dụng breakpoint mobile của stylesheet chung.
- Fraud Ops có stylesheet riêng `fraud-ops.css`: sidebar desktop, drawer mobile, KPI grid linh hoạt, bảng cuộn ngang trên màn hình hẹp.
- Kiểm tra trực quan ở trình duyệt theo các kích thước laptop/tablet/mobile vẫn nên thực hiện trước khi demo chính thức.

## 8. File nguồn tham chiếu

- `waterpeach-web/src/app/login-screen.tsx`
- `waterpeach-web/src/app/workspace.tsx`
- `waterpeach-web/src/app/(workspace)/fraud-ops/fraud-ops-workspace.tsx`
- `waterpeach-web/src/app/(workspace)/fraud-ops/fraud-ops.css`
- `waterpeach-web/src/types/api.ts`
- `docs/API_CONTRACT.md`
