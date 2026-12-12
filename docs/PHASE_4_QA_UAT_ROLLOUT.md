# Phase 4 — QA, UAT và rollout

Ngày: 2026-12-12. Phạm vi theo `docs/PHASE_ROADMAP.md` (Phase 4) và `.agents/skills/skill/SKILL_Tester.md` mục 3–5, gồm việc dồn từ Phase 1.2–3i.

## 0. Tài liệu đã đọc & Ràng buộc áp dụng

- Đã đọc: `CLAUDE.md`, `README.md`, `All_api.md`, `docs/PHASE_ROADMAP.md`, `docs/PO_RESTRUCTURE_PLAN.md`, `docs/API_MOBILE_COMPATIBILITY.md`, `docs/MASTER_DATA_TARGET.md`, báo cáo `docs/PHASE_1_*` đến `docs/PHASE_3I_ADMIN_STATE.md`; BE `Main/README.md`, `Main/All_api.md`, `docs/ARCHITECTURE.md`; 5 skill trong `.agents/skills/skill/` (doc-first, PO, Tester, UI/UX, BE-Mobile; đọc lại sau khi dự án bổ sung quy định bắt buộc đọc skill).
- Ràng buộc áp dụng: không làm tính năng mới; không sửa test để khớp hành vi sai; BE chỉ additive change (không đổi field/status/header); fail-closed quyền và context; gate release theo SKILL_PO/SKILL_Tester là **không còn defect P0/P1 mở**; FE chỉ commit sau khi người dùng đồng ý.
- Mâu thuẫn ghi nhận: tài liệu coi `tni_dms_mobile_flutter` là Mobile app, nhưng app này gọi bộ API khác (mục 1.3); vai trò mẫu nhân viên bán hàng không khớp với quyền mới của Phase 3f (mục 4).

## 1. Quyết định của người dùng (đồng ý cả 5 đề xuất)

1. Công cụ E2E là Playwright, đặt trong `tests/e2e` với `package.json` riêng. `npm test` và Docker không đổi.
2. Máy phát triển không có PostgreSQL/Docker: script nâng cấp Postgres chỉ kiểm tra tĩnh, EF migration chạy trên SQLite. Chạy thử trên Postgres thật là một bước UAT phía người dùng (mục 6).
3. Thư mục `tni_dms_mobile_flutter-26.3.138` được coi là app Mobile, chỉ đọc. **Kết quả rà:** app này gọi bộ API khác (`/api/dms/check_in_out`, `/api/dms/get_approval_requests`…), không có trong BE YourDMS, nên **không phải client của BE này**. Phần Mobile chỉ dựa vào contract test (mục 4).
4. Không làm tính năng mới; backlog chỉ ghi lại (mục 8).
5. UAT dùng tài khoản demo và 3 ngành. Danh mục ngành dựng sẵn không có "Thời trang", nên dùng **FMCG, Dược phẩm, Vật liệu xây dựng** (cùng tiêu chí: hai ngành sau ẩn Kênh/Chuỗi và có trường tùy chỉnh riêng).

## 2. Môi trường kiểm thử

| Thành phần | Cách chạy |
|---|---|
| BE | `tests/e2e/scripts/start-backend.mjs`: `dotnet run` repo `backend_YourDMS` (đặt `BACKEND_DIR` nếu khác `../backend_YourDMS`), SQLite tạm `%TEMP%/yourdms-e2e/e2e.db` tạo mới mỗi lần (`E2E_KEEP_DB=1` để giữ), dữ liệu mẫu `DummyDataSeeder`, khóa JWT kiểm thử, cổng 5080 |
| FE | `node server.js`, `PORT=3999`, `API_BASE_URL=http://localhost:5080` |
| Trình duyệt | Playwright 1.66, Chromium và Firefox (`npm run install-browsers` trong `tests/e2e`) |
| Tài khoản | `tests/e2e/fixtures/accounts.mjs` (tài khoản demo, mật khẩu demo của BE; tài khoản giới hạn quyền do test tự tạo qua API) |

Lệnh:

