# Phase 2 — Master data đa ngành (thiết kế 2a và báo cáo kết quả)

Trạng thái: **hoàn tất**, đã commit và push (BE `9f52f58`, FE `fe63a7c`). Ngày lập: 2026-12-11. Phần đầu là thiết kế 2a, kết quả ở mục "Báo cáo kết quả".

## Tài liệu đã đọc & ràng buộc áp dụng

(Bổ sung khi rà soát tài liệu theo skill ngày 2026-12-11.)

- `CLAUDE.md`, `README.md`, `All_api.md`, `docs/PO_RESTRUCTURE_PLAN.md`, `docs/MASTER_DATA_TARGET.md`, `docs/API_MOBILE_COMPATIBILITY.md`, `docs/PHASE_1_3_GROUP_CONTEXT.md`.
- Skill: `SKILL.md`, `SKILL_PO_DMS.md`, `SKILL_BE_MOBILE.md`, `SKILL_Tester.md`, `skill_UIUX.md` (mục 5 Đa ngành).
- Backend `backend_YourDMS` commit `fabc9f2`/`e45b555`: entity `DmsProduct`, `Outlet`, `CompanySettings`, `ProductEndpoints.cs`, `OutletEndpoints.cs`, `DataTransferEndpoints.cs`, `AuditEntries`.
- Ràng buộc: không hard-code ngành trong FE (bỏ `PRODUCT_INDUSTRY_OPTIONS`); API chỉ additive; không bắt Mobile gửi field chỉ có trên Web (trường bắt buộc chỉ chặn với `X-Client-App: web`); fail-closed khi không tải được schema.

## Quyết định đã chốt

| # | Nội dung | Trạng thái |
|---|---|---|
| 1 | Phase 2 sửa, commit, push cả `backend_YourDMS`; không đụng các file người khác đang sửa dở | Đã chốt |
| 2 | Ba industry profile đầu tiên: FMCG/F&B (mặc định), Dược phẩm, Vật liệu xây dựng | Đã chốt |
| 3 | Entity làm trước: Product (sản phẩm) và Outlet (điểm bán) | Đã chốt (người dùng giao Claude quyết) |
| 4 | Lưu giá trị trường tùy chỉnh bằng cột JSON trên từng bảng | Đã chốt (người dùng giao Claude quyết) |
| 5 | Chế độ tập đoàn (quyền đọc, phân hệ, nhãn công ty) | Đã làm ở Phase 1.3; tập đoàn chỉ thấy phân hệ mà ít nhất một công ty con bật |
| 6 | Tách mục 5 thành Phase 1.3, làm trước Phase 2 | Đã chốt |

## Hiện trạng (đối chiếu `backend_YourDMS` commit `fabc9f2`, chỉ đọc)

- Chỉ `ProductAttribute.Industry` (chuỗi tự do, tối đa 80 ký tự). Không có industry profile, không có custom field.
- `Outlet` cứng `Channel = "GT"`, `ChainId`, `DistributorId`, `ProvinceCode`/`WardCode`/`Province`/`District`/`Ward`.
- `CompanySettings` có `GtGpsRadiusMeters`, `MtGpsRadiusMeters`, `EditableOutletFieldsJson`, `EnableLotDateFefo`.
- FE cứng `PRODUCT_INDUSTRY_OPTIONS` trong `pages-config.js`; GT/MT/Chain/Phường tập trung ở `views-distribution.js` và `views-commerce.js`.

## Mô hình

### Industry profile (cấp nền tảng, BE seed)

