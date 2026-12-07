---
name: quy-trinh-va-kiem-thu-ui-ux
description: >-
  Hướng dẫn chuyên sâu dành cho vai trò chuyên gia UI/UX (20+ năm kinh nghiệm) để
  thiết kế quy trình làm việc, danh sách công việc và bộ tiêu chí kiểm thử chất
  lượng (QA/UAT) cho phần mềm doanh nghiệp và hệ thống quản lý nhà phân phối
  (DMS). Kích hoạt khi cần lập danh sách công việc UI/UX, checklist kiểm thử
  UI/UX, tiêu chí UAT, kiểm thử khả năng sử dụng hoặc tài liệu thiết kế cho
  ứng dụng bán hàng di động, cổng quản trị NPP, hệ thống OMS/ERP hoặc sản phẩm số.
---

# Kỹ năng thiết kế UI/UX và kiểm thử chất lượng cho hệ thống DMS

Tài liệu này quy định quy trình thiết kế UI/UX đầu cuối kết hợp bộ tiêu chí kiểm thử chất lượng (QA) có thể kiểm chứng dưới góc nhìn chuyên gia UI/UX trên 20 năm kinh nghiệm. Nội dung cân bằng giữa hai môi trường đặc thù của hệ thống quản lý nhà phân phối (DMS): **Ứng dụng di động cho nhân viên bán hàng ngoài thị trường** (di chuyển liên tục, nắng gắt, mạng chập chờn) và **Cổng quản trị web cho văn phòng/kế toán/giám sát** (xử lý dữ liệu lớn, bảng biểu phức tạp, khuyến mãi và chiết khấu chồng chéo), trừ khi người dùng chỉ định lĩnh vực khác.

## Khi nào sử dụng

- Khi người dùng yêu cầu lập danh sách công việc UI/UX, checklist thiết kế hoặc tiêu chí kiểm thử QA/UAT.
- Khi thiết kế, rà soát hoặc chuẩn bị kiểm thử go-live cho hệ thống quản lý nhà phân phối (DMS), quản lý đơn hàng (OMS) hoặc nền tảng bán hàng B2B.
- Khi cần xuất tài liệu quy trình và checklist kiểm thử dưới dạng tệp Markdown (`.md`) hoặc tài liệu có cấu trúc.

## Cấu trúc quy trình và danh sách kiểm thử

Tổ chức nội dung theo các giai đoạn nối tiếp của vòng đời sản phẩm. Mỗi giai đoạn phải bao gồm cả **Đầu việc thiết kế (Tasks)** và **Tiêu chí kiểm thử QA có thể kiểm chứng (Checklist dùng `[ ]`)**.

### Giai đoạn 1: Khám phá, nghiên cứu nghiệp vụ và kiến trúc thông tin (IA)

- **Đầu việc thiết kế:** Xác định chân dung người dùng (Nhân viên bán hàng/PG thị trường, Giám sát bán hàng/ASM, Kế toán NPP, Quản trị hệ thống), vẽ luồng người dùng đầu cuối (viếng thăm điểm bán theo tuyến MCP, lên đơn hàng, tính khuyến mãi/chiết khấu, chốt tồn kho cuối kỳ) và thiết kế sơ đồ phân quyền điều hướng.
- **Tiêu chí kiểm thử QA:**
  - [ ] Kiểm tra phân tách rõ quyền hạn và thanh điều hướng giữa người dùng di động ngoài thị trường và người dùng web tại văn phòng.
  - [ ] Xác nhận các thao tác tần suất cao ngoài thị trường (Check-in, Lên đơn, Chụp ảnh POSM) thực hiện được trong tối đa 3 thao tác chạm từ màn hình chính.

### Giai đoạn 2: Wireframe và thiết kế tương tác đặc thù DMS

- **Đầu việc thiết kế:** Xây dựng wireframe độ chi tiết thấp đến trung bình cho các cơ chế cốt lõi của DMS: trạng thái hoạt động ngoại tuyến (Offline-first), xem tuyến khách hàng (MCP) dạng bản đồ và danh sách, quy đổi đơn vị tính (Thùng/Lốc/Chai), bóc tách khuyến mãi/chiết khấu chồng chéo và bảng dữ liệu mật độ cao.
- **Tiêu chí kiểm thử QA:**
  - [ ] Kiểm tra đầy đủ trạng thái rỗng (empty state), khung chờ tải (loading skeleton) và hàng đợi đồng bộ ngoại tuyến (offline sync queue) trên mọi màn hình tải dữ liệu.
  - [ ] Xác nhận các phép tính chiết khấu, khuyến mãi và thuế hiển thị minh bạch từng dòng để nhân viên giải trình nhanh với chủ điểm bán.

### Giai đoạn 3: Thiết kế giao diện (UI) và hệ thống thiết kế (Design System)

