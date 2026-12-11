# Phase 3a — Nền FE dùng chung và slice Sản phẩm

Ngày: 2026-12-11. Trạng thái: hoàn tất, đã commit và push (BE 50d0f52).

## Tài liệu đã đọc & ràng buộc áp dụng

(Bổ sung khi rà soát tài liệu theo skill ngày 2026-12-11.)

- `CLAUDE.md`, `README.md`, `All_api.md`, `docs/PO_RESTRUCTURE_PLAN.md`, `docs/PHASE_1_CONTEXT_SECURITY.md` (mục "Còn lại"), `docs/PHASE_1_3_GROUP_CONTEXT.md`, `docs/PHASE_2_MASTER_DATA.md`, `docs/API_MOBILE_COMPATIBILITY.md`.
- Skill: `SKILL.md`, `SKILL_PO_DMS.md` (Phase 3 vertical slice), `SKILL_BE_MOBILE.md`, `SKILL_Tester.md`, `skill_UIUX.md` (mục 3 Design system).
- Backend `backend_YourDMS` commit `9f52f58`: `ProductEndpoints.cs`, `OutletEndpoints.cs`, `PriceEndpoints.cs`, `CustomFieldService.cs`.
- Ràng buộc: di chuyển theo slice, không Big Bang; BE là nơi quyết định quyền (FE ẩn nút chỉ là trải nghiệm); API chỉ additive; danh sách phân trang 50/100/200.

## Phạm vi đã chốt (người dùng đồng ý cả 5 điểm)

1. Phase 3 chia nhỏ: **3a** = component nền dùng chung + slice 1 (Sản phẩm), kèm 4 việc dời từ Phase 1.3/2. Các slice sau (Khách hàng/điểm bán, Bảng giá, Đơn hàng, Tồn kho, Field force, CRM, Báo cáo) làm thành phase con 3b, 3c...
2. State riêng theo màn hình chỉ áp dụng cho màn đã chuyển (Sản phẩm, tab Bảng giá). Màn khác giữ `state.pageData`... đến slice của nó.
3. Fail-closed khi chưa có ma trận quyền: chặn hành động ghi (create, update, delete, restore, approve); quyền xem và xuất giữ như cũ.
4. Lọc theo trường tùy chỉnh: chữ "chứa" (bỏ dấu), select/multiselect/boolean "bằng", số và ngày khoảng từ–đến (gồm hai đầu). Chỉ trường `filterable`. Điểm bán lọc trong bộ nhớ sau các bộ lọc thường.
5. Chế độ tập đoàn: form trong popup mở ở dạng chỉ xem (khóa ô nhập, ẩn nút lưu, gợi ý chọn công ty con).

Workflow stepper và audit timeline dời sang slice Đơn hàng (nơi dùng thật).

## Thay đổi

### Backend (`backend_YourDMS`, chỉ thêm, không đổi semantics cho Mobile)

| File | Thay đổi |
|---|---|
| `Modules/Catalog/Services/CustomFieldQuery.cs` (mới) | Đọc `cf.<key>`, `cf.<key>.from`, `cf.<key>.to`, `sortBy=cf.<key>`; chỉ trường đang dùng, lọc chỉ trường `Filterable`; chế độ tập đoàn gộp định nghĩa theo mã như API schema; giá trị trống luôn nằm cuối khi sắp xếp. Không có tham số `cf.*` thì không truy vấn thêm. |
| `Modules/Catalog/ProductEndpoints.cs` | `GET /api/dms/products` áp dụng lọc/sắp xếp cf; `total` phản ánh kết quả đã lọc. |
| `Modules/Network/OutletEndpoints.cs` | `GET /api/dms/outlets` như trên. Không có tham số cf thì giữ đường truy vấn DB cũ; có thì nạp danh sách đã lọc thường rồi lọc trong bộ nhớ. |
| `Modules/Catalog/PriceEndpoints.cs` | `GET /api/dms/prices` thêm `companyId` mỗi dòng. |
| `YourDms.Api.Tests/IndustryProfileAndCustomFieldTests.cs` | Test `CustomFieldFilterAndSort_OnProductsAndOutlets`. |

