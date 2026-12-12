# Phase 3e — Slice Tồn kho

Ngày: 2026-12-12. Trạng thái: hoàn tất code và kiểm thử. BE đã commit và push (`daa2097`); FE đã commit và push sau khi người dùng xác nhận (giữ toàn bộ phần FE Serial và trường tùy chỉnh Kho, chốt 2026-12-12).

## Tài liệu đã đọc & ràng buộc áp dụng

- `CLAUDE.md`, `README.md`, `All_api.md`, `docs/PHASE_ROADMAP.md` (mục Phase 3e), `docs/PO_RESTRUCTURE_PLAN.md`, `docs/PHASE_3_FE_FOUNDATION.md`, `docs/PHASE_3C_PRICING_PROMO.md`, `docs/PHASE_3D_ORDERS_APPROVALS.md`, `docs/API_MOBILE_COMPATIBILITY.md`, `docs/MASTER_DATA_TARGET.md`.
- Skill: `SKILL.md`, `SKILL_PO_DMS.md`, `SKILL_BE_MOBILE.md` (API kho/lô dùng cho giao hàng và kiểm tồn trên Mobile: chỉ additive), `SKILL_Tester.md`, `skill_UIUX.md` (form dài trong trang, lỗi tại field, giữ dữ liệu, chống bấm trùng).
- Backend `backend_YourDMS` `main` tại `76d9db4`: `InventoryEndpoints.cs`, `WarehouseEndpoints.cs`, `StockExtEndpoints.cs`, `UomEndpoints.cs`, `OrderEndpoints.cs` (xuất kho đơn), `ProductEndpoints.cs`, `IndustryProfileCatalog.cs`, `Domain/Entities.cs`.
- Ràng buộc: database đã có dữ liệu, nên thay đổi DB chỉ là thêm cột cho phép NULL và bảng mới, có EF migration và script nâng cấp PostgreSQL chạy lại được.

## Quyết định người dùng (chốt 2026-12-11 trong thread Phase 3e)

Lộ trình ban đầu đề xuất để sau Serial/bảo hành và trường tùy chỉnh cho Kho. Người dùng đã đổi hai điểm này:

1. **Serial/bảo hành: làm luôn trong Phase 3e.** Lý do của người dùng: database đã có dữ liệu, để sau mới thêm cột thì rủi ro hơn. Phạm vi đã duyệt:
   - Sản phẩm có cờ "Theo dõi serial" và "Số tháng bảo hành". Ngành có năng lực `product.warranty` (Điện tử) tự bật theo dõi serial.
   - Bảng mới lưu từng serial.
   - Phiếu nhập thủ công phải nhập đủ serial; phiếu `Api` không bắt buộc.
   - Xuất kho đơn hàng tự gán serial nhập trước xuất trước, nên luồng Mobile không đổi.
   - Xuất kho quy đổi trên web chọn được serial hoặc để hệ thống tự gán.
   - Thêm tab tra cứu "Serial & bảo hành".
2. **Lô/HSD ở phiếu nhập: phương án A.** Phiếu nhập thủ công bắt buộc số lô và HSD với sản phẩm theo dõi lô, khi công ty bật FEFO. Phiếu đồng bộ hệ thống (`Api`) vẫn tự sinh lô như cũ.
3. **Trường tùy chỉnh cho Kho: làm luôn.** Dùng cơ chế `CustomFieldDefinition` của Phase 2 với entity `warehouse`, lưu trong cột JSON `CustomFieldsJson`.

Theo quy ước Phase 2, quy tắc bắt buộc chỉ chặn với client web (`X-Client-App: web`). Vì vậy quy tắc lô/HSD và serial ở điểm 1–2 áp dụng cho phiếu nhập thủ công tạo từ web. Mobile và client không gửi header này vẫn tạo phiếu như cũ. Serial gửi kèm, từ bất kỳ client nào, vẫn được kiểm tra trùng và đủ số lượng.

## Lỗi đã sửa

