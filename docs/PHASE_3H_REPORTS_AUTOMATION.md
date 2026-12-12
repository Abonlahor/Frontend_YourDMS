# Phase 3h — Slice Báo cáo và Tự động hóa

Ngày: 2026-12-12. Trạng thái: hoàn tất code và kiểm thử. BE đã commit và push (`8d67cd9`); FE đã commit và push sau khi người dùng xác nhận (`e2a8930`).

## Tài liệu đã đọc & ràng buộc áp dụng

- `CLAUDE.md`, `README.md`, `All_api.md`, `docs/PHASE_ROADMAP.md` (mục Phase 3h và việc dồn), `docs/PO_RESTRUCTURE_PLAN.md`, `docs/PHASE_1_3_GROUP_CONTEXT.md` (quyết định 2: báo cáo hợp nhất để sau), `docs/PHASE_3_FE_FOUNDATION.md`, `docs/PHASE_3F_FIELD_FORCE.md` và `docs/PHASE_3G_CRM.md` (cờ ẩn Kênh, vùng làm việc trong trang, quyền kèm hành vi cũ), `docs/API_MOBILE_COMPATIBILITY.md`, `docs/MASTER_DATA_TARGET.md`.
- Skill: `SKILL.md`, `SKILL_PO_DMS.md`, `SKILL_BE_MOBILE.md` (chỉ additive; tài khoản Mobile cũ không được gãy), `SKILL_Tester.md`, `skill_UIUX.md` (khung lỗi, lỗi tại field, giữ dữ liệu đã nhập, chống bấm trùng, saved view).
- Backend `backend_YourDMS` `main` tại `b134653`: `Modules/Reporting/ReportingEndpoints.cs`, `DataTransferEndpoints.cs`, `DynamicReportEndpoints.cs`, `ReportDatasetRegistry.cs`, `Modules/Automation/AutomationEndpoints.cs`, `Modules/Platform/TenantContext.cs`.
- Việc dồn "export CSV `attendance-overview`" từ nhánh `wip/be-chua-commit-20261211`: đã có sẵn trên `main` (đưa vào ở Phase 3c cùng phần bảng giá); phase này chỉ bổ sung quyền xuất và lọc vai trò/kênh.

## Hiện trạng trước phase

- Dashboard tải tối đa 4.000 đơn (20 trang × 200, cả sell-in và sell-out) về trình duyệt để vẽ biểu đồ; nhãn "GT"/"Sell-out (GT)" viết cứng; đọc `state.dashboardFrom/To`.
- Tổng quan nhân viên: màn dùng quyền chấm công nhưng BE đòi `reports:view`; xuất CSV chỉ cần quyền xem và không gửi vai trò đang lọc.
- Báo cáo quản trị: dùng `state.filters` chung, không gắn tín hiệu hủy, nút "Thử lại" không gắn sự kiện; nhãn "(GT)".
- Báo cáo động: `REPORT_STATE` cấp mô-đun dùng chung giữa các công ty; tab quản lý mẫu chỉ theo vai trò `ADMIN`; lỗi tải mẫu/dataset bị nuốt (hiện danh sách rỗng); xuất Excel chỉ cần quyền xem.
- Tự động hóa: `state.pageData` chung; tab Lịch chạy định kỳ lọc trên trang đã tải nên tổng số sai; form popup có mục chọn nhiều công ty; không ẩn nút theo quyền; BE cho ghi ở chế độ tập đoàn.

## Quyết định người dùng (chốt 2026-12-12 trong thread Phase 3h)

Người dùng trả lời "chốt" cho cả 5 đề xuất:

1. **Không làm phân hệ báo cáo hợp nhất tập đoàn riêng ở phase này.** Báo cáo hiện có ở chế độ tập đoàn gộp các công ty con và có thêm cột Công ty. Phân hệ riêng chuyển backlog Phase 4.
2. **Không làm saved view** (backlog Phase 4).
3. **Tự động hóa ở chế độ tập đoàn chỉ xem** (BE trả `409` mọi thao tác ghi).
4. **Xuất báo cáo cần quyền `reports:export`** (chấm công tổng hợp nhận thêm `attendance:export`); tài khoản nhân sự chưa gán quyền tường minh nào giữ hành vi cũ.
5. **Trường tùy chỉnh điểm bán vào dataset báo cáo động** `sales.orders` và `field.visits` (cột và bộ lọc).

## Thay đổi

### Backend (`backend_YourDMS`, commit `8d67cd9`)