### Frontend

| File | Thay đổi |
|---|---|
| `public/js/view-state.js` (mới) | `getViewState(key, defaults)` gắn với workspace (đổi công ty/tập đoàn nhận object mới), `resetViewStates()`, `buildListQuery(view, extra)` (phân trang 50/100/200, tìm kiếm, `sortBy` cột `customFields.<mã>` → `cf.<mã>`, bộ lọc cf), `customFieldFilterEntries`, `toServerSortKey`. |
| `public/js/permission-guard.js` (mới) | `data-perm="resource:action"` gỡ nút thiếu quyền (fail-closed khi khai báo rỗng); `data-write-action` gỡ ở chế độ tập đoàn; form trong popup ở tập đoàn chuyển chỉ xem (kể cả nút lưu đã chuyển lên header bằng `form="..."`); `data-allow-in-group` để giữ form lọc/xuất. |
| `public/js/core.js` | `showModal` gọi `applyPermissionGuard(modalRoot)`; `hasPermission` fail-closed với hành động ghi khi thiếu ma trận; `api()` đánh dấu lỗi mất kết nối (`isNetworkError`). |
| `public/js/ui-table.js` | `renderDataTable` nhận `viewState` (sắp xếp ghi vào state của màn hình); `trashFilterOptions(..., view)`; bảng ẩn thao tác ghi khi thiếu ma trận quyền; nút "Chỉnh sửa" trong chi tiết bản ghi khai báo `data-write-action` và `data-perm` theo `options.permResource`; component mới: `statePanelHtml`/`showStatePanel`/`showLoadError` (loading, empty, error, offline + thử lại), `showErrorSummary` (tóm tắt lỗi form), `customFieldFilterBarHtml`/`bindCustomFieldFilterBar`/`readCustomFieldFilters` (bộ lọc theo metadata, tự dời vào trong màn hình khi sát mép phải). |
| `public/js/views-commerce.js` | Màn Sản phẩm dùng `getViewState("products")`, bộ lọc trường tùy chỉnh, khung lỗi/offline có thử lại, tóm tắt lỗi form; nút xóa biến thể khai báo thao tác ghi. Tab Bảng giá dùng `getViewState("prices")` cho loại đơn/Vùng/Miền/NPP xem nhanh (trước đây nằm ở state toàn cục, dùng chung `selectedOrderType` với màn Đơn hàng và mang sang công ty khác) và sửa `permissionKey` → `permResource: "prices"` (trước đây nút Xóa không kiểm tra quyền). |
| `public/js/views-distribution.js` | Điểm bán (danh sách chính thức): bộ lọc trường tùy chỉnh và sắp xếp cột cf phía server; khung lỗi/offline. State riêng của màn này làm ở slice Điểm bán. |
| `public/app.js` | `resetViewStates()` khi điều hướng, đổi tab, đăng xuất; guard trang (`lockForms: false`) sau khi render. |
| `public/styles.css` | Khung trạng thái, tóm tắt lỗi, bảng bộ lọc, gợi ý chế độ tập đoàn. |

## Kiểm thử

- BE: 61/61 (`dotnet test`), gồm test mới lọc chữ bỏ dấu, select, khoảng số, khoảng ngày, kết hợp điều kiện, bỏ qua trường không filterable/không tồn tại, sắp xếp hai chiều với giá trị trống cuối, `total` đã lọc, lọc boolean và sắp xếp chữ ở điểm bán, `companyId` bảng giá.
- FE: 131/131 (`npm test`), thêm `tests/view-state.test.js`, `tests/permission-guard.test.js`, `tests/custom-field-filter.test.js`, helper `tests/helpers/fake-element.js`.
- `node --check` toàn bộ `server.js`, `public/app.js`, `public/js/*.js`; `GET /healthz` trả 200.
- Trình duyệt (BE local trên database tạm, dữ liệu mẫu): lọc "Hạng chất lượng = A" ra 2/7 sản phẩm, nút hiện "Bộ lọc (1)"; bấm cột trường tùy chỉnh sắp xếp phía server (B, A, A rồi các dòng trống); chế độ tập đoàn: cột Công ty ở Sản phẩm và Bảng giá, không có nút Thêm/Sửa/Xóa/Thiết lập bảng giá, chi tiết không có nút Chỉnh sửa, popup Biến thể khóa lựa chọn, ẩn "Lưu & sinh biến thể", hiện gợi ý chọn công ty con. Không có lỗi console mới.