```powershell
cd tests/e2e
npm install
npm run install-browsers
npm test                        # 52 test: Chromium + Firefox, tự khởi động BE và FE
npx playwright test --project=chromium specs/visual.spec.mjs --update-snapshots   # cập nhật ảnh gốc
node scripts/load-test.mjs      # đo tải (BE phải đang chạy), mặc định 100.000 điểm bán
```

## 3. Bộ E2E (`tests/e2e/specs`)

| Spec | Test (Chromium/Firefox) | Nội dung | Việc dồn được đóng |
|---|---|---|---|
| `smoke-pages` | 7/7 | 7 persona (admin tập đoàn ở công ty chính, ở chế độ tập đoàn, ở công ty Đồ uống; admin công ty độc lập; quản lý vùng GT; KAM MT; nhân viên bán hàng) mở **mọi trang và mọi tab** trên menu của mình: 508 màn, không lỗi JavaScript, không `console.error`, không response 5xx, không khung lỗi tải trang | Kiểm tra trên trình duyệt với BE thật các màn 3e–3i, chế độ tập đoàn |
| `rbac` | 3/3 | Tài khoản chỉ có quyền thấy/xem: không thấy trang quản trị và nút tạo/sửa/xóa/duyệt/nhập/xuất; BE trả `403` khi gọi thẳng tạo điểm bán, lead, liên hệ, khai báo lô, xuất CSV điểm bán/sản phẩm/chấm công, quyết định phê duyệt; tài khoản không có quyền web bị chặn đăng nhập web | Tài khoản thiếu quyền ghi/`export`/`approve` (3d–3i) |
| `workspace` | 4/4 | Mỗi request có đúng một header phạm vi và `X-Client-App: web`; đổi công ty liên tục khi trang đang tải, dữ liệu cuối thuộc công ty chọn sau cùng; tải lại giữ công ty/tập đoàn; token hỏng về màn đăng nhập | Phase 1.2/1.3: đổi trang/đổi công ty liên tục với BE thật |
| `industry` | 3/3 | 3 công ty đặt 3 ngành: cột Kênh hiện ở FMCG, ẩn ở Dược phẩm và Vật liệu xây dựng; trường mặc định của ngành có trong Cấu hình công ty | Công ty ngành ẩn Kênh (3f–3h), đa ngành |
| `prices-import` | 2/2 | CSV bảng giá sai báo lỗi theo dòng và cột (`Sku`, `UnitPrice`, `OrderType`), không ghi bản ghi nào, giữ nội dung đã dán; tài khoản chỉ có `prices:update` thấy nút thiết lập giá và nhập CSV hợp lệ | Phase 3c |
| `approvals` | 1/1 | Phiếu 2 cấp: popup quyết định đang mở thì cấp 1 được duyệt ở nơi khác, gửi quyết định nhận `409`, hiện lỗi trong popup, phiếu giữ ở cấp 2 | Phase 3d (phiếu nhiều cấp gặp `409`) |
| `ux-responsive` | 4/4 | Đăng nhập chỉ bằng bàn phím, Ctrl+K, Escape đóng popup; desktop 1440, tablet 768, mobile 375 không tràn ngang ở 6 màn chính; menu mobile mở/đóng | Keyboard/tablet/mobile |
| `visual` | 4/0 | Ảnh gốc màn đăng nhập, bảng điểm bán, sticky action bar, popup nhập CSV ở 3 khổ (che ngày giờ, thân bảng, biểu đồ). Chỉ chạy Chromium vì ảnh khác nhau giữa trình duyệt | Visual regression |

Kết quả cuối: **52/52 đạt** (28 Chromium, 24 Firefox), BE và database khởi động mới, 2,5 phút.

## 4. Mobile backward compatibility

