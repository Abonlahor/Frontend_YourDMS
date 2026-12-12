# Phase 3i: Slice Quản trị và dọn state toàn cục

Ngày: 2026-12-12. Trạng thái: hoàn tất code và kiểm thử. BE đã commit và push (`e103610`). FE đã commit và push sau khi người dùng xác nhận (`b57f91c`).

## Tài liệu đã đọc & ràng buộc áp dụng

- `CLAUDE.md`, `README.md`, `All_api.md`, `docs/PHASE_ROADMAP.md` (mục Phase 3i và việc dồn từ 1.2c, 3a, 3d, 3e, 3f, 3g, 3h), `docs/PO_RESTRUCTURE_PLAN.md`, `docs/PHASE_3_FE_FOUNDATION.md` (state riêng, permission guard, `data-allow-in-group`), `docs/PHASE_3E_INVENTORY.md` (serial, min/max), `docs/PHASE_3H_REPORTS_AUTOMATION.md` (quyền xuất kèm hành vi cũ), `docs/API_MOBILE_COMPATIBILITY.md`.
- Skill: `SKILL.md`, `SKILL_PO_DMS.md`, `SKILL_BE_MOBILE.md` (chỉ additive; Mobile không gửi serial vẫn chạy như cũ), `SKILL_Tester.md`, `skill_UIUX.md` (khung lỗi, lỗi tại field, giữ dữ liệu đã nhập, chống bấm trùng, fail-closed).
- Backend `backend_YourDMS` `main` tại `8d67cd9`: `Modules/SalesGt/SalesOperationsEndpoints.cs`, `Modules/Inventory/StockExtEndpoints.cs`, `Modules/Inventory/InventoryStockService.cs`, `Modules/Reporting/DataTransferEndpoints.cs`, `Modules/Platform/PlatformEndpoints.cs`, `Modules/Platform/DynamicMenuEndpoints.cs`, `Modules/Platform/TenantContext.cs`.

## Hiện trạng trước phase

- `state` trong `core.js` còn các trường danh sách dùng chung `pageData`, `pageNumber`, `pageSize`, `search`, `sortBy`, `sortDir`, `status`, `filters`. `app.js` reset chúng khi đổi trang, đổi tab, đăng xuất, đổi công ty. `withDeletedQuery`, `trashFilterOptions`, `renderDataTable` lấy `state` làm giá trị dự phòng.
- Các màn quản trị (`views-crm-admin.js`): Cấu hình công ty, Trường tùy chỉnh, Vai trò, Danh mục ngành, Tập đoàn & công ty, Người dùng, Nhật ký vẫn đọc/ghi state chung.
  - Lỗi tải hiện chữ đỏ, không có "Thử lại". Danh sách công ty và quy trình sell-out bị nuốt lỗi, hiện bảng rỗng.
  - Nút ghi không khai báo quyền. Form lỗi chỉ có một dòng chung. Không chống bấm trùng.
  - Nhật ký tự cộng trừ số trang.
  - Màn Người dùng và Nhật ký trả trang trắng khi tài khoản không phải quản trị.
- Menu động (`views-dynamic-menu.js`):
  - Lỗi tải hiện chữ đỏ. Nút ghi hiện cả ở chế độ tập đoàn, trong khi BE trả `403`.
  - Xóa một mục không hỏi xác nhận, đặt lại mặc định cũng không hỏi.
  - Lỗi form không gắn tại field.
- Việc dồn 3e:
  - Phiếu trả hàng không hoàn serial. Serial đã xuất giữ `Issued`.
  - Ngưỡng min/max không sửa/xóa được, vì BE chưa có API.
- Việc dồn 3h: CSV `data-transfer` các thực thể ngoài chấm công tổng hợp chỉ cần quyền xem.

## Quyết định người dùng (chốt 2026-12-12 trong thread Phase 3i)

Người dùng trả lời "đồng ý" cho cả 4 đề xuất:

1. **Giữ `state.tab` và `state.territoryTab` làm bộ chọn tab.** Chỉ gỡ các trường danh sách dùng chung.
2. **Hoàn serial khi trả hàng (chỉ BE, web chưa có màn trả hàng).**
   - Dòng phiếu trả nhận `serialNumbers` (tùy chọn), lưu ở cột mới.
   - Duyệt phiếu đưa serial từ `Issued` về `InStock` tại kho trả.
   - Serial sai trả `400` ngay khi tạo phiếu.
   - Mobile không gửi serial giữ hành vi cũ.