| Mã | Tên | Trường chuẩn Outlet | Capability |
|---|---|---|---|
| `FMCG` | FMCG / F&B | Giữ nguyên: kênh GT/MT, chuỗi, NPP, tỉnh/phường | Như hiện tại (mặc định cho mọi công ty cũ) |
| `PHARMA` | Dược phẩm | Ẩn kênh GT/MT và chuỗi; thêm loại điểm bán (nhà thuốc, phòng khám, bệnh viện) | Lô và hạn dùng bắt buộc trên sản phẩm; số giấy phép, hạn giấy phép điểm bán |
| `CONSTRUCTION` | Vật liệu xây dựng | Ẩn kênh GT/MT và chuỗi; điểm bán là đại lý/công trình | Công trình, chủ đầu tư, giai đoạn dự án |
| `ELECTRONICS` | Điện tử, điện máy | Giữ kênh GT/MT và chuỗi; cấp đại lý, trạm bảo hành | Thời hạn bảo hành, công suất, xuất xứ |
| `COSMETICS` | Mỹ phẩm | Giữ kênh GT/MT và chuỗi; loại điểm bán (shop, spa, salon, nhà thuốc, siêu thị) | Lô và hạn dùng bắt buộc; số phiếu công bố, dung tích, xuất xứ |
| `AGRI_INPUTS` | Nông nghiệp (phân bón, thuốc BVTV) | Ẩn kênh GT/MT và chuỗi; loại đại lý, giấy chứng nhận đủ điều kiện, cây trồng chính | Lô và hạn dùng bắt buộc; số đăng ký lưu hành, nhóm sản phẩm, nhóm độc |
| `ALCOHOL` | Đồ uống có cồn | Giữ kênh GT/MT và chuỗi; tiêu dùng tại chỗ hoặc mang đi, giấy phép bán lẻ rượu | Nồng độ cồn, dung tích |
| `AUTO_PARTS` | Phụ tùng ô tô, xe máy | Ẩn kênh GT/MT và chuỗi; garage, tiệm sửa xe, cửa hàng phụ tùng, số cầu nâng | Mã OEM, dòng xe tương thích, nhóm hàng |

| `OTHER` | Ngành khác (tự cấu hình) | Không ẩn trường | Không có trường mẫu |

Người dùng chốt thêm 5 ngành (ELECTRONICS đến AUTO_PARTS) và chọn **phương án A** ngày 2026-12-11: danh mục ngành lưu ở bảng `IndustryProfileDefinitions`, quản trị nền tảng thêm/sửa/ngừng dùng/xóa ngành trên giao diện, không cần phát hành lại. Bảng trên là các ngành dựng sẵn, seed khi khởi động nếu thiếu mã (không ghi đè ngành đã sửa, không thêm lại ngành đã xóa).

Trường riêng của profile được seed thành **định nghĩa trường mặc định** của profile; công ty có thể tắt hoặc thêm trường riêng.

### Định nghĩa trường (`CustomFieldDefinition`, theo công ty)

| Thuộc tính | Ý nghĩa |
|---|---|
| `entity` | `product` hoặc `outlet` |
| `key` | Mã trường, chữ thường và gạch dưới, duy nhất trong (công ty, entity), không đổi sau khi tạo |
| `label` | Nhãn hiển thị |
| `dataType` | `text`, `number`, `date`, `boolean`, `select`, `multiselect` |
| `options` | Danh sách lựa chọn khi kiểu là select |
| `isRequired`, `isActive`, `displayOrder` | Bắt buộc, đang dùng, thứ tự |
| `showInList`, `filterable` | Hiện cột trong bảng, cho phép lọc |
| `source` | `profile` (seed từ ngành) hoặc `company` (công ty tự thêm) |

Ẩn trường chuẩn: bảng cấu hình `fieldVisibility` theo profile, công ty có thể ghi đè (ví dụ ẩn `chainId`).

### Lưu giá trị (giả định mục 4)

Cột `CustomFieldsJson` trên `Product` và `Outlet`, dạng `{ "license_no": "GP-123", "license_expiry": "2027-06-30" }`. BE kiểm tra kiểu, bắt buộc và lựa chọn khi tạo/sửa, bỏ qua key không còn định nghĩa khi đọc.

## Contract API (additive)

| API | Mô tả |
|---|---|
| `GET /api/dms/industry-profiles` | Danh sách profile (thay `PRODUCT_INDUSTRY_OPTIONS`) |
| `GET /api/dms/master-data/schema?entity=product\|outlet` | Trường chuẩn (hiện/ẩn/bắt buộc) và trường tùy chỉnh của công ty hiện tại |
| `GET/POST/PUT/DELETE /api/dms/custom-fields` | Quản trị định nghĩa trường, xóa mềm, có audit |
| `CompanySettings.industryProfileCode` | Field mới, mặc định `FMCG` |
| DTO Product/Outlet `customFields` | Field mới, tùy chọn; client cũ không gửi thì giữ nguyên giá trị đang có |