- `TenantContext.HasExportOrLegacyAsync`: Admin luôn được; chế độ tập đoàn theo bản đồ quyền đọc ở công ty con; nhân sự chưa gán quyền tường minh nào được xuất như trước; còn lại cần `resource:export`.
- `GET /reports/attendance-overview`: nhận `reports:view` hoặc `attendance:view`; mỗi dòng thêm `companyId`, `companyName`.
- `GET /reports/orders`, `/sales-out-grid`: thêm `companyId`, `companyName` (lưới sell-out tách nhóm theo công ty, thêm `distributorName`).
- API mới `GET /reports/sales-daily?from&to&distributorId`: doanh số sell-in/sell-out theo ngày địa phương của công ty, bỏ đơn hủy, tối đa 366 ngày (`400` khi khoảng sai), quyền `reports:view` hoặc `orders:view`.
- `GET /data-transfer/attendance-overview/export`: cần quyền xuất; nhận `dmsRole`, `channel`; thêm cột cuối `CompanyName`.
- `ReportDatasetRegistry`: mọi dataset có trường `CompanyName`; `sales.orders`, `field.visits` có trường `OutletCf_<mã>` ("Điểm bán: <nhãn>", `isCustomField`, `options`) theo trường tùy chỉnh điểm bán của các công ty đang xem; `fieldFilters` lọc theo các trường này (`equals` hoặc chứa, không phân biệt hoa thường và dấu).
- `DynamicReportEndpoints`: `execute` và `export-jobs` nhận `fieldFilters`; tạo/thử lại/tải hàng đợi Excel cần `reports:export`.
- `AutomationEndpoints`: `GET /flows` nhận `triggerType`; 6 endpoint ghi trả `409` ở chế độ tập đoàn.
- Test mới `ReportingAutomationPhase3hTests.cs` (4 test). Không đổi database.

### Frontend

- `views-dashboard-reports.js`:
  - Dashboard: state riêng `dashboard` (khoảng ngày, nút chọn nhanh); biểu đồ lấy từ `sales-daily` (BE cũ trả `404` thì cộng dồn từ danh sách đơn như trước); hộp phân bổ GT/MT và dòng "GT: … · MT: …" ẩn khi ngành tắt trường Kênh của điểm bán; thẻ "Mạng lưới NPP & chuỗi" đổi thành "Nhà phân phối hoạt động" khi ẩn Chuỗi; số phiếu chờ duyệt đọc `total`; lỗi tải hiện khung lỗi kèm "Thử lại".
  - Tổng quan nhân viên: state riêng `attendance-overview`; xuất CSV gửi cùng khoảng ngày và vai trò đang xem (`attendanceExportQuery`); cột Kênh ẩn theo cờ trường Kênh; khung lỗi.
  - Báo cáo quản trị: state riêng theo tab (`sales-report-<tab>`), mỗi lượt tải mở `beginViewLoad` kèm tín hiệu hủy, khung lỗi kèm "Thử lại"; bỏ nhãn "(GT)"; cột Kênh ở tab sinh nhật ẩn theo cờ; ngày lọc tab tổng hợp đơn tính theo giờ máy người dùng (`localDayBoundsIso`). Cột Công ty tự thêm ở chế độ tập đoàn từ `companyName`.
- `views-dynamic-reports.js`: state riêng `dynamic-reports` (theo công ty/tập đoàn, bộ đếm hàng đợi giữ ở mô-đun); tab quản lý mẫu theo `reports:create`, xóa mẫu theo `reports:delete`, nút xuất Excel theo `reports:export` (`data-perm`); bộ lọc "Lọc theo trường tùy chỉnh" + "Giá trị" (ô chọn khi trường có danh sách lựa chọn, ô nhập khi không) gửi `fieldFilters`; lỗi tải dataset/mẫu hiện khung lỗi kèm "Thử lại"; lỗi chạy báo cáo có nút "Thử lại".
- `views-automation.js`: state riêng theo tab (`automation-<tab>`); tab Lịch chạy định kỳ gửi `triggerType=Scheduled` (tổng số đúng); khung lỗi; nút tạo/áp dụng mặc định khai báo `data-perm` + `data-write-action`; thao tác dòng theo quyền (`automationRowActions`: chạy thử/chạy ngay/tạm dừng/sửa cần `automation:update`, xóa cần `automation:delete`, ẩn hết ở chế độ tập đoàn); chạy/tạm dừng/xóa/áp dụng mặc định chống bấm trùng; form quy tắc là vùng làm việc trong trang, kiểm tra `validateAutomationFlowInput` (giống BE), lỗi tại field kèm khối tóm tắt; bỏ mục chọn nhiều công ty trong form.
- `data-transfer.js`: nút xuất chấm công tổng hợp cần `reports:export` hoặc `attendance:export`.

## File/API ảnh hưởng

