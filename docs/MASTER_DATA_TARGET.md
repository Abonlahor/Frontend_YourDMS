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

## Nguyên tắc FE

FE không mở rộng danh sách ngành bằng cách thêm chuỗi vào file JavaScript. FE nhận schema/capability từ backend và render form/table/filter tương ứng.

## Nguyên tắc BE

BE là nơi quyết định validation, scope, capability, workflow và data isolation. FE chỉ cải thiện trải nghiệm và không được coi việc ẩn UI là biện pháp bảo mật.
