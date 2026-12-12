# CLAUDE.md — YourDMS Frontend

Hướng dẫn bắt buộc cho Claude khi làm việc trong repository này. Đọc kèm các skill trong `.agents/skills/skill/` và tài liệu trong `docs/`.

## 1. Tech stack

- **Runtime:** Node.js >= 18 (Docker dùng `node:22-alpine`). Không có dependency npm, không có bước cài đặt.
- **Server:** `server.js` — Node `http` thuần, viết theo **CommonJS** (`require`). Phục vụ file tĩnh trong `public/` và proxy `/api/*` tới `API_BASE_URL`, chuyển tiếp các header `Authorization`, `X-Client-App`, `X-Company-Id`, `X-Company-Group-Id`, `Idempotency-Key`. Có `GET /healthz`.
- **Frontend:** Vanilla JavaScript ES modules, không framework, không bundler. Điểm vào `public/index.html` → `public/app.js`.
- **UI:** HTML template string + `public/styles.css` (giao diện Bento Executive, font Plus Jakarta Sans). Không có thư viện UI. Component dùng chung nằm ở `public/js/ui-table.js` (bảng, action bar, phân trang 50/100/200, thùng rác, chi tiết bản ghi, audit).
- **State management:** một object `state` dùng chung export từ `public/js/core.js`. Không có store/framework. Workspace context có `contextStatus`, `contextVersion`, `contextError`.
- **Gọi API:** luôn dùng hàm `api(path, options)` trong `public/js/core.js`.
  - Tự gắn `Authorization`, `X-Client-App: web` và **đúng một** trong `X-Company-Group-Id` hoặc `X-Company-Id`.
  - Lỗi được chuẩn hóa qua `extractErrorMessage()`; không hiển thị stack trace, token, tên bảng DB.
  - Danh sách luôn phân trang `page`/`pageSize` (50/100/200), dùng `withDeletedQuery()` cho thùng rác.
  - Thao tác có side effect cần chống trùng dùng `makeIdempotencyKey()`.
  - Request **GET** tự gắn tín hiệu hủy của phiên render trang (`mountPageView`); request bị hủy ném lỗi `isAbortError()` không có thông báo, `toast()` bỏ qua thông báo rỗng. Request dùng chung toàn app (context, điều hướng, cache) truyền `{ pageScoped: false }`. Không tự gắn tín hiệu hủy cho POST/PUT/PATCH/DELETE.
- **Đa ngôn ngữ:** `public/js/i18n.js` (`t()`), tiếng Việt là ngôn ngữ gốc, có tiếng Anh.
- **Test:** `node:test` + `node:assert/strict`, DOM giả lập tại `tests/helpers/dom-shim.js`. `tests/package.json` khai báo `"type": "module"` riêng cho thư mục test.
- **E2E (Phase 4):** Playwright trong `tests/e2e` (có `package.json` và `node_modules` riêng, đã gitignore), Chromium + Firefox, tự khởi động BE `backend_YourDMS` trên SQLite tạm có dữ liệu mẫu và FE cổng 3999. Tài khoản kiểm thử ở `tests/e2e/fixtures/accounts.mjs`.

## 2. Cấu trúc thư mục

```text
server.js                 Server tĩnh + proxy API (CommonJS)
public/index.html         App shell
public/app.js             Điều hướng, render page, đăng nhập, đổi công ty
public/styles.css         Toàn bộ style
public/js/core.js         state, api(), quyền, workspace context, định dạng
public/js/pages-config.js Menu tĩnh, PERMISSION_RESOURCES, module entitlement
public/js/nav-tree.js     Menu động đa cấp từ BE
public/js/ui-table.js     Bảng dữ liệu và component dùng chung
public/js/views-*.js      Màn hình theo domain
public/js/i18n.js         Bản dịch
tests/*.test.js           Kiểm thử
tests/e2e/                E2E Playwright (specs/, helpers/, fixtures/, scripts/start-backend.mjs, scripts/load-test.mjs)
docs/                     Kế hoạch tái cấu trúc, báo cáo phase, tương thích Mobile
docs/brd/                 Tài liệu BRD gốc
.agents/skills/skill/     Skill PO, BA/doc-first, Tester, UI/UX, BE-Mobile
```

## 3. Quy tắc code

