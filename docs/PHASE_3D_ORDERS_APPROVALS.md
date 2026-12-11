# Phase 3d — Slice Đơn hàng và Phê duyệt

Ngày: 2026-12-11. Trạng thái: hoàn tất code và kiểm thử. BE đã commit và push; FE chờ người dùng xác nhận commit.

## Tài liệu đã đọc & ràng buộc áp dụng

- `CLAUDE.md`, `README.md`, `All_api.md`, `docs/PHASE_ROADMAP.md` (mục Phase 3d), `docs/PO_RESTRUCTURE_PLAN.md`, `docs/PHASE_3_FE_FOUNDATION.md`, `docs/PHASE_3B_PARTY.md`, `docs/PHASE_3C_PRICING_PROMO.md`, `docs/API_MOBILE_COMPATIBILITY.md`, `docs/MASTER_DATA_TARGET.md`.
- Skill: `SKILL.md`, `SKILL_PO_DMS.md`, `SKILL_BE_MOBILE.md` (API dùng chung với Mobile chỉ additive, giữ `Idempotency-Key`), `SKILL_Tester.md`, `skill_UIUX.md` (không dùng popup cho quy trình dài, lỗi tại field, giữ dữ liệu, chống bấm trùng).
- Backend `backend_YourDMS` `main` tại `06c868a`: `OrderEndpoints.cs`, `OutletEndpoints.cs`, `ApprovalEndpoints.cs`, `AuditEndpoints.cs`, `DataTransferEndpoints.cs`, `Domain/Entities.cs` (`DmsOrder`, `OrderStatusDefinition`, `OrderWorkflowStepConfig`, `ApprovalRequest`).
- Ràng buộc: đơn hàng và submit là API Mobile dùng nhiều nhất; mọi đổi semantics có bảng tương thích và test payload cũ/mới; không hard-code danh sách trạng thái đơn Sell-out.

## Quyết định người dùng (chốt 2026-12-11)

1. Gửi lại nháp điểm bán đang `PendingApproval` hoặc đã `Approved`: trả `200` kèm yêu cầu duyệt đang có, không tạo mới (phương án A).
2. Nháp điểm bán do tài khoản không gắn nhân sự tạo: chặn tạo, trả `422`.
3. Quyết định phê duyệt bắt buộc quyền `approvals:approve`.
4. Timeline đơn dựng từ các mốc thời gian sẵn có trên đơn và audit, không thêm bảng lịch sử, không migration.

## Lỗi đã sửa

- BE: `POST /api/approvals/requests/{id}/decision` không kiểm tra quyền; mọi tài khoản trong công ty đều duyệt được phiếu.
- BE: bấm "Gửi quyết định" hai lần ở phiếu nhiều cấp làm phiếu nhảy qua hai cấp.
- BE: gửi lại nháp điểm bán đã gửi (Mobile retry offline) tạo thêm yêu cầu duyệt trùng.
- BE: Admin tạo nháp qua API/import thì không ai gửi duyệt được nháp đó (việc dồn từ Phase 3b).
- FE: danh sách Phê duyệt không phân trang, chỉ thấy 50 phiếu đầu; tìm kiếm chạy trên dữ liệu đã tải.
- FE: form tạo/sửa đơn là popup dài, lỗi hiện một dòng chung; danh mục sản phẩm trong form chỉ có 50 SKU đầu (`GET /api/dms/products` không phân trang).
- FE: `Idempotency-Key` tạo mới mỗi lần bấm lưu, nên bấm lại sau lỗi mạng vẫn có thể tạo đơn trùng; các nút chuyển trạng thái bấm nhanh hai lần gửi hai request.
- FE: màn Đơn hàng và Phê duyệt đọc/ghi `state.pageData`, `state.search`, `state.status`, `state.filters` dùng chung; lỗi tải hiện chuỗi lỗi thô, không có thử lại.
- FE: nút gửi trong các popup của màn Đơn hàng chưa khai báo thao tác ghi (việc dồn từ Phase 3a/1.3); nút "Quyết định" hiện với cả tài khoản không có quyền duyệt.

## Thay đổi

### Backend (`backend_YourDMS`, commit `b31c8f7` và commit tìm kiếm phiếu duyệt)

