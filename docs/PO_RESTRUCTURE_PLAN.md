# Kế hoạch tái cấu trúc YourDMS

## Mục tiêu

YourDMS phải chạy ổn định cho nhiều công ty, nhiều ngành nghề và nhiều consumer. BE dùng chung cho Web FE trong repository này và Mobile app ở repository khác.

## Nguyên tắc không thay đổi

1. Backend là lớp kiểm soát cuối cùng cho tenant, permission, scope và workflow.
2. Không fail-open khi thiếu context, module hoặc permission.
3. API dùng chung phải backward-compatible với Mobile.
4. FE dùng metadata/schema cho module, ngành, field, workflow và navigation.
5. Mỗi phase phải có code, test, tài liệu và báo cáo riêng.
6. Không mở rộng hard-code GT/MT/Vùng/Miền/Phường nếu nghiệp vụ có khả năng đa ngành.

## Phase 0 — Baseline và freeze

### Đầu ra

- Điểm gãy hiện tại và severity.
- Consumer matrix Web/Mobile.
- Persona, company, industry và test data matrix.
- Danh sách API/domain không được phá vỡ.
- Freeze nguyên tắc: không thêm domain hard-code mới khi chưa có schema.

### Gate

- Có baseline test.
- Có danh sách P0/P1.
- Có tài liệu API compatibility.

## Phase 1 — Context và security boundary

### Phạm vi

- WorkspaceContext có version.
- Reset context khi đổi company/group.
- Hủy request cũ khi đổi page/context.
- `enabledModules` không fail-open.
- Company Admin không bypass toàn bộ permission.
- Group context không tự động cấp quyền xem mọi resource.

### Gate

- Không lẫn dữ liệu giữa hai company.
- Module unavailable không render menu nghiệp vụ.
- Permission sai bị chặn cả FE và BE.
- Contract test Web/Mobile không đổi semantics.

### Trạng thái hiện tại

- Phase 0: hoàn tất baseline, skills và tài liệu nền. Xem [PHASE_0_BASELINE.md](./PHASE_0_BASELINE.md).
- Phase 1: hoàn tất fail-closed context/phân quyền.
- Phase 1.1: hoàn tất cô lập render ở app shell (84/84 test pass, server chạy được).
- Phase 1.2a/1.2b/1.2c: hoàn tất hủy request ở tầng mạng, thông báo đổi công ty sau khi tải xong, chặn màn hình cũ ghi vào màn hình mới, lượt tải theo màn hình, dừng render khi tải lại context lỗi (103/103 test pass). Còn mở: object state riêng theo màn hình chuyển vào Phase 3.
- Phase 1.3: chế độ xem toàn tập đoàn chỉ đọc (quyền đọc theo vai trò ở công ty con, phân hệ = hợp công ty con, cột Công ty). Hoàn tất (BE 50/50, FE 107/107), đã commit và push. Xem [PHASE_1_3_GROUP_CONTEXT.md](./PHASE_1_3_GROUP_CONTEXT.md).
- Phase 2: master data đa ngành cho Sản phẩm và Điểm bán (danh mục ngành lưu trong database có màn hình quản trị, 8 ngành dựng sẵn và Ngành khác, trường tùy chỉnh theo công ty, ẩn trường chuẩn theo ngành, import/export cột `cf:<key>`). Hoàn tất code và kiểm thử (BE 60/60, FE 116/116, kiểm tra trình duyệt FMCG và Dược phẩm), đã commit và push. Báo cáo: [PHASE_2_MASTER_DATA.md](./PHASE_2_MASTER_DATA.md).
- Phase 3a: nền FE dùng chung (state riêng theo màn hình, permission guard và form chỉ xem ở chế độ tập đoàn, fail-closed hành động ghi, bộ lọc theo trường tùy chỉnh phía server, khung trạng thái loading/empty/error/offline, tóm tắt lỗi form) và slice Sản phẩm, cột Công ty cho bảng giá. Hoàn tất (BE 61/61, FE 131/131, kiểm tra trình duyệt), đã commit và push. Báo cáo: [PHASE_3_FE_FOUNDATION.md](./PHASE_3_FE_FOUNDATION.md).
- Phase 3b: slice Khách hàng/điểm bán (NPP, Hệ thống chuỗi, Điểm bán chuyển state riêng, guard nút, khung lỗi, tóm tắt lỗi form; web bỏ tạo nháp và gửi duyệt; BE: danh sách nháp có sắp xếp/lọc cf/tìm không dấu, gửi duyệt chỉ người tạo). Hoàn tất (BE 62/62, FE 138/138, kiểm tra trình duyệt), đã commit và push. Báo cáo: [PHASE_3B_PARTY.md](./PHASE_3B_PARTY.md).
- **Phase tiếp theo: Phase 3c** (slice Bảng giá). Workflow stepper và audit timeline làm ở slice Đơn hàng.
- Quy tắc commit (người dùng chốt 2026-12-11): xong mỗi phase báo cáo kết quả, chỉ commit/push sau khi người dùng xác nhận.

## Phase 2 — Master data đa ngành

### Mô hình mục tiêu

```text
Platform master
Company master
Industry pack
Company custom schema
```

Các domain nền: Organization, Party, Location, Product, Channel, Territory, Route, Warehouse, Price scope.

### Gate

- Có ít nhất ba industry profile.
- Không giả định mọi company có GT/MT/NPP/Chain/ward Việt Nam.
- Custom field chạy qua form, table, import, export và audit.

## Phase 3 — FE foundation và vertical slice

### Component nền

- Workspace context.
- Permission guard.
- Metadata-driven form/table/filter.
- Workflow stepper.
- Error summary.
- Audit timeline.
- Loading/empty/error/offline state.

### Thứ tự vertical slice

1. Catalog/product.
2. Party/customer.
3. Pricing.
4. Order.
5. Inventory.
6. Field force.
7. CRM.
8. Reporting.

## Phase 4 — QA, UAT và rollout

- Browser E2E.
- RBAC/security.
- Multi-company isolation.
- Multi-industry schema.
- Visual regression.
- Mobile backward compatibility.
- UAT theo persona.

## Báo cáo phase

Mỗi báo cáo phải ghi: thay đổi, file/API ảnh hưởng, test, kết quả, defect còn lại, rủi ro, quyết định cần PO và phase tiếp theo.
