# YourDMS — API và handoff thiết kế giao diện FE

> Tài liệu bàn giao cho UX/UI và FE, căn cứ trên API backend khởi tạo ngày 28/10/2026. Đây là phạm vi API hiện có, không phải danh sách đầy đủ chức năng của một DMS hoàn chỉnh.

## 1. Mục tiêu sản phẩm

Thiết kế giao diện quản trị DMS cho đội ngũ kinh doanh và vận hành, tập trung vào:

- Theo dõi nhanh tình hình bán hàng, khách hàng tiềm năng và các việc cần xử lý.
- Quản lý liên hệ, cơ hội bán hàng, đơn hàng, nhân viên và chấm công.
- Tạo và xử lý yêu cầu phê duyệt.
- Theo dõi hóa đơn điện tử, tin nhắn tích hợp và điểm bán/POSM.
- Cung cấp báo cáo tổng quan, bản đồ và nhật ký kiểm toán cho Admin.

Các màn hình quản trị chính nên ưu tiên desktop/tablet; đăng nhập, tra cứu và thao tác nhanh cần dùng được trên mobile.

## 2. Cấu trúc điều hướng đề xuất

### Điều hướng chính

1. **Tổng quan**
2. **CRM**
   - Liên hệ
   - Cơ hội bán hàng
3. **Bán hàng**
   - Đơn hàng
   - Báo cáo bán hàng
4. **Vận hành**
   - Nhân viên & KPI
   - Chấm công
   - Phủ điểm bán / POSM
5. **Phê duyệt**
6. **Hóa đơn điện tử**
7. **Truyền thông & tích hợp**
   - Tin nhắn
   - Nhật ký tích hợp
8. **Quản trị** (chỉ Admin)
   - Người dùng
   - Nhật ký kiểm toán

Thanh điều hướng nên có logo/tên YourDMS, thu gọn trên màn hình nhỏ, thông tin người dùng/role và nút đăng xuất phía cuối. Backend chưa có API logout; đăng xuất ở FE cần xóa token và dữ liệu phiên phía client.

## 3. Màn hình và hành vi cần thiết kế

### 3.1 Đăng nhập

- Trường tên đăng nhập và mật khẩu; hỗ trợ hiện/ẩn mật khẩu.
- Có trạng thái đang gửi, lỗi thông tin đăng nhập và lỗi kết nối.
- Đăng nhập thành công nhận `accessToken`, `tokenType`, `expiresIn` và thông tin `user` gồm `id`, `userName`, `role`.
- Không đưa luồng đăng ký Admin bootstrap vào giao diện sử dụng thường ngày. Đây là thao tác thiết lập hệ thống, được bảo vệ bằng bootstrap token.
- Tài khoản không hoạt động hoặc sai mật khẩu đều có thể nhận lỗi 401; không nên để UI phân biệt nguyên nhân.

API: `POST /api/auth/login`, `GET /api/auth/me`.

### 3.2 Tổng quan

Thiết kế dashboard với:

- Thẻ KPI: tổng liên hệ, cơ hội chưa Won/Lost, doanh số gần đây, yêu cầu chờ duyệt, hóa đơn đang nháp/chờ.
- Biểu đồ doanh số theo nhóm trạng thái/kênh, có bộ chọn khoảng ngày.
- Lối tắt đến danh sách cần xử lý: yêu cầu Pending và hóa đơn Draft/Pending (danh sách chi tiết tải từ module tương ứng).
- Có trạng thái tải, lỗi tải từng widget và trạng thái chưa có dữ liệu.

API:

- `GET /api/reports/overview` trả `contacts`, `openLeads`, `recentSales`, `pendingApprovals`, `pendingInvoices`.
- `GET /api/reports/sales?from={ISO-8601}&to={ISO-8601}` trả `from`, `to`, `groups[]`; mỗi nhóm có `status`, `channel`, `count`, `total`.

Lưu ý: `recentSales` đang tính tổng `Total` của tất cả đơn được tạo trong 30 ngày gần nhất, không chỉ đơn Confirmed. Chú thích nhãn/định nghĩa số liệu này rõ ràng, hoặc xác nhận lại với PO trước khi gọi là “doanh thu thực thu”.

### 3.3 CRM — Liên hệ

- Bảng danh sách với tên, loại liên hệ, email, điện thoại, kênh, phân khúc RFM.
- Tìm kiếm/lọc có thể là tiện ích FE trên dữ liệu đã tải; API hiện chỉ hỗ trợ phân trang, chưa có tham số tìm kiếm/lọc.
- Tạo, xem chi tiết, chỉnh sửa và xóa liên hệ.
- Form gồm: tên (bắt buộc), loại liên hệ, email, điện thoại, mã số thuế, địa chỉ, kênh, phân khúc RFM, latitude/longitude.
- Nếu nhập vị trí, yêu cầu cả latitude và longitude; latitude trong `[-90, 90]`, longitude trong `[-180, 180]`.
- Xác nhận trước khi xóa; hiển thị lỗi 404/validation rõ ràng.