- BE `MobileContractPhase4Tests` (4 test, dữ liệu mẫu, gọi như Mobile: không gửi `X-Client-App`, không gửi tham số mới):
  1. Đăng nhập giữ đủ field `accessToken`, `tokenType`, `expiresIn`, `user{id, userName, role, companyId, companyGroupId, isPlatformAdmin, canAccessWebPortal, employeeId}`; tài khoản không có quyền web vẫn vào Mobile, đăng nhập web `403`; token sai `401`.
  2. Danh sách không gửi `page` vẫn là mảng và giữ tên field cũ: bảng giá, tồn kho, lead, liên hệ, kế hoạch công tác, tần suất viếng thăm, POSM, viếng thăm, chấm công, phiếu duyệt, sản phẩm.
  3. Danh sách vốn phân trang giữ dạng `{ total, page, pageSize, items }`: điểm bán, điểm bán nháp, đơn hàng.
  4. Nhân viên bán hàng không gửi `X-Company-Id` dùng công ty trong token; gửi công ty ngoài phạm vi bị chặn.
- Hành vi payload mới/cũ của từng API đã đổi có test riêng từ Phase 3c–3i (check-in/check-out `clientReferenceId`, gửi lại nháp, `expectedStep`, serial trả hàng…).
- **Phát hiện (P1, đã xử lý theo quyết định người dùng, xem dưới):** vai trò mẫu "Nhân viên bán hàng GT" (`SR`) không có `work-plans:view` và `visit-plans:view`, nên sau Phase 3f nhân viên này nhận `403` khi đọc kế hoạch công tác và tần suất viếng thăm (thấy trong smoke). Nếu vai trò thật cấu hình giống vậy, app Mobile sẽ không tải được lịch MCP. Script `backend_YourDMS/database/postgres/upgrades/20261212_phase4_role_audit.sql` (chỉ đọc) liệt kê các vai trò bị ảnh hưởng bởi mọi thay đổi quyền Phase 3d–3i để bổ sung quyền trước khi triển khai.
- **Quyết định người dùng (2026-12-12): nhân viên xem lịch của chính mình, SS trở lên xem lịch của nhân viên cấp dưới.** Cây quản lý của BE (`DmsAccess`) đã giới hạn phạm vi đúng như vậy (SR chỉ thấy bản thân, SS/ASM/RSM/KAM thấy cấp dưới), nên chỉ cần cấp quyền xem. BE `bf5a503`: vai trò mẫu SR, MT_PG, SS, ASM, MT_KAM có `work-plans:view`/`visit-plans:view`; script sửa dữ liệu `20261212_phase4_schedule_view_permissions.sql` cấp hai quyền này cho mọi vai trò ghi viếng thăm trên database đang chạy (chạy lại an toàn, rollback theo `CreatedBy = 'phase4-schedule-view'`); test `LichLamViec_NhanVienChiXemLichCuaMinh_SsXemLichNhanVienCapDuoi` (nhân viên chỉ thấy lịch mình, xem lịch đồng nghiệp `403`, SS thấy lịch cấp dưới). BE 91/91.
- Các điểm "Cần owner Mobile xác nhận" trong `API_MOBILE_COMPATIBILITY.md` vẫn mở vì chưa có owner/repository Mobile thật để đối chiếu (mục 7).

### Báo cáo tương thích cho thay đổi BE trong Phase 4 (`1cd667a`)

| Mục | Nội dung |
|---|---|
| Thay đổi | Tìm kiếm `GET /visits`, `/visit-plans`, `/posm` theo tên điểm bán: lọc trên khóa danh sách thay cho truy vấn `IN` hàng chục nghìn id (lỗi SQLite "too many SQL variables") |
| Web FE impact | Không đổi request/response; tìm kiếm hết lỗi `500` khi dữ liệu lớn |
| Mobile app impact | Không đổi field, status, header, mã lỗi; không gửi `search` thì đi đúng đường cũ |
| Backward compatibility | Giữ dạng mảng khi không gửi `page` và dạng `{ total, page, pageSize, items }` khi gửi |
| Version/migration | Không cần; không đổi schema |
| Offline/retry/idempotency | Không ảnh hưởng (chỉ thao tác đọc) |
| Contract test | `MobileContractPhase4Tests` 4/4, `FieldForceSearchScalePhase4Tests` (33.000 điểm bán) đạt; BE 90/90 |
| Rollback | Revert commit `1cd667a`; không có dữ liệu cần hoàn tác |

### Đối chiếu ma trận SKILL_Tester: phần chưa phủ

