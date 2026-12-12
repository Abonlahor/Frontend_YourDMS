# Lộ trình các phase còn lại YourDMS

Ngày lập: 2026-12-11. Nguồn: `docs/PO_RESTRUCTURE_PLAN.md`, báo cáo `docs/PHASE_*.md`, `docs/API_MOBILE_COMPATIBILITY.md`, `docs/MASTER_DATA_TARGET.md`, skill trong `.agents/skills/skill/`, mã nguồn FE (`public/js/views-*.js`) và BE (`backend_YourDMS` `main` tại `dca1a58`, nhánh `wip/be-chua-commit-20261211`).

## Cách dùng tài liệu này

- Mỗi phase là **một luồng làm việc riêng**, chạy lần lượt theo thứ tự bên dưới. Mỗi mục tự đủ: phạm vi, việc dồn từ phase trước, quyết định cần người dùng, gate, tài liệu phải cập nhật.
- Xong một phase: báo cáo theo `SKILL_PO_DMS.md`, ghi báo cáo `docs/PHASE_<mã>_*.md`, cập nhật mục "Trạng thái hiện tại" trong `PO_RESTRUCTURE_PLAN.md` và **bảng theo dõi ở cuối tài liệu này**.
- **Việc dồn sang phase sau:** luồng đang làm phải chép việc chưa xong vào mục "Việc dồn từ phase trước" của phase nhận (ghi rõ nguồn và lý do), không chỉ ghi trong báo cáo của mình.
- Quy tắc commit: FE chỉ commit/push sau khi người dùng xác nhận (`CLAUDE.md`); BE commit/push được ngay, không đụng file người khác sửa dở.

## Việc chung mọi phase (Definition of Done)

Theo `SKILL.md`, `SKILL_BE_MOBILE.md`, `SKILL_Tester.md`, `skill_UIUX.md`:

1. Báo cáo phase có mục **Tài liệu đã đọc & ràng buộc áp dụng**, **Đã làm**, **File/API ảnh hưởng**, **Kiểm thử**, **Defect còn lại và rủi ro**, **Quyết định cần người dùng**, **Phase tiếp theo**.
2. Mỗi thay đổi API có đủ 7 mục: Web FE impact, Mobile impact, backward compatibility, version/migration, offline/retry/idempotency, contract test, rollback; thêm dòng vào bảng "Thay đổi contract theo phase" của `docs/API_MOBILE_COMPATIBILITY.md`.
3. Cập nhật FE `README.md`, `All_api.md`; BE `Main/README.md`, `Main/All_api.md`, `docs/ARCHITECTURE.md` (mục trạng thái) nếu đổi kiến trúc; `docs/MASTER_DATA_TARGET.md` nếu mở rộng master data.
4. Màn hình của slice chuyển sang `getViewState()`, nút ghi có `data-perm`/`data-write-action`, có khung loading/empty/error/offline, lỗi form tại field + tóm tắt lỗi, popup chỉ xem ở chế độ tập đoàn.
5. Kiểm thử: `node --check`, `npm test`, `/healthz`, `dotnet test` (BE), kiểm tra trình duyệt với BE local ở chế độ công ty con và tập đoàn.

## Thứ tự phase

| Thứ tự | Phase | Nội dung chính | Màn hình FE |
|---|---|---|---|
| 1 | 3c | Slice Bảng giá và Khuyến mãi | `prices`, `product-attributes`, `promotions` |
| 2 | 3d | Slice Đơn hàng và Phê duyệt (stepper, audit timeline) | `sellin`, `sellout`, `approvals` |
| 3 | 3e | Slice Tồn kho | `inventory` (kho, lô FEFO, Min/Max, ĐVT) |
| 4 | 3f | Slice Mạng lưới và lực lượng bán hàng | `territories`, `routes`, `employees`, `attendance`, `visits`, `visit-plans`, `posm` |
| 5 | 3g | Slice CRM | `contacts`, `leads`, `invoices`, `communications` |
| 6 | 3h | Slice Báo cáo và Tự động hóa | dashboard, `sales report`, chấm công tổng hợp, báo cáo động, `automation` |
| 7 | 3i | Slice Quản trị và dọn state toàn cục | `company-settings`, `roles`, `companies`, `users`, `audit`, menu động |
| 8 | 4 | QA, UAT và rollout | toàn hệ thống |

Lý do thứ tự: theo "Thứ tự vertical slice" trong `PO_RESTRUCTURE_PLAN.md` (Pricing → Order → Inventory → Field force → CRM → Reporting); giá là đầu vào của đơn, đơn là đầu vào của tồn kho; Phê duyệt đi cùng Đơn hàng vì cùng component stepper/status transition; Quản trị để cuối Phase 3 vì phải gỡ hẳn `state.pageData` dùng chung sau khi mọi màn khác đã chuyển.

---

## Phase 3c — Slice Bảng giá và Khuyến mãi

**Mục tiêu:** Bảng giá và CTKM dùng nền Phase 3a, phạm vi giá không phụ thuộc cứng Vùng/Miền.

**Phạm vi**

- Tab Bảng giá (`views-commerce.js`): đã có `getViewState("prices")` cho bộ lọc nhanh; chuyển nốt danh sách, phân trang, tìm kiếm, sắp xếp sang state riêng; khung lỗi/offline; form thiết lập giá có lỗi tại field và tóm tắt lỗi; guard `prices:create/update/delete`.
- Thuộc tính sản phẩm (`product-attributes`): state riêng, guard nút.
- CTKM (`promotions`): state riêng, guard `promotions:*`, form dài không dùng modal (workspace trong trang), lỗi tại field.
- Phạm vi giá (Price scope): đánh giá mô hình hiện tại `regionTerritoryId`/`areaTerritoryId`/Tất cả; đề xuất mô hình mở (ví dụ phạm vi theo cấp địa bàn bất kỳ hoặc nhóm khách hàng) theo `MASTER_DATA_TARGET.md`, chỉ additive.