- FE: `public/js/views-dashboard-reports.js`, `public/js/views-dynamic-reports.js`, `public/js/views-automation.js`, `public/js/data-transfer.js`, `tests/reports-automation-slice.test.js` (mới), `README.md`, `All_api.md`, `CLAUDE.md`, `docs/PHASE_3H_REPORTS_AUTOMATION.md`, `docs/PHASE_ROADMAP.md`, `docs/PO_RESTRUCTURE_PLAN.md`, `docs/API_MOBILE_COMPATIBILITY.md`.
- BE: `TenantContext.cs`, `ReportingEndpoints.cs`, `DataTransferEndpoints.cs`, `DynamicReportEndpoints.cs`, `ReportDatasetRegistry.cs`, `AutomationEndpoints.cs`, `ReportingAutomationPhase3hTests.cs`, `Main/README.md`, `Main/All_api.md`, `docs/ARCHITECTURE.md`.

## Kiểm thử

- BE: `dotnet test` 82/82 đạt (thêm 4 test: tổng quan nhân viên nhận quyền chấm công và xuất cần quyền export; doanh số theo ngày theo múi giờ công ty, bỏ đơn hủy; báo cáo động có cột Công ty, trường tùy chỉnh điểm bán, lọc theo trường tùy chỉnh, xuất cần quyền; tự động hóa lọc `triggerType` và chặn ghi ở chế độ tập đoàn).
- FE: `node --check` các file đã sửa và `server.js`, `app.js`, `core.js`; `npm test` 189/189 đạt (thêm `tests/reports-automation-slice.test.js` 11 test). Không sửa test cũ.
- Server: `GET /healthz` trả 200 ở cổng 3999.
- **Chưa kiểm tra trên trình duyệt với BE thật** (BE local không chạy trong phiên này): dashboard với dữ liệu thật, chế độ tập đoàn gộp công ty con, tài khoản thiếu `reports:export`, bộ lọc trường tùy chỉnh trong báo cáo động, form tự động hóa. Dồn Phase 4.

## Defect còn lại và rủi ro

- Lưới sell-out và dataset báo cáo động vẫn gom theo ngày UTC (chỉ `sales-daily` theo múi giờ công ty); đơn tạo gần nửa đêm có thể lệch ngày. Dồn Phase 4.
- Các thực thể nhập/xuất CSV khác (điểm bán, sản phẩm, bảng giá…) vẫn xuất theo quyền xem; chỉ chấm công tổng hợp và báo cáo động cần `export`. Dồn Phase 3i để rà cùng quyền quản trị.
- Lọc trường tùy chỉnh trong báo cáo động chạy trong bộ nhớ sau khi tải dòng của dataset; đo tải ở Phase 4.
- Form tự động hóa không còn chọn nhiều công ty; quy tắc áp cho công ty đang chọn (dữ liệu `targetCompanyIds` cũ giữ nguyên vì `PUT` không gửi trường này).
- Dashboard fallback (BE cũ chưa có `sales-daily`) vẫn tải tối đa 4.000 đơn như trước.

## Báo cáo tương thích API bắt buộc

| Mục | Kết quả |
|---|---|
| Web/Mobile | API mới `sales-daily`; tham số mới (`triggerType`, `fieldFilters`, `dmsRole`/`channel` khi xuất) đều tùy chọn; field mới chỉ thêm (`companyId`, `companyName`, `distributorName`, trường dataset `CompanyName`, `OutletCf_<mã>`, cột CSV cuối `CompanyName`). Đổi hành vi: tài khoản có ma trận quyền nhưng thiếu `export` nhận `403` khi xuất chấm công tổng hợp/hàng đợi Excel; ghi tự động hóa ở chế độ tập đoàn nhận `409`; tổng quan nhân viên mở thêm cho `attendance:view`. |
| Migration | Không thay đổi DB. |
| Idempotency | Không thêm thao tác ghi mới; web chống bấm trùng thao tác tự động hóa. |
| Contract test | `ReportingAutomationPhase3hTests.cs` (BE), `reports-automation-slice.test.js` (FE). Contract test payload Mobile cũ/mới dồn Phase 4. |
| Rollback | Revert commit BE `8d67cd9` và commit FE `e2a8930`; không có dữ liệu cần dọn. |

## Phase tiếp theo

Phase 3i — Slice Quản trị và dọn state toàn cục. Việc dồn đã chép vào `PHASE_ROADMAP.md`: Phase 3i (tiến độ state riêng, quyền xuất các thực thể CSV khác, `state.tab` vẫn chọn tab); Phase 4 (phân hệ báo cáo hợp nhất tập đoàn, saved view, ngày theo múi giờ công ty cho lưới sell-out và dataset, đo tải lọc trường tùy chỉnh, Mobile xác nhận quyền xuất, E2E màn báo cáo và tự động hóa với BE thật).