### Test cũ phải chỉnh (ghi rõ theo quy tắc)

- `tests/audit-and-edit-ui.test.js` (2 test) và `tests/distributor-form-e2e.test.js`: fixture trước đây không có ma trận quyền và dựa vào hành vi "thiếu ma trận = được ghi". Theo quyết định 3, fixture cấp quyền tường minh `"*"`; nội dung kiểm tra giữ nguyên.
- `tests/combo-promo-and-ui.test.js`: regex yêu cầu `state.pageNumber = 1` trong `onServerSearch`, nay chấp nhận cả `view.pageNumber = 1` (màn đã chuyển state riêng). Ý nghĩa kiểm tra (về trang 1 khi tìm kiếm) giữ nguyên.

## Defect còn lại và rủi ro

- Lọc theo trường tùy chỉnh ở điểm bán chạy trong bộ nhớ: ổn với dữ liệu hiện tại, cần cột/chỉ mục riêng nếu một công ty có hàng trăm nghìn điểm bán.
- Bộ lọc "Phân loại" (đơn/gốc/biến thể/combo) ở màn Sản phẩm vẫn lọc trên trang hiện tại như trước; chuyển sang server ở lần sửa slice tiếp theo nếu cần.
- Fail-closed hành động ghi: người dùng không phải Admin mà BE không trả ma trận quyền sẽ không thấy nút ghi (BE vẫn là nơi quyết định). Đây là thay đổi hành vi đã được chốt.
- Ở chế độ tập đoàn mọi form trong popup bị khóa. Form chỉ đọc mới thêm cần khai báo `data-allow-in-group`.
- Các màn chưa chuyển vẫn đọc `state.pageData`/`state.filters` dùng chung.

Cập nhật 2026-12-11 (rà soát theo skill): bộ lọc "Phân loại" ở Sản phẩm dồn sang Phase 3c; lọc cf trong bộ nhớ ở điểm bán dồn sang Phase 4 (đo tải); các màn chưa chuyển chuyển trong slice 3c–3h và gỡ state chung ở 3i. Xem [PHASE_ROADMAP.md](./PHASE_ROADMAP.md).

## Báo cáo tương thích API bắt buộc

| Mục | Kết quả |
|---|---|
| Web FE impact | Bộ lọc/sắp xếp trường tùy chỉnh phía server ở Sản phẩm và Điểm bán; cột Công ty ở Bảng giá. |
| Mobile impact | Không. Tham số `cf.*` và `companyId` là additive; không gửi tham số thì truy vấn như cũ. |
| Backward compatibility | Không đổi field, status, header; `total` chỉ khác khi có lọc `cf.*`. |
| Version/migration | Không có migration. |
| Offline/retry/idempotency | Chỉ API đọc; không ảnh hưởng. |
| Contract test | `CustomFieldFilterAndSort_OnProductsAndOutlets` (BE); `tests/custom-field-filter.test.js`, `tests/view-state.test.js`, `tests/permission-guard.test.js` (FE). |
| Rollback | Revert commit BE `50d0f52` và FE `9f91f2c`. |
| Quyết định cần người dùng | Không còn (5 điểm đã chốt). |

## Phase tiếp theo

Phase 3b — slice Khách hàng/điểm bán: chuyển Điểm bán, NPP sang `getViewState`, bộ lọc cf cho bản nháp, guard `data-perm` cho nút trên trang.
