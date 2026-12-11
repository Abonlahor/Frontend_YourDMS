# Phase 3c — Slice Bảng giá và Khuyến mãi

Ngày: 2026-12-11. Trạng thái: hoàn tất, đã commit và push (BE `06c868a`; FE gộp cùng 12 file tài liệu lộ trình, người dùng xác nhận 2026-12-11).

## Tài liệu đã đọc & ràng buộc áp dụng

- `CLAUDE.md`, `README.md`, `All_api.md`, `docs/PHASE_ROADMAP.md` (mục Phase 3c), `docs/PO_RESTRUCTURE_PLAN.md`, `docs/PHASE_3_FE_FOUNDATION.md`, `docs/PHASE_3B_PARTY.md`, `docs/API_MOBILE_COMPATIBILITY.md`, `docs/MASTER_DATA_TARGET.md`.
- Skill: `SKILL.md`, `SKILL_PO_DMS.md`, `SKILL_BE_MOBILE.md` (API dùng chung với Mobile chỉ additive), `SKILL_Tester.md`, `skill_UIUX.md` (không dùng popup cho quy trình dài, lỗi tại field, giữ dữ liệu).
- Backend `backend_YourDMS` `main` tại `de54df6` và nhánh `wip/be-chua-commit-20261211` (`14e4075`): `PriceEndpoints.cs`, `DataTransferEndpoints.cs`, `ProductEndpoints.cs`, `PromotionEndpoints.cs`, `ProductAttributeEndpoints.cs`.
- Ràng buộc: `GET /api/dms/prices`, `promotions/eligible`, `calculate-promotions` là API Mobile dùng khi lên đơn, chỉ thêm; không hard-code thêm Vùng/Miền.

## Quyết định người dùng (chốt 2026-12-11)

1. Lấy phần bảng giá trong nhánh dở `wip/be-chua-commit-20261211` vào `main`, viết lại trên `main` và có test. Phần viếng thăm (3f) và chấm công (3h) để nguyên trong nhánh.
2. Phạm vi giá giữ ba mức Vùng/Miền/Tất cả. Mô hình mở (theo cấp địa bàn bất kỳ hoặc nhóm khách hàng) để sau, khi có công ty thật cần; đã ghi vào việc dồn Phase 4.

## Lỗi đã sửa

- Lưu "Thiết lập bảng giá" trên web bị lỗi: form gửi `items[]` nhưng BE `main` chỉ nhận một SKU (thiếu `productId` nên trả lỗi "Sản phẩm đang hoạt động là bắt buộc").
- Nút Template/Nhập/Xuất CSV bảng giá gọi `data-transfer/prices` mà BE `main` không hỗ trợ (404).
- Form thiết lập giá và form CTKM chỉ thấy 50 SKU đầu: `GET /api/dms/products` không phân trang chỉ trả 50 dòng.
- Danh sách giá không phân trang, tìm kiếm chạy trên dữ liệu đã tải; CTKM và Thuộc tính đọc/ghi `state.pageData`, `state.search`, `state.pageNumber` dùng chung.
- Nút "Thiết lập bảng giá" chỉ kiểm tra `prices:update`, BE nay chấp nhận `prices:create` hoặc `prices:update`.
- Lỗi tải CTKM/Thuộc tính hiện chuỗi lỗi thô, không có thử lại; lỗi form CTKM chỉ hiện một dòng chung.
- Bộ lọc Phân loại ở màn Sản phẩm lọc trên trang hiện tại (việc dồn từ 3a): tổng số và phân trang không khớp bộ lọc.

## Thay đổi

### Backend (`backend_YourDMS`, commit `06c868a`)