- BE: `PUT /api/dms/inventory/lots` (khai báo lô) chỉ cần quyền xem là ghi được, và không chặn ở chế độ tập đoàn.
- BE: xuất kho quy đổi ĐVT không kiểm tra phạm vi NPP, nên tài khoản NPP này xuất được kho của NPP khác.
- BE: xuất kho quy đổi và kiểm kê giảm tồn không trừ lô, nên tổng lô lệch tồn và FEFO sai. Kiểm kê tăng tồn cũng không ghi lô.
- BE: xuất kho quy đổi bấm hai lần trừ tồn hai lần (không có idempotency).
- BE: lỗi validation của kiểm kê trả theo key `quantity`, không khớp tên field `onHandQuantity`/`adjustmentNote`. Lỗi tạo kho/loại kho trả theo key `warehouse`, nay là `code`/`name`.
- FE: màn Kho & tồn kho đọc/ghi `state.pageData`, `state.search`, `state.selectedDistributorId`, `state.selectedWarehouseId` dùng chung, nuốt lỗi tải bằng `.catch(() => [])` (lỗi mạng hiện như "không có dữ liệu").
- FE: nút ghi ở màn tồn kho không khai báo `data-perm`, nên vẫn hiện ở chế độ tập đoàn và với tài khoản thiếu quyền. "Điều chỉnh kiểm kê" và "Ghi tăng tồn" cũng hiện với mọi người.
- FE: mọi popup tồn kho hiện lỗi một dòng chung, không có lỗi tại field, bấm nhanh hai lần gửi hai request.
- FE: bảng tồn kho tải toàn bộ tồn của NPP, không phân trang; phiếu nhập là popup dài; danh sách sản phẩm trong form chỉ có 50 SKU đầu.
- FE (việc dồn từ 3c): tab "Đơn vị tính & quy đổi" dùng `state.search`/`state.pageData` chung, chưa có khung lỗi, lỗi tại field và `data-perm` cho "Thêm ĐVT"/"Khai báo quy đổi".

## Thay đổi

### Backend (`backend_YourDMS`, commit `daa2097`)

| File | Thay đổi |
|---|---|
| `Modules/Inventory/InventoryStockService.cs` (mới) | Nghiệp vụ dùng chung: trừ lô FEFO, cộng phần tăng vào lô điều chỉnh, gán serial nhập trước xuất trước, tính hạn bảo hành (`WarrantyMonths`, dự phòng trường tùy chỉnh `warranty_months` của ngành Điện tử). |
| `Modules/Inventory/InventoryEndpoints.cs` | `GET /inventory`: thêm `warehouseId`, `productId`, `search`, `sortBy`/`sortDir`, `page`/`pageSize`. Chỉ trả dạng phân trang khi có `page`, không gửi thì vẫn trả mảng. Dòng có thêm `trackLotAndExpiry`, `trackSerial`. `PUT /inventory`: kiểm tra phạm vi NPP, trừ/cộng lô, giảm tồn sản phẩm serial thì chuyển serial sang `Adjusted`, nhận `lotNumber`/`expirationDate` tùy chọn. API mới `GET /inventory/serials`. |
| `Modules/Inventory/StockExtEndpoints.cs` | Khai báo lô bắt buộc `inventory:update`, chế độ tập đoàn trả `409`. |
| `Modules/Catalog/UomEndpoints.cs` | Xuất kho quy đổi: kiểm tra phạm vi NPP (`403`), nhận `Idempotency-Key` (lưu ở `StockMovement.ReferenceId`, không thêm bảng), trừ lô FEFO, nhận `serialNumbers`; phản hồi thêm `lotNumber`, `serialNumbers`, `replayed`. |
| `Modules/Inventory/WarehouseEndpoints.cs` | Kho: `customFields`, tìm kiếm, sắp xếp, lọc `cf.<mã>`; API mới `PUT /warehouses/{id}`; chế độ tập đoàn chặn ghi. Phiếu nhập: quy tắc lô/HSD và serial (web, nguồn `Manual`), ghi `StockSerial` khi ghi tăng tồn. |
| `Modules/SalesGt/OrderEndpoints.cs` | Xuất kho đơn dùng service chung; sản phẩm theo dõi serial tự gán serial cho điểm bán của đơn. Payload không đổi. |
| `Modules/Catalog/ProductEndpoints.cs`, `IndustryProfileCatalog.cs`, `IndustryProfileStore.cs` | Sản phẩm có `trackSerial`, `warrantyMonths` (ngành `product.warranty` tự bật serial; `PUT` không gửi thì giữ nguyên; tắt serial khi còn serial trong kho bị chặn). Entity `warehouse` cho trường tùy chỉnh và trường chuẩn của kho. |
| `Domain/Entities.cs`, `Data/YourDmsDbContext.cs`, migration `20261211135921_AddInventorySerialAndWarehouseCustomFields` | Cột NULL `DmsProducts.TrackSerial`, `WarrantyMonths`, `Warehouses.CustomFieldsJson`, `StockReceiptLines.SerialNumbersJson`; bảng `StockSerials`; chỉ mục `StockMovements (CompanyId, ReferenceType, ReferenceId)`. |
| `database/postgres/yourdms_schema.sql`, `database/postgres/upgrades/20261211_phase3e_inventory.sql` (mới) | Schema xuất lại; script nâng cấp database PostgreSQL đã có dữ liệu (`ADD COLUMN IF NOT EXISTS`, `CREATE TABLE/INDEX IF NOT EXISTS`, chạy lại an toàn). |
| `YourDms.Api.Tests/InventoryPhase3eTests.cs` (mới) | 6 test: FEFO và Idempotency-Key xuất kho, kiểm kê giữ tổng lô khớp tồn, quyền khai báo lô, lô/HSD bắt buộc với web và client cũ không bị chặn, serial nhập/xuất/tra cứu/bảo hành, trường tùy chỉnh kho và phân trang tồn. |
| `Main/README.md`, `Main/All_api.md`, `docs/ARCHITECTURE.md` | Ghi contract mới. |