**Việc dồn từ phase trước**

- Nhánh BE `wip/be-chua-commit-20261211` (commit `14e4075`, cất ở Phase 1.3): `PriceEndpoints.cs` thêm lưu nhiều SKU cùng lúc qua `items[]` và cho quyền `prices:create`; `DataTransferEndpoints.cs` thêm import/export CSV bảng giá (lọc `orderType`/`regionId`/`areaId`/`distributorId`) và xuất chấm công tổng hợp; test `ProductVariantsTests.cs`. Nhánh chưa build được (dùng `TenantContext.TenantScope` chưa tồn tại). Phần bảng giá thuộc phase này; phần viếng thăm thuộc 3f; phần chấm công thuộc 3h.
- Bộ lọc "Phân loại" (đơn/gốc/biến thể/combo) ở màn Sản phẩm vẫn lọc trên trang hiện tại (Phase 3a); chuyển lên server vì cùng file và cùng API danh mục.

**Quyết định cần người dùng**

1. Có lấy các thay đổi bảng giá/nhập xuất trong nhánh `wip/be-chua-commit-20261211` vào `main` không (đó là việc dở của người khác). Đề xuất: lấy phần bảng giá (viết lại trên `main`, có test), bỏ phần chưa build được.
2. Có mở rộng phạm vi giá ngoài Vùng/Miền/Tất cả ở phase này không. Đề xuất: giữ ba mức hiện có, chỉ đổi nhãn theo cấp địa bàn trong cấu hình; mô hình mở làm khi có công ty thật cần.

**Mobile:** `GET /api/dms/prices` và `promotions/eligible`, `calculate-promotions` là API Mobile dùng khi lên đơn: chỉ additive; `items[]` là tùy chọn, payload đơn lẻ giữ nguyên.

**Gate:** BE/FE test pass; trình duyệt: tạo/sửa/xóa giá và CTKM ở công ty con, chế độ tập đoàn chỉ xem có cột Công ty; import lỗi hiện đúng dòng/cột.

**Kết quả (2026-12-11):** hoàn tất, báo cáo [PHASE_3C_PRICING_PROMO.md](./PHASE_3C_PRICING_PROMO.md). Người dùng chốt quyết định 1 (lấy phần bảng giá từ nhánh dở, viết lại trên `main`) và 2 (giữ ba mức Vùng/Miền/Tất cả). BE `06c868a` (64/64), FE 149/149. Việc chưa xong đã chép sang Phase 3e và Phase 4.

---

## Phase 3d — Slice Đơn hàng và Phê duyệt

**Mục tiêu:** Đơn Sell-in/Sell-out và Phê duyệt DOA dùng component **workflow stepper** và **audit timeline** dùng chung (dời từ Phase 3a sang đây).

**Phạm vi**

- Component dùng chung trong `ui-table.js`: `workflowStepperHtml` (theo `/api/dms/order-statuses` và `order-workflow-steps`, không hard-code 11 trạng thái), `auditTimelineHtml` (dùng audit API hiện có).
- Màn `sellin`, `sellout` (`renderOrdersPage`): state riêng, guard `orders:*`, thao tác chuyển trạng thái có lý do khi bị khóa, chống bấm trùng bằng `makeIdempotencyKey()`.
- Màn `approvals` (`views-crm-admin.js`): state riêng, guard `approvals:approve`, stepper cho yêu cầu nhiều cấp.
- `selectedOrderType` toàn cục: Phase 3a đã tách khỏi Bảng giá; màn Đơn hàng chuyển sang state riêng.
- Lớp 4 `MASTER_DATA_TARGET.md`: đánh giá "Custom status / custom workflow step" theo công ty (chỉ thiết kế nếu chưa có nhu cầu thật).

**Việc dồn từ phase trước**

- Phase 3b: `POST /api/dms/outlets/{id}/submit` chưa chặn gửi lại nháp đang `PendingApproval` hoặc đã `Approved`, tạo thêm yêu cầu duyệt trùng (ảnh hưởng hàng đợi offline của Mobile).
- Phase 3b: nháp do tài khoản không gắn nhân sự tạo (Admin tạo qua API/import với `status = Draft`) không ai gửi duyệt được.
- Phase 3a/1.3: một số nút ghi trong tab/modal của màn Đơn hàng chưa khai báo `data-perm`.

**Quyết định cần người dùng**

1. Gửi lại nháp đang chờ duyệt/đã duyệt: (A) trả `200` kèm yêu cầu duyệt đang có, không tạo mới (idempotent, an toàn cho Mobile retry) hoặc (B) trả `409`. Đề xuất A vì Mobile retry offline không bị báo lỗi.
2. Nháp không có người tạo là nhân sự: cho phép Admin gửi duyệt thay, hay chặn tạo nháp khi tài khoản không gắn nhân sự. Đề xuất chặn tạo (422) để giữ quyết định 1 của Phase 3b.

**Mobile:** đơn hàng và submit là API Mobile dùng nhiều nhất; mọi đổi semantics phải có matrix và test payload cũ/mới; giữ `Idempotency-Key`.