API: `/api/crm/contacts` — `GET /?page=&pageSize=`, `GET /{id}`, `POST /`, `PUT /{id}`, `DELETE /{id}`. Mặc định 50 dòng/trang, giới hạn tối đa 200.

### 3.4 CRM — Cơ hội bán hàng

- Danh sách dạng bảng hoặc Kanban theo Stage; mỗi thẻ/dòng hiển thị tiêu đề, liên hệ, giai đoạn, điểm, xác suất, doanh thu dự kiến, người phụ trách và hoạt động kế tiếp.
- Tạo và chỉnh sửa cơ hội; liên kết liên hệ tùy chọn.
- Form gồm: tiêu đề (bắt buộc), liên hệ, stage, score 0–100, probability 0–100, expected revenue, source, assigned to, next activity.
- Bộ lọc và chuyển Stage tại client nếu dữ liệu đã tải; API chưa có truy vấn lọc hoặc endpoint riêng để đổi trạng thái.

API: `/api/crm/leads` — `GET /` (tối đa 200 bản ghi mới nhất), `POST /`, `PUT /{id}`. Chưa có API chi tiết riêng, xóa hoặc phân trang cho lead.

### 3.5 Bán hàng — Đơn hàng

- Danh sách có order number, ngày tạo/đặt, khách hàng, nhân viên bán hàng, kênh, trạng thái và tổng tiền.
- Trang chi tiết/Drawer gồm thông tin khách hàng, nhân viên, các dòng hàng, subtotal, discount, tax và total.
- Tạo đơn nháp: chọn liên hệ và nhân viên tùy chọn, kênh, giảm giá, thuế và ít nhất một dòng hàng (tên, mã tùy chọn, số lượng > 0, đơn giá >= 0).
- Hiển thị tổng tiền backend trả về; backend tính line total = quantity × unit price, discount bị giới hạn từ 0 đến subtotal, tax không âm.
- Nút **Xác nhận đơn** chỉ hiện khi trạng thái Draft; cần modal xác nhận. Khi thành công, trạng thái chuyển Confirmed. Nếu backend trả 409, cập nhật lại dữ liệu và thông báo đơn không còn ở trạng thái Draft.

API: `/api/sales/orders` — `GET /?page=&pageSize=`, `GET /{id}`, `POST /`; `POST /{id}/confirm`. Danh sách mặc định 50/trang, tối đa 200.

### 3.6 Nhân viên, KPI và chấm công

- **Nhân viên:** danh sách nhân viên đang hoạt động, tên, mã nhân viên, team, chức danh, quản lý và chỉ tiêu. Có form tạo. API hiện chưa có sửa/xóa.
- **KPI:** bảng tên, team, chỉ tiêu, doanh số đạt được và % hoàn thành; không có dữ liệu chỉ tiêu thì hiển thị “Chưa thiết lập”.
- **Chấm công:** bảng/lịch sử theo nhân viên và khoảng ngày; loại sự kiện, thời điểm, vị trí và ghi chú. Form ghi nhận sự kiện chấm công có thể nhập tọa độ hoặc để trống.
- Có thể mở bản đồ attendance từ tọa độ nếu dữ liệu hiện diện; xử lý trường hợp không có tọa độ.

API:

- `GET/POST /api/workforce/employees`
- `GET/POST /api/workforce/attendance?employeeId=&from=&to=`
- `GET /api/workforce/kpis`
- `GET /api/reports/maps/attendance?from=&to=` trả tối đa 2.000 điểm có tọa độ.

### 3.7 Phê duyệt

- Danh sách lọc theo Pending/Approved/Rejected; hiển thị tiêu đề, loại yêu cầu, người gửi, giá trị, ngày tạo, trạng thái.
- Chi tiết hiển thị payload (nếu có) theo cách thân thiện, không phơi bày JSON thô nếu có thể trình bày thành các trường.
- Người dùng có thể tạo yêu cầu; requester được lấy từ danh tính đăng nhập.
- Với yêu cầu Pending, cho phép Approved hoặc Rejected và nhập comment tùy chọn. Xác nhận thao tác trước khi gửi.
- Timeline lịch sử quyết định: actor, quyết định, comment và thời gian.
- Backend hiện cho mọi người dùng đã đăng nhập tạo và ra quyết định; chưa có phân quyền theo cấp duyệt/DOA hoặc luồng duyệt nhiều bước. Không mô phỏng cơ chế phân quyền chưa được cung cấp.