- RBAC: E2E kiểm `canSee`, `canView`, `canCreate`, `canUpdate`, `canApprove`, `canExport` (ẩn nút và BE `403`); `canDelete`/`canRestore` mới kiểm ẩn nút, chưa gọi thẳng API xóa/khôi phục trong E2E (có test BE từ các phase trước).
- Đa ngành: kiểm cột Kênh và trường tùy chỉnh theo 3 ngành; chưa có E2E sản phẩm, bảng giá, workflow theo từng ngành và nhập/xuất/audit có trường tùy chỉnh.
- Bất đồng bộ: chống bấm trùng (`createActionGuard`) và giữ dữ liệu form khi lỗi mới có unit test, chưa có E2E mất mạng; token hết hạn kiểm bằng token hỏng.
- Mobile: offline queue, retry, xung đột Web/Mobile chưa kiểm được vì không có app Mobile thật của BE này; chỉ có contract test phía BE.
- Usability UAT với persona thật: chưa làm, là bước UAT của người dùng (mục 7).

## 5. Đo tải (`tests/e2e/scripts/load-test.mjs`)

Sinh 100.000 điểm bán qua API nhập CSV (20 lô × 5.000 dòng, mỗi lô 1,6–2,5 giây), đo 5 lần mỗi API trên SQLite, máy phát triển.

| API | p50 (ms) | p95 (ms) | Ghi chú |
|---|---|---|---|
| Điểm bán trang 1 / trang 200 (200 dòng) | 141 / 259 | 145 / 268 | |
| Điểm bán tìm không dấu | 1.049 | 1.531 | Lọc trong bộ nhớ, dưới ngưỡng 2 giây; theo dõi khi vượt 150.000 điểm bán |
| Điểm bán sắp xếp theo tên | 979 | 1.067 | Như trên |
| Điểm bán lọc trường tùy chỉnh, nháp | 123–131 | 129–142 | |
| Bảng giá, đơn hàng, tồn kho phân trang | 3–5 | 24–49 | Dữ liệu mẫu nhỏ, chưa sinh khối lượng lớn |
| Viếng thăm, tần suất viếng thăm, POSM tìm | 4 | 16–30 | **Trước khi sửa: `500` sau 3 giây** |
| Lead, phiếu duyệt tìm, doanh số theo ngày | 3–4 | 12–22 | |
| Xuất CSV điểm bán | 43 | 82 | **Chỉ xuất 5.000 dòng đầu** (giới hạn cứng của BE) |

Lỗi phát hiện và đã sửa (BE `1cd667a`): tìm kiếm ở viếng thăm, tần suất viếng thăm, POSM gom id mọi điểm bán khớp từ khóa rồi đưa vào mệnh đề `IN`; khi khớp hơn 32.766 điểm bán (SQLite; PostgreSQL giới hạn 65.535) API trả `500`. Nay so khớp trên khóa của chính danh sách rồi chỉ truy vấn các dòng của trang; test hồi quy `FieldForceSearchScalePhase4Tests` với 33.000 điểm bán. Request/response không đổi.

Chưa đo (backlog đo tải): bảng giá, đơn hàng, tồn kho, lead với khối lượng lớn; PostgreSQL thật.

## 6. Rollout

### Thứ tự triển khai

1. Sao lưu database PostgreSQL (`pg_dump -Fc`), ghi lại phiên bản BE/FE đang chạy.
2. Chạy script nâng cấp theo thứ tự (đều chạy lại an toàn, chỉ thêm cột/bảng/chỉ mục):
   1. `database/postgres/upgrades/20261211_phase2_industry_custom_fields.sql` (**mới bổ sung ở Phase 4**: trước đây Phase 2 chưa có script, database cũ thiếu `Outlets.CustomFieldsJson`, `DmsProducts.CustomFieldsJson`, `CompanySettings.IndustryProfileCode`, `CompanySettings.FieldVisibilityJson`)
   2. `20261211_phase3e_inventory.sql`
   3. `20261212_phase3i_sales_return_serials.sql`
