# Phase 3f — Slice Mạng lưới và lực lượng bán hàng

Ngày: 2026-12-12. Trạng thái: hoàn tất code và kiểm thử. BE đã commit và push (`7676a1b`); FE đã commit và push sau khi người dùng xác nhận (`6681229`).

## Tài liệu đã đọc & ràng buộc áp dụng

- `CLAUDE.md`, `README.md`, `All_api.md`, `docs/PHASE_ROADMAP.md` (mục Phase 3f), `docs/PO_RESTRUCTURE_PLAN.md`, `docs/PHASE_3_FE_FOUNDATION.md`, `docs/PHASE_3B_PARTY.md`, `docs/PHASE_3E_INVENTORY.md`, `docs/API_MOBILE_COMPATIBILITY.md`, `docs/MASTER_DATA_TARGET.md`.
- Skill: `SKILL.md`, `SKILL_PO_DMS.md`, `SKILL_BE_MOBILE.md` (check-in/check-out, tuyến, kế hoạch là luồng Mobile chính: chỉ additive, client cũ không gửi `clientReferenceId` phải chạy như cũ), `SKILL_Tester.md`, `skill_UIUX.md` (form dài trong trang, lỗi tại field, giữ dữ liệu đã nhập, chống bấm trùng).
- Backend `backend_YourDMS` `main` tại `daa2097`: `FieldVisitEndpoints.cs`, `VisitPlanEndpoints.cs`, `WorkforceEndpoints.cs`, `PosmEndpoints.cs`, `WorkPlanAndMobileEndpoints.cs`, `TerritoryEndpoints.cs`, `RouteEndpoints.cs`, `EmployeeEndpoints.cs`. Nhánh `wip/be-chua-commit-20261211` chỉ đọc để lấy ý tưởng, không merge.

## Quyết định người dùng (chốt 2026-12-12 trong thread Phase 3f)

Người dùng đồng ý cả 4 đề xuất:

1. **Check-in/check-out chống trùng:** đưa phần viếng thăm của nhánh `wip` vào `main`, viết lại kèm test. Client cũ không gửi `clientReferenceId` chạy như cũ.
2. **Nhãn kênh:** ẩn/hiện Kênh và Chuỗi theo cờ hiện/ẩn trường chuẩn "Kênh" của điểm bán đang có (hồ sơ ngành, công ty ghi đè trong Cài đặt). Không thêm API. Đổi tên GT/MT theo ngành để sau (Phase 4 backlog).
3. **Cấp địa bàn:** giữ 3 cấp Vùng/Miền/Địa bàn; tên cấp cấu hình được để Phase 4 backlog.
4. **`GET /api/dms/work-plans`** bắt buộc quyền `work-plans:view` (fail-closed). Owner Mobile xác nhận ở Phase 4.

## Thay đổi

### Backend (`backend_YourDMS`, commit `7676a1b`)

- `POST /api/dms/visits/check-in`: nhận `clientReferenceId`. Gửi lại cùng mã (cùng công ty, cùng nhân sự) trả `200` kèm lượt đã ghi, không tạo lượt thứ hai; cùng mã nhưng khác điểm bán trả `400` (`errors.clientReferenceId`). Không gửi mã thì như cũ (`201`).
- `POST /api/dms/visits/{id}/check-out`: body thêm `clientReferenceId`. Lượt đã `Completed` mà mã trùng mã của lượt, hoặc `clientOccurredAt` trùng `checkOutAt`, trả `200` kèm lượt; trường hợp khác vẫn `409` như cũ.
- `GET /api/dms/visits`: thêm `status`, `search` (tên/mã nhân sự, tên/mã điểm bán, không dấu); dòng thêm `employeeName`, `employeeNumber`, `outletName`, `outletCode`.
- `GET /api/dms/visit-plans`, `GET /api/dms/attendance`, `GET /api/dms/posm`: thêm `search`; trả thêm tên nhân sự/điểm bán (POSM thêm `outletCode`). Phân trang khi gửi `page`/`pageSize` như các danh sách khác.
- `GET /api/dms/work-plans`: bắt buộc `work-plans:view`.
- File mới `Modules/FieldForce/FieldForceListing.cs` (tìm nhân sự/điểm bán không dấu, gắn tên vào dòng mà không đổi field cũ). Test mới `FieldForcePhase3fTests.cs` (4 test).

### Frontend

