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
- Rà soát tài liệu theo skill (2026-12-11): bổ sung mục "Tài liệu đã đọc & ràng buộc áp dụng" và báo cáo tương thích API (Web/Mobile, migration, idempotency, contract test, rollback) cho Phase 1.2, 2, 3a, 3b; bảng thay đổi contract Phase 1.3, 2, 3a trong `API_MOBILE_COMPATIBILITY.md`; trạng thái triển khai trong `MASTER_DATA_TARGET.md`; BE `docs/ARCHITECTURE.md`.
- **Lộ trình các phase còn lại:** [PHASE_ROADMAP.md](./PHASE_ROADMAP.md): 3c Bảng giá và Khuyến mãi → 3d Đơn hàng và Phê duyệt → 3e Tồn kho → 3f Mạng lưới và lực lượng bán hàng → 3g CRM → 3h Báo cáo và Tự động hóa → 3i Quản trị và dọn state toàn cục → 4 QA, UAT và rollout. Mỗi phase một luồng riêng; việc dồn sang phase sau phải chép vào mục "Việc dồn từ phase trước" của phase nhận.
- Phase 3c: slice Bảng giá và Khuyến mãi (Bảng giá, Thuộc tính, CTKM chuyển state riêng, guard nút, khung lỗi; form thiết lập giá và CTKM là vùng làm việc trong trang, lỗi tại field; lọc Phân loại sản phẩm phía server; BE: lưu nhiều SKU, nhập/xuất CSV bảng giá lấy từ nhánh dở, danh sách giá phân trang khi gửi `page`). Hoàn tất (BE 64/64 `06c868a`, FE 149/149, kiểm tra trình duyệt), đã commit và push. Báo cáo: [PHASE_3C_PRICING_PROMO.md](./PHASE_3C_PRICING_PROMO.md).
- Phase 3d: slice Đơn hàng và Phê duyệt (component dùng chung workflow stepper, audit timeline, chống bấm trùng; Đơn sell-in/sell-out và Phê duyệt chuyển state riêng, khung lỗi, form đơn là vùng làm việc trong trang có lỗi tại field; BE: quyết định phê duyệt bắt buộc `approvals:approve` và `expectedStep`, gửi lại nháp điểm bán idempotent, nháp phải do nhân sự tạo, tìm kiếm phiếu duyệt). Báo cáo: [PHASE_3D_ORDERS_APPROVALS.md](./PHASE_3D_ORDERS_APPROVALS.md).
- Phase 3e: slice Tồn kho (màn Kho & tồn kho 6 tab và tab ĐVT/quy đổi chuyển state riêng, guard nút, khung lỗi, lỗi tại field; phiếu nhập là vùng làm việc trong trang; tồn kho phân trang phía server; BE: khai báo lô cần `inventory:update`, xuất kho quy đổi kiểm tra phạm vi NPP, `Idempotency-Key`, trừ lô FEFO, kiểm kê giữ tổng lô khớp tồn). Người dùng chốt làm luôn Serial/bảo hành và trường tùy chỉnh Kho; phiếu nhập thủ công từ web bắt buộc lô/HSD. Hoàn tất (BE 71/71 `daa2097` đã push, FE 165/165, kiểm tra trình duyệt), FE đã commit và push. Báo cáo: [PHASE_3E_INVENTORY.md](./PHASE_3E_INVENTORY.md).
- Phase 3f: slice Mạng lưới và lực lượng bán hàng (Địa bàn, Tuyến, Nhân sự & KPI, Chấm công & lịch công tác, Kế hoạch MCP & viếng thăm, POSM chuyển state riêng, guard nút, khung lỗi, lỗi tại field, chống bấm trùng; form dài là vùng làm việc trong trang; viếng thăm, MCP, POSM, chấm công, nhân sự phân trang phía server; Kênh/Chuỗi ẩn theo cờ trường "Kênh" của điểm bán; tách `views-field-force.js`; BE: check-in/check-out chống trùng theo `clientReferenceId`, tìm kiếm và tên ở danh sách, `work-plans` cần quyền xem). Hoàn tất (BE 75/75 `7676a1b` đã push, FE 173/173; chưa kiểm tra trình duyệt với BE thật, dồn Phase 4), FE đã commit và push (`6681229`). Báo cáo: [PHASE_3F_FIELD_FORCE.md](./PHASE_3F_FIELD_FORCE.md).
- Phase 3g: slice CRM (Liên hệ, Điểm bán tiềm năng, Hóa đơn điện tử, Tin nhắn & tích hợp chuyển state riêng, phân trang phía server, guard nút, khung lỗi, lỗi tại field, chống bấm trùng; form liên hệ, lead, chuyển đổi là vùng làm việc trong trang; chi tiết lead có tiến trình giai đoạn và phiếu duyệt chuyển đổi; tách `views-crm.js`; BE: quyền ghi CRM (nhân sự chưa gán quyền giữ hành vi cũ), giai đoạn hệ thống của lead chỉ đổi qua nghiệp vụ, chuyển đổi gửi lại idempotent, phiếu bị từ chối trả lead về giai đoạn trước, tìm kiếm danh sách). Hoàn tất (BE 78/78 `b134653` đã push, FE 178/178; chưa kiểm tra trình duyệt với BE thật, dồn Phase 4), FE đã commit và push (`4c01d37`). Báo cáo: [PHASE_3G_CRM.md](./PHASE_3G_CRM.md).
- Phase 3h: slice Báo cáo và Tự động hóa (Dashboard, Tổng quan nhân viên, Báo cáo quản trị, Báo cáo động, Tự động hóa chuyển state riêng, khung lỗi, guard nút theo quyền; dashboard lấy doanh số theo ngày từ API mới thay cho tải toàn bộ đơn; nhãn GT/MT ẩn theo cờ trường Kênh; báo cáo động lọc theo trường tùy chỉnh điểm bán; form tự động hóa là vùng làm việc trong trang có lỗi tại field; BE: quyền xuất `reports:export`, cột Công ty, `sales-daily`, lọc `triggerType`, chặn ghi tự động hóa ở chế độ tập đoàn). Hoàn tất (BE 82/82 `8d67cd9`, FE 189/189). Báo cáo: [PHASE_3H_REPORTS_AUTOMATION.md](./PHASE_3H_REPORTS_AUTOMATION.md).
- Phase 3i: slice Quản trị và dọn state toàn cục (Cấu hình công ty kể cả quy trình sell-out, tiền tệ, trường tùy chỉnh; Vai trò; Danh mục ngành; Tập đoàn & công ty; Người dùng; Nhật ký; Menu động chuyển state riêng, khung lỗi, guard nút theo quyền, lỗi tại field, chống bấm trùng; nhật ký phân trang chuẩn; gỡ các trường danh sách dùng chung khỏi `state` kèm test tĩnh chặn dùng lại; sửa/xóa ngưỡng min/max trên web; BE: hoàn serial khi trả hàng (cột mới, migration, script Postgres), sửa/xóa mềm min/max, mọi CSV `data-transfer` cần quyền export). Hoàn tất (BE 85/85 `e103610`, FE 198/198 `b57f91c`). Báo cáo: [PHASE_3I_ADMIN_STATE.md](./PHASE_3I_ADMIN_STATE.md).
- Phase 4: QA, UAT và rollout (bộ E2E Playwright Chromium + Firefox 52/52 với BE thật: smoke 7 persona mọi trang và mọi tab, RBAC, workspace, đa ngành FMCG/Dược phẩm/Vật liệu xây dựng, nhập CSV bảng giá, phê duyệt `409`, bàn phím, 3 khổ màn hình, visual; contract test Mobile; đo tải 100.000 điểm bán; sửa lỗi tìm kiếm viếng thăm/tần suất/POSM trả `500`, nút ghi hiện chớp nhoáng khi thiếu quyền, tràn ngang trên mobile; script nâng cấp Postgres Phase 2 còn thiếu, script rà vai trò, kế hoạch rollout/rollback và UAT theo persona). Hoàn tất phần kiểm thử (BE 90/90 `1cd667a`, FE 198/198); quyền xem lịch theo quyết định "nhân viên xem lịch của chính mình, SS trở lên xem lịch của nhân viên cấp dưới" (BE `bf5a503`); còn mở: xác nhận owner Mobile, chạy trên Postgres thật. Báo cáo: [PHASE_4_QA_UAT_ROLLOUT.md](./PHASE_4_QA_UAT_ROLLOUT.md).
- **Phase tiếp theo: Phase 4** (QA, UAT và rollout).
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

1. Catalog/product (3a, xong).
2. Party/customer (3b, xong).
3. Pricing (3c, gồm Khuyến mãi, xong).
4. Order (3d, gồm Phê duyệt).
5. Inventory (3e).
6. Field force (3f, gồm địa bàn, tuyến, nhân sự).
7. CRM (3g).
8. Reporting (3h, gồm Tự động hóa).
9. Quản trị và dọn state toàn cục (3i).

Chi tiết phạm vi, việc dồn và quyết định của từng phase: [PHASE_ROADMAP.md](./PHASE_ROADMAP.md).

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