| File | Thay đổi |
|---|---|
| `Modules/Catalog/PriceEndpoints.cs` | `PUT /api/dms/prices` nhận `items[]` (lấy từ nhánh dở): trùng SKU trong đợt, sản phẩm gốc, SKU không hoạt động trả 400; quyền `prices:create` hoặc `prices:update`; payload một SKU giữ nguyên (thiếu `unitPrice` hiểu là 0 như trước). `GET` thêm `page`, `pageSize`, `search` (không dấu theo SKU, tên, phạm vi), `sortBy`/`sortDir`; chỉ khi có `page` mới trả `{ total, page, pageSize, items }`. Dòng danh sách chuyển từ kiểu ẩn danh sang record `PriceListItem` cùng tên field. |
| `Modules/Reporting/DataTransferEndpoints.cs` | Template/export/import `prices` (lấy từ nhánh dở, đổi `TenantContext.TenantScope` thành `ResolvedTenantContext`): kiểm tra SKU, cấp Vùng/Miền, Miền thuộc Vùng, đơn giá, tiền tệ, ngày hiệu lực, trùng dòng; lỗi trả 422 theo dòng/cột. |
| `Modules/Catalog/ProductEndpoints.cs` | `GET /api/dms/products` thêm `kind=simple|template|variant|combo`. |
| `YourDms.Api.Tests/ProductVariantsTests.cs` | Test từ nhánh dở `BatchMultiSkuPricing_And_PriceCsvTemplateImportExport_WorkEndToEnd` và test mới `PriceList_PagingSearchSort_SinglePayload_AndProductKindFilter_Phase3c`. |
| `Main/README.md`, `Main/All_api.md`, `docs/ARCHITECTURE.md` | Ghi contract mới. |

### Frontend

| File | Thay đổi |
|---|---|
| `public/js/views-commerce.js` | Bảng giá: `getViewState("prices")` cho danh sách, phân trang, tìm kiếm, sắp xếp phía server (`buildListQuery` + phạm vi), khung lỗi có thử lại; "Thiết lập bảng giá" là vùng làm việc trong trang, lỗi tại field (hiệu lực, SKU) kèm tóm tắt, ô đơn giá sai được đánh dấu, chống bấm lưu hai lần; tìm SKU trong form không phân biệt dấu. Thuộc tính sản phẩm: `getViewState("product-attributes")`, thùng rác theo state riêng, khung lỗi, lỗi tại field. CTKM: `getViewState("promotions")`, form tạo/sửa là vùng làm việc trong trang, lỗi tại field cho 9 trường kèm tóm tắt, kiểm tra JSON điều kiện và ngưỡng SKU; đăng ký suất kiểm tra số suất tối đa tại field. Màn Sản phẩm gửi `kind` lên server. Hàm dùng chung: `fetchAllProducts`, `applyPriceListResult`, `validatePriceSetup`, `validatePromotionInput`, `validateAttributeInput`, `showFormApiError`. |
| `public/js/ui-table.js` | `openPageWorkspace`/`closePageWorkspace`: vùng làm việc trong trang thay popup cho form dài, có nút quay lại danh sách, áp permission guard (chế độ tập đoàn chỉ xem). |
| `public/styles.css` | Style `.page-workspace`, ô đơn giá lỗi. |
| `public/js/i18n.js` | 25 câu mới. |
| `tests/pricing-promo-slice.test.js` (mới) | 11 test. |
| `tests/combo-promo-and-ui.test.js` | Regex "tìm kiếm phía server phải về trang 1" chấp nhận state riêng tên khác (`priceView.pageNumber`); ý nghĩa giữ nguyên. |
| `tests/web-portal-rbac-and-ctkm-fixes.test.js` | Regex khối `<form id="price-form">` chấp nhận thuộc tính `novalidate` (form tự hiện lỗi tại field như các form Phase 3b); các kiểm tra nội dung giữ nguyên. |

## Kiểm thử