3. Chạy `20261212_phase4_role_audit.sql`, bổ sung quyền cho vai trò bị liệt kê (đặc biệt người duyệt thiếu `approvals:approve`, nhân viên thị trường thiếu `work-plans:view`/`visit-plans:view` thì chạy `20261212_phase4_schedule_view_permissions.sql`).
4. Triển khai BE mới, kiểm tra `/health`, `/readyz`.
5. Triển khai FE mới, kiểm tra `/healthz`, chạy smoke UAT (mục 7) với 1 tài khoản mỗi persona.
6. Theo dõi 24 giờ: tỷ lệ `403`/`409`/`5xx` theo endpoint, phản hồi từ người dùng Mobile.

### Rollback

- FE: triển khai lại image/tag trước, không phụ thuộc database.
- BE: triển khai lại phiên bản trước. Mọi thay đổi database Phase 2–3i chỉ thêm cột cho phép NULL/có mặc định và bảng mới, BE cũ đọc được nên **không cần chạy ngược script**. Chỉ khôi phục bản sao lưu khi dữ liệu bị hỏng.
- Quyền đã bổ sung cho vai trò ở bước 3 giữ nguyên khi rollback (BE cũ không kiểm tra các quyền này).

## 7. Kịch bản UAT theo persona (người dùng thực hiện trên môi trường UAT, Postgres thật)

| Persona (tài khoản demo) | Công ty / ngành | Kịch bản chính | Kết quả mong đợi |
|---|---|---|---|
| Admin tập đoàn (`tni_group_admin`) | TNI-GROUP, chế độ tập đoàn | Xem báo cáo gộp công ty con, mở các màn nghiệp vụ, thử thao tác ghi | Có cột Công ty, nút ghi bị ẩn, form chỉ xem, BE `409` nếu gọi ghi |
| Admin công ty (`tni_group_admin` ở công ty chính; `saas_admin`) | FMCG; Vật liệu xây dựng | Đổi ngành, thêm trường tùy chỉnh, cấu hình quy trình sell-out, vai trò, người dùng, menu động | Trường theo ngành hiện ở form/bảng, Kênh ẩn ở VLXD, lỗi hiển thị tại field |
| Quản lý vùng (`gt_rsm_nam`) | FMCG | Duyệt đơn và phiếu nhiều cấp, xuất báo cáo | Duyệt đúng cấp, `409` khi phiếu vừa được duyệt nơi khác, xuất cần quyền `export` |
| Giám sát (`gt_ss_hcm`) | FMCG | Kế hoạch MCP, viếng thăm, tồn kho NPP, khai báo lô | Thấy dữ liệu trong phạm vi, khai báo lô cần `inventory:update` |
| Nhân viên bán hàng (`gt_sr_binhthanh` web; `gt_sr_quan1` Mobile) | FMCG | Check-in/check-out, tạo nháp điểm bán, xem kế hoạch công tác | Gửi lại không tạo trùng; **xác nhận lại quyền xem kế hoạch (mục 4)** |
| KAM MT (`mt_kam_hcm`) | FMCG kênh MT | Chuỗi, POSM, viếng thăm MT | Không thấy NPP/bảng giá GT ngoài quyền |
| Kế toán/Thủ kho NPP (tài khoản NPP của dữ liệu mẫu) | FMCG | Phiếu nhập có lô/serial, xuất kho quy đổi, trả hàng có serial | Bắt buộc lô/HSD, serial đủ và không trùng, serial về kho khi duyệt trả |
| Công ty Dược phẩm (đặt ngành `PHARMA` cho công ty Đồ uống) | Dược phẩm | Điểm bán, sản phẩm, nhập CSV | Kênh/Chuỗi ẩn, trường "Số đăng ký lưu hành", "Loại cơ sở dược" có mặt |

Bước UAT bắt buộc phía người dùng: chạy 3 script nâng cấp trên bản sao database Postgres thật và chạy BE mới trên đó (quyết định 2).

## 8. Lỗi phát hiện trong Phase 4

