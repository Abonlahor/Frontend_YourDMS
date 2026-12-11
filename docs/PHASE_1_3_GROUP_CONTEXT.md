# Phase 1.3 — Chế độ xem toàn tập đoàn chỉ đọc

Ngày: 2026-12-11. Trạng thái: **hoàn tất**, đã commit và push (BE `e45b555` trên `main`).

## Tài liệu đã đọc & ràng buộc áp dụng

- `CLAUDE.md`, `docs/PO_RESTRUCTURE_PLAN.md`, `docs/PHASE_1_CONTEXT_SECURITY.md` (mục "Contract group data scope"), `docs/API_MOBILE_COMPATIBILITY.md`, `README.md`, `All_api.md`.
- Skill: `SKILL.md` (doc-first), `SKILL_PO_DMS.md`, `SKILL_BE_MOBILE.md`, `SKILL_Tester.md`, `skill_UIUX.md`.
- Backend `backend_YourDMS` commit `fabc9f2`: `TenantContext.cs`, `DmsAccess.cs`, `AuthEndpoints.cs`, `PlatformEndpoints.cs`, `RequireModuleEndpointFilter.cs`, `PosmEndpoints.cs`, test `MultiCompanyIsolationAndGroupTests.cs`.
- Ràng buộc: BE là lớp kiểm soát cuối cùng; không fail-open; group context không tự cấp quyền; API chỉ thay đổi additive, không đổi field/status/header.

## Quyết định người dùng đã chốt

1. Tài khoản tập đoàn không phải Admin chỉ có quyền đọc, lấy theo vai trò.
2. Tập đoàn chỉ thấy phân hệ mà ít nhất một công ty con đã bật. Phân hệ riêng cấp tập đoàn (báo cáo hợp nhất) để sau.
3. Danh sách gộp hiển thị công ty của từng dòng.

## Đã làm

### Backend

| File | Thay đổi |
|---|---|
| `Modules/Platform/TenantContext.cs` | Thêm `GetGroupReadPermissionsAsync` (hợp quyền của tài khoản ở các công ty con, chỉ giữ thấy/xem/xuất) và `MatchesPermissionMap` (dùng chung). `HasViewOrLegacyAsync`, `HasPermissionAsync`, `GetEffectivePermissionsAsync`, `HasAnyExplicitPermissionAsync` ở group context dùng ma trận này thay vì "luôn cho xem" / "rỗng". |
| `Modules/Platform/DmsAccess.cs` | `HasViewPermissionAsync` bỏ nhánh `IsGroupContext → true`. Phạm vi group của tài khoản không phải Admin đặt `HasExplicitRbacOnly` để không bỏ qua kiểm tra quyền ghi. |
| `Modules/Platform/PlatformEndpoints.cs` | `GET /api/dms/company-modules` ở group context trả hợp phân hệ công ty con (giao với phân hệ nạp trên máy chủ). |
| `Modules/Platform/AuthEndpoints.cs` | `/api/auth/me` ở group context bỏ nhánh "không công ty con nào bật thì trả mọi phân hệ" (fail-open). |
| `Modules/FieldForce/PosmEndpoints.cs` | Danh sách POSM bổ sung `companyId` (additive). |
| `YourDms.Api.Tests/GroupContextReadPermissionTests.cs` | Test mới. |
| `Main/All_api.md`, `Main/README.md` | Cập nhật contract. |

Rà `companyId` trên 44 API danh sách ở group context (chạy với dữ liệu mẫu): 30 API đã có sẵn vì trả entity, 1 bổ sung (POSM), **bảng giá `/api/dms/prices` còn thiếu** vì `PriceEndpoints.cs` đang có thay đổi dở của người khác nên không sửa. Các API còn lại rỗng hoặc bắt buộc tham số NPP/kho (dữ liệu chỉ của một công ty).

### Frontend

| File | Thay đổi |
|---|---|
| `public/js/core.js` | `GROUP_BLOCKED_ACTIONS`, `isWriteBlockedInGroup()`, `getCompanyNameById()`; `hasPermission()` chặn hành động ghi ở chế độ tập đoàn kể cả Admin. |
| `public/js/ui-table.js` | Ẩn sửa/xóa/duyệt trên bảng ở chế độ tập đoàn; `withGroupCompanyColumn()` thêm cột **Công ty** khi dòng có `companyId`. |
| `public/js/pages-config.js` | `filterGroupHeadingActions()` ẩn nút tạo dữ liệu nghiệp vụ trên tiêu đề trang ở chế độ tập đoàn; giữ nút quản trị nền tảng. |
| `tests/group-mode-read-only.test.js` | Test mới (4 test). |
| `README.md`, `All_api.md` | Cập nhật. |

## Compatibility matrix (Web/Mobile)

