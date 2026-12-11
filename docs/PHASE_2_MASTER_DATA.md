# Phase 2 — Master data đa ngành (thiết kế 2a)

Trạng thái: **bản nháp thiết kế**, chưa sửa code BE/FE. Ngày lập: 2026-12-11.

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
