# Phase 3b — Slice Khách hàng/điểm bán

Ngày: 2026-12-11. Trạng thái: hoàn tất, đã commit và push (BE dca1a58).

## Tài liệu đã đọc & ràng buộc áp dụng

(Bổ sung khi rà soát tài liệu theo skill ngày 2026-12-11.)

- `CLAUDE.md`, `README.md`, `All_api.md`, `docs/PO_RESTRUCTURE_PLAN.md`, `docs/PHASE_3_FE_FOUNDATION.md`, `docs/API_MOBILE_COMPATIBILITY.md`, `docs/MASTER_DATA_TARGET.md`.
- Skill: `SKILL.md`, `SKILL_PO_DMS.md`, `SKILL_BE_MOBILE.md` (đổi semantics `submit` cần matrix), `SKILL_Tester.md`, `skill_UIUX.md`.
- Backend `backend_YourDMS` commit `50d0f52`: `OutletEndpoints.cs`, `CustomFieldQuery.cs`, `ApprovalWorkflow` (DOA), test `ModularArchitectureAndCompanyModulesTests.cs`.
- Ràng buộc: không thêm hard-code GT/MT mới; đổi semantics API dùng chung với Mobile phải được người dùng chốt (đã chốt quyết định 1); lỗi form tại field, giữ dữ liệu.

## Phạm vi đã chốt (người dùng đồng ý 4 điểm)

1. **Gửi duyệt điểm bán nháp:** chỉ nhân viên đã tạo nháp (trên Mobile) được gửi duyệt nháp của chính mình. Nhân viên phụ trách, quản lý, Admin không gửi thay được. Web **không có** chức năng tạo nháp và gửi duyệt: bỏ nút "＋ Lưu nháp mở mới" và "Gửi duyệt DOA"; tab "Nháp & chờ duyệt DOA" chỉ xem, tìm, lọc, xem chi tiết và xóa. Duyệt vẫn làm ở màn Phê duyệt.
2. **API danh sách nháp:** thêm sắp xếp, lọc trường tùy chỉnh; tìm kiếm không phân biệt dấu theo mã, tên, điện thoại, địa chỉ.
3. **Quyền nút:** "Vùng phủ GT" cần `distributors:update`, "Gửi duyệt DOA" (nếu dùng lại) cần `outlets:update`; cả hai ẩn ở chế độ tập đoàn.
4. **Nhãn GT/MT cố định** ("Nhà phân phối (kênh GT)", "Vùng phủ GT") giữ nguyên, không thêm hard-code mới; đổi nhãn theo ngành để slice sau.

## Lỗi đã sửa

- Nút "Gửi duyệt DOA" và "Vùng phủ GT" không thuộc danh sách thao tác ghi nên vẫn hiện ở chế độ tập đoàn và với người thiếu quyền.
- `POST /api/dms/outlets/{id}/submit` không kiểm tra quyền và phạm vi: bất kỳ ai trong công ty cũng gửi duyệt được nháp của người khác.
- Điểm bán ghi tổng số vào `state.total`, NPP và Chuỗi ghi `state.totalCount`, dùng chung giữa các màn.
- API danh sách nháp chỉ tìm theo tên và điện thoại (phân biệt dấu), không sắp xếp, không lọc trường tùy chỉnh.
- Lỗi tải danh sách NPP/Chuỗi hiện chuỗi lỗi thô, không phân biệt mất kết nối, không có nút thử lại.

## Thay đổi

### Backend (`backend_YourDMS`)

| File | Thay đổi |
|---|---|
| `Modules/Network/OutletEndpoints.cs` | `GET /api/dms/outlets/drafts`: thêm `sortBy`/`sortDir`, lọc `cf.<key>` (dùng `CustomFieldQuery`), tìm không dấu theo mã/tên/điện thoại/địa chỉ. Không gửi tham số nào thì giữ truy vấn DB cũ (phân trang trong DB, `UpdatedAt` giảm dần); phản hồi luôn `{ total, page, pageSize, items }`. `POST /api/dms/outlets/{id}/submit`: 403 khi `employeeId` trong token khác `CreatedByEmployeeId` của nháp. |
| `YourDms.Api.Tests/IndustryProfileAndCustomFieldTests.cs` | Test mới `OutletDrafts_SearchSortCustomFieldFilter_AndOnlyCreatorCanSubmit`. |
| `YourDms.Api.Tests/ModularArchitectureAndCompanyModulesTests.cs` | Test cũ cho Admin gửi duyệt điểm bán Draft; theo quyết định 1, Admin nay nhận 403 và bước "DOA tắt thì tự kích hoạt" chạy bằng tài khoản nhân viên tạo nháp qua `POST /api/dms/outlets/drafts`. Nội dung kiểm tra DOA giữ nguyên. |
| `Main/README.md`, `Main/All_api.md` | Ghi contract mới. |

### Frontend