| File | Thay đổi |
|---|---|
| `Modules/Approvals/ApprovalEndpoints.cs` | `decision`: bắt buộc `approvals:approve`, chế độ tập đoàn `409`, nhận `expectedStep` tùy chọn (lệch `currentStep` trả `409` kèm `currentStep`, `totalSteps`). `GET /requests` nhận `search` (tiêu đề, người gửi). |
| `Modules/Network/OutletEndpoints.cs` | `submit`: nháp đã gửi trả `200` kèm `{ outlet, approval }` đang có. `POST /outlets/drafts` và `POST /outlets` (`approvalStatus = Draft`): tài khoản không gắn nhân sự trả `422` (`errors.createdByEmployeeId`); `/drafts` ở chế độ tập đoàn trả `409`. |
| `Modules/Reporting/DataTransferEndpoints.cs` | Import `outlets` dòng `Status = Draft`: ghi nhân viên nhập là người tạo nháp; tài khoản không gắn nhân sự nhận lỗi 422 tại cột `Status`. |
| `YourDms.Api.Tests/ApprovalDecisionPhase3dTests.cs` (mới) | Quyết định cần quyền, `expectedStep` chặn bấm trùng, client cũ không gửi `expectedStep` chạy như cũ, tìm kiếm phiếu. |
| `YourDms.Api.Tests/IndustryProfileAndCustomFieldTests.cs`, `ModularArchitectureAndCompanyModulesTests.cs` | Nháp do nhân viên tạo; Admin tạo nháp nhận `422`; gửi lại nháp chờ duyệt/đã duyệt trả `200` đúng yêu cầu cũ, không tạo yêu cầu thứ hai. Đây là thay đổi theo quyết định 2 của người dùng, không phải sửa test để khớp lỗi. |
| `Main/README.md`, `Main/All_api.md`, `docs/ARCHITECTURE.md` | Ghi contract mới. |

### Frontend

| File | Thay đổi |
|---|---|
| `public/js/ui-table.js` | Component dùng chung `workflowStepperHtml` (bước đã xong/đang xử lý/chưa tới, kết quả trả lại/từ chối/hủy, ghi chú), `auditTimelineHtml` (sự kiện cũ trước, escape nội dung), `createActionGuard` (chống bấm trùng theo khóa, khóa nút khi đang chạy). Thao tác `decision` thuộc nhóm duyệt (ẩn ở chế độ tập đoàn, cần quyền approve). |
| `public/js/views-commerce.js` | Đơn sell-in/sell-out: `getViewState("orders-SellIn" / "orders-SellOut")`, phân trang/tìm/sắp xếp/lọc trạng thái phía server, `showLoadError` có thử lại. Form tạo/sửa đơn là vùng làm việc trong trang, danh mục sản phẩm tải đủ (`fetchAllProducts`), lỗi tại field (NPP, tiền tệ, điểm bán, chiết khấu, thuế, dòng sản phẩm) và tóm tắt lỗi, một `Idempotency-Key` cho cả phiên form. Popup trả lại, hủy, xuất kho, xét duyệt sell-in, giao hàng, áp CTKM: lỗi tại field, nút gửi khai báo `data-write-action`, chống bấm trùng. Nút chuyển trạng thái (gửi duyệt, duyệt, bắt đầu giao, hủy sell-in, tính CTKM) chống bấm trùng. Chi tiết đơn có stepper theo `/api/dms/order-statuses`, lý do khóa chỉnh sửa và timeline. Hàm dùng chung: `buildOrderStepper`, `buildOrderTimelineEvents`, `orderLockReason`, `validateOrderInput`. |
| `public/js/views-crm-admin.js` | Phê duyệt: `getViewState("approval-requests")` và `getViewState("approval-workflows")`, phân trang và tìm kiếm phía server, lọc trạng thái/loại phiếu, khung lỗi có thử lại; nút tạo khai báo `data-perm="approvals:create"`; "Quyết định" chỉ hiện khi có `approvals:approve`; popup quyết định có stepper các cấp, bắt buộc nhận xét khi từ chối, gửi `expectedStep`, gặp `409` thì tải lại danh sách; chi tiết phiếu có stepper và lịch sử duyệt từng cấp. Hàm dùng chung: `buildApprovalStepper`, `buildApprovalTimelineEvents`. |
| `public/js/core.js` | Bỏ `selectedOrderType` khỏi `state` (không còn chỗ dùng). |
| `public/styles.css` | Style stepper, timeline, lý do khóa. |
| `tests/orders-approvals-slice.test.js` (mới) | 10 test. |
| `tests/helpers/mock-container.js` (mới) | Vùng chứa giả lập dùng chung, chép từ `sellout-workflow-and-ward-territory.test.js`. |

## Kiểm thử

