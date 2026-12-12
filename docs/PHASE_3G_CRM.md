# Phase 3g — Slice CRM

Ngày: 2026-12-12. Trạng thái: hoàn tất code và kiểm thử. BE đã commit và push (`b134653`); FE đã commit và push sau khi người dùng xác nhận (`4c01d37`).

## Tài liệu đã đọc & ràng buộc áp dụng

- `CLAUDE.md`, `README.md`, `All_api.md`, `docs/PHASE_ROADMAP.md` (mục Phase 3g), `docs/PO_RESTRUCTURE_PLAN.md`, `docs/PHASE_3_FE_FOUNDATION.md`, `docs/PHASE_3D_ORDERS_APPROVALS.md` (stepper, timeline, gửi lại nháp idempotent), `docs/PHASE_3F_FIELD_FORCE.md` (cờ ẩn Kênh, vùng làm việc trong trang), `docs/API_MOBILE_COMPATIBILITY.md`, `docs/MASTER_DATA_TARGET.md`.
- Skill: `SKILL.md`, `SKILL_PO_DMS.md`, `SKILL_BE_MOBILE.md` (chỉ additive; tài khoản Mobile cũ không được gãy), `SKILL_Tester.md`, `skill_UIUX.md` (form dài trong trang, lỗi tại field, giữ dữ liệu đã nhập, chống bấm trùng).
- Backend `backend_YourDMS` `main` tại `7676a1b`: `Modules/Crm/CrmEndpoints.cs`, `LeadConvertApprovalHandler.cs`, `Modules/Integrations/InvoiceEndpoints.cs`, `CommunicationEndpoints.cs`, `Modules/Approvals/ApprovalEndpoints.cs`, `Modules/Platform/TenantContext.cs`.

## Hiện trạng trước phase

- 4 màn Liên hệ, Điểm bán tiềm năng, Hóa đơn điện tử, Tin nhắn & tích hợp dùng `state.pageData`/`state.search`/`state.filters` chung; form trong popup, lỗi báo chung một dòng; GT/MT và "NPP (GT)" viết cứng; lead và hóa đơn, tin nhắn tải toàn bộ rồi tìm trên trình duyệt.
- BE: thêm/sửa/xóa liên hệ, lead, viếng thăm, đánh dấu thất bại, chuyển đổi lead, tạo hóa đơn, phát hành hóa đơn, tạo tin nhắn **không kiểm tra quyền ghi**; sửa/xóa/viếng thăm/chuyển đổi không chặn ở chế độ tập đoàn. `PUT /leads/{id}` đặt được thẳng giai đoạn `Converted` (bỏ qua phê duyệt). Bấm chuyển đổi hai lần tạo hai phiếu duyệt. Phiếu chuyển đổi bị từ chối để lead kẹt ở `PendingConversion`.

## Quyết định người dùng (chốt 2026-12-12 trong thread Phase 3g)

Người dùng đồng ý cả 5 đề xuất:

1. **Quyền ghi CRM:** mỗi tài nguyên (`contacts`, `leads`, `invoices`, `communications`) cần quyền Tạo/Sửa/Xóa; viếng thăm, đánh dấu thất bại, chuyển đổi lead cần `leads:update`. Tài khoản nhân sự chưa được gán quyền tường minh nào giữ hành vi cũ (giống quyền xem) để Mobile không gãy.
2. **Giai đoạn hệ thống:** sửa lead không đổi được vào/ra `PendingConversion`, `Converted`, `Lost`; chỉ đổi qua viếng thăm, thất bại, chuyển đổi và kết quả phê duyệt.
3. **Chuyển đổi gửi lại** khi lead đang chờ duyệt: trả `200` kèm phiếu đang có, không tạo phiếu mới (giống 3d với điểm bán nháp).
4. **Phiếu chuyển đổi bị từ chối:** lead về `Visited` (hoặc `New` nếu chưa viếng thăm) để gửi lại được.
5. **Hóa đơn điện tử:** giữ nút phát hành ở trạng thái tắt (BE trả `501` khi chưa cấu hình nhà cung cấp); tích hợp thật là backlog Phase 4.

## Thay đổi

### Backend (`backend_YourDMS`, commit `b134653`)