### Frontend

| File | Thay đổi |
|---|---|
| `public/js/views-inventory.js` (mới) | Màn "Kho & tồn kho" chuyển từ `views-commerce.js`. Sáu tab: Tồn kho NPP, Phiếu nhập sell-in, Kho & loại kho, Lot/date & FEFO, **Serial & bảo hành** (mới), Min/max & cảnh báo. Mỗi tab dùng state riêng (`getViewState("inventory-*")`), lượt tải theo màn hình và khung lỗi có "Thử lại". Bảng tồn kho và bảng serial phân trang, tìm kiếm và sắp xếp phía server. Nút ghi khai báo `data-perm` và `data-write-action`; thao tác ghi chống bấm trùng (`createActionGuard`); lỗi hiện tại field kèm tóm tắt. Phiếu nhập là vùng làm việc trong trang: cột lô/HSD bắt buộc với sản phẩm theo dõi lô, ô serial cho sản phẩm theo dõi serial, lỗi theo từng dòng `lines[i].*`. Xuất kho quy đổi gửi một `Idempotency-Key` cho cả phiên form, chọn được serial trong kho. Kho có trường tùy chỉnh (form, cột, bộ lọc) và sửa kho. Tab ĐVT: `renderUomTab` với state riêng cho từng bảng. Hàm kiểm tra dùng chung: `validateReceiptInput`, `validateExportConvertInput`, `validateStockAdjustInput`, `validateMinMaxInput`, `parseSerialInput`. |
| `public/js/views-commerce.js` | Nhập màn tồn kho và tab ĐVT từ `views-inventory.js`. Nút "Thêm ĐVT" (`products:create`) và "Khai báo quy đổi" (`products:update`) khai báo `data-perm`. Form sản phẩm có "Theo dõi serial" (tự bật và khóa theo ngành `product.warranty`) và "Số tháng bảo hành" (`validateProductInventoryFields`). |
| `public/js/ui-table.js` | Thao tác `adjust-stock` cần quyền update, `post-receipt` cần quyền approve, cả hai ẩn ở chế độ tập đoàn. |
| `public/js/core.js` | `loadMasterDataSchema` nhận entity `warehouse`. |
| `public/js/views-crm-admin.js` | Quản trị trường tùy chỉnh có entity "Kho". |
| `tests/inventory-slice.test.js` (mới) | 6 test. |

## Kiểm thử

- BE: `dotnet test` 71/71, gồm 6 test mới `InventoryPhase3eTests`.
- FE: 165/165 (`npm test`), thêm 6 test. Đã chạy `node --check` cho các file đã sửa. `GET /healthz` trả 200.
- Trình duyệt, với BE local trên CSDL SQLite tạm có dữ liệu mẫu, tài khoản admin:
  - Tồn kho: bảng gửi `page`/`pageSize`, tìm kiếm và sắp xếp lên server.
  - Xuất kho quy đổi: bấm gửi hai lần liền chỉ có một `POST`; thông báo ghi đúng lô bị trừ.
  - Phiếu nhập: lưu khi thiếu lô/HSD hiện lỗi tại đúng dòng. Sau khi nhập đủ thì lưu được và ghi tăng tồn được.
  - Serial:
    - Tạo sản phẩm có serial và 12 tháng bảo hành.
    - Phiếu nhập thiếu serial báo "Cần nhập đủ 3 serial, hiện có 1". Nhập đủ thì ghi tăng tồn được.
    - Xuất kho quy đổi chọn serial `TV-A2`.
    - Tab Serial hiện `TV-A2` "Đã xuất", bảo hành đến 12/12/2027. Hai serial còn lại "Trong kho", bảo hành "Kích hoạt khi xuất kho".
  - Kho: sửa tên kho. Thêm trường tùy chỉnh "Nhiệt độ bảo quản" cho entity Kho; cột và ô nhập hiện ở màn Kho; tạo kho mới lưu đúng giá trị.
  - ĐVT: lưu trống hiện lỗi tại Mã và Tên; mã `LOC` đã có trong dữ liệu mẫu nên BE trả `409`, form không đóng (chưa xem kỹ nội dung lỗi hiển thị); khai báo quy đổi thành công.
  - Tab Lot/date, Min/max: tải không lỗi.
  - Sửa sau khi kiểm tra: ngày nhập/xuất và ngày bảo hành ở tab Serial ban đầu hiện chuỗi ISO thô, nay đã định dạng.