- BE: `dotnet test` 65/65 (gồm `ApprovalDecisionPhase3dTests` và test nháp điểm bán đã cập nhật).
- FE: 159/159 (`npm test`), thêm 10 test. `node --check` toàn bộ `server.js`, `public/app.js`, `public/js/*.js`; `GET /healthz` trả 200.
- Trình duyệt (BE local trên CSDL tạm, dữ liệu mẫu, tài khoản `tni_group_admin`):
  - Công ty `DEFAULT`: tạo đơn sell-out trong vùng làm việc; lưu trống hiện lỗi tại field Điểm bán và dòng sản phẩm; bấm đúp nút tạo chỉ gửi một `POST /api/dms/orders` (một đơn `SO-009`). Đơn đi hết quy trình Nháp → Áp dụng CTKM → Gửi duyệt → Duyệt → Xuất kho (thiếu kho hiện lỗi tại field) → Giao hàng → Hoàn thành; bấm đúp các nút gửi popup không tạo request thừa. Chi tiết đơn: stepper 8 bước đều xong, lý do khóa, timeline đúng thứ tự.
  - Phê duyệt: tạo phiếu (thiếu tiêu đề hiện lỗi tại field, bấm đúp chỉ tạo một phiếu); popup quyết định có stepper; từ chối không nhận xét bị chặn ở client; bấm đúp "Duyệt" chỉ gửi một quyết định; tìm kiếm gửi `search` lên server.
  - Toàn tập đoàn: Đơn sell-out và Phê duyệt chỉ còn "Chi tiết", không có nút tạo; bảng đơn có cột Công ty.
  - Sửa sau kiểm tra: timeline đơn sell-out hiện trùng mốc "Xét duyệt đơn" và "Duyệt đơn" (BE ghi `reviewedAt` khi duyệt); nay chỉ hiện mốc xét duyệt cho sell-in hoặc khi bị từ chối.
  - Chưa kiểm tra trên trình duyệt: đơn sell-in, sửa đơn, trả lại/hủy đơn, phiếu nhiều cấp và `409` khi lệch cấp (đã có test BE), tài khoản không có `approvals:approve`.

## Defect còn lại và rủi ro

- Người duyệt trên Mobile thiếu `approvals:approve` nay nhận `403` (quyết định 3). Cần owner Mobile xác nhận; đã dồn sang Phase 4.
- Quyết định phê duyệt chưa kiểm tra người duyệt đúng vai trò/người duyệt của cấp hiện tại trong luồng DOA. Backlog Phase 4, cần người dùng chốt.
- Timeline đơn chỉ giữ lần gần nhất của mỗi mốc; lịch sử đầy đủ qua audit (cần `audit:view`). Backlog Phase 4.
- `GET /api/dms/orders` xử lý lọc/phân trang trong bộ nhớ; tìm kiếm phiếu duyệt chưa bỏ dấu và trên SQLite chỉ hạ chữ ASCII. Dồn Phase 4 (đo tải).
- Quy tắc nhập CSV điểm bán dòng `Draft` từ tài khoản không gắn nhân sự chưa có test BE riêng. Dồn Phase 4.
- Bảng cấu hình quy trình đơn Sell-out trong Cài đặt công ty chưa chuyển state riêng. Dồn Phase 3i.
- Màn Lead chưa dùng stepper phiếu DOA. Dồn Phase 3g.

## Báo cáo tương thích API bắt buộc

| Hạng mục | Web FE | Mobile | Cách bảo vệ |
|---|---|---|---|
| `outlets/{id}/submit` gửi lại | không gọi | có lợi | trả `200` cùng dạng `{ outlet, approval }` |
| Tạo nháp không gắn nhân sự | không tạo nháp | nhân viên luôn gắn nhân sự | `422` có `errors.createdByEmployeeId` |
| `decision` quyền `approvals:approve` | ẩn nút khi thiếu quyền | **đổi hành vi**: thiếu quyền nhận `403` | cần owner Mobile xác nhận |
| `decision` `expectedStep` | gửi | không gửi thì như cũ | additive |
| `GET /approvals/requests` `search` | gửi | không gửi thì như cũ | additive |
| Đơn hàng | chỉ đổi FE | không đổi | giữ `Idempotency-Key`, payload, status |

| Mục | Kết quả |
|---|---|
| Web FE impact | Đơn hàng, Phê duyệt dùng state riêng, form đơn trong trang, stepper/timeline, chống bấm trùng. |
| Mobile impact | Gửi lại nháp không tạo yêu cầu trùng (có lợi). Người duyệt cần `approvals:approve` (đổi hành vi, cần xác nhận). |
| Backward compatibility | `expectedStep`, `search` tùy chọn; dạng phản hồi `submit`, `decision` giữ nguyên. Tạo nháp và quyết định phê duyệt siết quyền theo quyết định của người dùng. |
| Version/migration | Không có migration. |
| Offline/retry/idempotency | `submit` điểm bán idempotent theo trạng thái nháp; `decision` chống ghi trùng bằng `expectedStep`; web dùng một `Idempotency-Key` cho cả phiên form tạo đơn. |
| Contract test | `ApprovalDecisionPhase3dTests`, `OutletDrafts_SearchSortCustomFieldFilter_AndOnlyCreatorCanSubmit`, `GtCoreCompany_EnablesOnlyGtCoreModules_BlocksDisabledModules_AndAutoApprovesOutletSubmit` (BE); `tests/orders-approvals-slice.test.js` (FE). |
| Rollback | Revert hai commit BE của phase này (quyết định phê duyệt quay về không kiểm tra quyền) và commit FE. |
| Quyết định cần người dùng | Không có quyết định mới; backlog người duyệt theo cấp ở Phase 4. |

## Phase tiếp theo

Phase 3e — slice Tồn kho theo [PHASE_ROADMAP.md](./PHASE_ROADMAP.md).