**Gate:** tạo đơn đi hết quy trình trên trình duyệt; double submit không tạo trùng; audit timeline đúng thứ tự; test BE cho submit lặp.

**Kết quả (2026-12-11):** hoàn tất, báo cáo [PHASE_3D_ORDERS_APPROVALS.md](./PHASE_3D_ORDERS_APPROVALS.md). Người dùng chốt: (1) gửi lại nháp trả `200` kèm yêu cầu đang có; (2) tài khoản không gắn nhân sự tạo nháp trả `422`; (3) quyết định phê duyệt bắt buộc `approvals:approve`; (4) timeline dựng từ mốc thời gian sẵn có và audit, không thêm bảng. Việc chưa xong đã chép sang Phase 3g, 3i và Phase 4.

---

## Phase 3e — Slice Tồn kho

**Mục tiêu:** Màn `inventory` (`renderInventoryWorkspace`) dùng nền chung; kho và năng lực tồn kho theo cấu hình ngành.

**Phạm vi**

- State riêng cho từng tab (tồn, kho, loại kho, lô FEFO, Min/Max, ĐVT, quy đổi), guard `inventory:*`, khung lỗi, lỗi tại field.
- Năng lực ngành: Lot/Date bắt buộc theo hồ sơ ngành (đã có ở Sản phẩm từ Phase 2) phải nhất quán ở nhập/xuất kho; Serial/bảo hành (Điện tử) chỉ thiết kế nếu có nhu cầu thật.
- Master data mở rộng: Warehouse có trường tùy chỉnh nếu cần (theo mô hình `CustomFieldDefinition` Phase 2, additive).

**Việc dồn từ phase trước**

- Phase 3c: tab "Đơn vị tính & quy đổi" ở màn Sản phẩm (`renderProductsAndPrices`, nhánh `state.tab === "uom"` trong `views-commerce.js`) vẫn dùng `state.search`/`state.pageData` chung, chưa có khung lỗi, lỗi tại field và `data-perm` cho nút "Thêm ĐVT"/"Khai báo quy đổi". Để lại vì ĐVT/quy đổi thuộc slice Tồn kho (xuất kho có quy đổi).

**Quyết định cần người dùng:** có cần Serial/bảo hành cho ngành Điện tử ở phase này không (đề xuất: để sau, chỉ khi có công ty thật).

**Mobile:** API kho/lô dùng cho giao hàng và kiểm tồn; chỉ additive.

**Gate:** xuất/nhập kho có quy đổi ĐVT đúng; FEFO đúng lô; chế độ tập đoàn chỉ xem.

**Kết quả (2026-12-12):** hoàn tất, báo cáo [PHASE_3E_INVENTORY.md](./PHASE_3E_INVENTORY.md). Người dùng chốt trong thread Phase 3e, khác đề xuất ban đầu ở mục quyết định: (1) **làm luôn Serial/bảo hành** vì database đã có dữ liệu, thêm cột về sau rủi ro hơn; (2) phiếu nhập thủ công từ web bắt buộc lô/HSD (phương án A), phiếu `Api` vẫn tự sinh lô; (3) **làm luôn trường tùy chỉnh cho Kho**. DB chỉ thêm cột NULL và bảng mới. Việc chưa xong đã chép sang Phase 3i và Phase 4.

---

## Phase 3f — Slice Mạng lưới và lực lượng bán hàng

**Mục tiêu:** Địa bàn, tuyến, nhân sự, KPI, chấm công, kế hoạch và lượt viếng thăm, POSM dùng nền chung; bỏ phụ thuộc cứng GT/MT/Vùng/Miền/Phường trong nhãn và form.

**Phạm vi**

- `views-distribution.js`: `territories`, `routes`, `employees` (kèm KPI), `attendance` (kèm kế hoạch công tác): state riêng, guard, khung lỗi, lỗi tại field.
- `views-commerce.js`: `visits`, `visit-plans`, `posm`: như trên.
- Nhãn kênh/cấp địa bàn theo cấu hình (không thêm hard-code mới); mô hình Channel/Territory/Route mở theo `MASTER_DATA_TARGET.md`.

**Việc dồn từ phase trước**

- Phase 3b (quyết định 4): nhãn cố định "Nhà phân phối (kênh GT)", "Vùng phủ GT" đổi theo ngành.
- Nhánh `wip/be-chua-commit-20261211`: `FieldVisitEndpoints.cs` thêm check-in/check-out idempotent theo `clientReferenceId`/`clientOccurredAt` cho đồng bộ offline Mobile; test `SellOutWorkflowAndWardAssignmentTests.cs`.
- Phase 1.3: POSM đã có `companyId`; kiểm tra cột Công ty khi chuyển màn.

**Quyết định cần người dùng**

1. Lấy phần viếng thăm idempotent trong nhánh `wip` vào `main` không. Đề xuất có (lợi cho Mobile offline), viết lại trên `main` kèm test.
2. Nhãn kênh: lấy theo hồ sơ ngành (BE trả nhãn) hay theo cấu hình công ty. Đề xuất theo hồ sơ ngành, công ty ghi đè được.

**Mobile:** check-in/check-out, tuyến, kế hoạch là luồng Mobile chính; idempotency phải giữ nguyên với client cũ không gửi `clientReferenceId`.

**Gate:** công ty ngành ẩn Kênh (Dược phẩm) không thấy nhãn GT/MT ở các màn này; check-in lặp không tạo 2 lượt.

