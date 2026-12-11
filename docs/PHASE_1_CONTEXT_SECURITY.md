# Phase 1 — Context và security boundary

## Trạng thái

- **Phase 1 (fail-closed context và phân quyền):** hoàn tất.
- **Phase 1.1 (cô lập render, chống dữ liệu cũ ghi đè màn hình mới):** hoàn tất ở tầng app shell.
- **Phase 1.2a (hủy request ở tầng mạng, thông báo đổi công ty):** hoàn tất.
- **Phase 1.2b (chặn màn hình cũ ghi vào màn hình mới):** hoàn tất.
- **Phase 1.2c (lượt tải theo màn hình, tải lại context sau thao tác quản trị):** hoàn tất.
- **Còn mở:** contract group data scope cần backend xác nhận; tách hẳn object state theo màn hình chuyển sang Phase 3 (xem mục "Còn lại").
- Cập nhật 2026-12-11: contract group data scope đã xử lý ở Phase 1.3. State riêng theo màn hình đang làm dần theo slice (3a, 3b xong; phần còn lại theo [PHASE_ROADMAP.md](./PHASE_ROADMAP.md), kết thúc ở Phase 3i).

## Tài liệu đã đọc & ràng buộc áp dụng

(Bổ sung khi rà soát tài liệu theo skill ngày 2026-12-11.)

- `CLAUDE.md`, `README.md`, `All_api.md`, `docs/PO_RESTRUCTURE_PLAN.md`, `docs/PHASE_0_BASELINE.md`, `docs/API_MOBILE_COMPATIBILITY.md`.
- Skill: `SKILL.md` (doc-first), `SKILL_PO_DMS.md`, `SKILL_Tester.md`, `skill_UIUX.md`, `SKILL_BE_MOBILE.md`.
- Backend `backend_YourDMS` (chỉ đọc): `TenantContext.cs`, `DmsAccess.cs`, `AuthEndpoints.cs`, `PlatformEndpoints.cs`, `RequireModuleEndpointFilter.cs`.
- Ràng buộc: không fail-open khi thiếu `enabledModules`, permission hoặc context; mọi request gắn đúng một header context; không dùng response của context cũ; không đổi API dùng chung với Mobile.

## Báo cáo tương thích API (Phase 1, 1.1, 1.2)

| Mục | Kết quả |
|---|---|
| Web FE impact | Menu và trang không render khi context chưa sẵn sàng; request GET của màn hình cũ bị hủy khi chuyển trang/đổi công ty. |
| Mobile impact | Không. Không đổi API, header, status. |
| Backward compatibility | Giữ nguyên contract BE. |
| Version/migration | Không có. |
| Offline/retry/idempotency | Request POST/PUT/PATCH/DELETE không bị hủy giữa chừng; không thay đổi `Idempotency-Key`. |
| Contract test | Không cần (không đổi API). |
| Rollback | Revert commit FE. |

## Phase 1 — Đã thay đổi

- `public/js/pages-config.js`: `isModuleEnabled()` không còn coi `null` hoặc mảng rỗng là bật toàn bộ module.
- `public/js/core.js`:
  - Thêm `contextStatus`, `contextVersion`, `contextError`, `beginWorkspaceContextLoad()`, `isCurrentWorkspaceContext()`.
  - Reset cấu hình phụ thuộc công ty trước mỗi lần tải; bỏ qua phản hồi của context cũ.
  - Không tải được cấu hình phân hệ → `contextStatus = "unavailable"`.
  - `isCompanyAdmin` không còn bypass toàn bộ ma trận quyền.
  - Group context không còn tự cấp quyền `see/view` cho mọi resource.
- `public/app.js`: không render menu nghiệp vụ khi context chưa sẵn sàng; hiển thị lỗi kèm nút "Thử lại".

## Phase 1.1 — Đã thay đổi

- `public/js/core.js`:
  - `beginPageRequest()` / `isCurrentPageRequest()`: phiên render có version và `AbortController`.
  - `mountPageView(host)`: mỗi lần render thay vùng `#page-content` bằng một `div.page-view` mới. Màn hình cũ còn chờ API chỉ ghi được vào khung đã tách khỏi DOM.