3. **Mọi CSV `data-transfer` cần `<resource>:export`.** Nhân sự chưa gán quyền tường minh nào giữ hành vi cũ.
4. **Ngưỡng min/max:** `PUT` cần `inventory:update`. `DELETE` là xóa mềm (`IsActive = false`) và cần `inventory:delete`. Chế độ tập đoàn trả `409`.

## Thay đổi

### Backend (`backend_YourDMS`, commit `e103610`)

- **Phiếu trả hàng:** `SalesReturnLine` thêm `SerialNumbersJson`. Trường này không trả trong JSON; client đọc qua thuộc tính `serialNumbers`.
  - Tạo phiếu, với mỗi dòng có serial:
    - Chuẩn hóa danh sách.
    - Sản phẩm phải theo dõi serial.
    - Số serial bằng số lượng quy đổi nguyên.
    - Không trùng giữa các dòng.
    - Mỗi serial phải tồn tại ở trạng thái `Issued` cùng công ty và sản phẩm.
    - Lỗi trả `400` với key `lines[i].serialNumbers`.
  - Duyệt phiếu: đưa serial về `InStock` tại kho/NPP trả (`IssueReferenceType = SalesReturn`, `OutletId = null`). Serial đã đổi trạng thái giữa lúc tạo và duyệt trả `409` và không ghi gì.
- **Ngưỡng min/max:** thêm `PUT /api/dms/inventory/min-max-rules/{id}` (lỗi theo field `minValue`, `maxValue`, `effectiveTo`, `distributorId`, `productId`) và `DELETE /{id}` (xóa mềm, `204`). Cả hai theo quyền và trả `409` ở chế độ tập đoàn.
- **Xuất CSV:** `GET /data-transfer/{entity}/export` áp `HasExportOrLegacyAsync` cho mọi thực thể, thiếu quyền trả `403`.
- **Database:** cột `SalesReturnLines.SerialNumbersJson`.
  - Migration `20261212070531_AddSalesReturnLineSerials`.
  - Script nâng cấp Postgres `database/postgres/upgrades/20261212_phase3i_sales_return_serials.sql`.
  - `yourdms_schema.sql` đã cập nhật.
- **Test mới:** `AdminInventoryPhase3iTests.cs` (3 test).

### Frontend

- `core.js`, `app.js`, `ui-table.js`:
  - Gỡ `pageData`, `pageNumber`, `pageSize`, `search`, `sortBy`, `sortDir`, `status`, `filters` khỏi `state` và các chỗ reset trong `app.js`.
  - `withDeletedQuery(url, isDeleted = false)` không đọc state chung.
  - `trashFilterOptions` thiếu `view` dùng object tạm.
  - `renderDataTable` chỉ ghi sắp xếp vào `viewState`.
- `views-crm-admin.js`:
  - **Cấu hình công ty:**
    - Lượt tải có tín hiệu hủy; lỗi tải hiện khung lỗi kèm "Thử lại".
    - Nút lưu, gói phân hệ, quy trình sell-out, thêm tiền tệ khai báo `settings:update`; nút quét hủy đơn khai báo `orders:update`.
    - Form kiểm tra `validateCompanySettingsInput` (giới hạn giống ô nhập), lỗi tại field kèm khối tóm tắt, chống bấm trùng.
    - Tiền tệ: lỗi tại field, xóa chống bấm trùng, thao tác dòng ẩn khi thiếu quyền.
    - Bảng quy trình sell-out (việc dồn 3d):
      - Lỗi tải hiện khung lỗi; `409` (chưa bật phân hệ) hiện thông báo.
      - Tên bước bắt buộc, tối đa 150 ký tự (`validateWorkflowSteps`), lỗi tại ô `steps[i].stepName`.
      - Không tự lấy tên cũ khi ô trống.
  - **Trường tùy chỉnh:** state riêng `custom-fields` (entity, trang, tìm kiếm, thùng rác); khung lỗi; nút khai báo `settings:update`; chống bấm trùng lưu/xóa/lưu hiện-ẩn trường chuẩn.
  - **Vai trò:** state riêng `roles`; khung lỗi; nút khai báo `roles:create`/`roles:update`; form vai trò và gán vai trò có lỗi tại field; chống bấm trùng.
  - **Danh mục ngành:** state riêng `industry-profiles`; khung lỗi.
  - **Tập đoàn & công ty:**
    - State riêng `companies`; bỏ `compViewMode` không dùng.
    - Lỗi tải danh sách công ty hiện khung lỗi. Lỗi tải danh sách tập đoàn vẫn coi là không có tập đoàn, vì tài khoản công ty con bị cách ly.
    - Form công ty, cấp quyền đa công ty, chính sách tập đoàn, tạo tập đoàn có lỗi tại field và chống bấm trùng.
    - Nút chính sách tập đoàn chỉ hiện cho quản trị nền tảng hoặc quản trị đúng tập đoàn, giống BE.
  - **Người dùng:** state riêng `users`; tài khoản không phải quản trị thấy thông báo thay vì trang trắng; khung lỗi; tài khoản mới kiểm tra `validateNewUserInput` (tên 3–100, mật khẩu 12–256 ký tự); lỗi tại field; chống bấm trùng.
  - **Nhật ký:**
    - State riêng `audit-logs`.
    - Mở cho quản trị hoặc `audit:view`, giống BE; không đủ quyền thấy thông báo.
    - Phân trang chuẩn 50/100/200.
    - Bộ lọc là form `data-allow-in-group`, kiểm tra `validateAuditFilters` (ngày bắt đầu không sau ngày kết thúc).
    - Khung lỗi.