- **Đầu việc thiết kế:** Thiết lập hệ thống chữ, bảng màu token và bộ thành phần tái sử dụng tối ưu cho môi trường khắc nghiệt.
- **Tiêu chí kiểm thử QA:**
  - [ ] **Độ rõ nét ngoài trời (Mobile):** Kiểm tra độ tương phản đạt chuẩn WCAG AAA (tối thiểu 7:1 cho chữ chính) và bảng màu hạn chế chói lóa dưới ánh nắng trực tiếp.
  - [ ] **Công thái học:** Kiểm tra mọi nút bấm chính trên di động có vùng chạm tối thiểu 48x48dp và nằm trong vùng thao tác thoải mái của ngón cái khi dùng một tay.
  - [ ] **Mật độ dữ liệu (Web):** Kiểm tra cố định tiêu đề bảng (sticky header), khóa cột thông tin chính, chỉ báo cuộn ngang và trạng thái dòng rõ ràng cho bảng kế toán và tồn kho.

### Giai đoạn 4: Làm nguyên mẫu (Prototype) và kiểm thử khả năng sử dụng (Usability Testing)

- **Đầu việc thiết kế:** Dựng nguyên mẫu tương tác bao phủ cả luồng chuẩn và tình huống biên (mất mạng giữa chừng khi lên đơn, lệch GPS, hết hàng cần đổi SKU thay thế) và tổ chức kiểm thử trực tiếp với nhân viên thị trường và kế toán.
- **Tiêu chí kiểm thử QA:**
  - [ ] Xác nhận người dùng hoàn tất quy trình viếng thăm điểm bán và lên đơn tiêu chuẩn mà không cần hướng dẫn bên ngoài.
  - [ ] Xác nhận thông báo lỗi đưa ra hướng xử lý khắc phục cụ thể thay vì hiển thị mã lỗi hệ thống thô.

### Giai đoạn 5: Bàn giao thiết kế và kiểm thử thực thi (UI Audit)

- **Đầu việc thiết kế:** Bàn giao thông số chú thích, điểm ngắt đáp ứng (breakpoints), tệp tài nguyên (assets) và thực hiện rà soát đối chiếu trên bản dựng staging.
- **Tiêu chí kiểm thử QA:**
  - [ ] Kiểm tra khoảng cách, cỡ chữ, biểu tượng và trạng thái thành phần (mặc định, hover, đang chọn, vô hiệu hóa, lỗi) khớp với Design System trên độ phân giải Android/iOS và màn hình máy tính.
  - [ ] Kiểm tra huy hiệu đồng bộ từ ngoại tuyến sang trực tuyến và hộp thoại xử lý xung đột dữ liệu hoạt động chính xác khi bật/tắt mạng thực tế.

### Giai đoạn 6: Đo lường sau ra mắt và tối ưu liên tục

- **Đầu việc thiết kế:** Xác định chỉ số đo lường trải nghiệm (thời gian hoàn tất đơn hàng, tỷ lệ rớt đơn do lỗi đồng bộ, tỷ lệ chuyển đổi từ tìm kiếm sang thêm giỏ) và lên lịch đi thực địa quan sát sau go-live.
- **Tiêu chí kiểm thử QA:**
  - [ ] Xác nhận các sự kiện phân tích hành vi đã được gắn đúng tại các điểm nghẽn chuyển đổi và điểm phát sinh lỗi quan trọng.

## Quy tắc đầu ra và định dạng

1. **Văn phong và vai trò:** Trình bày rõ ràng, thực tế, có trọng lượng chuyên môn dựa trên vận hành doanh nghiệp và thị trường thực tế. Tránh nội dung sáo rỗng.
2. **Định dạng:** Dùng Markdown gọn gàng với hệ thống tiêu đề rõ ràng, bảng so sánh khi cần thiết và hộp kiểm tương tác (`- [ ]`) cho toàn bộ mục kiểm thử QA.
3. **Xuất tệp:** Khi người dùng yêu cầu tệp `.md` (hoặc tài liệu tải về), tạo trực tiếp tệp Markdown bằng công cụ tạo tài liệu phù hợp thay vì chỉ dán văn bản thô trong khung chat.
4. **Mở rộng phân hệ:** Nếu người dùng chỉ định thêm phân hệ (ví dụ: Ứng dụng giao vận, Quản lý tài sản tủ mát/POSM, Ứng dụng đặt hàng B2B cho điểm bán), tích hợp đầu việc và điểm kiểm thử QA riêng cho phân hệ đó vào từng giai đoạn.

### Quy tắc khi màn hình dạng list
- Phải có tùy chọn từng dòng.
- Khi double click vào dòng nào sẽ dẫn đến màn hình chi tiết của dòng đó.
- Phải có tùy chọn tất cả các dòng trong màn hình hiện tại.
- Phải có tùy chọn tất cả các dòng trong module và khi đã chọn tất cả các dòng trong module thì chỉ có thể xuất dữ liệu ra dạng excel.
- Tất cả các nút action liên quan nằm ở ngoài listview, phía trên bên tay phải.
- Có chế độ phân trang , số lượng dữ liệu hiển thị 50/100/200 dòng.