- `public/app.js`:
  - `renderPage()` dùng `mountPageView()`.
  - Thêm `renderWorkspaceUnavailable()` và `renderWorkspaceAfterLoad()`, dùng chung cho đăng nhập, nút "Thử lại" và đổi công ty:
    - tải thành công → render menu và trang;
    - không khả dụng → hiển thị lỗi, không render nghiệp vụ;
    - lần tải bị lần đổi công ty mới hơn thay thế → bỏ qua, không render chồng.
  - Đổi công ty không còn render trang khi context tải thất bại.
  - Nút "Thử lại" có thông báo lỗi nếu vẫn không tải được (trước đây bấm không có phản hồi).
- CSS không đổi: không có selector con trực tiếp của `.page-content`, bọc thêm `div.page-view` không ảnh hưởng bố cục.

## Phase 1.2a — Hủy request ở tầng mạng và thông báo đổi công ty

- `public/js/core.js`:
  - `api()` nhận `options.signal` và truyền vào `fetch`. Request **GET** mặc định gắn tín hiệu hủy của phiên render trang hiện tại (`state.pageAbortController`); `mountPageView()` mở phiên mới sẽ hủy request GET của màn hình cũ ở tầng mạng.
  - Request POST/PUT/PATCH/DELETE không tự gắn tín hiệu hủy để không ghi dở dang khi người dùng chuyển trang.
  - Tùy chọn `pageScoped: false` cho request dùng chung toàn app; tùy chọn nội bộ này không truyền xuống `fetch`.
  - Request bị hủy ném lỗi `AbortError` không mang thông báo; thêm `isAbortError()`. `toast()` bỏ qua thông báo rỗng nên người dùng không thấy lỗi giả "Không thể kết nối máy chủ".
  - `loadCompaniesAndSettings()` truyền `contextAbortController.signal`: đổi công ty liên tiếp hủy request context cũ ở tầng mạng.
  - `ensureUserDirectory()` dùng `pageScoped: false` vì kết quả được cache dùng chung.
- `public/app.js`:
  - Thông báo "Đã chuyển công ty làm việc." / "Đã chuyển sang chế độ xem toàn tập đoàn." chỉ hiển thị sau khi context tải thành công (`notifyWorkspaceSwitchResult`); tải lỗi thì hiển thị lỗi; lần tải bị lần đổi mới hơn thay thế thì không thông báo.
  - Request cấp app (`/api/auth/me`, `/api/dms/navigation`, `/api/dms/employees` khi đăng nhập) dùng `pageScoped: false`.
  - Thêm sự kiện `yourdms:workspace-switched` để mọi nơi đổi công ty dùng chung một luồng render và thông báo.
- `public/js/views-crm-admin.js`: nút "Chuyển" ở màn hình Công ty trước đây không kiểm tra kết quả tải context, vẫn render và báo thành công khi context lỗi. Nay phát `yourdms:workspace-switched` kèm kết quả để app shell xử lý như bộ chọn công ty.

## Phase 1.2b — Chặn màn hình cũ ghi vào màn hình mới

- `public/js/core.js`: thêm `isViewActive(content)` — khung trang (hoặc phần tử con của khung trang) còn gắn DOM và đúng phiên render mới nhất.
- `public/app.js`: `renderPage()` bỏ qua lỗi hủy request của màn hình cũ (không phát sinh lỗi chưa xử lý trên console); lỗi thật của màn hình hiện tại vẫn ném ra như trước.
- `views-*.js`: thêm `if (!isViewActive(content)) return;` sau `await` trên đường tải dữ liệu, trước khi ghi DOM, gắn sự kiện, mở modal hoặc cập nhật `state`:

| File | Số guard | Phạm vi |
|---|---|---|
| `views-distribution.js` | 27 | Loader NPP, chuỗi, địa bàn, tuyến, điểm bán, nhân sự, KPI, chấm công, lịch công tác; các form mở sau khi tải danh mục |
| `views-commerce.js` | 36 | Loader sản phẩm, thuộc tính, ĐVT, bảng giá, đơn hàng, CTKM, POSM; kho, viếng thăm; form mở sau khi tải danh mục |
| `views-crm-admin.js` | 19 | Loader liên hệ, lead, phê duyệt, hóa đơn, tin nhắn, cấu hình công ty, vai trò, công ty, người dùng, nhật ký |
| `views-dashboard-reports.js` | 11 | Tổng quan (truyền `content` vào `loadDashboardData`), chấm công tổng quan, báo cáo bán hàng; khối `catch` dùng selector toàn cục |
| `views-dynamic-reports.js` | 7 | Tải metadata, hàng đợi xuất, thực thi báo cáo; polling hàng đợi tự dừng khi màn hình không còn hoạt động |
| `views-automation.js` | 2 | Loader quy tắc và lịch sử chạy |
| `views-dynamic-menu.js` | 1 | Loader cây menu |

- Không thêm guard vào handler lưu/xóa trong modal: thao tác đã gửi phải chạy hết, modal phủ màn hình nên người dùng không chuyển trang giữa chừng.
- `ui-table.js`: chỉ có `await` trong thao tác người dùng (xóa hàng loạt, khôi phục, xem nhật ký), không cần sửa.
- Selector toàn cục `$("#...")` chưa chuyển hết sang `content.querySelector`: guard đã chặn mọi đường tải dữ liệu trước khi tra cứu, nên việc chuyển selector để lại cho Phase 1.2c khi tách state theo màn hình.

## Phase 1.2c — Lượt tải theo màn hình và tải lại context

- `public/js/core.js`:
  - Thêm `beginViewLoad(content, key)`: mỗi loader của một màn hình chỉ có một lượt tải hợp lệ. Lượt mới hủy request của lượt trước ở tầng mạng (bấm phân trang, tìm kiếm, sắp xếp, lọc liên tiếp); chuyển trang hủy mọi lượt của màn hình cũ. `ticket.isCurrent()` = đúng lượt mới nhất + màn hình còn hoạt động.
  - Thêm `reloadWorkspaceContext()`: tải lại context sau thao tác quản trị; không tải được thì phát `yourdms:workspace-reloaded` và trả `false` để nơi gọi dừng render.
- `views-*.js`: 31 loader mở lượt tải bằng `beginViewLoad`, truyền `signal` của lượt tải vào các request GET và kiểm tra `loadTicket.isCurrent()` sau `await` (thay cho guard `isViewActive` ở đúng các loader này).
- `public/js/views-crm-admin.js`: 12 chỗ tải lại context sau khi lưu tiền tệ, cấu hình công ty, phân hệ (nút "Phân hệ"), công ty, tập đoàn, thùng rác công ty nay dừng render khi context lỗi. Nút xem toàn tập đoàn dùng chung luồng `yourdms:workspace-switched` như bộ chọn công ty (trước đây báo thành công trước khi biết kết quả).
- `public/js/theme.js`: lưu giao diện và logo dùng `reloadWorkspaceContext()`.
- `public/app.js`: lắng nghe `yourdms:workspace-reloaded`, hiển thị trạng thái lỗi workspace thay vì giữ menu nghiệp vụ.

### Quyết định phạm vi

Kế hoạch ban đầu của 1.2c có mục chuyển toàn bộ `state.pageData`, `pageNumber`, `pageSize`, `search`, `filters`, `sortBy`, `sortDir` (khoảng 450 chỗ trong `views-*.js`, `ui-table.js` và test) sang object state riêng cho từng màn hình. Không làm trong phase này vì:

- Rủi ro mà mục này nhằm xử lý (màn hình cũ ghi đè state dùng chung, hai lượt tải ghi đè nhau) đã được chặn bằng guard 1.2b và lượt tải 1.2c, có test khóa lại.
- `renderPage()` cùng trang (đổi tab, sau khi lưu, nút "Thử lại") đang cố ý giữ trang, bộ lọc và kích thước trang; tách state theo từng khung trang sẽ đổi hành vi này trên mọi màn hình.
- Phase 3 thay bảng/bộ lọc bằng component dùng chung theo metadata; state phân trang, tìm kiếm và bộ lọc sẽ thuộc về component đó. Chuyển hai lần là lãng phí và dễ phát sinh lỗi.

