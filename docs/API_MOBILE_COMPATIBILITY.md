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
| 1, 1.1, 1.2 | — | Chỉ FE (fail-closed context, hủy request, lượt tải theo màn hình). Không đổi API. | Không. |
| 1.3 | `GET /api/auth/me` (ở `X-Company-Group-Id`) | `permissions` của tài khoản tập đoàn không phải Admin = hợp quyền thấy/xem/xuất ở các công ty con (trước đây `{}`); `enabledModules` = hợp phân hệ công ty con (trước đây rỗng thì trả mọi phân hệ). Không đổi field. | Chỉ ảnh hưởng nếu Mobile dùng group context (chưa thấy). |
| 1.3 | Mọi API đọc ở group context | Tài khoản tập đoàn không phải Admin, không có vai trò ở công ty con: `200 → 403`. Admin, PlatformAdmin và ngữ cảnh một công ty không đổi. | Đổi hành vi nếu Mobile dùng group context; cần owner Mobile xác nhận (theo dõi ở Phase 4). |
| 1.3 | `GET /api/dms/company-modules` (group) | Trả hợp phân hệ công ty con thay vì mọi phân hệ trên host. | Như trên. |
| 1.3 | `GET /api/dms/posm` | Thêm `companyId` mỗi dòng. | Additive, bỏ qua được. |
| 2 | `GET /api/dms/industry-profiles`, `GET /api/dms/master-data/schema`, `PUT /api/dms/master-data/field-visibility`, `/api/dms/custom-fields`, `/api/platform/industry-profiles` | API mới (Web). | Không; Mobile có thể dùng `master-data/schema` sau. |
| 2 | `products`, `outlets`, `outlets/drafts` (GET/POST/PUT) | Thêm `customFields` (tùy chọn). Không gửi thì giữ nguyên giá trị cũ. Trường bắt buộc chỉ chặn khi `X-Client-App: web`; Mobile chỉ bị kiểm tra kiểu. Migration `AddIndustryProfilesAndCustomFields` (thêm cột/bảng, không đổi cột cũ). | Client cũ không gửi `customFields` chạy như cũ; Mobile chưa hiển thị trường tùy chỉnh. |
| 2 | `PUT /api/dms/company-settings` | Thêm `industryProfileCode` (tùy chọn, mặc định `FMCG`). | Không. |
| 2 | `data-transfer` import/export/template | Thêm cột `cf:<key>`; ô trống giữ giá trị cũ; cột Kênh không bắt buộc khi hồ sơ ngành ẩn Kênh. | Không (Web). |
| 3a | `GET /api/dms/products`, `GET /api/dms/outlets` | Thêm tham số `cf.<mã>`, `cf.<mã>.from`, `cf.<mã>.to`, `sortBy=cf.<mã>`; `total` là số dòng sau lọc. | Không gửi tham số mới thì truy vấn và kết quả như cũ. |
| 3a | `GET /api/dms/prices` | Thêm `companyId` mỗi dòng. | Additive. |
| 3b | `GET /api/dms/outlets/drafts` | Thêm `sortBy`/`sortDir`, lọc `cf.<mã>`; `search` không phân biệt dấu, tìm thêm theo mã và địa chỉ. Phản hồi giữ dạng `{ total, page, pageSize, items }`. | Không gửi tham số mới thì kết quả và thứ tự như cũ; tìm kiếm rộng hơn. |
| 3b | `POST /api/dms/outlets/{id}/submit` | Chỉ nhân viên đã tạo nháp được gửi duyệt; người khác (kể cả nhân viên phụ trách, quản lý, Admin) nhận 403. Người dùng chốt 2026-12-11. | Nhân viên bán hàng gửi nháp của chính mình chạy như cũ. Màn hình Mobile cho phép gửi nháp của người khác (nếu có) sẽ nhận 403. |
| 3c | `PUT /api/dms/prices` | Thêm `items[]` để lưu nhiều SKU; quyền `prices:create` hoặc `prices:update`. Payload một SKU giữ nguyên (thiếu `unitPrice` hiểu là 0 như trước). | Không. |
| 3c | `GET /api/dms/prices` | Thêm `page`, `pageSize`, `search`, `sortBy`/`sortDir`; chỉ khi có `page` mới trả dạng phân trang. Dòng dữ liệu giữ đúng tên field. | Không gửi tham số mới thì vẫn là mảng, cùng thứ tự. |
| 3c | `GET /api/dms/products` | Thêm `kind=simple|template|variant|combo`. | Không gửi thì như cũ. |
| 3c | `data-transfer/prices` (template/export/import) | API mới cho Web. | Không. |
| 3d | `POST /api/dms/outlets/{id}/submit` | Gửi lại nháp đang `PendingApproval` hoặc đã `Approved` trả `200` kèm `{ outlet, approval }` với yêu cầu duyệt đang có, không tạo yêu cầu mới (trước đây tạo thêm yêu cầu trùng). Người dùng chốt 2026-12-11. | Có lợi: retry từ hàng đợi offline không tạo yêu cầu duyệt trùng; client đọc `approval` như cũ. |
| 3d | `POST /api/dms/outlets/drafts`, `POST /api/dms/outlets` (`approvalStatus = Draft`), import dòng `Draft` | Tài khoản không gắn nhân sự (`employeeId` trong token) nhận `422` (`errors.createdByEmployeeId`); `/drafts` ở chế độ tập đoàn trả `409`. Người dùng chốt 2026-12-11. | Nhân viên bán hàng trên Mobile luôn gắn nhân sự nên chạy như cũ. Tài khoản Mobile không gắn nhân sự (nếu có) không tạo được nháp. |
| 3d | `POST /api/approvals/requests/{id}/decision` | Bắt buộc quyền `approvals:approve` (trước đây không kiểm tra quyền, ai trong công ty cũng duyệt được); chế độ tập đoàn `409`. Body thêm `expectedStep` tùy chọn: lệch `currentStep` trả `409` kèm `currentStep`, `totalSteps`. Người dùng chốt 2026-12-11. | **Đổi hành vi:** người duyệt trên Mobile phải có vai trò mang quyền `approvals:approve`, nếu không nhận `403`. Client không gửi `expectedStep` chạy như cũ. Cần owner Mobile xác nhận (theo dõi ở Phase 4). |
| 3d | `GET /api/approvals/requests` | Thêm `search` (tiêu đề, người gửi). | Không gửi thì như cũ. |

## Thay đổi contract đang chờ quyết định

Theo dõi chi tiết trong [PHASE_ROADMAP.md](./PHASE_ROADMAP.md).

| Phase dự kiến | API | Vấn đề | Ảnh hưởng Mobile |
|---|---|---|---|
| 3f | `POST /api/dms/visits/check-in`, `/{id}/check-out` | Nhánh `wip` thêm idempotent theo `clientReferenceId`/`clientOccurredAt`. Client không gửi phải chạy như cũ. | Có lợi cho đồng bộ offline. |
