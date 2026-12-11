---
name: be-mobile-api-compatibility
description: Bảo đảm mọi thay đổi backend/API của YourDMS vẫn tương thích với Web FE và Mobile app ở dự án khác.
---

# Kỹ năng tương thích BE với Mobile app

## Phạm vi

BE của YourDMS có ít nhất hai consumer: Web FE trong repository này và Mobile app ở repository khác. Mọi thay đổi API phải coi Mobile là consumer độc lập, không được chỉ kiểm tra Web FE.

## Quy tắc không phá vỡ

- Không xóa hoặc đổi nghĩa field/status/header đang tồn tại.
- Không đổi kiểu dữ liệu hoặc chuyển field bắt buộc mà không version hóa/migration.
- Ưu tiên additive change: thêm field tùy chọn, endpoint mới hoặc API version mới.
- Giữ tương thích với payload cũ trong thời gian migration đã thống nhất.
- Không thay đổi semantics của `401`, `403`, `409`, `422`, `501` chỉ để thuận tiện cho FE.
- Giữ `Idempotency-Key`, `X-Client-App`, `X-Company-Id`, `X-Company-Group-Id` và các header context.
- Không đặt logic Web-only vào domain API dùng chung.

## Mobile-specific checks

- Offline queue và retry không tạo duplicate.
- Request cũ có thể quay lại sau khi Mobile mất mạng; backend phải idempotent hoặc trả conflict rõ ràng.
- Pagination và payload phải phù hợp mạng yếu.
- Status transition phải ổn định và có mapping hiển thị.
- Conflict khi Web/Mobile cùng sửa phải trả lỗi có thể xử lý.
- Không yêu cầu Mobile gửi các field chỉ có trên Web.

## Quy trình thay đổi API

1. Ghi rõ consumer bị ảnh hưởng.
2. Tạo compatibility matrix field/status/request/response.
3. Kiểm tra backend contract và Mobile repository nếu có quyền truy cập.
4. Viết contract test cho payload cũ và mới.
5. Có migration, deprecation date và rollback plan.
6. Cập nhật `All_api.md`, tài liệu tích hợp và release note.
7. Chỉ bỏ contract cũ sau khi đã xác nhận Mobile đã migrate.

## Báo cáo bắt buộc

Mỗi thay đổi API phải ghi:

- Web FE impact.
- Mobile app impact.
- Backward compatibility.
- Version/migration.
- Offline/retry/idempotency impact.
- Contract test result.
- Rollback method.
