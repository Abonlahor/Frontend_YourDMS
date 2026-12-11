# Phase 0 — Baseline YourDMS

## Thời điểm

2026-12-08.

## Hiện trạng kiểm thử

- Lệnh: `npm test`.
- Kết quả baseline: 75 test pass, 0 fail, 0 skipped.
- Cảnh báo: package chưa khai báo `type: module`, Node phải tự nhận diện lại các file ES module.
- Phạm vi test hiện tại thiên về unit/helper/DOM shim và source contract; chưa đủ browser E2E, multi-company backend thật, multi-industry và Mobile compatibility.

## Điểm gãy P0/P1 đã xác nhận

1. `enabledModules` fail-open khi null/rỗng tại `public/js/pages-config.js`.
2. `isCompanyAdmin` bypass toàn bộ permission tại `public/js/core.js`.
3. Group context tự cho phép `see/view` mọi resource tại `public/js/core.js`.
4. Bootstrap context nuốt lỗi từng API và có nguy cơ giữ state công ty cũ tại `public/js/core.js`.
5. Render bất đồng bộ dùng state toàn cục, thiếu chống stale response tại `public/app.js` và các view.
6. Master data và form bị khóa vào GT/MT, NPP/Chain, Vùng/Miền, phường/xã Việt Nam.
7. Industry chỉ là danh sách hard-code tại `public/js/pages-config.js`.
8. QA chưa có đầy đủ browser E2E, visual regression, role matrix và Mobile compatibility.

## Consumer boundary

- Web FE: repository hiện tại.
- Mobile app: repository khác, chưa được thay đổi trong phase này.
- BE API dùng chung phải được bảo vệ bằng additive change/versioning.

## Phase 0 gate

- [x] Kiểm kê tài liệu và code liên quan.
- [x] Chạy baseline test.
- [x] Ghi nhận P0/P1.
- [x] Ghi nhận Mobile compatibility constraint.
- [x] Cập nhật skill tái sử dụng.
- [x] Cập nhật kế hoạch và tài liệu nền.

## Chưa thực hiện trong Phase 0

- Chưa sửa logic runtime P0.
- Chưa thay đổi API backend.
- Chưa đụng vào Mobile repository.
- Chưa commit.