- `views-dynamic-menu.js`:
  - Chế độ tập đoàn và tài khoản không phải quản trị thấy thông báo, không gọi API (BE trả `403`).
  - Nút ghi khai báo `data-write-action`.
  - Form kiểm tra `validateMenuItemInput`, lỗi tại field kèm tóm tắt, giữ dữ liệu đã nhập.
  - Xóa một mục và đặt lại mặc định hỏi xác nhận; mọi thao tác ghi chống bấm trùng.
  - Lỗi tải hiện khung lỗi.
- `views-inventory.js` (việc dồn 3e):
  - Bảng ngưỡng min/max có thao tác Sửa và Xóa, ẩn theo quyền và ở chế độ tập đoàn.
  - Form sửa dùng chung form thêm, có ngày kết thúc và lỗi tại field, gọi `PUT` theo id.
  - Xóa hỏi xác nhận rồi gọi `DELETE`.
  - `validateMinMaxInput` kiểm tra ngày kết thúc không trước ngày bắt đầu.
- **Rà `data-allow-in-group`:**
  - Ở chế độ tập đoàn, popup chính sách tập đoàn và tạo tập đoàn được giữ thao tác, vì BE không chặn hai thao tác cấp tập đoàn này. Bộ lọc nhật ký cũng được giữ.
  - Các popup ghi theo công ty vẫn chuyển chỉ xem: công ty, vai trò, tiền tệ, trường tùy chỉnh, người dùng.

## File/API ảnh hưởng

- **FE:**
  - Mã: `public/js/core.js`, `public/app.js`, `public/js/ui-table.js`, `public/js/views-crm-admin.js`, `public/js/views-dynamic-menu.js`, `public/js/views-inventory.js`.
  - Test: `tests/admin-state-slice.test.js` (mới), `tests/view-state.test.js`, `tests/trash-restore-rbac.test.js`, `tests/navigation-modals-and-buttons-audit.test.js`.
  - Tài liệu: `README.md`, `All_api.md`, `CLAUDE.md`, `docs/PHASE_3I_ADMIN_STATE.md`, `docs/PHASE_ROADMAP.md`, `docs/PO_RESTRUCTURE_PLAN.md`, `docs/API_MOBILE_COMPATIBILITY.md`.
- **BE:**
  - Mã: `ExtendedEntities.cs`, `SalesOperationsEndpoints.cs`, `StockExtEndpoints.cs`, `DataTransferEndpoints.cs`.
  - Migration `AddSalesReturnLineSerials` và snapshot.
  - SQL: `database/postgres/upgrades/20261212_phase3i_sales_return_serials.sql`, `database/postgres/yourdms_schema.sql`.
  - Test: `AdminInventoryPhase3iTests.cs`.
  - Tài liệu: `Main/README.md`, `Main/All_api.md`, `docs/ARCHITECTURE.md`.

## Kiểm thử