- Đọc `README.md`, `All_api.md`, `docs/` liên quan trước khi sửa; cập nhật lại sau khi sửa.
- Tên biến/hàm camelCase, class PascalCase; tên có nghĩa, không viết tắt khó hiểu.
- Comment, log, thông báo lỗi, mô tả test viết tiếng Việt có dấu. Nhãn UI chỉ viết hoa chữ đầu câu.
- Luôn `escapeHtml()` dữ liệu động khi ghép HTML.
- **Fail-closed:** không render module/quyền khi `enabledModules`, permission hoặc workspace context chưa sẵn sàng. `isCompanyAdmin` không phải toàn quyền; group context không tự cấp quyền.
- Không hard-code thêm ngành nghề, kênh GT/MT, Vùng/Miền/Phường cho nghiệp vụ có thể đa ngành; xem `docs/MASTER_DATA_TARGET.md`.
- Backend dùng chung với **Mobile app ở repository khác**: không đổi/xóa field, status, header đang dùng; chỉ additive change hoặc versioning. Xem `docs/API_MOBILE_COMPATIBILITY.md`.
- Không dùng modal cho quy trình dài; lỗi form hiển thị tại field và giữ dữ liệu đã nhập.
- Không sửa test để khớp hành vi sai; test sai đặc tả thì sửa code.

## 4. Thư mục/tệp tuyệt đối không chạm vào

- `.git/`
- `.claude/worktrees/` (worktree tạm của agent)
- `.playwright-mcp/` (log/snapshot trình duyệt, đã gitignore)
- `docs/brd/` — tài liệu BRD gốc, chỉ đọc
- `node_modules/`, `build/`, `dist/` nếu phát sinh — không sửa tay, không commit
- Không commit file bí mật (`.env`, credentials, `.claude/settings.local.json`)

## 5. Lệnh chạy và kiểm tra

Dự án **không có bước build và không có linter**. Sau mỗi lần sửa code, bắt buộc chạy:

```powershell
# 1. Kiểm tra cú pháp các file đã sửa (thay thế cho lint)
node --check server.js
node --check public/app.js
node --check public/js/core.js        # và mọi file public/js/*.js đã sửa

# 2. Toàn bộ kiểm thử
npm test

# 3. Server khởi động được và health check trả 200
$env:PORT = "3999"; npm start          # rồi mở http://localhost:3999/healthz
```

Chạy local đầy đủ:

```powershell
$env:API_BASE_URL = "http://localhost:5080"
$env:PORT = "3000"
npm start            # hoặc npm run dev (watch mode)
```

Lưu ý: `npm test` hiện chưa import `public/app.js` và chưa khởi động `server.js`, nên bước 1 và bước 3 là bắt buộc, không được bỏ qua.

Sửa giao diện hoặc luồng nghiệp vụ thì chạy thêm bộ E2E (cần .NET SDK và repo BE; dừng BE/FE đang chiếm cổng 5080/3999 trước):

```powershell
cd tests/e2e
npm install; npm run install-browsers   # lần đầu
npm test                                 # Chromium + Firefox
npx playwright test --project=chromium specs/visual.spec.mjs --update-snapshots   # khi đổi giao diện có chủ đích
```

## 6. Quy trình làm việc

- Thay đổi lớn trên nhiều file: lập kế hoạch chi tiết, liệt kê các file sẽ sửa và chờ người dùng xác nhận trước khi chỉnh sửa code.
- Làm theo phase trong `docs/PO_RESTRUCTURE_PLAN.md`; mỗi phase có báo cáo riêng trong `docs/PHASE_*.md`.
- Báo cáo trung thực: test fail, bước bị bỏ qua, lỗi còn mở đều phải ghi rõ.
- Chỉ commit khi người dùng yêu cầu.

## 7. Quản lý phiên làm việc và model

Các lệnh dưới đây do **người dùng gõ** trong khung chat; Claude không tự chạy được slash command, nên Claude sẽ nhắc đúng thời điểm:

- `/clear` hoặc tạo session mới: khi đã xong một tính năng và chuyển sang task không liên quan.
- `/compact`: khi đang làm dở task lớn mà hội thoại đã dài.
- `/model`: kiểm tra/đổi model.
  - **Sonnet** (mặc định): viết component, sửa bug, refactor, viết test — khoảng 90% công việc.
  - **Opus**: chỉ khi thiết kế kiến trúc phức tạp, phân tích nghiệp vụ khó hoặc debug lỗi mà Sonnet chưa xử lý triệt để.
- Khi giao việc cho subagent, Claude ưu tiên model Sonnet cho việc tìm kiếm/viết code thông thường.

## 8. Lưu ý kỹ thuật và việc còn mở