API: `/api/approvals/requests` — `GET /?status=`, `GET /{id}`, `POST /`, `POST /{id}/decision`. Trạng thái ban đầu Pending; chỉ Pending mới nhận quyết định.

### 3.8 Hóa đơn điện tử

- Bảng danh sách: số hóa đơn, khách hàng/mã số thuế, liên kết đơn hàng, nhà cung cấp, tổng tiền và trạng thái.
- Tạo bản ghi hóa đơn ở trạng thái Draft.
- Nút **Phát hành** phải được disable hoặc gắn nhãn **Chưa khả dụng** kèm giải thích. API `POST /{id}/issue` hiện luôn trả HTTP 501 vì chưa tích hợp nhà cung cấp; tuyệt đối không hiển thị thành công hoặc đổi trạng thái giả.
- Thông tin buyer có thể lấy từ contact/đơn hàng trên FE; backend hiện chưa tự liên kết/tự điền thông tin hóa đơn.

API: `/api/invoices/electronic` — `GET /`, `POST /`; `POST /{id}/issue` (501 Not Implemented). Danh sách tối đa 200 bản ghi.

### 3.9 Tin nhắn và nhật ký tích hợp

- Tab **Tin nhắn**: kênh SMS/Zalo/Email, người nhận, nội dung, nhà cung cấp, trạng thái.
- Form tạo bản ghi tin nhắn; xác nhận rằng thao tác hiện chỉ ghi nhận vào hệ thống. Trạng thái mặc định Queued, chưa có API gửi thật qua provider.
- Tab **Nhật ký tích hợp**: thời gian, tích hợp, thao tác, trạng thái, mã tham chiếu và tóm tắt request/response; hỗ trợ lọc theo integration.
- Không hiển thị raw response dài trực tiếp trong bảng; dùng panel chi tiết có giới hạn/định dạng.

API:

- `GET/POST /api/communications/messages`
- `GET /api/communications/logs?integration=`

### 3.10 Bản đồ phủ điểm bán/POSM

- Bản đồ kèm danh sách/side panel điểm bán; marker có thể phân biệt theo trạng thái.
- Bộ lọc trạng thái và form tạo vị trí gồm outlet, loại vật phẩm, trạng thái, latitude, longitude, ngày lắp và ghi chú.
- Tọa độ bắt buộc và phải nằm trong miền hợp lệ. Cho phép chuyển giữa bản đồ và danh sách trên mobile.
- API hiện chỉ đọc danh sách/tạo mới; chưa có cập nhật/xóa.

API: `GET/POST /api/market/posm?status=`.

### 3.11 Quản trị — Người dùng và kiểm toán

- Chỉ role `Admin` thấy nhóm Quản trị.
- Tạo người dùng: username 3–100 ký tự, password 12–256 ký tự. Không có API danh sách/sửa/vô hiệu hóa người dùng trong phiên bản này.
- Nhật ký kiểm toán: bảng thời gian, loại entity, entity ID, action, actor; bộ lọc entity type, actor, khoảng ngày; phân trang.
- Chi tiết audit có thể trình bày changes JSON dưới dạng diff/JSON format. Chú ý dữ liệu nhạy cảm đã được backend redacted nhưng vẫn nên chỉ hiển thị cho Admin.

API:

- `POST /api/auth/users` (Admin), `GET /api/auth/me`
- `GET /api/audit?entityType=&actor=&from=&to=&page=&pageSize=` (Admin)

## 4. Quy chuẩn trạng thái và trải nghiệm

- Trạng thái nghiệp vụ hiển thị bằng badge có chữ; không chỉ dùng màu:
  - Đơn hàng: `Draft`, `Confirmed`
  - Phê duyệt: `Pending`, `Approved`, `Rejected`
  - Hóa đơn: `Draft`, `Pending` (không đồng nghĩa đã phát hành)
  - Tin nhắn: `Queued` (đã ghi nhận/xếp hàng, không đồng nghĩa đã gửi)
  - POSM: trạng thái do dữ liệu trả về; tránh hardcode lựa chọn chưa được thống nhất.