Selector toàn cục trong đường render cũng để lại cho Phase 3 với cùng lý do.

## Lỗi hồi quy đã phát hiện và sửa trong quá trình làm

Báo cáo Phase 1 trước đó ghi "75 pass" nhưng sau thời điểm chạy test đã phát sinh ba lỗi, nay đều đã sửa:

| Lỗi | Nguyên nhân | Ảnh hưởng | Cách sửa |
|---|---|---|---|
| `npm start`, Docker và test server-proxy không chạy | Thêm `"type": "module"` vào `package.json` trong khi `server.js` dùng `require` | Server không khởi động được | Bỏ `"type": "module"` (người dùng chọn) |
| Lỗi cú pháp file test | Khi chèn test mới đã thay mất dòng mở đầu của test kế tiếp | Cả file `web-portal-rbac-and-ctkm-fixes.test.js` không chạy | Khôi phục dòng `test(...)` |
| `app.js` lỗi cú pháp trên trình duyệt | Dùng `await` trong bộ xử lý click chưa khai báo `async` | Toàn bộ app shell không tải được | Khai báo `async` |

Bài học đã đưa vào quy trình: test hiện tại không import `app.js` và không khởi động `server.js`, nên đã bổ sung test cú pháp và bước kiểm tra server vào `CLAUDE.md`.

## Kiểm thử bổ sung

- `tests/page-render-isolation.test.js`:
  - `mountPageView` thay khung mới, khung cũ tách khỏi màn hình, phiên cũ bị hủy.
  - `mountPageView` không lỗi khi không có vùng nội dung.
  - Đổi công ty giữa chừng: phản hồi của công ty cũ bị bỏ qua, phân hệ công ty mới không bị ghi đè.
  - Không tải được cấu hình phân hệ → `unavailable`, không giữ phân hệ cũ.
  - Chế độ tập đoàn không tự mở quyền xem.
- `tests/javascript-syntax.test.js`:
  - Kiểm tra cú pháp ES module cho `app.js` và toàn bộ `public/js/*.js`.
  - Xác nhận bộ kiểm tra bắt được lỗi `await` trong hàm không `async`.
  - `server.js` hợp lệ và `package.json` gốc không ép CommonJS chạy như ES module.
- Đã viết test trước khi viết `mountPageView` và xác nhận test fail đúng lý do trước khi sửa code.
- `tests/network-abort-and-company-switch.test.js` (Phase 1.2a, 8 test):
  - GET bị hủy ở tầng mạng khi chuyển trang, lỗi không mang thông báo, tùy chọn nội bộ không truyền vào `fetch`.
  - POST không bị hủy khi chuyển trang; GET `pageScoped: false` không bị hủy; tín hiệu đã hủy sẵn không gọi mạng.
  - Lỗi mạng thật vẫn báo "Không thể kết nối máy chủ".
  - Đổi công ty liên tiếp hủy toàn bộ request context của công ty trước.
  - `toast()` bỏ qua thông báo rỗng.
  - App shell và màn hình Công ty chỉ thông báo đổi công ty sau khi biết kết quả tải context.
- `tests/view-stale-write-guard.test.js` (Phase 1.2b, 6 test):
  - `isViewActive` với khung mới/cũ, phần tử tách khỏi DOM, phần tử con của khung trang.
  - Mở lại cùng màn hình khi request cũ chưa xong: màn hình cũ không ghi vào phần tử cùng id và không ghi đè `state.pageData`.
  - Kiểm tra tĩnh: 31 loader trong `views-*.js` đều có guard ngay sau `await`, và file dùng guard phải import `isViewActive`.
  - `renderPage()` bỏ qua lỗi hủy của màn hình cũ.
- `tests/view-load-ticket.test.js` (Phase 1.2c, 5 test): lượt tải mới hủy lượt trước ở tầng mạng và chỉ lượt mới ghi kết quả; lượt tải khác khóa không hủy lẫn nhau; chuyển trang hủy mọi lượt; `reloadWorkspaceContext()` phát sự kiện khi context lỗi; màn hình quản trị không còn bỏ qua kết quả tải context.
- `tests/view-stale-write-guard.test.js` được nâng điều kiện kiểm tra tĩnh: mỗi loader phải mở `beginViewLoad` và kiểm tra `loadTicket.isCurrent()` ngay sau `await`.
- Phase 1.2: test viết sau khi sửa code (không theo thứ tự test trước), đã đối chiếu kịch bản test 4 với hành vi khi không có guard.