**Kết quả (2026-12-12):** hoàn tất, báo cáo [PHASE_3F_FIELD_FORCE.md](./PHASE_3F_FIELD_FORCE.md). Người dùng đồng ý cả 4 đề xuất: (1) check-in/check-out chống trùng viết lại trên `main` kèm test (BE `7676a1b`); (2) Kênh/Chuỗi ẩn theo cờ hiện/ẩn trường "Kênh" của điểm bán, không thêm API, đổi tên GT/MT theo ngành để sau; (3) giữ 3 cấp Vùng/Miền/Địa bàn, tên cấp cấu hình được để sau; (4) `GET /api/dms/work-plans` cần `work-plans:view`. Nhân sự/KPI, Chấm công, Viếng thăm, POSM tách sang `views-field-force.js`. Gate kênh ẩn đã có test FE với schema giả lập; chưa kiểm tra trên trình duyệt với BE thật (dồn Phase 4). Việc chưa xong đã chép sang Phase 3i và Phase 4.

---

## Phase 3g — Slice CRM

**Phạm vi:** `contacts`, `leads`, `invoices`, `communications` (`views-crm-admin.js`): state riêng, guard `crm:*`, khung lỗi, lỗi tại field; Lead → Outlet qua DOA dùng stepper của 3d.

**Việc dồn từ phase trước**

- Phase 3d: component `workflowStepperHtml`, `auditTimelineHtml` (`ui-table.js`) và `buildApprovalStepper`/`buildApprovalTimelineEvents` (`views-crm-admin.js`) đã có; màn Lead chưa dùng. Chuyển đổi Lead tạo phiếu DOA `LeadConvert`: hiện tiến trình phiếu trong chi tiết Lead.

**Quyết định cần người dùng:** chưa có.

**Mobile:** viếng thăm/chuyển đổi Lead trên Mobile; chỉ additive.

**Gate:** chuyển đổi Lead tạo đúng điểm bán qua phê duyệt; chế độ tập đoàn chỉ xem.

**Kết quả (2026-12-12):** hoàn tất, báo cáo [PHASE_3G_CRM.md](./PHASE_3G_CRM.md). Người dùng đồng ý cả 5 đề xuất: (1) ghi CRM cần quyền Tạo/Sửa/Xóa của tài nguyên, viếng thăm/thất bại/chuyển đổi lead cần `leads:update`, nhân sự chưa gán quyền tường minh nào giữ hành vi cũ; (2) giai đoạn hệ thống của lead chỉ đổi qua nghiệp vụ; (3) chuyển đổi gửi lại khi đang chờ duyệt trả `200` kèm phiếu đang có; (4) phiếu bị từ chối trả lead về `Visited`/`New`; (5) nút phát hành hóa đơn điện tử giữ tắt, tích hợp thật để Phase 4. BE `b134653`; 4 màn tách sang `views-crm.js`. Gate chuyển đổi qua phê duyệt có test BE (từ chối rồi gửi lại, duyệt tạo điểm bán); chưa kiểm tra trên trình duyệt với BE thật (dồn Phase 4). Việc chưa xong đã chép sang Phase 3i và Phase 4.

---

## Phase 3h — Slice Báo cáo và Tự động hóa

**Phạm vi**

- `views-dashboard-reports.js` (dashboard, báo cáo bán hàng, chấm công tổng hợp), `views-dynamic-reports.js`, `views-automation.js`: state riêng, guard `reports:export`, `automation:*`, khung lỗi.
- **Saved view** cho bảng (yêu cầu `skill_UIUX.md` mục 3) nếu người dùng cần.
- Bộ lọc trường tùy chỉnh trong báo cáo (dataset có `customFields`).

**Việc dồn từ phase trước**

- Phase 1.3 (quyết định 2): phân hệ riêng cấp tập đoàn (báo cáo hợp nhất) để sau.
- Nhánh `wip/be-chua-commit-20261211`: export CSV `attendance-overview` trong `DataTransferEndpoints.cs`.

**Quyết định cần người dùng**

1. Báo cáo hợp nhất tập đoàn có làm ở phase này không, và có phải phân hệ bật riêng cho tập đoàn không.
2. Có cần saved view không.

**Gate:** báo cáo ở chế độ tập đoàn gộp đúng công ty con; xuất file theo quyền `export`.

**Kết quả (2026-12-12):** hoàn tất, báo cáo [PHASE_3H_REPORTS_AUTOMATION.md](./PHASE_3H_REPORTS_AUTOMATION.md). Người dùng chốt cả 5 đề xuất: (1) không làm phân hệ báo cáo hợp nhất riêng, báo cáo hiện có gộp công ty con và có cột Công ty, phân hệ riêng chuyển backlog Phase 4; (2) không làm saved view (backlog Phase 4); (3) tự động hóa ở chế độ tập đoàn chỉ xem (`409`); (4) xuất báo cáo cần `reports:export` (chấm công tổng hợp nhận thêm `attendance:export`), nhân sự chưa gán quyền tường minh nào giữ hành vi cũ; (5) trường tùy chỉnh điểm bán vào dataset `sales.orders`, `field.visits` (cột và bộ lọc). BE `8d67cd9`; dashboard lấy doanh số từ API mới `sales-daily`. Export CSV chấm công từ nhánh dở đã có trên `main`, phase này thêm quyền xuất và lọc vai trò/kênh. Gate tập đoàn và quyền `export` có test BE/FE; chưa kiểm tra trên trình duyệt với BE thật (dồn Phase 4). Việc chưa xong đã chép sang Phase 3i và Phase 4.

---

## Phase 3i — Slice Quản trị và dọn state toàn cục

**Phạm vi**