- `TenantContext.HasWriteOrLegacyAsync` và `GuardWriteAsync`: Admin luôn được; chế độ tập đoàn trả `409`; nhân sự chưa gán quyền tường minh nào được ghi như trước; còn lại cần `resource:action` (thiếu trả `403`).
- `CrmEndpoints.cs`: áp dụng quyền ghi cho `POST/PUT/DELETE /api/crm/contacts` và `/api/crm/leads`, `POST /leads/{id}/visit|lost|convert` (`leads:update`). `PUT /contacts/{id}` bắt buộc `name`; `PUT /leads/{id}` kiểm tra `title`, `score`, `probability`, `contactId` như `POST`.
- Lead: `POST` đưa giai đoạn hệ thống về `New` và bỏ `convertedOutletId`/`approvalRequestId`/`lostReason` client gửi; `PUT` giữ giai đoạn hiện tại khi client gửi giai đoạn hệ thống hoặc lead đang ở giai đoạn hệ thống.
- `POST /leads/{id}/convert`: lead đang `PendingConversion` với phiếu còn `Pending` trả `200` `{ lead, approval }` của phiếu đó.
- `LeadConvertApprovalHandler.ApplyRejectedAsync`: lead đang chờ đúng phiếu bị từ chối về `Visited`/`New`, giữ `approvalRequestId` để tra lịch sử.
- `GET /api/crm/leads`: thêm `search` (không dấu theo tên, SĐT, địa chỉ, người phụ trách, nguồn), `sortBy`/`sortDir`; lọc `stage=Lost` thì thấy lead thất bại (mặc định vẫn ẩn).
- `GET /api/invoices/electronic`: thêm `search`, `status`, `sortBy`/`sortDir`; `POST` cần `invoices:create`; `POST /{id}/issue` cần `invoices:update` (vẫn `501`).
- `GET /api/communications/messages`: thêm `search`, `channel`, `status`, `sortBy`/`sortDir`; `GET /logs`: thêm `status`, `search`; `POST /messages` cần `communications:create`.
- Test mới `CrmPhase3gTests.cs` (3 test). Không đổi database.

### Frontend

- File mới `public/js/views-crm.js`: Liên hệ, Điểm bán tiềm năng, Hóa đơn điện tử, Tin nhắn & tích hợp tách khỏi `views-crm-admin.js` (giống cách 3e, 3f tách màn). `renderCrmOrAdminPage` chuyển tiếp 4 màn sang `renderCrmPage`; màn Phê duyệt giữ nguyên chỗ cũ. `buildApprovalStepper`/`buildApprovalTimelineEvents` chuyển sang `views-crm.js` (chi tiết lead dùng chung), `views-crm-admin.js` export lại để giữ API cũ.
- State riêng (`getViewState`: `contacts`, `leads`, `invoices`, `communication-messages`, `communication-logs`), phân trang phía server 50/100/200 kèm tìm kiếm và sắp xếp phía server, khung lỗi kèm "Thử lại", nút tạo khai báo `data-perm` + `data-write-action`, thao tác ghi chống bấm trùng (`createActionGuard`), lỗi tại field kèm khối tóm tắt, thùng rác theo state riêng (liên hệ, lead).
- Form dài là vùng làm việc trong trang (`openPageWorkspace`): liên hệ, lead, chuyển đổi lead. Form ngắn (viếng thăm, đánh dấu thất bại, hóa đơn nháp, tin nhắn) giữ popup.
- Lead: bộ lọc giai đoạn (mặc định "Đang khai thác", chọn "Thất bại" để xem lead thất bại); cột giai đoạn có nhãn tiếng Việt, cột viếng thăm gần nhất, xác suất; thao tác theo giai đoạn (`leadRowActions`): lead chờ duyệt, đã chuyển hoặc thất bại không còn viếng thăm/chuyển đổi/thất bại; form sửa chỉ cho chọn Mới/Đã liên hệ/Đã viếng thăm, giai đoạn hệ thống hiện chỉ đọc; `PUT` gửi lại các trường form không sửa (tọa độ, tuyến, nguồn) để không xóa dữ liệu Mobile đã ghi.
- Chi tiết lead: thanh tiến trình giai đoạn (`buildLeadStageStepper`: Mới → Đã viếng thăm → Chờ duyệt chuyển đổi → Đã chuyển điểm bán; thất bại dừng ở bước đã đạt kèm lý do) và, nếu có quyền `approvals:view`, tiến trình phiếu chuyển đổi theo cấp và lịch sử duyệt (đọc `GET /api/approvals/requests/{id}`).
- Kênh/Chuỗi: cột Kênh, bộ lọc kênh, ô chọn kênh, ô Chuỗi và hậu tố "(GT)" ẩn theo cờ trường "Kênh" của điểm bán (`channelDisplayConfig`, như 3f); bỏ nhãn cứng "NPP (GT)", "Chuỗi (nếu MT)".
- `ui-table.js`: action `visit`, `convert`, `lost` vào nhóm cần quyền update (ẩn ở chế độ tập đoàn).
- Kiểm tra phía trình duyệt: `validateContactInput`, `validateLeadInput`, `validateLeadConvertInput`, `validateInvoiceInput`, `validateMessageInput`.
- `i18n.js`: thêm bản dịch tiếng Anh cho nhãn mới.