- **BE:** `dotnet test` 85/85 đạt. Thêm 3 test:
  - Trả hàng hoàn serial về kho, kiểm tra serial khi tạo phiếu (sai số lượng, trùng, chưa xuất, sản phẩm không theo dõi serial), phiếu không gửi serial giữ hành vi cũ.
  - Sửa/xóa ngưỡng min/max theo quyền và chặn ở chế độ tập đoàn.
  - Xuất CSV mọi thực thể cần quyền export; nhân sự chưa gán quyền giữ hành vi cũ.
- **FE:** `node --check` các file đã sửa và `server.js`, `app.js`, `core.js`. `npm test` 198/198 đạt; thêm `tests/admin-state-slice.test.js` (9 test), trong đó có test tĩnh chặn `state.<trường danh sách>` trong `public/app.js` và `public/js/*.js`.
- **Test cũ đã sửa** theo đặc tả mới, đúng quyết định 1 và theo BE:
  - `view-state.test.js`: kiểm tra `state` không còn `pageNumber`.
  - `trash-restore-rbac.test.js`: cờ thùng rác qua state riêng.
  - `navigation-modals-and-buttons-audit.test.js`: menu động cần tài khoản quản trị.
- **Server:** `GET /healthz` trả 200 ở cổng 3999.
- **Chưa kiểm tra trên trình duyệt với BE thật**, vì BE local không chạy trong phiên này. Các màn quản trị, menu động, sửa/xóa min/max, chế độ tập đoàn và tài khoản thiếu quyền chuyển sang Phase 4.

## Defect còn lại và rủi ro

- Web chưa có màn phiếu trả hàng, nên chưa nhập serial trả lại được trên web; Mobile cần gửi `serialNumbers` để dùng tính năng này. Serial trả lại gắn vào kho trả, không giữ hạn bảo hành mới.
- Gate "gỡ state chung" kiểm tra tĩnh bằng biểu thức `state.<trường>`. Cách viết gián tiếp như `state["pageData"]` hay destructuring không bị chặn; hiện không có chỗ nào dùng.
- Màn Người dùng vẫn chỉ cho quản trị (BE `AdminOnly`). Nút "Cấu hình quyền" trong bảng người dùng không ẩn ở chế độ tập đoàn; popup vẫn chuyển chỉ xem.
- Thông báo mới chưa có bản dịch tiếng Anh riêng (hiển thị tiếng Việt khi chọn tiếng Anh).
- Danh sách vai trò, công ty, người dùng vẫn tải toàn bộ rồi tìm trong trình duyệt (BE chưa phân trang các API này); đo tải ở Phase 4.

## Báo cáo tương thích API bắt buộc

| Mục | Kết quả |
|---|---|
| Web/Mobile | `serialNumbers` trên dòng phiếu trả là tùy chọn; dòng trả về thêm `serialNumbers`. API mới `PUT`/`DELETE /inventory/min-max-rules/{id}`. **Đổi hành vi:** tài khoản có ma trận quyền nhưng thiếu `<resource>:export` nhận `403` khi xuất CSV `data-transfer`; phiếu trả có serial sai nhận `400`. |
| Migration | Thêm cột `SalesReturnLines.SerialNumbersJson` (nullable). Database Postgres đang chạy phải chạy `database/postgres/upgrades/20261212_phase3i_sales_return_serials.sql` hoặc EF migration `AddSalesReturnLineSerials` trước khi triển khai BE mới. |
| Idempotency | Không thêm thao tác cần `Idempotency-Key`. Duyệt phiếu trả lặp lại vẫn bị chặn theo trạng thái phiếu như trước. Web chống bấm trùng mọi thao tác ghi ở màn quản trị và min/max. |
| Contract test | `AdminInventoryPhase3iTests.cs` (BE), `admin-state-slice.test.js` (FE). Contract test payload Mobile cũ/mới dồn Phase 4. |
| Rollback | Revert commit BE `e103610` và commit FE `b57f91c`. Cột `SerialNumbersJson` để lại không ảnh hưởng (nullable); muốn gỡ hẳn thì chạy `Down` của migration. |

## Phase tiếp theo

Phase 4: QA, UAT và rollout. Việc dồn đã chép vào `PHASE_ROADMAP.md`, mục Phase 4:
- Mobile xác nhận quyền xuất CSV và serial trả hàng.
- Chạy script nâng cấp database.
- Màn phiếu trả hàng trên web (backlog).
- Bản dịch tiếng Anh cho thông báo mới.
- Đo tải danh sách quản trị.
- E2E với BE thật cho các màn quản trị, menu động và min/max.
