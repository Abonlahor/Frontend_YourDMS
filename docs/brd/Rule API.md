**Qui ước chung** **Qui ước xử lý lỗi**

| **Qui ước chungQui cách** **Chuẩn** |
| --- |
| URL UAT |
| authen header |
| request format json |
| encoding UTF8 |
| datetime dd/MM/yyyy hh:mm:ss |

| **Mã lỗi riêng (thống nhất là số)** | **Qui ước xử lý lỗiMô tả** | **Cách retry** |
| ---: | --- | --- |
| 400 | Sai định dạng hoặc thiếu parameter bắt buộc |  |
| 401 | Thiếu thông tin xác thực hoặc thông tin xác thực không đúng(username,password,token,otp,...) |  |
| 403 | Xác thực thành công nhưng không có quyền truy cập dữ liệu(truy cập vào thông tin cửa hàng, đơn hàng,... thuộc nhân viên khác) |  |
| 404 | Không tìm thấy dữ liệu yêu cầu(không tìm thấy user tương ứng với sđt, không tìm thấy cửa hàng/đơn hàng tương ứng với id yêu cầu) |  |
| 410 | Mã xác thực đã hết hạn(token,otp,...) |  |
| 422 | Lỗi nghiệp vụ(lat,long không nằm trong bán kính quy định,....) |  |
| 429 | Đã có quá nhiều request không hợp lệ(đăng nhập sai liên tiếp quá nhiều lần,...) |  |
| 500 | Lỗi chung từ server, có thể là sai code, sai logic, mạng,.... |  |

\- approval: sales rep click vào thông báo cửa hàng đã được chấp thuận mở màn 

hình ở tab chấp thuận.

\- order\_cancel: sales rep click vào thông báo đơn hàng đã bị huỷ, mở màn hình chi 

Type FireBase type order\_cancel, approval tiết đơn hàng đã bị huỷ. body Đơn hàng SO223 đã hủy, 

id id đơn hàng, cửa hàng model sale.order, res.partner