- File mới `public/js/views-field-force.js`: Nhân sự & KPI, Chấm công & lịch công tác, Kế hoạch MCP & viếng thăm, POSM tách khỏi `views-distribution.js` và `views-commerce.js` (giống cách 3e tách Tồn kho). `renderDistributionPage("employees" | "attendance")` và `renderCommercePage("visits" | "visit-plans" | "posm")` chuyển tiếp sang `renderFieldForcePage`.
- Mọi tab dùng state riêng (`getViewState`: `employees`, `kpi-configurations`, `kpi-scores`, `attendance`, `work-plans`, `visit-plans`, `visits-planned`, `visits`, `posm`, `routes`, `territories:<cấp>`, `ward-assignments`), khung lỗi kèm "Thử lại", nút ghi khai báo `data-perm` + `data-write-action`, thao tác ghi chống bấm trùng (`createActionGuard`), lỗi tại field kèm khối tóm tắt.
- Phân trang phía server: viếng thăm, kế hoạch MCP, POSM, chấm công, nhân sự (50/100/200, tìm kiếm phía server). Cột tên nhân sự, tên và mã điểm bán.
- Form dài là vùng làm việc trong trang (`openPageWorkspace`): địa bàn, tuyến, gán điểm bán vào tuyến, nhân sự, phân công NPP/địa bàn, bộ KPI. Form ngắn (chấm công, lịch công tác, báo cáo công tác, MCP, check-in/check-out, POSM, phân công phường, điều chuyển tuyến) giữ popup.
- Check-in tạo `clientReferenceId` một lần cho mỗi phiên form; check-out gửi lại mã của lượt viếng thăm. Chấm công gửi `clientReferenceId` (BE đã chống trùng theo mã này).
- Kênh/Chuỗi: helper `channelDisplayConfig`, `filterChannelColumns`, `channelSuffix` (`ui-table.js`) đọc schema điểm bán. Ngành/công ty tắt trường Kênh thì ẩn cột Kênh/Chuỗi, bộ lọc kênh, ô chọn kênh (giữ giá trị cũ ở ô ẩn) và hậu tố "(GT)". Không tải được schema thì hiện như cũ.
- Nhãn "Nhà phân phối (kênh GT)" → "Nhà phân phối", "Vùng phủ GT" → "Vùng phủ địa bàn" (việc dồn từ Phase 3b).
- `ui-table.js`: thêm action `route-outlets`, `assign-employee`, `checkout`, `deactivate-plan` vào nhóm cần quyền update; nhóm mới `kpi-version`, `work-plan-report`, `quick-checkin` cần quyền create; cả hai nhóm ẩn ở chế độ tập đoàn.
- Kiểm tra phía trình duyệt: `validateTerritoryInput`, `validateRouteInput` (`views-distribution.js`); `validateEmployeeInput`, `validateKpiInput` (tổng trọng số 100%), `validateVisitPlanInput`, `validateCoordinates`, `validateDateRange` (lịch dự kiến tối đa 91 ngày như BE) (`views-field-force.js`).

## Kiểm thử

- BE: `dotnet test` 75/75 đạt (thêm 4 test: check-in/check-out lặp, check-out lặp theo `clientOccurredAt`, tìm kiếm và tên ở viếng thăm/MCP/chấm công/POSM, work-plans `403`).
- FE: `node --check` các file đã sửa; `npm test` 173/173 đạt (thêm `tests/field-force-slice.test.js` 8 test). Sửa test theo đặc tả mới đã duyệt: `audit-and-edit-ui.test.js` (form địa bàn, tuyến mở trong vùng làm việc thay cho popup), `combo-promo-and-ui.test.js` (luật MCP đọc từ `views-field-force.js`).
- Server: `GET /healthz` trả 200 ở cổng 3999; trình duyệt nạp được `app.js`, `views-distribution.js`, `views-commerce.js`, `views-field-force.js` không lỗi module.
- **Chưa kiểm tra trên trình duyệt với BE thật** (BE local không chạy trong phiên này): đăng nhập, mở 6 màn, công ty ngành Dược phẩm (ẩn Kênh), tài khoản thiếu quyền, chế độ tập đoàn. Dồn Phase 4.

## Defect còn lại và rủi ro

- Tìm kiếm nhân sự/điểm bán ở viếng thăm, MCP, POSM, chấm công lọc trong bộ nhớ trên các công ty đang xem; cần đo tải với công ty nhiều điểm bán (Phase 4).
- Danh sách lịch công tác chưa có tên nhân sự (ngoài phạm vi, không đổi BE).
- Bảng KPI, lịch dự kiến, lịch công tác vẫn tìm kiếm phía trình duyệt (BE không phân trang các API này).
- Hai request check-in cùng mã đến cùng lúc vẫn có thể cùng chạy (chưa có chỉ mục duy nhất); web đã chống bấm trùng.

## Báo cáo tương thích API bắt buộc

| Mục | Kết quả |
|---|---|
| Web/Mobile | Mọi tham số và field mới là tùy chọn. Đổi hành vi: `GET /work-plans` cần `work-plans:view`; check-in lặp cùng mã trả `200` thay vì tạo lượt mới; check-out lặp hợp lệ trả `200` thay vì `409`. |
| Migration | Không thay đổi DB (cột `ClientReferenceId` của `FieldVisit` đã có). |
| Idempotency | Check-in theo `clientReferenceId` (công ty + nhân sự); check-out theo mã của lượt hoặc `clientOccurredAt`; chấm công đã có từ trước. |
| Contract test | `FieldForcePhase3fTests.cs` (BE), `field-force-slice.test.js` (FE). Contract test payload Mobile cũ/mới dồn Phase 4. |
| Rollback | Revert commit BE `7676a1b` và commit FE; không có dữ liệu cần dọn. |

## Phase tiếp theo

Phase 3g — Slice CRM. Việc dồn đã chép vào `PHASE_ROADMAP.md`: Phase 4 (Mobile xác nhận `work-plans` 403 và check-in/check-out trả 200, đo tải tìm kiếm trong bộ nhớ, E2E 6 màn với BE thật, tên cấp địa bàn cấu hình được, đổi tên GT/MT theo ngành, chỉ mục duy nhất `clientReferenceId`); Phase 3h (xuất CSV chấm công tổng hợp từ nhánh `wip`, đã có sẵn ở lộ trình); Phase 3i (tiến độ state riêng).