### Compatibility matrix

| Hạng mục | Web FE | Mobile | Cách bảo vệ |
|---|---|---|---|
| Request `customFields` | tùy chọn | tùy chọn (chưa dùng) | additive; thiếu field thì không xóa dữ liệu cũ |
| Response `customFields` | sử dụng | bỏ qua được | additive, không đổi field cũ |
| `channel`, `chainId` | ẩn theo profile | giữ nguyên | BE vẫn nhận và trả như cũ |
| Trường bắt buộc mới | kiểm tra tại form | Mobile cũ không biết | chỉ bắt buộc trên Web hoặc khi `X-Client-App: web`, cần quyết định thêm |
| Status, header | không đổi | không đổi | — |

Ghi chú: app `tni_dms_mobile_flutter` gọi endpoint kiểu `/api/dms/get_products`, BE này không có; chưa xác nhận Mobile nào dùng BE này.

## Phạm vi FE (2c)

- `core.js`: tải schema theo entity, fail-closed khi chưa tải được (không render form).
- `ui-table.js`: render trường tùy chỉnh trên form, bảng, bộ lọc, chi tiết bản ghi.
- `views-commerce.js`, `views-distribution.js`: dùng schema, ẩn GT/MT/Chain/Phường theo profile.
- Màn quản trị "Trường tùy chỉnh", `data-transfer.js` (import/export), `i18n.js`, test.

## Gate

- Ba profile chạy được trên dữ liệu thử.
- Công ty FMCG cũ không đổi hành vi.
- Trường tùy chỉnh chạy qua form, bảng, import, export, audit.

## Câu hỏi còn mở

1. Trường bắt buộc mới có áp dụng cho Mobile cũ không (đề xuất: không, chỉ Web).

Trả lời: chốt theo đề xuất. Trường bắt buộc chỉ chặn khi request có `X-Client-App: web`; Mobile cũ chỉ bị kiểm tra kiểu. Lọc theo trường tùy chỉnh (`filterable`) giữ trong mô hình, làm ở Phase 3.

## Báo cáo kết quả (2026-12-11)

Trạng thái: **hoàn tất**, người dùng xác nhận commit và push ngày 2026-12-11.

### Thay đổi Backend (`backend_YourDMS`, additive)

- Migration `AddIndustryProfilesAndCustomFields`: `CompanySettings.IndustryProfileCode` (mặc định `FMCG`), `CompanySettings.FieldVisibilityJson`, `Outlets.CustomFieldsJson`, `Products.CustomFieldsJson`, bảng `CustomFieldDefinitions` (unique `CompanyId + Entity + Key` cho bản ghi chưa xóa). Đã xuất lại `database/postgres/yourdms_schema.sql`.
- Danh mục ngành: bảng `IndustryProfileDefinitions` (`Code` unique cho bản ghi chưa xóa, `CapabilitiesJson`, `HiddenStandardFieldsJson`, `DefaultFieldsJson`, `IsActive`, `DisplayOrder`, `IsSystem`). `IndustryProfileCatalog` chỉ còn là dữ liệu seed 9 ngành dựng sẵn và hằng số; `IndustryProfileStore` đọc ngành của công ty từ bảng (ngành đã ngừng dùng vẫn áp dụng cho công ty đang dùng; ngành không tìm thấy rơi về FMCG).
- API quản trị `GET/POST/PUT/DELETE /api/platform/industry-profiles` và `/meta`, chỉ PlatformAdmin; khôi phục `industry-profiles` qua `POST /api/dms/restore`; không xóa ngành đang có công ty dùng và không xóa/ngừng dùng FMCG.
  - FMCG: giữ nguyên hành vi cũ.
  - Dược phẩm: ẩn Kênh, Chuỗi, Loại điểm bán; bắt buộc Lot/Date cho sản phẩm; trường mẫu Số đăng ký, Hoạt chất, Thuốc kê đơn, Loại cơ sở dược, Số giấy phép, Hạn giấy phép.
  - Vật liệu xây dựng: ẩn Kênh, Chuỗi, Loại điểm bán; trường mẫu Quy cách, Tiêu chuẩn, Loại đại lý, Công trình, Chủ đầu tư, Giai đoạn.
  - Điện tử điện máy, Mỹ phẩm, Đồ uống có cồn: giữ Kênh và Chuỗi; Mỹ phẩm bắt buộc Lot/Date.
  - Nông nghiệp, Phụ tùng ô tô xe máy: ẩn Kênh, Chuỗi, Loại điểm bán; Nông nghiệp bắt buộc Lot/Date.