| Mức | Lỗi | Trạng thái |
|---|---|---|
| P1 | Tìm kiếm viếng thăm/tần suất/POSM trả `500` khi từ khóa khớp hơn 32.766 điểm bán | Đã sửa (BE `1cd667a`) |
| P1 | Database Postgres cũ thiếu cột Phase 2 vì chưa có script nâng cấp | Đã bổ sung script |
| P1 | Vai trò nhân viên bán hàng mẫu thiếu `work-plans:view`/`visit-plans:view`, nhận `403` sau Phase 3f | Đã sửa theo quyết định "nhân viên xem lịch của chính mình, SS trở lên xem lịch của nhân viên cấp dưới" (BE `bf5a503`, script cấp quyền cho database đang chạy) |
| P2 | Nút ghi ở đầu trang (ví dụ "Thiết lập bảng giá") hiện trong lúc trang tải với tài khoản thiếu quyền, chỉ bị gỡ khi tải xong | Đã sửa: áp guard ngay sau khi render phần đầu trang (`public/app.js`) |
| P2 | Mobile 375px tràn ngang 84px ở mọi trang (topbar) và 273px ở Cấu hình công ty | Đã sửa (`public/styles.css`) |
| P2 | Xuất CSV điểm bán (và các thực thể dùng `Take(5000)`) chỉ trả 5.000 dòng đầu, không báo người dùng | Mở, backlog: thông báo giới hạn hoặc chuyển sang hàng đợi xuất |
| P3 | Nút "Cấu hình quyền" ở màn Người dùng hiện ở chế độ tập đoàn (dồn từ 3i) | Đã sửa |
| P3 | 47 thông báo màn quản trị và menu động chưa có bản dịch tiếng Anh (dồn từ 3i) | Đã bổ sung |
| P3 | Tài khoản thiếu quyền vẫn thấy tab gọi API bị `403` (ví dụ KAM: kế hoạch công tác, NPP; nhân viên bán hàng: nhân sự, tần suất) | Mở, backlog: ẩn tab theo quyền |
| P3 | Ô chọn ngôn ngữ trên mobile 375px bị cắt chữ ("Tiếng Việ…") | Mở, chấp nhận được |

Không còn lỗi P0/P1 mở.

## 9. Gate release

| Tiêu chí | Kết quả |
|---|---|
| Smoke | Đạt: 7 persona, 508 màn, Chromium + Firefox |
| Regression | Đạt: FE `npm test` 198/198, BE `dotnet test` 91/91, E2E 52/52 |
| Security/RBAC | Đạt: ẩn nút theo quyền, BE `403` khi gọi thẳng, group context không cấp quyền ghi, đúng một header phạm vi |
| Mobile compatibility | Đạt phần contract test; **chưa đạt phần xác nhận owner Mobile** (không có repository Mobile thật của BE này) |
| Defect P0/P1 mở | 0 P0, 0 P1 |
| Postgres thật | Chưa chạy (quyết định 2): bước UAT phía người dùng |

**Kết luận gate:** không còn defect P0/P1 mở; chưa nghiệm thu release vì chưa có xác nhận owner Mobile và UAT trên Postgres thật (gồm chạy script cấp quyền xem lịch). Phần kiểm thử tự động của Phase 4 đã hoàn tất.

## 10. Backlog (ghi lại, không làm trong Phase 4)

- Phê duyệt kiểm tra đúng người duyệt của cấp hiện tại (`ApproverRoleId`/`ApproverUserId`); bảng lịch sử trạng thái đơn.
- Báo cáo hợp nhất cấp tập đoàn, saved view cho bảng.
- Tích hợp nhà cung cấp hóa đơn điện tử thật; lọc liên hệ theo loại.
- Màn phiếu trả hàng trên web (nhập serial); gán loại kho từ web.
- Tên cấp địa bàn cấu hình được, đổi tên kênh GT/MT theo ngành, phạm vi giá mở theo cấp địa bàn/nhóm khách hàng.
- Chỉ mục duy nhất chống trùng (check-in `(CompanyId, EmployeeId, ClientReferenceId)`, xuất kho quy đổi, chuyển đổi lead): chạy truy vấn kiểm tra dữ liệu trùng trước khi thêm.
- Lưới sell-out và dataset báo cáo động gom theo múi giờ công ty; lọc trường tùy chỉnh báo cáo động xuống DB.
- Danh sách vai trò, công ty, người dùng phân trang phía server.
- Xuất CSV quá 5.000 dòng; ẩn tab theo quyền; đo tải bảng giá/đơn hàng/tồn kho/lead với khối lượng lớn trên PostgreSQL.
- Mobile hiển thị trường tùy chỉnh (repository Mobile).