- Mọi trang dữ liệu cần có loading skeleton, empty state có hướng dẫn hành động, lỗi tải có nút thử lại.
- Form cần phân biệt lỗi validation (400), không tìm thấy (404), xung đột trạng thái (409), hết phiên/không có quyền (401/403) và lỗi server.
- Với thao tác tạo/sửa/xóa/duyệt/xác nhận, hiển thị loading trên nút, chống gửi lặp và toast kết quả.
- Ngày giờ backend dùng ISO 8601/UTC (`DateTimeOffset`); FE hiển thị theo múi giờ người dùng và gửi ISO 8601.
- Tiền dùng định dạng VND, số lượng/đơn giá hỗ trợ phần thập phân; không tự làm tròn khác quy tắc backend.
- Bảng dữ liệu có phân trang khi endpoint hỗ trợ; không giả định mọi endpoint trả toàn bộ dữ liệu.

## 5. Định hướng visual và responsive

- Phong cách B2B SaaS: rõ ràng, tin cậy, ưu tiên khả năng quét nhanh dữ liệu hơn trang trí.
- Dùng layout sidebar + topbar + vùng nội dung; breadcrumbs cho trang chi tiết; ưu tiên bảng, thẻ KPI, bộ lọc và panel chi tiết.
- Thiết lập design tokens cho màu nền, màu thương hiệu, semantic status, typography, spacing, border, shadow; cần xác nhận brand guideline trước khi chốt mã màu.
- Độ tương phản đạt WCAG AA; trạng thái không chỉ biểu đạt bằng màu; focus ring rõ, thao tác bàn phím được.
- Desktop: sidebar cố định/thu gọn; bảng đầy đủ cột.
- Tablet: sidebar thu gọn; giảm cột ít quan trọng.
- Mobile: điều hướng dạng drawer, form một cột, bảng chuyển sang card hoặc cuộn ngang có chủ đích; nút hành động chính luôn dễ tiếp cận.
- Bản đồ phải có phương án danh sách thay thế khi màn hình nhỏ hoặc dịch vụ bản đồ không khả dụng.

## 6. Quy tắc tích hợp FE/API

- API trả JSON; các endpoint nghiệp vụ yêu cầu JWT Bearer. Gắn header `Authorization: Bearer <accessToken>`.
- Địa chỉ API lấy từ biến môi trường cấu hình của FE; local backend có Swagger tại `/swagger` trong môi trường Development. Không hardcode URL triển khai.
- Refresh token, phân quyền chi tiết theo nghiệp vụ và logout server-side hiện chưa có.
- Không lưu mật khẩu; không ghi token vào log. Khi 401, xóa phiên phía client và đưa người dùng về đăng nhập. 403 hiển thị thông báo không đủ quyền.
- Danh sách thường trả mảng trực tiếp; riêng audit trả object `{ total, page, pageSize, items }`. Dashboard/report có cấu trúc riêng theo endpoint.
- Không giả định có sort/search/filter server-side ngoài query parameters được liệt kê trong tài liệu này.
- Khi API chưa có CRUD, thiết kế nút tương ứng ở trạng thái không khả dụng/không xuất hiện thay vì tạo tương tác giả.

## 7. Phạm vi chưa được backend hỗ trợ — không mô phỏng như đã hoạt động

- Gửi SMS/Zalo/Email qua nhà cung cấp.
- Phát hành hóa đơn điện tử.
- Nhà cung cấp chữ ký điện tử.
- Đồng bộ POS/e-commerce hoặc tích hợp ngoài.
- Quản lý sản phẩm/danh mục sản phẩm; dòng đơn hàng hiện nhập tên/mã sản phẩm thủ công.
- Quy tắc thuế/chiết khấu nâng cao, tồn kho, thanh toán/hoàn tiền.
- Quy trình duyệt nhiều bước, ma trận DOA, quyền theo nhóm/người dùng.
- Sửa/xóa nhân viên; sửa/xóa POSM; xóa/sửa user; xóa lead; tìm kiếm/lọc nâng cao server-side.
- Tự động xác định trạng thái gửi/issue từ provider.

## 8. Tiêu chí bàn giao thiết kế

- Có mockup desktop và mobile cho đăng nhập, dashboard, danh sách/chi tiết/form CRM và đơn hàng, approvals, workforce/attendance, invoices, communications, POSM map, admin/audit.
- Có component states: default, hover, focus, disabled, loading, empty, validation error, server error, success.
- Có prototype cho luồng đăng nhập → tổng quan; tạo liên hệ → tạo lead; tạo đơn → xác nhận; tạo yêu cầu → quyết định; tạo hóa đơn nháp → giải thích chưa thể phát hành.
- Các nút/chức năng chưa được API hỗ trợ cần được thể hiện rõ trong design handoff, không thiết kế như luồng hoàn chỉnh.
- Trước khi chốt nội dung nghiệp vụ, xác nhận với PO các định nghĩa doanh thu, stage/category, loại chấm công, trạng thái POSM, tiền tệ, brand guideline và yêu cầu phân quyền.