- **Không thêm `"type": "module"` vào `package.json` gốc**: `server.js` là CommonJS, thêm vào sẽ làm hỏng `npm start` và Docker. Test `tests/javascript-syntax.test.js` sẽ chặn lỗi này.
- Render trang luôn đi qua `mountPageView()` trong `core.js`; không ghi trực tiếp `#page-content.innerHTML`.
- Trong `views-*.js`, sau mỗi `await` trên đường tải dữ liệu (mở form, tải chi tiết) phải có `if (!isViewActive(content)) return;` trước khi ghi DOM, gắn sự kiện, mở modal hoặc cập nhật `state`. Hàm `load*` mở lượt tải ở dòng đầu bằng `const loadTicket = beginViewLoad(content, "<tên loader>");`, truyền `{ signal: loadTicket.signal }` cho GET và kiểm tra `if (!loadTicket.isCurrent()) return;` sau `await`. Test `tests/view-stale-write-guard.test.js` chặn loader thiếu các bước này.
- Tải lại context sau thao tác quản trị dùng `reloadWorkspaceContext()` và dừng render khi nhận `false`; không gọi trần `await loadCompaniesAndSettings();`.
- Việc còn mở sau Phase 1.2 (3 quyết định group data scope; state riêng theo màn hình chuyển sang Phase 3): xem `docs/PHASE_1_CONTEXT_SECURITY.md`.
- **Phase hiện tại: Phase 4 (QA, UAT và rollout) hoàn tất phần kiểm thử**: E2E 52/52, BE `b8da0dd` (đợt soát lỗi sau Phase 4: khóa lạc quan Postgres, chế độ tập đoàn chỉ đọc ở BE, hoàn kho ròng, proxy chuyển `X-Client-App`; xem mục 11 của `docs/PHASE_4_QA_UAT_ROLLOUT.md`); quyền xem lịch: nhân viên xem lịch của chính mình, SS trở lên xem lịch của nhân viên cấp dưới (script cấp quyền cho database đang chạy); còn mở xác nhận owner Mobile, chạy thử trên Postgres thật và backlog; xem `docs/PHASE_4_QA_UAT_ROLLOUT.md`. Phase 3i trước đó: `state` không còn trường danh sách dùng chung, test `tests/admin-state-slice.test.js` chặn dùng lại. Thứ tự, phạm vi, việc dồn và quyết định của mọi phase còn lại (3c → 3i, 4) nằm trong `docs/PHASE_ROADMAP.md`; mỗi phase một luồng riêng, việc chưa xong phải chép vào mục "Việc dồn từ phase trước" của phase nhận và cập nhật bảng theo dõi cuối tài liệu đó. Xem thêm mục "Trạng thái hiện tại" trong `docs/PO_RESTRUCTURE_PLAN.md`, `docs/PHASE_3_FE_FOUNDATION.md`, `docs/PHASE_3B_PARTY.md`, `docs/PHASE_3C_PRICING_PROMO.md`, `docs/PHASE_3D_ORDERS_APPROVALS.md`, `docs/PHASE_3E_INVENTORY.md`, `docs/PHASE_3F_FIELD_FORCE.md`, `docs/PHASE_3G_CRM.md`, `docs/PHASE_3H_REPORTS_AUTOMATION.md`, `docs/PHASE_3I_ADMIN_STATE.md` và `docs/PHASE_4_QA_UAT_ROLLOUT.md`. Dashboard, Tổng quan nhân viên, Báo cáo quản trị ở `views-dashboard-reports.js`; biểu đồ dashboard đọc `GET /reports/sales-daily`; xuất báo cáo cần quyền `export`. Màn tồn kho nằm ở `public/js/views-inventory.js` (kể cả tab ĐVT của màn Sản phẩm); Nhân sự & KPI, Chấm công, Viếng thăm & MCP, POSM nằm ở `public/js/views-field-force.js`; Liên hệ, Điểm bán tiềm năng, Hóa đơn điện tử, Tin nhắn nằm ở `public/js/views-crm.js` (màn Phê duyệt và Quản trị vẫn ở `views-crm-admin.js`). Kênh/Chuỗi ẩn theo cờ trường "Kênh" của điểm bán qua `channelDisplayConfig`/`filterChannelColumns` (`ui-table.js`), không thêm nhãn GT/MT cứng mới. Quy trình nhiều bước dùng `workflowStepperHtml`/`auditTimelineHtml`, thao tác ghi chống bấm trùng bằng `createActionGuard` (`ui-table.js`). Form dài dùng vùng làm việc trong trang `openPageWorkspace()` (`ui-table.js`) thay cho popup. Điểm bán nháp chỉ tạo và gửi duyệt trên Mobile, web không có chức năng này.
- Mọi màn hình dùng state riêng `getViewState()` trong `public/js/view-state.js`; từ Phase 3i `state` không còn `pageData`, `pageNumber`, `pageSize`, `search`, `sortBy`, `sortDir`, `status`, `filters` (chỉ giữ `state.tab`/`state.territoryTab` chọn tab), `withDeletedQuery` nhận cờ thùng rác từ `view.filters.showDeleted`; nút ghi trên trang khai báo `data-perm`/`data-write-action`; popup ở chế độ tập đoàn tự chuyển chỉ xem qua `showModal`. Xong mỗi phase thì báo cáo kết quả; **chỉ commit/push sau khi người dùng xác nhận**.
- Cây làm việc `backend_YourDMS` có thể chứa thay đổi dở của người khác: không sửa/commit các file đó; khi cây không build được, kiểm thử trên bản sao `HEAD` + thay đổi của mình và chỉ stage đúng hunk của mình.