- `company-settings`, `roles`, `companies`, `users`, `audit`, menu động (`views-dynamic-menu.js`): state riêng, guard, khung lỗi, form dài trong trang.
- Gỡ các trường danh sách dùng chung khỏi `state` trong `core.js` (`pageData`, `pageNumber`, `search`, `filters`, `total`, `totalCount`...) khi không còn màn nào dùng; thêm test tĩnh chặn dùng lại.
- Hoàn tất việc dời từ Phase 1.2c: "object state riêng cho từng màn hình" (bắt đầu từ Phase 3a).

**Việc dồn từ phase trước**

- Phase 1.2c → Phase 3: state riêng theo màn hình. Tiến độ: đã chuyển Sản phẩm, Bảng giá (bộ lọc), NPP, Chuỗi, Điểm bán; mỗi slice 3c–3h chuyển màn của mình, 3i chuyển phần còn lại và gỡ state chung.
- Phase 3a: form chỉ đọc trong popup ở chế độ tập đoàn phải khai báo `data-allow-in-group`; rà toàn bộ khi gỡ state chung.
- Phase 3d: bảng "Cấu hình quy trình đơn Sell-out" trong Cài đặt công ty (`views-crm-admin.js`, gọi `GET/PUT /api/dms/order-workflow-steps`) chưa chuyển state riêng, chưa có lỗi tại field; thuộc màn `company-settings`. Tiến độ state riêng: thêm Đơn sell-in, Đơn sell-out, Phê duyệt (yêu cầu và luồng DOA).
- Phase 3e: tiến độ state riêng thêm màn Kho & tồn kho (6 tab) và tab ĐVT/quy đổi của màn Sản phẩm. Quản trị trường tùy chỉnh (`company-settings`) đã có entity Kho nhưng chưa chuyển state riêng.
- Phase 3f: tiến độ state riêng thêm Địa bàn (3 cấp và phân công phường), Tuyến, Nhân sự & KPI (3 tab), Chấm công & lịch công tác, Kế hoạch MCP & viếng thăm (3 tab), POSM. `state.territoryTab` và `state.tab` vẫn dùng để chọn tab (giống các màn trước); gỡ khi dọn state chung.
- Phase 3g: tiến độ state riêng thêm Liên hệ, Điểm bán tiềm năng, Hóa đơn điện tử, Tin nhắn & tích hợp (2 tab, `views-crm.js`). Màn Tin nhắn vẫn dùng `state.tab` để chọn tab. Quyền ghi kèm hành vi cũ (`TenantContext.HasWriteOrLegacyAsync`, BE) mới áp dụng cho CRM; rà các màn quản trị còn ghi không kiểm tra quyền khi chuyển màn.
- Phase 3h: tiến độ state riêng thêm Dashboard, Tổng quan nhân viên, Báo cáo quản trị (4 tab), Báo cáo động, Tự động hóa (3 tab). Báo cáo quản trị và Tự động hóa vẫn dùng `state.tab` để chọn tab. Quyền xuất kèm hành vi cũ (`TenantContext.HasExportOrLegacyAsync`) mới áp dụng cho chấm công tổng hợp và hàng đợi Excel báo cáo động; các thực thể CSV khác (`data-transfer` điểm bán, sản phẩm, bảng giá…) vẫn xuất theo quyền xem, rà cùng ma trận quyền ở màn `roles`.

**Gate:** `grep state.pageData` trong `public/js/views-*.js` không còn kết quả; toàn bộ test pass.

**Kết quả (2026-12-12):** hoàn tất, báo cáo [PHASE_3I_ADMIN_STATE.md](./PHASE_3I_ADMIN_STATE.md). Người dùng đồng ý cả 4 đề xuất: (1) giữ `state.tab`/`state.territoryTab` làm bộ chọn tab, gỡ các trường danh sách chung; (2) hoàn serial khi trả hàng (BE, `serialNumbers` tùy chọn, cột mới kèm migration và script Postgres); (3) mọi CSV `data-transfer` cần `<resource>:export`; (4) sửa/xóa mềm ngưỡng min/max theo quyền, tập đoàn `409`. Gate đạt: `state` không còn `pageData`, `pageNumber`, `pageSize`, `search`, `sortBy`, `sortDir`, `status`, `filters`; test tĩnh `admin-state-slice.test.js` chặn dùng lại trong `public/app.js` và `public/js/*.js`. BE `e103610` (85/85), FE 198/198.

---

## Phase 4 — QA, UAT và rollout

**Phạm vi** (theo `SKILL_Tester.md` mục 3–5)

- Bộ browser E2E tự động (Chrome/Firefox) cho luồng chính, chạy với BE local và database tạm có dữ liệu mẫu.
- RBAC 8 quyền, multi-company isolation, multi-industry (ít nhất 3 ngành), visual regression, keyboard/tablet/mobile.
- Mobile backward compatibility: contract test payload cũ/mới cho các API đã đổi ở Phase 1.3–3i (bảng trong `API_MOBILE_COMPATIBILITY.md`).
- Rollout: migration database Postgres, kế hoạch rollback, UAT theo persona.

**Việc dồn từ phase trước**