## 11. Soát lỗi toàn diện sau Phase 4 (2026-12-12)

Tài liệu đã đọc và ràng buộc áp dụng: `CLAUDE.md`, các skill trong `.agents/skills/skill/`, `docs/PHASE_*.md`, `docs/API_MOBILE_COMPATIBILITY.md`, `Main/All_api.md` và `docs/ARCHITECTURE.md` của BE. Không làm tính năng mới; mọi thay đổi API là additive hoặc chỉ đổi hành vi khi có xung đột/ở chế độ tập đoàn.

| Mức | Lỗi | Sửa | Test |
|---|---|---|---|
| P1 | PostgreSQL chạy `ReadCommitted`, không có khóa lạc quan: hai request đồng thời duyệt/hủy/trả cùng đơn cộng công nợ hoặc hoàn kho hai lần, xuất kho đồng thời mất cập nhật tồn | BE `b8da0dd`: khóa lạc quan trên cột hệ thống `xmin` (không đổi schema, không cần script), xung đột và vi phạm chỉ mục duy nhất trả `409` | `ConcurrencyConflictTests` (model Npgsql có token, script tạo bảng không có `xmin`, middleware `409`) |
| P1 | Chế độ tập đoàn chưa chỉ đọc ở BE: tài khoản tập đoàn duyệt, hủy, xuất kho, giao, hoàn thành đơn công ty con, tự hủy đơn quá hạn cho cả tập đoàn | BE `b8da0dd`: `GroupWriteGuardMiddleware` chặn chung (`409`) | `GroupWriteGuardTests` duyệt toàn bộ endpoint ghi với id thật |
| P1 | Đơn trả lại, gửi lại, xuất kho rồi trả/hủy lần nữa hoàn kho cả vòng trước (tồn 25 thay vì 20); hoàn kho không trả lô, serial | BE `b8da0dd`: tính theo số đã xuất ròng, hoàn lô và serial chưa giao | `OrderRestockAuditTests` |
| P1 | Trong container Linux (tên máy ngắn, PID 1) `SchedulerLockService` ném lỗi khởi tạo, mọi scheduler nền (xuất báo cáo, chính sách bán hàng, outbox) lỗi liên tục | BE `b8da0dd` | `SchedulerLockOwnerIdTests` |
| P1 | Proxy `server.js` không chuyển `X-Client-App`: BE bỏ qua kiểm tra quyền truy cập Web, tài khoản không có quyền Web vẫn dùng được web qua proxy | `server.js` chuyển tiếp `x-client-app` | `tests/server-proxy.test.js` |
| P2 | Proxy bỏ `Content-Disposition`: tệp xuất báo cáo mất tên do BE đặt | `server.js` trả lại header | `tests/server-proxy.test.js` |
| P2 | Lọc chấm công dùng mốc ngày UTC: mất lượt chấm công 0h–7h sáng ở Việt Nam, lệch so với Dashboard | `views-field-force.js` dùng giờ địa phương | E2E |
| P3 | Ô "Hiệu lực từ" khi thiết lập bảng giá mặc định là giờ UTC (lệch 7 giờ); tên tệp CSV lấy ngày UTC | `views-commerce.js`, `ui-table.js` dùng giờ địa phương | E2E |

Kết quả: FE `npm test` 199/199, BE `dotnet test` 112/112, E2E 52/52 (Chromium + Firefox, BE `b8da0dd`).

Còn mở, ghi nhận không sửa trong đợt này: `POST /api/dms/orders/auto-cancel-expired` vẫn cho vai trò RSM/ASM/SS chạy theo tên vai trò (không qua ma trận quyền) và hủy đơn quá hạn của cả công ty, không theo phạm vi địa bàn; đây là hủy theo chính sách công ty mà job nền cũng làm, cần người dùng quyết định có chuyển sang quyền `orders.sellout.cancel` hay không.
