---
name: tu-dong-kiem-thu-don-vi
description: Thiết kế và tự động thực thi kiểm thử unit, integration, browser E2E và kiểm thử theo role/context cho YourDMS.
---

# Kỹ năng Tester/QA YourDMS

## 1. Không đồng nhất test xanh với sản phẩm đạt

`npm test` chỉ chứng minh các unit/integration test hiện tại pass. Tester phải bổ sung kiểm tra browser thật, backend thật, nhiều company, nhiều ngành và Mobile compatibility trước khi kết luận đạt.

## 2. Bắt buộc đọc tài liệu

Đọc `README.md`, `All_api.md`, tài liệu `docs/`, API contract backend và tài liệu tích hợp Mobile trước khi lập test. Nếu code khác đặc tả, ghi nhận defect hoặc gap; không sửa test để khớp với hành vi sai.

## 3. Ma trận kiểm thử bắt buộc

### Workspace và đa công ty

- [ ] Đăng nhập đúng `clientType` và `X-Client-App`.
- [ ] User chỉ thấy company/group nằm trong access scope.
- [ ] Đổi company liên tục khi request đang chạy không làm lẫn dữ liệu.
- [ ] Không render menu nghiệp vụ khi module context đang loading hoặc unavailable.
- [ ] API luôn có đúng một trong `X-Company-Id` và `X-Company-Group-Id`.
- [ ] Group viewer chỉ xem đúng aggregation/data scope được cấp.
- [ ] Refresh tại route sâu vẫn khôi phục đúng context.

### RBAC

Test đủ 8 quyền: `canSee`, `canView`, `canCreate`, `canUpdate`, `canDelete`, `canRestore`, `canApprove`, `canExport`.

- [ ] Company Admin không mặc định được toàn quyền nếu backend không cấp.
- [ ] FE ẩn action và backend trả `403` khi gọi trực tiếp.
- [ ] Không dùng group context để bypass permission.
- [ ] Kiểm tra resource scope theo company, territory, distributor, channel và industry.

### Đa ngành và master data

- [ ] Company chỉ dùng industry pack đã bật.
- [ ] Field bắt buộc/ẩn/hiện theo schema ngành.
- [ ] Không giả định mọi company có GT, MT, distributor, chain hoặc ward Việt Nam.
- [ ] Kiểm tra product, party, location, price và workflow theo ít nhất ba ngành.
- [ ] Custom field không làm hỏng table, import, export và audit.

### Bất đồng bộ và độ ổn định

- [ ] Response cũ không ghi đè page mới.
- [ ] Có thể hủy request khi đổi page/context.
- [ ] Double submit không tạo bản ghi trùng.
- [ ] Mất mạng khi submit không mất dữ liệu form.
- [ ] Token hết hạn chuyển về login đúng cách.
- [ ] Retry không lặp side effect nếu API yêu cầu idempotency.

### UI/UX

- [ ] Mọi nút có phản hồi rõ ràng.
- [ ] Loading, empty, error và success state đầy đủ.
- [ ] Lỗi hiển thị tại field, có hướng dẫn sửa.
- [ ] Không dùng modal cho quy trình dài.
- [ ] Kiểm thử desktop, tablet, mobile và keyboard.
- [ ] Visual regression cho shell, table, form, modal, sticky action bar.

### Mobile compatibility

- [ ] API thay đổi theo additive change hoặc versioning.
- [ ] Mobile client cũ vẫn parse được response.
- [ ] Không đổi semantics của status/code/header hiện hữu.
- [ ] Kiểm tra offline queue, retry, duplicate submission và conflict resolution.
- [ ] Kiểm tra payload lớn, pagination và backward-compatible field.

## 4. Tổ chức test

Mỗi test case phải ghi: persona, company, industry, module, permission, precondition, action, expected result, API expected status và dữ liệu kiểm thử.

Các lớp test:

1. Unit test bằng `node:test`.
2. Integration test cho proxy/API contract.
3. Browser E2E trên Chrome/Firefox.
4. Security/RBAC test.
5. Multi-company isolation test.
6. Multi-industry schema test.
7. Mobile backward compatibility test.
8. Visual regression và usability test.

## 5. Tiêu chí gate theo phase

- P0: không còn fail-open context/permission và không lẫn dữ liệu company.
- P1: domain master data chạy được bằng schema, không hard-code GT/MT.
- P2: từng vertical slice có browser E2E và UAT.
- Release: smoke, regression, security, Mobile compatibility đều pass; không có defect P0/P1 mở.