## Kết quả

- `node --check`: `server.js`, `public/app.js`, `public/js/core.js`, `public/js/pages-config.js` đều hợp lệ.
- `npm test`: **84 pass, 0 fail, 0 skipped, 0 cancelled**, chạy 3 lần liên tiếp cho cùng kết quả.
- `node server.js`: khởi động được, `/healthz` và `/app.js` trả 200.
- Phase 1.2: `node --check` hợp lệ cho `server.js`, `public/app.js` và toàn bộ `public/js/*.js`; nạp thử từng `views-*.js` và `ui-table.js` dưới Node không lỗi import; `npm test` **98 pass, 0 fail, 0 skipped, 0 cancelled**, chạy 3 lần liên tiếp; `/healthz`, `/app.js`, `/js/core.js` trả 200.
- Phase 1.2c: `node --check` hợp lệ; nạp thử mọi module `public/js/*.js` dưới Node không lỗi import; `npm test` **103 pass, 0 fail**; mở app trên trình duyệt (built-in browser, không có backend) tải đủ module, console không có lỗi.
- Không thay đổi API backend, không thay đổi Mobile app, không đổi semantics API dùng chung.

## Chưa kiểm chứng

- Chưa kiểm thử trên trình duyệt thật (chưa có bộ E2E); việc đổi trang/đổi công ty liên tục mới được kiểm chứng bằng unit test và DOM giả lập.
- Chưa kiểm tra với backend thật.

- Phase 1.2: chưa kiểm thử chuyển trang nhanh trên trình duyệt thật với backend thật; hành vi hủy request được kiểm chứng bằng `fetch` giả lập có `AbortSignal`.

## Còn lại (cần lập kế hoạch riêng trước khi làm)

Đã xử lý trong Phase 1.2: selector toàn cục sau `await` (guard), hủy request ở tầng mạng, thông báo đổi công ty, hai lượt tải liên tiếp ghi đè nhau (lượt tải theo màn hình), nút "Phân hệ" và các thao tác quản trị bỏ qua kết quả tải context.

1. **Chuyển sang Phase 3:** object state riêng cho từng màn hình (`pageData`, `pageNumber`, `search`, `filters`...) và selector trong phạm vi `content`, gắn vào component bảng/bộ lọc dùng chung (lý do ở mục "Quyết định phạm vi" của Phase 1.2c).
2. **Contract group data scope**: đã đối chiếu mã nguồn backend (xem mục dưới); còn 3 quyết định cần chốt trước khi sửa BE/FE.

Cập nhật 2026-12-11: mục 2 xong ở Phase 1.3. Mục 1: Sản phẩm, Bảng giá (bộ lọc), NPP, Chuỗi, Điểm bán đã chuyển (3a, 3b); màn còn lại chuyển trong slice 3c–3h, gỡ state chung ở 3i. Bộ E2E tự động và kiểm tra đổi trang/đổi công ty trên trình duyệt thật với BE thật dồn sang Phase 4. Xem [PHASE_ROADMAP.md](./PHASE_ROADMAP.md).

## Contract group data scope — đối chiếu backend (2026-12-11)

Nguồn: `backend_YourDMS` commit `fabc9f2`, chỉ đọc, chưa sửa. File chính: `Main/YourDms.Api/Modules/Platform/TenantContext.cs`, `DmsAccess.cs`, `AuthEndpoints.cs`, `PlatformEndpoints.cs`, `YourDms.BuildingBlocks/Web/RequireModuleEndpointFilter.cs`.

