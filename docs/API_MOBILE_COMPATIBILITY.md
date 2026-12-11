# Tương thích API giữa Web FE và Mobile app

## Phạm vi consumer

| Consumer | Repository | Vai trò |
|---|---|---|
| Web FE | `Frontend_YourDMS` | Quản trị, cấu hình, báo cáo, vận hành văn phòng |
| Mobile app | Dự án khác | Bán hàng ngoài thị trường, MCP, viếng thăm, đơn hàng, offline |

## Quy tắc API

- API dùng chung không được thay đổi field/status/header theo hướng phá vỡ.
- Ưu tiên additive change hoặc versioning.
- Giữ các header context: `Authorization`, `X-Client-App`, `X-Company-Id`, `X-Company-Group-Id`, `Idempotency-Key`.
- Giữ semantics của `401`, `403`, `409`, `422`, `501`.
- Không đưa field bắt buộc chỉ dành cho Web vào payload dùng chung.
- Không thay đổi status transition nếu chưa cập nhật Mobile.

## Mobile risk checklist

- Offline queue.
- Retry sau mất mạng.
- Idempotency và duplicate submission.
- Conflict Web/Mobile cùng sửa.
- Pagination trên mạng yếu.
- Payload tương thích client cũ.
- Mapping trạng thái và thông báo lỗi.

## Compatibility matrix bắt buộc

Mỗi thay đổi API phải ghi:

| Hạng mục | Web FE | Mobile | Cách bảo vệ |
|---|---|---|---|
| Request field | bắt buộc/tùy chọn | bắt buộc/tùy chọn | additive/versioning |
| Response field | sử dụng | sử dụng | không xóa/đổi kiểu |
| Status | UI mapping | offline mapping | giữ semantics |
| Header | proxy gửi | app gửi | contract test |
| Retry | browser retry | offline queue | idempotency |
| Error | field message | sync/conflict | status ổn định |

## Quy trình release

1. Đánh giá consumer.
2. Viết contract test payload cũ/mới.
3. Kiểm tra Mobile repository hoặc xác nhận owner Mobile.
4. Ghi migration/deprecation date.
5. Release additive trước.
6. Chỉ xóa contract cũ sau khi Mobile migrate và có xác nhận.

## Thay đổi contract theo phase

| Phase | API | Thay đổi | Ảnh hưởng Mobile |
|---|---|---|---|
| 3b | `GET /api/dms/outlets/drafts` | Thêm `sortBy`/`sortDir`, lọc `cf.<mã>`; `search` không phân biệt dấu, tìm thêm theo mã và địa chỉ. Phản hồi giữ dạng `{ total, page, pageSize, items }`. | Không gửi tham số mới thì kết quả và thứ tự như cũ; tìm kiếm rộng hơn. |
| 3b | `POST /api/dms/outlets/{id}/submit` | Chỉ nhân viên đã tạo nháp được gửi duyệt; người khác (kể cả nhân viên phụ trách, quản lý, Admin) nhận 403. Người dùng chốt 2026-12-11. | Nhân viên bán hàng gửi nháp của chính mình chạy như cũ. Màn hình Mobile cho phép gửi nháp của người khác (nếu có) sẽ nhận 403. |
