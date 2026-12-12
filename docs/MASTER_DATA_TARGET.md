# Mô hình master data đa ngành mục tiêu

## Vấn đề hiện tại

FE đang giả định DMS GT/MT tại Việt Nam: NPP, Chain, Vùng/Miền/Địa bàn, tỉnh/phường và SR/SS. Cách này không đủ cho Dược phẩm, F&B, Vật liệu xây dựng, Điện tử hoặc B2B dự án.

## Mô hình bốn lớp

### 1. Platform master

- Quốc gia, ngôn ngữ, tiền tệ, timezone.
- Danh mục ngành nghề chuẩn.
- Loại đối tượng kinh doanh.
- Bộ capability chuẩn.

### 2. Company master

- Organization.
- Party/customer/supplier/distributor.
- Location và territory.
- Product/catalog/brand/category.
- UOM và conversion.
- Warehouse/inventory.
- Price list và customer segment.

### 3. Industry pack

Mỗi pack cung cấp:

- Entity profile.
- Field schema.
- Validation rule.
- Workflow.
- Pricing dimension.
- Inventory capability.
- KPI/report dataset.
- Permission resource.

Ví dụ:

| Ngành | Capability riêng |
|---|---|
| Dược phẩm | Lô, hạn dùng, giấy phép, nhà thuốc/bệnh viện |
| Điện tử | Serial, bảo hành, trung tâm dịch vụ |
| Vật liệu xây dựng | Công trình, dự án, hợp đồng, chiết khấu |
| F&B | Quy cách, nguyên liệu, điểm bán |

### 4. Company custom schema

- Custom field.
- Custom status.
- Custom validation.
- Custom view.
- Custom report.
- Custom workflow step.

Đánh giá Phase 3d (2026-12-11): trạng thái và bước quy trình đơn Sell-out đã cấu hình theo công ty một phần. `OrderStatusDefinition` (tên, thứ tự, khóa sửa, kết thúc) và `OrderWorkflowStepConfig` (quyền, phạm vi, tự duyệt, cho trả lại/hủy, bật/tắt) lưu theo công ty; web đọc `/api/dms/order-statuses` để vẽ stepper, không hard-code. Chưa hỗ trợ thêm trạng thái hoặc bước mới vì luồng chuyển trạng thái (tính CTKM, giữ tồn, xuất kho, giao hàng) gắn với mã trạng thái chuẩn trong BE. Chưa có công ty thật cần trạng thái riêng nên chưa thiết kế thêm; khi có nhu cầu, hướng mở là trạng thái phụ (sub-status) gắn vào trạng thái chuẩn, additive.

## Nguyên tắc FE

FE không mở rộng danh sách ngành bằng cách thêm chuỗi vào file JavaScript. FE nhận schema/capability từ backend và render form/table/filter tương ứng.

## Nguyên tắc BE

BE là nơi quyết định validation, scope, capability, workflow và data isolation. FE chỉ cải thiện trải nghiệm và không được coi việc ẩn UI là biện pháp bảo mật.

## Trạng thái triển khai (cập nhật 2026-12-11)

| Lớp / domain | Trạng thái | Phase |
|---|---|---|
| Platform master: danh mục ngành | Có: bảng `IndustryProfileDefinitions`, 9 ngành dựng sẵn (FMCG mặc định, Dược phẩm, Vật liệu xây dựng, Điện tử điện máy, Mỹ phẩm, Vật tư nông nghiệp, Đồ uống có cồn, Phụ tùng ô tô xe máy, Ngành khác), PlatformAdmin quản trị qua màn hình | 2 |
| Industry pack: field schema, validation, ẩn trường chuẩn | Có cho Product và Outlet (`GET /api/dms/master-data/schema`, Lot/Date bắt buộc theo ngành, ẩn Kênh/Chuỗi/Loại điểm bán) | 2 |
| Industry pack: workflow, pricing dimension, inventory capability, KPI dataset | Chưa; xem Phase 3c (giá), 3d (workflow), 3e (tồn kho), 3h (báo cáo) | — |
| Company custom schema: custom field | Có cho Product và Outlet (form, bảng, chi tiết, import/export `cf:<key>`, audit, lọc/sắp xếp phía server `cf.<mã>`) | 2, 3a, 3b |
| Company custom schema: custom status, validation, view, report, workflow step | Chưa | 3d, 3h |
| Party: Distributor, Chain | Dùng nền FE chung; chưa có trường tùy chỉnh; nhãn NPP không còn gắn "kênh GT" (Phase 3f) | 3b, 3f |
| Location / Territory / Route / Channel | Giữ cây Vùng → Miền → Địa bàn và giá trị GT/MT; Kênh/Chuỗi ẩn ở màn mạng lưới, lực lượng bán hàng khi ngành/công ty tắt trường "Kênh" của điểm bán. Tên cấp địa bàn cấu hình được và đổi tên kênh theo ngành là backlog | 3f, 4 |
| Price scope | Vùng / Miền / Tất cả | 3c |
| Warehouse | Chưa mở rộng | 3e |

Lộ trình đầy đủ: [PHASE_ROADMAP.md](./PHASE_ROADMAP.md).