- Phase 1.2 và 1.3: chưa có bộ E2E tự động; đổi trang/đổi công ty liên tục chưa kiểm chứng trên trình duyệt thật với BE thật.
- Phase 2: `database/postgres/yourdms_schema.sql` dùng `CREATE TABLE IF NOT EXISTS`, database đã tồn tại không tự có cột/bảng mới; cần chạy EF migration hoặc script ALTER khi triển khai.
- Phase 2: Mobile chưa hiển thị trường tùy chỉnh (việc của repository Mobile; dữ liệu không mất vì không gửi thì giữ nguyên). Cần xác nhận với owner Mobile.
- Phase 3a/3b: lọc trường tùy chỉnh và tìm kiếm ở danh sách điểm bán (chính thức và nháp) chạy trong bộ nhớ; cần cột/chỉ mục riêng nếu một công ty có hàng trăm nghìn điểm bán. Đo tải ở phase này.
- Phase 1.3: đổi hành vi Mobile ở group context (`200 → 403` cho tài khoản tập đoàn không có vai trò ở công ty con) cần owner Mobile xác nhận.
- Phase 3c: `GET /api/dms/prices` lọc, tìm, sắp xếp và phân trang trong bộ nhớ sau khi tải toàn bộ giá còn hiệu lực; danh mục sản phẩm tải tối đa 2.000 SKU (form giá/CTKM đọc lần lượt các trang 200). Đo tải và chuyển xuống truy vấn DB nếu cần.
- Phase 3c (quyết định 2 của người dùng): phạm vi giá giữ Vùng/Miền/Tất cả; mô hình mở (theo cấp địa bàn bất kỳ hoặc nhóm khách hàng) là backlog, chỉ làm khi có công ty thật cần, additive theo `MASTER_DATA_TARGET.md`.
- Phase 3c: chưa kiểm tra trên trình duyệt hiển thị lỗi nhập CSV bảng giá theo dòng/cột và tài khoản chỉ có `prices:update` (BE đã có test 422); đưa vào bộ E2E.
- Phase 3d (quyết định 3): `POST /api/approvals/requests/{id}/decision` nay bắt buộc `approvals:approve`; người duyệt trên Mobile thiếu quyền này nhận `403`. Cần owner Mobile xác nhận và rà vai trò người duyệt trên dữ liệu thật trước khi triển khai.
- Phase 3d: quyết định phê duyệt chỉ kiểm tra quyền `approvals:approve`, chưa kiểm tra người duyệt có đúng vai trò/người duyệt của cấp hiện tại trong luồng DOA (`ApproverRoleId`, `ApproverUserId`). Backlog, cần người dùng chốt trước khi làm.
- Phase 3d (quyết định 4): timeline đơn chỉ giữ lần gần nhất của mỗi mốc (ví dụ trả lại hai lần chỉ thấy lần sau); lịch sử đầy đủ xem qua audit (cần quyền `audit:view`). Bảng lịch sử trạng thái là backlog khi có nhu cầu.
- Phase 3d: `GET /api/dms/orders` lọc, tìm, sắp xếp, phân trang trong bộ nhớ sau khi tải toàn bộ đơn trong phạm vi; `GET /api/approvals/requests?search=` dùng `lower()` (SQLite chỉ hạ chữ ASCII, PostgreSQL đúng), chưa bỏ dấu. Đo tải và chuyển truy vấn khi cần.
- Phase 3d: chưa kiểm tra trên trình duyệt đơn sell-in, sửa/trả lại/hủy đơn, phiếu duyệt nhiều cấp gặp `409` và tài khoản thiếu `approvals:approve` (đã có test BE/FE); đưa vào bộ E2E.
- Phase 3d: quy tắc nhập CSV điểm bán dòng `Status = Draft` từ tài khoản không gắn nhân sự (lỗi 422 tại cột Status) chưa có test BE riêng; đưa vào bộ E2E/contract.
- Phase 3e: database PostgreSQL đang chạy phải chạy `database/postgres/upgrades/20261211_phase3e_inventory.sql` (BE) hoặc EF migration `AddInventorySerialAndWarehouseCustomFields` trước khi triển khai BE mới.
- Phase 3e: `PUT /api/dms/inventory/lots` nay cần `inventory:update` (trước chỉ cần quyền xem); key lỗi kiểm kê đổi thành `onHandQuantity`/`adjustmentNote`. Cần owner Mobile xác nhận.
- Phase 3e → 3i: phiếu trả hàng hoàn serial về kho đã làm ở Phase 3i (BE). Còn mở: web chưa có màn phiếu trả hàng để nhập serial (backlog); Mobile cần gửi `serialNumbers` để dùng.
- Phase 3e: idempotency xuất kho quy đổi kiểm tra theo `StockMovement` đã ghi; hai request đến cùng lúc vẫn có thể cùng chạy (web đã chống bấm trùng). Cân nhắc chỉ mục duy nhất.
- Phase 3e: `GET /api/dms/inventory` lọc/phân trang trong bộ nhớ; danh sách phiếu nhập chưa phân trang phía server. Đo tải.
- Phase 3e: bảng kho chưa gán loại kho từ web (API `PUT /warehouses/{id}/types` đã có). Backlog. (Sửa/xóa ngưỡng min/max đã làm ở Phase 3i.)
- Phase 3e: chưa kiểm tra trên trình duyệt chế độ tập đoàn, tài khoản thiếu `inventory:update`/`inventory:approve`, xuất kho đơn hàng gán serial, khai báo lô và thêm ngưỡng min/max (đã có test FE/BE); đưa vào bộ E2E.
- Phase 3f (quyết định 4): `GET /api/dms/work-plans` nay cần `work-plans:view` (trước không kiểm tra quyền); check-in gửi lại cùng `clientReferenceId` trả `200` kèm lượt cũ, check-out lặp hợp lệ trả `200` thay vì `409`. Cần owner Mobile xác nhận.
- Phase 3f: tìm kiếm ở danh sách viếng thăm, kế hoạch MCP, POSM, chấm công tìm nhân sự/điểm bán trong bộ nhớ trên các công ty đang xem; đo tải với công ty nhiều điểm bán. Hai request check-in cùng mã đến cùng lúc vẫn có thể cùng chạy: cân nhắc chỉ mục duy nhất `(CompanyId, EmployeeId, ClientReferenceId)`.
- Phase 3f: chưa kiểm tra trên trình duyệt với BE thật 6 màn Địa bàn, Tuyến, Nhân sự & KPI, Chấm công, Viếng thăm & MCP, POSM; công ty ngành ẩn Kênh (Dược phẩm), tài khoản thiếu quyền ghi, chế độ tập đoàn (đã có test FE/BE); đưa vào bộ E2E.
- Phase 3g (quyết định 1 và 2): ghi CRM (liên hệ, lead, hóa đơn, tin nhắn) nay cần quyền Tạo/Sửa/Xóa (tài khoản có ma trận quyền nhưng thiếu quyền nhận `403`, nhân sự chưa gán quyền giữ hành vi cũ); `PUT` lead không đổi được giai đoạn hệ thống, `title` rỗng trả `400`; chuyển đổi gửi lại trả `200`. Cần owner Mobile xác nhận.
- Phase 3g: tìm kiếm lead, liên hệ, hóa đơn, tin nhắn, nhật ký tích hợp lọc trong bộ nhớ; form lead/chuyển đổi đọc NPP, địa bàn, tuyến, nhân sự không phân trang. Đo tải. Hai request chuyển đổi cùng lúc vẫn có thể cùng tạo phiếu (web đã chống bấm trùng): cân nhắc khóa theo lead.
- Phase 3g (quyết định 5): tích hợp nhà cung cấp hóa đơn điện tử thật (VNPT, Viettel, MISA...) là backlog; nút phát hành giữ tắt khi BE trả `501`. Lọc liên hệ theo loại cần tham số BE mới (backlog).
- Phase 3g: chưa kiểm tra trên trình duyệt với BE thật 4 màn CRM, chuyển đổi lead qua phê duyệt nhiều cấp, tài khoản thiếu quyền ghi, chế độ tập đoàn, công ty ngành ẩn Kênh (đã có test FE/BE); đưa vào bộ E2E.
- Phase 3h (quyết định 1 và 2): phân hệ báo cáo hợp nhất cấp tập đoàn (bật riêng cho tập đoàn) và saved view cho bảng là backlog, chỉ làm khi người dùng cần.
- Phase 3h (quyết định 4): xuất CSV chấm công tổng hợp và hàng đợi Excel báo cáo động nay cần quyền `export` (tài khoản có ma trận quyền nhưng thiếu quyền nhận `403`); ghi tự động hóa ở chế độ tập đoàn trả `409`. Cần owner Mobile xác nhận.
- Phase 3h: lưới sell-out (`/reports/sales-out-grid`) và dataset báo cáo động vẫn gom theo ngày UTC (chỉ `sales-daily` theo múi giờ công ty); lọc trường tùy chỉnh trong báo cáo động chạy trong bộ nhớ. Đo tải và chuyển sang múi giờ công ty.
- Phase 3h: chưa kiểm tra trên trình duyệt với BE thật Dashboard, Tổng quan nhân viên, Báo cáo quản trị, Báo cáo động (bộ lọc trường tùy chỉnh, hàng đợi Excel), Tự động hóa; chế độ tập đoàn gộp công ty con, tài khoản thiếu `reports:export` (đã có test FE/BE); đưa vào bộ E2E.
- Phase 3i (quyết định 2 và 3): database PostgreSQL đang chạy phải chạy `database/postgres/upgrades/20261212_phase3i_sales_return_serials.sql` (BE) hoặc EF migration `AddSalesReturnLineSerials` trước khi triển khai BE mới. Xuất CSV `data-transfer` mọi thực thể nay cần `<resource>:export` (tài khoản có ma trận quyền nhưng thiếu quyền nhận `403`); phiếu trả có serial sai nhận `400`. Cần owner Mobile xác nhận.
- Phase 3i: danh sách vai trò, công ty, người dùng tải toàn bộ rồi tìm trong trình duyệt (BE chưa phân trang); thông báo mới của các màn quản trị chưa có bản dịch tiếng Anh; nút "Cấu hình quyền" ở màn Người dùng chưa ẩn ở chế độ tập đoàn (popup vẫn chỉ xem). Đo tải và bổ sung.
- Phase 3i: chưa kiểm tra trên trình duyệt với BE thật các màn Cấu hình công ty (kể cả quy trình sell-out, tiền tệ, trường tùy chỉnh), Vai trò, Tập đoàn & công ty, Người dùng, Nhật ký, Menu động, sửa/xóa min/max; chế độ tập đoàn, tài khoản thiếu quyền (đã có test FE/BE); đưa vào bộ E2E.
- Phase 3f (quyết định 2 và 3 của người dùng): đổi tên kênh GT/MT theo ngành và tên cấp địa bàn cấu hình được (thay Vùng/Miền/Địa bàn cố định) là backlog, chỉ làm khi có công ty thật cần, additive theo `MASTER_DATA_TARGET.md`.