## File/API ảnh hưởng

- FE: `public/js/views-crm.js` (mới), `public/js/views-crm-admin.js`, `public/js/ui-table.js`, `public/js/i18n.js`, `tests/crm-slice.test.js` (mới), `README.md`, `All_api.md`, `CLAUDE.md`, `docs/PHASE_3G_CRM.md`, `docs/PHASE_ROADMAP.md`, `docs/PO_RESTRUCTURE_PLAN.md`, `docs/API_MOBILE_COMPATIBILITY.md`.
- BE: `CrmEndpoints.cs`, `LeadConvertApprovalHandler.cs`, `InvoiceEndpoints.cs`, `CommunicationEndpoints.cs`, `TenantContext.cs`, `CrmPhase3gTests.cs`, `Main/README.md`, `Main/All_api.md`, `docs/ARCHITECTURE.md`.

## Kiểm thử

- BE: `dotnet test` 78/78 đạt (thêm 3 test: quyền ghi CRM và tài khoản nhân sự cũ, giai đoạn hệ thống và lọc lead thất bại, chuyển đổi gửi lại/bị từ chối/duyệt tạo điểm bán).
- FE: `node --check` các file đã sửa; `npm test` 178/178 đạt (thêm `tests/crm-slice.test.js` 5 test). Không sửa test cũ.
- Server: `GET /healthz` trả 200 ở cổng 3999; `views-crm.js` phục vụ được.
- **Chưa kiểm tra trên trình duyệt với BE thật** (BE local không chạy trong phiên này): đăng nhập, mở 4 màn, chuyển đổi lead qua phê duyệt, tài khoản thiếu quyền ghi, chế độ tập đoàn, công ty ngành ẩn Kênh. Dồn Phase 4.

## Defect còn lại và rủi ro

- Tìm kiếm lead, liên hệ, hóa đơn, tin nhắn, nhật ký tích hợp lọc trong bộ nhớ sau khi tải toàn bộ bản ghi trong phạm vi (dùng `Paging.ExecuteSearchSortAsync` như các danh sách khác); đo tải ở Phase 4.
- Danh sách liên hệ chưa lọc theo loại liên hệ (BE chưa có tham số; không làm lọc trên trang để tránh lệch tổng số).
- Form lead/chuyển đổi đọc danh sách NPP, địa bàn, tuyến, nhân sự không phân trang (như trước); công ty lớn cần ô chọn có tìm kiếm.
- Gửi chuyển đổi hai request cùng lúc vẫn có thể cùng tạo phiếu (chưa có khóa); web đã chống bấm trùng.
- Lead chờ duyệt vẫn đánh dấu thất bại được qua API (web đã ẩn nút); phiếu chuyển đổi khi đó vẫn treo cho tới khi duyệt/từ chối.

## Báo cáo tương thích API bắt buộc

| Mục | Kết quả |
|---|---|
| Web/Mobile | Tham số mới đều tùy chọn; không gửi `page` thì danh sách vẫn là mảng. Đổi hành vi: tài khoản có ma trận quyền nhưng thiếu quyền ghi CRM nhận `403`; ghi ở chế độ tập đoàn nhận `409`; `PUT` lead không đổi được giai đoạn hệ thống và trả `400` khi thiếu `title`; chuyển đổi gửi lại trả `200` thay vì tạo phiếu mới; phiếu bị từ chối trả lead về `Visited`/`New`. |
| Migration | Không thay đổi DB. |
| Idempotency | Chuyển đổi lead theo phiếu đang `Pending` của lead; web chống bấm trùng mọi thao tác ghi. |
| Contract test | `CrmPhase3gTests.cs` (BE), `crm-slice.test.js` (FE). Contract test payload Mobile cũ/mới dồn Phase 4. |
| Rollback | Revert commit BE `b134653` và commit FE; không có dữ liệu cần dọn. |

## Phase tiếp theo

Phase 3h — Slice Báo cáo và Tự động hóa. Việc dồn đã chép vào `PHASE_ROADMAP.md`: Phase 4 (Mobile xác nhận quyền ghi CRM và hành vi lead mới, đo tải tìm kiếm CRM, E2E 4 màn CRM với BE thật, tích hợp nhà cung cấp hóa đơn điện tử, lọc liên hệ theo loại, khóa chống chuyển đổi đồng thời); Phase 3i (tiến độ state riêng).
