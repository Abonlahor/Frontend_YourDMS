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
| 3e | `GET /api/dms/inventory` | Thêm `warehouseId`, `productId`, `search`, `sortBy`/`sortDir`, `page`/`pageSize`; chỉ khi có `page` mới trả `{ total, page, pageSize, items }`. Dòng thêm `trackLotAndExpiry`, `trackSerial`. | Không gửi tham số mới thì vẫn là mảng như cũ. |
| 3e | `PUT /api/dms/inventory` (kiểm kê) | Kiểm tra phạm vi NPP; giảm tồn trừ lô FEFO, tăng tồn ghi lô `LOT-KK` (hoặc `lotNumber`/`expirationDate` tùy chọn). Key lỗi validation đổi từ `quantity` thành `onHandQuantity`/`adjustmentNote`. | **Đổi key lỗi**: chỉ ảnh hưởng nếu Mobile hiển thị lỗi theo key. Payload cũ chạy như cũ. |
| 3e | `PUT /api/dms/inventory/lots` | Bắt buộc `inventory:update` (trước chỉ cần quyền xem); chế độ tập đoàn `409`. | **Đổi hành vi**: tài khoản chỉ có quyền xem nhận `403`. Cần owner Mobile xác nhận (theo dõi ở Phase 4). |
| 3e | `POST /api/dms/warehouse/export-convert` | Kiểm tra phạm vi NPP (`403`); nhận `Idempotency-Key`; trừ lô FEFO; body thêm `serialNumbers` tùy chọn; phản hồi thêm `lotNumber`, `serialNumbers`, `replayed`. | Không gửi field mới thì như cũ; tài khoản NPP xuất kho NPP khác nhận `403`. |
| 3e | `POST /api/dms/inventory/receipts` | Dòng thêm `serialNumbers`. Với `X-Client-App: web` và nguồn `Manual`: sản phẩm theo dõi lô bắt buộc `lotNumber`/`expirationDate` (khi bật FEFO), sản phẩm theo dõi serial bắt buộc đủ serial. Nguồn `Api` vẫn tự sinh lô. Người dùng chốt 2026-12-11. | Mobile/client không gửi header web tạo phiếu như cũ; serial gửi kèm vẫn được kiểm tra trùng và đủ số lượng. |
| 3e | `POST /api/dms/orders/{id}/issue-warehouse` | Sản phẩm theo dõi serial tự gán serial nhập trước xuất trước cho điểm bán của đơn. | Payload không đổi. |
| 3e | `products` (GET/POST/PUT) | Thêm `trackSerial`, `warrantyMonths` (tùy chọn; `PUT` không gửi thì giữ nguyên). Migration `AddInventorySerialAndWarehouseCustomFields` chỉ thêm cột NULL và bảng `StockSerials`. | Additive. |
| 3e | `warehouses` (GET/POST), `PUT /api/dms/warehouses/{id}`, `GET /api/dms/inventory/serials`, `custom-fields`/`master-data/schema` entity `warehouse` | Kho thêm `customFields`, tìm kiếm, sắp xếp, lọc `cf.<mã>`; API mới sửa kho và tra cứu serial. Key lỗi tạo kho/loại kho đổi thành `code`/`name`. | Additive cho client không gửi field mới. |
| 3f | `POST /api/dms/visits/check-in` | Nhận `clientReferenceId` tùy chọn. Gửi lại cùng mã (cùng công ty, cùng nhân sự) trả `200` kèm lượt đã ghi thay vì tạo lượt mới; cùng mã khác điểm bán trả `400` (`errors.clientReferenceId`). Người dùng chốt 2026-12-12. | Có lợi cho đồng bộ offline. Client không gửi mã chạy như cũ (`201`). Client gửi mã nên coi `200` là thành công. |
| 3f | `POST /api/dms/visits/{id}/check-out` | Body thêm `clientReferenceId` tùy chọn. Lượt đã `Completed` mà trùng mã của lượt hoặc `clientOccurredAt` trùng `checkOutAt` trả `200` kèm lượt; còn lại vẫn `409`. | **Đổi hành vi có lợi:** retry check-out không còn nhận `409`. Cần owner Mobile xác nhận (theo dõi ở Phase 4). |
| 3f | `GET /api/dms/work-plans` | Bắt buộc quyền `work-plans:view` (trước không kiểm tra). Người dùng chốt 2026-12-12. | **Đổi hành vi:** tài khoản có ma trận quyền nhưng thiếu `work-plans:view` nhận `403`. Cần owner Mobile xác nhận (theo dõi ở Phase 4). |
| 3f | `GET /api/dms/visits` | Thêm `status`, `search`; dòng thêm `employeeName`, `employeeNumber`, `outletName`, `outletCode`. | Additive. |
| 3f | `GET /api/dms/visit-plans` | Thêm `search`; dòng thêm tên nhân sự, tên/mã điểm bán. | Additive. |
| 3f | `GET /api/dms/attendance` | Thêm `search`; dòng thêm `employeeName`, `employeeNumber`. | Additive. |
| 3f | `GET /api/dms/posm` | Thêm `search`; dòng thêm `outletCode`. | Additive. |
| 3g | `POST/PUT/DELETE /api/crm/contacts`, `/api/crm/leads`, `POST /leads/{id}/visit|lost|convert`, `POST /api/invoices/electronic`, `POST /{id}/issue`, `POST /api/communications/messages` | Bắt buộc quyền Tạo/Sửa/Xóa của tài nguyên (viếng thăm, thất bại, chuyển đổi lead cần `leads:update`); tài khoản nhân sự chưa gán quyền tường minh nào giữ hành vi cũ; chế độ tập đoàn `409`. Người dùng chốt 2026-12-12. | **Đổi hành vi:** tài khoản có ma trận quyền nhưng thiếu quyền ghi CRM nhận `403` (trước không kiểm tra). Cần owner Mobile xác nhận (theo dõi ở Phase 4). |
| 3g | `POST/PUT /api/crm/leads` | Không đặt được giai đoạn hệ thống `PendingConversion`/`Converted`/`Lost` (tạo mới về `New`, sửa giữ giai đoạn hiện tại); `PUT` kiểm tra `title`, `score`, `probability`, `contactId` như `POST` (`400`). | **Đổi hành vi:** client gửi giai đoạn hệ thống không còn đổi được giai đoạn; client sửa lead với `title` rỗng nhận `400`. |
| 3g | `POST /api/crm/leads/{id}/convert` | Lead đang chờ duyệt với phiếu còn `Pending` trả `200` `{ lead, approval }` của phiếu đó, không tạo phiếu thứ hai. Phiếu bị từ chối trả lead về `Visited`/`New`, gửi lại được. | Có lợi cho retry offline; client đọc `approval` như cũ. |
| 3g | `GET /api/crm/leads`, `GET /api/invoices/electronic`, `GET /api/communications/messages`, `GET /api/communications/logs` | Thêm `search`, `sortBy`/`sortDir`; lead thêm lọc `stage=Lost`; hóa đơn thêm `status`; tin nhắn thêm `channel`, `status`; nhật ký thêm `status`. | Additive; không gửi `page` vẫn là mảng. |
| 3h | `GET /api/dms/data-transfer/attendance-overview/export`, `POST /api/dms/report-templates/{id}/export-jobs`, `POST /export-jobs/{jobId}/retry`, `GET /export-jobs/{jobId}/download` | Bắt buộc quyền xuất (`reports:export`; chấm công tổng hợp nhận thêm `attendance:export`); tài khoản nhân sự chưa gán quyền tường minh nào giữ hành vi cũ. CSV chấm công nhận `dmsRole`, `channel` và thêm cột cuối `CompanyName`. Người dùng chốt 2026-12-12. | **Đổi hành vi:** tài khoản có ma trận quyền nhưng thiếu quyền xuất nhận `403` (trước chỉ cần quyền xem). Cần owner Mobile xác nhận (theo dõi ở Phase 4). Client đọc CSV theo tên cột không bị ảnh hưởng bởi cột mới ở cuối. |
| 3h | `GET /api/dms/reports/attendance-overview` | Nhận quyền `reports:view` hoặc `attendance:view`; dòng thêm `companyId`, `companyName`. | Additive (mở thêm cho tài khoản có quyền chấm công). |
| 3h | `GET /api/dms/reports/orders`, `/sales-out-grid` | Dòng thêm `companyId`, `companyName` (lưới sell-out thêm `distributorName`, tách nhóm theo công ty). | Additive; ở chế độ công ty đơn số dòng không đổi. |
| 3h | `GET /api/dms/reports/sales-daily` | API mới: doanh số theo ngày theo múi giờ công ty. | Không ảnh hưởng client cũ. |
| 3h | `GET /api/dms/report-templates/datasets`, `POST /{id}/execute`, `/export-jobs` | Dataset thêm trường `CompanyName`; `sales.orders`, `field.visits` thêm trường `OutletCf_<mã>` (`isCustomField`, `options`); body nhận `fieldFilters` tùy chọn. | Additive. |
| 3h | `GET/POST/PUT/DELETE /api/dms/automation/flows`, `/auto-apply-defaults`, `/{id}/toggle`, `/{id}/run` | `GET` nhận `triggerType`; ghi ở chế độ tập đoàn trả `409`. | **Đổi hành vi** chỉ ở chế độ tập đoàn (web); Mobile không dùng tự động hóa. |
| 3i | `POST /api/dms/sales-returns`, `POST /{id}/approve` | Dòng nhận `serialNumbers` tùy chọn cho sản phẩm theo dõi serial (số serial bằng số lượng quy đổi, không trùng, đang `Issued`; sai trả `400` theo `lines[i].serialNumbers`); duyệt đưa serial về `InStock` tại kho trả (serial đổi trạng thái giữa chừng trả `409`); dòng trả về thêm `serialNumbers`. Cột mới `SalesReturnLines.SerialNumbersJson`. | Additive: không gửi serial giữ hành vi cũ. Cần chạy migration/script Postgres trước khi triển khai. |
| 3i | `PUT /api/dms/inventory/min-max-rules/{id}`, `DELETE /{id}` | API mới: sửa ngưỡng (`inventory:update`) và xóa mềm (`inventory:delete`, `204`); chế độ tập đoàn trả `409`. | Không ảnh hưởng client cũ. |
| 3i | `GET /api/dms/data-transfer/{entity}/export` | Mọi thực thể cần thêm quyền `<resource>:export` (Admin luôn được; nhân sự chưa gán quyền tường minh nào giữ hành vi cũ). | **Đổi hành vi:** tài khoản có ma trận quyền nhưng thiếu quyền xuất nhận `403`. Cần owner Mobile xác nhận nếu Mobile có xuất CSV. |
| 4 | `GET /api/dms/visits`, `/api/dms/visit-plans`, `/api/dms/posm` (`search`) | Tìm kiếm so khớp trên khóa của danh sách; trước đây trả `500` khi từ khóa khớp hơn 32.766 điểm bán (SQLite) hoặc 65.535 (PostgreSQL). Request/response không đổi. | Có lợi; không đổi contract. |
| 4 | (dữ liệu) Vai trò thiếu `work-plans:view`/`visit-plans:view`/`approvals:approve`/`inventory:update`/`export` | Không đổi API. Contract test `MobileContractPhase4Tests` (BE) xác nhận client cũ parse được phản hồi. Vai trò mẫu "Nhân viên bán hàng GT" thiếu `work-plans:view`, `visit-plans:view` nên nhận `403` khi đọc kế hoạch công tác/tần suất sau Phase 3f. Rà vai trò thật bằng `database/postgres/upgrades/20261212_phase4_role_audit.sql` (BE, chỉ đọc) trước khi triển khai. Người dùng chốt 2026-12-12: nhân viên xem lịch của chính mình, SS trở lên xem lịch của nhân viên cấp dưới; BE `bf5a503` cấp quyền xem cho vai trò mẫu và có script `20261212_phase4_schedule_view_permissions.sql` cho database đang chạy. | Nghiệp vụ đã quyết định; **còn cần owner Mobile xác nhận**. Repository `tni_dms_mobile_flutter` trên máy phát triển gọi bộ API khác, không phải client của BE này. |
| Soát lỗi sau 4 | Mọi API ghi trên bảng đơn hàng, số đơn, giữ tồn, tồn kho, lô, serial, phiếu nhập, phiếu trả, phiếu duyệt, điểm bán, NPP, lead | Hai request cùng sửa một bản ghi: request thua nhận `409` `{ error, code: "concurrency_conflict" }`, không thay đổi nào được ghi (trước đây trên PostgreSQL có thể cộng công nợ, hoàn kho hai lần). Hai request cùng tạo bản ghi duy nhất (gửi lại cùng `Idempotency-Key` khi request đầu chưa xong) nhận `409` `code: "duplicate"` thay vì `500`. BE `b8da0dd`. | **Đổi hành vi chỉ khi có xung đột** (trước là ghi đè hoặc `500`). Mobile nên coi `409` là "tải lại rồi thử lại"; gửi lại sau đó trả bản ghi đã có như trước. Cần owner Mobile xác nhận. |
| Soát lỗi sau 4 | Mọi `POST`/`PUT`/`PATCH`/`DELETE` dưới `/api/dms`, `/api/crm`, `/api/approvals`, `/api/invoices`, `/api/communications`, `/api/integrations` | Ở ngữ cảnh tập đoàn (`X-Company-Group-Id`) trả `409`, trừ chạy báo cáo, tạo/chạy lại tệp xuất báo cáo và xem trước CTKM. Trước đây duyệt, hủy, trả, xuất kho, giao, hoàn thành đơn và tự hủy đơn quá hạn chạy được cho cả tập đoàn. BE `b8da0dd`. | Không ảnh hưởng: Mobile không gửi header tập đoàn. |
| Soát lỗi sau 4 | `POST /api/dms/orders/{id}/return`, `/cancel` | Hoàn kho theo số đã xuất ròng (đơn trả lại, xuất kho lại rồi trả/hủy không còn cộng tồn hai lần), hoàn lô và serial chưa giao. Request/response không đổi. | Có lợi; không đổi contract. |

## Thay đổi contract đang chờ quyết định

Theo dõi chi tiết trong [PHASE_ROADMAP.md](./PHASE_ROADMAP.md).

| Phase dự kiến | API | Vấn đề | Ảnh hưởng Mobile |
|---|---|---|---|