| File | Thay đổi |
|---|---|
| `public/js/views-distribution.js` | NPP (`getViewState("distributors")`), Chuỗi (`"chains"`), Điểm bán (`"outlets"` và `"outlet-drafts"`, mỗi tab một state) dùng state riêng và `buildListQuery`; khung lỗi/offline có thử lại (`showLoadError`); form NPP/Chuỗi kiểm tra bắt buộc tại field, form NPP/Chuỗi/Điểm bán có khối tóm tắt lỗi và giữ dữ liệu đã nhập; nút tạo khai báo `data-perm` + `data-write-action`; nút "Chỉnh sửa" trong chi tiết khai báo `permResource`. Điểm bán: bỏ tạo nháp và gửi duyệt; tab Nháp có bộ lọc trường tùy chỉnh và sắp xếp phía server, chi tiết nháp không có nút Chỉnh sửa, không có nút nhập/xuất. Thêm hàm dùng chung `applyListResult`, `requiredFieldErrors`. |
| `public/js/ui-table.js` | `coverage`, `submit-doa` vào `UPDATE_ACTION_IDS`. |
| `public/js/i18n.js` | Bản dịch câu mới. |
| `tests/party-slice.test.js` (mới) | 7 test. |
| `tests/custom-field-filter.test.js` | Regex cũ kiểm tra Điểm bán đọc `state.filters`/`state.sortBy`; nay kiểm tra `view.filters` và `buildListQuery` (ý nghĩa: lọc cf phía server) giữ nguyên. |
| `docs/API_MOBILE_COMPATIBILITY.md` | Bảng thay đổi contract theo phase. |

## Kiểm thử

- BE: 62/62 (`dotnet test`), gồm test mới cho danh sách nháp (phản hồi giữ dạng phân trang khi không có tham số mới, tìm không dấu theo tên và mã, sắp xếp theo mã, lọc và sắp xếp theo trường tùy chỉnh, `total` đã lọc) và gửi duyệt (Admin và nhân viên khác nhận 403, nhân viên tạo nháp gửi được).
- FE: 138/138 (`npm test`), thêm `tests/party-slice.test.js` (7 test).
- `node --check` toàn bộ `server.js`, `public/app.js`, `public/js/*.js`; `GET /healthz` trả 200.
- Trình duyệt (BE local trên database tạm, dữ liệu mẫu): chế độ tập đoàn không có nút "Tạo điểm bán", tab Nháp hiện nháp kèm cột Công ty, chỉ có Chi tiết và Xuất CSV; tìm "ca phe sang" ra nháp "Quán Cà Phê Sáng" (tham số gửi lên server); công ty con: NPP có "＋ Thêm NPP" và "Vùng phủ GT", Điểm bán có "＋ Tạo điểm bán", không còn "Lưu nháp mở mới"; lưu form NPP và Chuỗi để trống hiện lỗi tại field và khối "Có 2 lỗi cần kiểm tra". Không có lỗi console mới.
- Sửa thêm khi kiểm tra trình duyệt: khối tóm tắt lỗi hiện nhãn kèm "*?" (dấu bắt buộc và nút gợi ý); `fieldLabelFor` trong `ui-table.js` nay bỏ cả hai.

## Defect còn lại và rủi ro

- Nháp do tài khoản không gắn nhân sự tạo (ví dụ Admin tạo qua `POST /api/dms/outlets` với `status = Draft`) không ai gửi duyệt được; web đã bỏ đường tạo nháp nên chỉ còn qua API/import.
- `submit` chưa chặn gửi lại nháp đang `PendingApproval` hoặc đã `Approved` (tạo thêm yêu cầu duyệt). Đề xuất sửa ở slice sau, cần xác nhận vì đổi semantics Mobile.
- Lọc trường tùy chỉnh và tìm kiếm ở danh sách nháp chạy trong bộ nhớ như danh sách chính thức (Phase 3a).
- Nhãn "kênh GT" ở NPP vẫn cố định (quyết định 4).

Cập nhật 2026-12-11 (rà soát theo skill): gửi lại nháp đang chờ duyệt/đã duyệt và nháp không có người tạo là nhân sự dồn sang Phase 3d; nhãn "kênh GT" dồn sang Phase 3f; lọc trong bộ nhớ dồn sang Phase 4 (đo tải). Xem [PHASE_ROADMAP.md](./PHASE_ROADMAP.md).

## Báo cáo tương thích API bắt buộc

| Hạng mục | Web FE | Mobile | Cách bảo vệ |
|---|---|---|---|
| `GET /outlets/drafts` tham số mới | dùng `sortBy`, `cf.*`, `search` | tùy chọn | additive; không gửi thì truy vấn DB như cũ |
| `GET /outlets/drafts` phản hồi | `{ total, page, pageSize, items }` | như cũ | không đổi dạng |
| `POST /outlets/{id}/submit` | web không gọi nữa | nhân viên tạo nháp gọi như cũ | người khác nhận 403 (đổi semantics, người dùng chốt) |
| Header, status | không đổi | không đổi | — |

| Mục | Kết quả |
|---|---|
| Web FE impact | Bỏ tạo nháp và gửi duyệt; tab Nháp chỉ xem, tìm, lọc, xóa. |
| Mobile impact | Nhân viên gửi nháp của chính mình: không đổi. Gửi nháp của người khác: nay 403. |
| Backward compatibility | `drafts` additive; `submit` đổi semantics phân quyền (đã chốt). |
| Version/migration | Không có migration. |
| Offline/retry/idempotency | `submit` lặp vẫn tạo thêm yêu cầu duyệt (defect còn lại, xử lý ở Phase 3d). |
| Contract test | `OutletDrafts_SearchSortCustomFieldFilter_AndOnlyCreatorCanSubmit` (BE), `tests/party-slice.test.js` (FE). |
| Rollback | Revert commit BE `dca1a58` và FE `762a9aa`. |
| Quyết định cần người dùng | Cách xử lý `submit` lặp (Phase 3d). |

## Phase tiếp theo

Phase 3c — slice Bảng giá và Khuyến mãi theo [PHASE_ROADMAP.md](./PHASE_ROADMAP.md).