| Hạng mục | Web FE | Mobile | Cách bảo vệ |
|---|---|---|---|
| `/api/auth/me` `permissions` ở group | dùng để hiện menu chỉ đọc | chưa xác nhận Mobile dùng group | không đổi field, chỉ đổi giá trị; công ty con không đổi |
| `enabledModules` ở group | hiện menu | như trên | không đổi field; trước đây có thể rỗng → mọi phân hệ, nay rỗng → rỗng |
| Đọc dữ liệu ở group, tài khoản không phải Admin, không có vai trò ở công ty con | ẩn menu | **đổi hành vi: 200 → 403** | đúng quyết định 1; Admin và PlatformAdmin không đổi |
| `companyId` trên POSM | cột Công ty | field mới, bỏ qua được | additive |
| Header, status 401/403/409/422 | không đổi | không đổi | — |
| Ngữ cảnh một công ty | không đổi | không đổi | test BE cũ vẫn pass |

Mobile: app `tni_dms_mobile_flutter` gọi endpoint kiểu `/api/dms/get_products` mà BE này không có, chưa thấy dùng `X-Company-Group-Id`. Rollback: revert commit BE (không có migration, không đổi dữ liệu).

## Kiểm thử

- BE: build thành công; **50/50 test pass**. Test mới fail khi bỏ thay đổi BE (đã kiểm). Chạy trên bản sao `HEAD` + thay đổi Phase 1.3 vì cây làm việc BE có thay đổi dở của người khác **không build được** (`DataTransferEndpoints.cs` dòng 669 dùng `TenantContext.TenantScope` chưa tồn tại).
- FE: `node --check` hợp lệ cho `server.js`, `public/app.js`, toàn bộ `public/js/*.js`; `npm test` **107/107 pass**; `/healthz` trả 200.
- Trình duyệt (built-in browser, BE chạy local với dữ liệu mẫu, tài khoản tập đoàn không phải Admin có vai trò xem sản phẩm ở công ty `DEFAULT`): chế độ tập đoàn chỉ hiện menu Sản phẩm; bảng sản phẩm có cột Công ty; không có nút thêm, sửa, xóa; còn Chi tiết và Xuất CSV; console không lỗi.

## Còn lại / rủi ro

1. `/api/dms/prices` chưa có `companyId` (chờ thay đổi dở ở `PriceEndpoints.cs` được commit).
2. Một số nút ghi nằm trong modal/tab (ví dụ sinh biến thể trong "Biến thể", nút trong form) chưa ẩn theo chế độ tập đoàn; BE vẫn chặn `409`. Xử lý bằng permission-aware action dùng chung ở Phase 3.
3. Sáu file BE sửa dở (bảng giá, viếng thăm, nhập/xuất dữ liệu, 2 test, `All_api.md`) đã được cất nguyên trạng sang nhánh `wip/be-chua-commit-20261211` (commit `14e4075`, đã push) theo yêu cầu người dùng; nhánh này chưa build được và không merge vào `main`. Sau khi cất, `main` build lại bình thường và chạy 50/50 test pass trên cây làm việc thật.
4. Chưa có bộ E2E tự động; kiểm tra trình duyệt là thủ công.

Cập nhật 2026-12-11 (rà soát theo skill):

- Mục 1 xong ở Phase 3a (`GET /api/dms/prices` có `companyId`).
- Mục 2 xong ở Phase 3a (permission guard dùng chung, popup chỉ xem ở chế độ tập đoàn); màn chưa chuyển được rà trong slice của nó.
- Mục 3 dồn sang Phase 3c (bảng giá, nhập/xuất bảng giá), 3f (viếng thăm idempotent) và 3h (xuất chấm công tổng hợp), mỗi phase cần người dùng quyết định có lấy vào `main` không.
- Mục 4 và việc owner Mobile xác nhận đổi hành vi `200 → 403` ở group context dồn sang Phase 4.
- Phân hệ riêng cấp tập đoàn (báo cáo hợp nhất, quyết định 2) dồn sang Phase 3h.
- Xem [PHASE_ROADMAP.md](./PHASE_ROADMAP.md).

## Báo cáo tương thích API bắt buộc

(Bổ sung các mục còn thiếu theo `SKILL_BE_MOBILE.md`; matrix ở mục trên.)

| Mục | Kết quả |
|---|---|
| Web FE impact | Chế độ tập đoàn hiện menu theo quyền đọc, ẩn thao tác ghi, có cột Công ty. |
| Mobile impact | Chỉ khi Mobile dùng `X-Company-Group-Id` (chưa thấy): tài khoản tập đoàn không có vai trò ở công ty con nhận 403. |
| Backward compatibility | Không đổi field/header/status code; chỉ đổi giá trị quyền ở group context; `companyId` POSM là additive. |
| Version/migration | Không có migration database. |
| Offline/retry/idempotency | Không ảnh hưởng (chỉ đọc). |
| Contract test | `GroupContextReadPermissionTests.cs` (BE), `tests/group-mode-read-only.test.js` (FE); test BE cũ ở ngữ cảnh một công ty vẫn pass. |
| Rollback | Revert commit BE `e45b555` và FE `4838fd6`. |

## Phase tiếp theo

Phase 2 (master data đa ngành), thiết kế tại `docs/PHASE_2_MASTER_DATA.md`.