**Quyết định cần người dùng**

1. Công cụ E2E: dự án không có dependency npm. Đề xuất dùng Playwright trong thư mục `tests/e2e` riêng có `package.json` riêng, không ảnh hưởng `npm start`/Docker.
2. Môi trường UAT và danh sách persona/công ty/ngành thật.

**Gate (release):** smoke, regression, security, Mobile compatibility pass; không còn defect P0/P1 mở.

**Kết quả (2026-12-12):** hoàn tất phần kiểm thử, báo cáo [PHASE_4_QA_UAT_ROLLOUT.md](./PHASE_4_QA_UAT_ROLLOUT.md). Người dùng đồng ý cả 5 đề xuất: (1) Playwright trong `tests/e2e` có `package.json` riêng; (2) Postgres chỉ kiểm tra tĩnh, chạy thật là bước UAT phía người dùng; (3) thư mục Flutter chỉ đọc (kết quả: app này gọi bộ API khác, không phải client của BE YourDMS); (4) không làm tính năng mới, backlog ghi lại; (5) UAT dùng tài khoản demo và 3 ngành (dùng Vật liệu xây dựng thay Thời trang vì danh mục ngành không có Thời trang). E2E 52/52 (Chromium 28, Firefox 24), BE `1cd667a` (90/90), FE 198/198. Đã sửa: tìm kiếm viếng thăm/tần suất/POSM trả `500` khi khớp hơn 32.766 điểm bán, nút ghi hiện chớp nhoáng khi thiếu quyền, tràn ngang mobile, nút "Cấu hình quyền" ở chế độ tập đoàn, 47 bản dịch; bổ sung script nâng cấp Postgres Phase 2 và script rà vai trò. Gate: smoke, regression, security đạt; Mobile chỉ đạt phần contract test. Còn mở: owner Mobile xác nhận các đổi hành vi 1.3–3i, chạy trên Postgres thật. P1 vai trò nhân viên bán hàng thiếu quyền xem lịch đã xử lý theo quyết định "nhân viên xem lịch của chính mình, SS trở lên xem lịch của nhân viên cấp dưới" (BE `bf5a503`, 91/91). Còn mở khác:, xuất CSV giới hạn 5.000 dòng, backlog ở mục 10 của báo cáo.