| Câu hỏi | Hành vi backend hiện tại |
|---|---|
| Ai được vào group context? | Chỉ PlatformAdmin hoặc tài khoản cấp tập đoàn (`UserAccount.CompanyGroupId` khớp, tập đoàn đang hoạt động). Tài khoản công ty con gửi `X-Company-Group-Id` → không resolve được tenant → 403. Gửi cả hai header thì `X-Company-Id` thắng. |
| Danh sách trả dữ liệu gì? | Gộp mọi **công ty con đang hoạt động** của tập đoàn (`VisibleCompanyIds`), lọc `CompanyId ∈ VisibleCompanyIds` ở khoảng 100 chỗ truy vấn. Một số cấu hình riêng công ty trả mặc định/rỗng (ví dụ `order-statuses` trả trạng thái mặc định, `order-workflow-steps` trả mảng rỗng). |
| Có biết bản ghi thuộc công ty nào? | **Không.** Hầu hết DTO danh sách không trả `companyId`/`companyName` (chỉ Automation có `CompanyName`). Ở chế độ tập đoàn người dùng không phân biệt được dòng của công ty nào. |
| Quyền ở group context | Role `Admin`/`PlatformAdmin` → `/api/auth/me` trả `permissions = { "*": toàn quyền }`. Tài khoản tập đoàn **không** phải Admin → `permissions = {}` và `HasPermissionAsync` = false, nhưng `HasViewOrLegacyAsync` và `DmsAccess.HasViewPermissionAsync` trả **true** (BE cho đọc). FE Phase 1 fail-closed theo `permissions` nên **ẩn toàn bộ menu** → lệch FE/BE. |
| Thao tác ghi | Bị chặn ở khoảng 60 endpoint bằng `TenantContext.GroupWriteNotAllowed()` → **409 Conflict**, body `{ error: "Đang ở chế độ xem toàn tập đoàn. Vui lòng chọn một công ty con cụ thể để tạo hoặc chỉnh sửa dữ liệu." }`. FE đã hiển thị được qua `extractErrorMessage()`, nhưng vẫn hiện nút tạo/sửa/xóa ở chế độ tập đoàn. |
| `/api/dms/company-modules` | Ở group context trả **mọi module nạp trên host** (`isGroupContext: true`), không phải hợp phân hệ của công ty con. Bộ lọc module của endpoint lại chỉ cho qua khi **ít nhất một công ty con** bật module, ngược lại 409. → FE có thể hiện menu của module mà không công ty con nào bật, mở ra bị 409. |
| Mobile | BE không có nhánh riêng cho Mobile ở group context; `X-Client-App` chỉ dùng để chặn Web khi thiếu `CanAccessWebPortal`. Thư mục Flutter `E:\github\YourDMS` trên máy chỉ có 3 file Dart (màn hình đăng nhập), chưa gọi API, nên **chưa xác nhận được** Mobile có dùng `X-Company-Group-Id` hay không. |

### Quyết định cần chốt (đề xuất)

> Cập nhật 2026-12-11: người dùng đã chốt cả 3 quyết định (phân hệ: tập đoàn chỉ thấy phân hệ mà ít nhất một công ty con bật). Đã thực hiện ở Phase 1.3, xem [PHASE_1_3_GROUP_CONTEXT.md](./PHASE_1_3_GROUP_CONTEXT.md).

1. **Quyền đọc của tài khoản tập đoàn không phải Admin** — đề xuất: BE trả ma trận quyền chỉ-đọc (`canSee/canView/canExport`) tính từ vai trò cấp tập đoàn trong `/api/auth/me`, và bỏ nhánh `IsGroupContext → true` trong `HasViewOrLegacyAsync`/`HasViewPermissionAsync` để FE và BE dùng chung một nguồn. Thay đổi giá trị trả về nhưng không đổi field.
2. **Phân hệ ở group context** — đề xuất: `/api/dms/company-modules` trả **hợp** phân hệ đang bật của công ty con (khớp bộ lọc module).
3. **Nhãn công ty trong danh sách gộp** — đề xuất: bổ sung (additive) `companyId`, `companyName` vào DTO danh sách khi ở group context.

Việc FE không cần chờ quyết định: ở chế độ tập đoàn ẩn nút tạo/sửa/xóa/duyệt và hiển thị gợi ý "Chọn công ty con để thao tác"; ghi nhận cho Phase 3 (permission guard dùng chung).