- Chưa kiểm tra trên trình duyệt: chế độ tập đoàn, tài khoản thiếu `inventory:update`/`inventory:approve` (đã có test FE ẩn thao tác và test BE `403`), xuất kho đơn hàng gán serial (đã có test BE), khai báo lô và thêm ngưỡng min/max.

## Defect còn lại và rủi ro

- Phiếu trả hàng (`sales-returns`) chưa hoàn serial về kho. Serial đã xuất giữ trạng thái `Issued`. Backlog, dồn Phase 4 (cần người dùng chốt có làm không).
- Idempotency của xuất kho quy đổi kiểm tra theo `StockMovement` đã ghi, nên hai request đến cùng lúc vẫn có thể cùng chạy. Web đã chặn bằng chống bấm trùng. Dồn Phase 4 (cân nhắc chỉ mục duy nhất).
- Xuất kho đơn hàng thiếu serial trong kho vẫn xuất (gán được bao nhiêu thì gán), để không chặn Mobile.
- Ngưỡng min/max chưa sửa/xóa được (BE chưa có API). Backlog.
- `GET /inventory` lọc/phân trang trong bộ nhớ sau khi tải tồn của NPP (`GET /inventory/serials` đã lọc và phân trang trong truy vấn DB). Danh sách phiếu nhập chưa phân trang phía server. Dồn Phase 4 (đo tải).
- Bảng kho chưa gán loại kho từ web (API `PUT /warehouses/{id}/types` đã có). Backlog.
- Database PostgreSQL đang chạy phải chạy `database/postgres/upgrades/20261211_phase3e_inventory.sql` hoặc EF migration trước khi triển khai BE mới.

## Báo cáo tương thích API bắt buộc

| Hạng mục | Web FE | Mobile | Cách bảo vệ |
|---|---|---|---|
| `GET /inventory` phân trang | gửi `page` | không gửi thì vẫn nhận mảng | additive |
| `PUT /inventory` key lỗi `onHandQuantity`/`adjustmentNote` | đọc key mới | **đổi key lỗi** (trước `quantity`) | chỉ ảnh hưởng nếu Mobile hiển thị lỗi theo key |
| `PUT /inventory/lots` cần `inventory:update` | ẩn nút khi thiếu quyền | **đổi hành vi**: thiếu quyền nhận `403` | cần owner Mobile xác nhận |
| Xuất kho quy đổi phạm vi NPP | không đổi | tài khoản NPP xuất kho NPP khác nhận `403` | đúng phân quyền |
| Xuất kho quy đổi `Idempotency-Key` | gửi | không gửi thì như cũ | additive |
| Phiếu nhập lô/HSD, serial | gửi | chỉ chặn với `X-Client-App: web` | client cũ chạy như cũ |
| Xuất kho đơn hàng | không đổi | payload không đổi | serial gán tự động |
| Sản phẩm `trackSerial`, `warrantyMonths`; kho `customFields` | gửi | không gửi thì giữ nguyên | additive |

| Mục | Kết quả |
|---|---|
| Web FE impact | Màn Kho & tồn kho dùng state riêng, phân trang phía server, guard quyền, lỗi tại field, phiếu nhập trong trang, tab Serial mới; tab ĐVT đã chuyển. |
| Mobile impact | Chỉ additive, trừ hai điểm siết quyền: khai báo lô cần `inventory:update`; key lỗi kiểm kê đổi tên. |
| Backward compatibility | Tham số và field mới đều tùy chọn; không gửi thì kết quả như cũ. |
| Version/migration | Migration `AddInventorySerialAndWarehouseCustomFields`: chỉ thêm cột NULL và bảng `StockSerials`. Script nâng cấp PostgreSQL chạy lại an toàn. |
| Offline/retry/idempotency | Xuất kho quy đổi nhận `Idempotency-Key`; web dùng một khóa cho cả phiên form. |
| Contract test | `InventoryPhase3eTests` (BE); `tests/inventory-slice.test.js` (FE). |
| Rollback | Revert commit BE `daa2097` và commit FE. Cột/bảng mới để lại không ảnh hưởng code cũ. |
| Quyết định cần người dùng | Không có quyết định mới; serial cho phiếu trả hàng là backlog Phase 4. |

## Phase tiếp theo

Phase 3f — slice Mạng lưới và lực lượng bán hàng theo [PHASE_ROADMAP.md](./PHASE_ROADMAP.md).