- `CustomFieldService`: chuẩn hóa và kiểm tra kiểu (text, number, date, boolean, select, multiselect), gộp với giá trị cũ, seed trường mẫu khi đổi hồ sơ (không tạo lại trường đã xóa mềm).
- API mới: `GET /api/dms/industry-profiles`, `GET /api/dms/master-data/schema`, `PUT /api/dms/master-data/field-visibility`, `GET/POST/PUT/DELETE /api/dms/custom-fields`, khôi phục `custom-fields` qua `POST /api/dms/restore`.
- `products`, `outlets`, `outlets/drafts`: thêm `customFields`; không gửi thì giữ nguyên. Audit ghi `CustomFieldsJson`.
- Import/export/template CSV: cột `cf:<key>`, ô trống giữ giá trị cũ, lỗi báo đúng cột, cột Kênh không bắt buộc khi hồ sơ ẩn Kênh.
- Cập nhật `Main/README.md`, `Main/All_api.md`.

### Thay đổi Frontend

- `core.js`: `loadMasterDataSchema`, `invalidateMasterDataSchema`, `loadIndustryProfiles` (cache theo `contextVersion`, fail-closed).
- `ui-table.js`: helper trường tùy chỉnh (input, đọc và kiểm tra, lỗi tại field, cột bảng, chi tiết bản ghi), nhãn audit.
- `views-commerce.js`: form và bảng Sản phẩm theo schema, khóa Lot/Date khi hồ sơ yêu cầu, ngành của Thuộc tính sản phẩm lấy từ BE (bỏ `PRODUCT_INDUSTRY_OPTIONS` hard-code trong `pages-config.js`).
- `views-distribution.js`: form, bộ lọc, bảng Điểm bán theo schema; trường chuẩn bị ẩn giữ giá trị cũ khi lưu.
- `views-crm-admin.js`: chọn hồ sơ ngành trong Cấu hình công ty, tab Trường tùy chỉnh (ẩn/hiện trường chuẩn, CRUD, thùng rác), tab Danh mục ngành ở trang Tập đoàn & công ty (chỉ quản trị nền tảng; form chạy trong trang, không dùng modal; lỗi BE hiện tại đúng field kể cả từng dòng trường mẫu; thùng rác).
- `i18n.js`, `styles.css`, test mới `tests/master-data-schema.test.js`.

### Kiểm thử

- BE `dotnet test`: 60/60 pass (`IndustryProfileAndCustomFieldTests` có 10 test: FMCG cũ, Dược phẩm, 5 ngành bổ sung, quản trị danh mục ngành, quản trị trường tùy chỉnh, import/export).
- FE `node --check` toàn bộ file JS, `npm test` 116/116 pass, `/healthz` trả 200.
- Trình duyệt, danh mục ngành: tab Danh mục ngành liệt kê 9 ngành dựng sẵn; tạo ngành Thiết bị y tế có lỗi tại đúng dòng trường mẫu (thiếu lựa chọn, trùng trường chuẩn) và giữ dữ liệu; sửa xong lưu được, ngành mới có ngay trong ô chọn ở Cấu hình công ty. Chọn Nông nghiệp: form Điểm bán ẩn Kênh và Chuỗi, hiện 4 trường nông nghiệp; form Sản phẩm khóa Lot/Date với ghi chú theo tên ngành.
- Trình duyệt với BE thật (DB SQLite tạm, dữ liệu dummy):
  - Công ty FMCG không đổi giao diện và hành vi.
  - Chuyển sang Dược phẩm: form Điểm bán ẩn Kênh, Chuỗi, Loại điểm bán và hiện 3 trường dược. Thiếu trường bắt buộc thì báo lỗi tại field, dữ liệu đã nhập được giữ. Lưu thành công, bảng và chi tiết hiển thị đúng.
  - Form Sản phẩm khóa Lot/Date và hiện trường dược.