- BE: 64/64 (`dotnet test`), gồm 2 test bảng giá: lưu nhiều SKU, template/import lỗi 422/import hợp lệ/export CSV; payload một SKU, trùng SKU và sản phẩm gốc trả 400, `GET` không `page` vẫn là mảng, có `page` thì phân trang, sắp xếp theo đơn giá giảm dần, tìm "tra dao" ra "Trà đào", lọc `kind` đơn/gốc/biến thể.
- FE: 149/149 (`npm test`), thêm 11 test. `node --check` toàn bộ `server.js`, `public/app.js`, `public/js/*.js`; `GET /healthz` trả 200.
- Trình duyệt (BE local trên database tạm, dữ liệu mẫu, tài khoản admin): Bảng giá gửi `GET /api/dms/prices?page=1&pageSize=50&orderType=SellOut`; "Thiết lập bảng giá" mở trong trang, lưu khi chưa chọn SKU hiện "Có 1 lỗi cần kiểm tra"; chọn một SKU lưu được, bảng tăng từ 4 lên 5 dòng. CTKM: lưu form trống hiện 3 lỗi tại field (mã, tên, tỷ lệ giảm); nhập đủ thì tạo được CTKM. Chế độ tập đoàn: CTKM, Bảng giá, Thuộc tính không có nút ghi, có cột Công ty, banner chỉ đọc. Không có lỗi console.
- Chưa kiểm tra trên trình duyệt: hiển thị lỗi nhập CSV bảng giá theo dòng/cột (đã có test BE trả 422 và component nhập dữ liệu dùng chung từ trước); tài khoản không phải Admin chỉ có `prices:update`.

## Defect còn lại và rủi ro

- `GET /api/dms/prices` lọc, tìm, sắp xếp, phân trang trong bộ nhớ sau khi tải toàn bộ giá còn hiệu lực theo phạm vi; danh mục sản phẩm tải tối đa 2.000 SKU (giới hạn có sẵn của BE). Dồn sang Phase 4 (đo tải).
- Tab "Đơn vị tính & quy đổi" vẫn dùng `state.search`/`state.pageData` chung; thuộc slice Tồn kho, dồn sang Phase 3e.
- Mô hình phạm vi giá mở (quyết định 2): dồn sang Phase 4 dưới dạng backlog chờ nhu cầu.
- Nút "Đăng ký outlet" (CTKM) hiện theo `promotions:update`; trước đây code cũng cho `outlets:update` nhưng bảng đã ẩn theo `promotions:update` từ Phase 3a, hành vi không đổi.
- Phần viếng thăm và chấm công trong nhánh `wip/be-chua-commit-20261211` vẫn chưa lấy (đã ghi ở mục việc dồn của Phase 3f, 3h). Nhánh vẫn giữ nguyên trên remote.

## Báo cáo tương thích API bắt buộc

| Hạng mục | Web FE | Mobile | Cách bảo vệ |
|---|---|---|---|
| `PUT /prices` `items[]` | dùng | không đổi (payload một SKU) | additive; một SKU trả bản ghi như cũ |
| `GET /prices` `page/search/sortBy` | dùng | không gửi | không có `page` thì vẫn trả mảng, cùng thứ tự |
| `GET /prices` dòng dữ liệu | — | — | record `PriceListItem` giữ đúng tên field cũ |
| `data-transfer/prices` | dùng | không dùng | API mới |
| `GET /products?kind=` | dùng | tùy chọn | không gửi thì như cũ |
| Header, status | không đổi | không đổi | — |

| Mục | Kết quả |
|---|---|
| Web FE impact | Lưu bảng giá chạy lại được; danh sách giá phân trang phía server; form giá/CTKM trong trang. |
| Mobile impact | Không. `GET /prices` không `page`, `promotions/eligible`, `calculate-promotions` không đổi. |
| Backward compatibility | Chỉ thêm. `PUT /prices` một SKU giữ hành vi, kể cả thiếu `unitPrice` (hiểu là 0). |
| Version/migration | Không có migration. |
| Offline/retry/idempotency | `PUT /prices` lặp tạo thêm dòng giá như trước (giá mới nhất theo `EffectiveFrom`/`CreatedAt` được dùng); web chặn bấm lưu hai lần. Import CSV cập nhật dòng trùng tổ hợp thay vì tạo thêm. |
| Contract test | `PriceList_PagingSearchSort_SinglePayload_AndProductKindFilter_Phase3c`, `BatchMultiSkuPricing_And_PriceCsvTemplateImportExport_WorkEndToEnd` (BE); `tests/pricing-promo-slice.test.js` (FE). |
| Rollback | Revert BE `06c868a` (web lưu bảng giá sẽ lỗi lại như trước) và commit FE của phase này. |
| Quyết định cần người dùng | Không có quyết định mới. |

## Phase tiếp theo

Phase 3d — slice Đơn hàng và Phê duyệt theo [PHASE_ROADMAP.md](./PHASE_ROADMAP.md).