---

## Bảng theo dõi

| Phase | Trạng thái | Báo cáo | Ghi chú |
|---|---|---|---|
| 0 | Hoàn tất | `PHASE_0_BASELINE.md` | |
| 1, 1.1, 1.2a/b/c | Hoàn tất | `PHASE_1_CONTEXT_SECURITY.md` | state riêng theo màn hình dời sang Phase 3 |
| 1.3 | Hoàn tất | `PHASE_1_3_GROUP_CONTEXT.md` | |
| 2 | Hoàn tất | `PHASE_2_MASTER_DATA.md` | |
| 3a | Hoàn tất | `PHASE_3_FE_FOUNDATION.md` | |
| 3b | Hoàn tất | `PHASE_3B_PARTY.md` | |
| 3c | Hoàn tất | `PHASE_3C_PRICING_PROMO.md` | BE `06c868a`; ĐVT dồn 3e; đo tải giá, phạm vi giá mở, E2E nhập CSV dồn 4 |
| 3d | Hoàn tất | `PHASE_3D_ORDERS_APPROVALS.md` | BE `b31c8f7` + tìm kiếm phiếu duyệt; Lead dùng stepper dồn 3g; cấu hình quy trình đơn dồn 3i; Mobile xác nhận quyền duyệt, người duyệt theo cấp, đo tải đơn dồn 4 |
| 3e | Hoàn tất | `PHASE_3E_INVENTORY.md` | BE `daa2097`; người dùng chốt làm luôn Serial/bảo hành và trường tùy chỉnh Kho; state riêng màn còn lại dồn 3i; migration Postgres, quyền khai báo lô, serial phiếu trả hàng, đo tải, E2E dồn 4 |
| 3f | Hoàn tất | `PHASE_3F_FIELD_FORCE.md` | BE `7676a1b`; tách `views-field-force.js`; state riêng màn còn lại dồn 3i; Mobile xác nhận work-plans/check-in, đo tải tìm kiếm, E2E, tên cấp địa bàn và đổi tên GT/MT dồn 4 |
| 3g | Hoàn tất | `PHASE_3G_CRM.md` | BE `b134653`, FE `4c01d37`; tách `views-crm.js`; state riêng màn còn lại dồn 3i; Mobile xác nhận quyền ghi CRM và hành vi lead, đo tải tìm kiếm CRM, tích hợp hóa đơn điện tử, E2E dồn 4 |
| 3h | Hoàn tất | `PHASE_3H_REPORTS_AUTOMATION.md` | BE `8d67cd9`, FE `e2a8930`; state riêng màn còn lại và quyền xuất CSV khác dồn 3i; báo cáo hợp nhất tập đoàn, saved view, ngày theo múi giờ cho lưới sell-out/dataset, đo tải, Mobile xác nhận quyền xuất, E2E dồn 4 |
| 3i | Hoàn tất | `PHASE_3I_ADMIN_STATE.md` | BE `e103610`, FE `b57f91c`; gỡ state danh sách chung, test tĩnh chặn dùng lại; serial trả hàng và sửa/xóa min/max (dồn 3e) đã làm; migration Postgres, Mobile xác nhận quyền xuất CSV và serial trả hàng, màn trả hàng trên web, bản dịch, đo tải, E2E dồn 4 |
| 4 | Hoàn tất phần kiểm thử | `PHASE_4_QA_UAT_ROLLOUT.md` | BE `bf5a503`; E2E 52/52 Chromium + Firefox; không còn P0/P1; còn mở: owner Mobile xác nhận, Postgres thật (UAT), xuất CSV 5.000 dòng, backlog |