### Gate

- Tám hồ sơ chạy được trên dữ liệu thử: FMCG và Dược phẩm kiểm tra trên trình duyệt; 5 ngành bổ sung có test BE riêng (seed trường, ẩn Kênh, ép Lot/Date, đổi ngành lần hai không tạo trùng) và kiểm tra trình duyệt ô chọn ngành; Vật liệu xây dựng kiểm tra qua cùng đường code.
- Công ty FMCG cũ không đổi hành vi: đạt (test BE và trình duyệt).
- Trường tùy chỉnh qua form, bảng, import, export, audit: đạt.

### Rủi ro và việc còn mở

- `yourdms_schema.sql` dùng `CREATE TABLE IF NOT EXISTS`: database Postgres đã tồn tại sẽ không tự có cột/bảng mới. Cần chạy EF migration hoặc ALTER thủ công khi triển khai.
- `yourdms_demo.sql` không cần xuất lại: dữ liệu danh mục ngành được seed khi khởi động, bản xuất mới chỉ khác mốc thời gian.
- Sắp xếp theo cột trường tùy chỉnh chưa có tác dụng phía server; lọc theo trường tùy chỉnh để Phase 3.
- Đổi ngành không xóa trường mẫu của ngành cũ (giữ dữ liệu đã nhập); trường trùng key giữa các ngành (ví dụ `license_no`, `origin`) giữ nhãn của ngành tạo trước, Admin công ty sửa nhãn được ở tab Trường tùy chỉnh.
- Mobile chưa hiển thị trường tùy chỉnh; nhờ quy tắc giữ nguyên khi không gửi nên dữ liệu không mất.

Cập nhật 2026-12-11 (rà soát theo skill): lọc và sắp xếp theo trường tùy chỉnh phía server đã xong ở Phase 3a (sản phẩm, điểm bán) và 3b (điểm bán nháp). Migration Postgres khi triển khai và việc Mobile hiển thị trường tùy chỉnh dồn sang Phase 4. Mở rộng master data cho giá, tồn kho, địa bàn/kênh dồn sang 3c, 3e, 3f. Xem [PHASE_ROADMAP.md](./PHASE_ROADMAP.md).

### Báo cáo tương thích API bắt buộc

| Mục | Kết quả |
|---|---|
| Web FE impact | Form, bảng, chi tiết Sản phẩm và Điểm bán theo schema ngành; màn quản trị ngành và trường tùy chỉnh mới. |
| Mobile impact | Không bắt buộc thay đổi. Mobile cũ không gửi `customFields` thì giá trị giữ nguyên; trường bắt buộc không chặn Mobile; Mobile chưa hiển thị trường tùy chỉnh. |
| Backward compatibility | Chỉ thêm field tùy chọn và API mới; công ty FMCG cũ không đổi hành vi (test BE và trình duyệt). |
| Version/migration | EF migration `AddIndustryProfilesAndCustomFields` (thêm cột/bảng, `IndustryProfileCode` mặc định `FMCG`); xuất lại `database/postgres/yourdms_schema.sql`. Database Postgres đã có cần chạy migration. |
| Offline/retry/idempotency | Lưu lại cùng payload cho cùng kết quả (gộp giá trị cũ); không đổi `Idempotency-Key`. |
| Contract test | `IndustryProfileAndCustomFieldTests.cs` (10 test, gồm FMCG cũ không đổi), `tests/master-data-schema.test.js`. |
| Rollback | Revert commit BE `9f52f58` và FE `fe63a7c`; migration chỉ thêm cột/bảng nên có thể để lại hoặc gỡ bằng `dotnet ef database update` về migration trước. |
| Quyết định cần người dùng | Không còn. |
