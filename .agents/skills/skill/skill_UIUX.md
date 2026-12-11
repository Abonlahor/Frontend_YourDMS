---
name: quy-trinh-va-kiem-thu-ui-ux
description: Thiết kế, tái cấu trúc và kiểm thử UI/UX cho Web FE DMS và Mobile app liên quan, theo task, context và industry schema.
---

# Kỹ năng UI/UX YourDMS

## 1. Mục tiêu

Giảm thao tác thừa, giảm lỗi không giải thích được và không để người dùng nhìn thấy dữ liệu sai company. UI phải phục vụ task của người dùng, không chỉ phản chiếu endpoint.

## 2. Nguyên tắc thiết kế

- Mọi màn hình có workspace context rõ: công ty, tập đoàn, ngành, kênh và kỳ dữ liệu.
- Không render dữ liệu trước khi context được xác nhận.
- Không dùng modal cho form nhiều bước, workflow hoặc dữ liệu lớn.
- Form dài dùng workspace/stepper; lỗi hiển thị ngay cạnh field và giữ lại dữ liệu.
- Nút bị khóa phải có lý do; thao tác thành công/thất bại phải có phản hồi.
- Empty state phải hướng dẫn bước kế tiếp.
- Table dùng khi cần so sánh nhiều dòng; detail/workspace dùng khi cần hoàn tất task.
- Responsive phải thiết kế riêng cho mobile/tablet, không chỉ co bảng.
- Không hiển thị tên bảng DB, field kỹ thuật, stack trace hoặc mã lỗi thô.

## 3. Design system bắt buộc

Tạo và dùng chung token/component cho:

- Workspace header và context switcher.
- Permission-aware action.
- Loading, empty, error, offline và retry state.
- Form field, field error, validation summary.
- Table, filter, saved view, pagination 50/100/200.
- Workflow stepper và status transition.
- Audit timeline và related records.
- Toast chỉ dùng cho kết quả ngắn; lỗi cần xử lý phải nằm trong vùng nội dung.

## 4. Checklist theo task

- [ ] User biết mình đang ở company/group nào.
- [ ] User biết dữ liệu thuộc ngành/kênh nào.
- [ ] User biết bước tiếp theo.
- [ ] User biết vì sao không được thao tác.
- [ ] User không mất dữ liệu khi request lỗi.
- [ ] User không phải đọc thuật ngữ API/DB.
- [ ] User có thể hoàn tất task thường xuyên trong số thao tác tối thiểu hợp lý.
- [ ] Bàn phím, mobile, tablet và desktop đều sử dụng được.

## 5. Đa ngành

Không hard-code form theo `PRODUCT_INDUSTRY_OPTIONS` hoặc chỉ GT/MT khi nghiệp vụ cần mở rộng. UI phải nhận entity schema, field schema, validation schema, workflow schema và capability từ backend.

Ví dụ capability cần thể hiện rõ:

- Dược phẩm: lot, hạn dùng, giấy phép.
- Điện tử: serial, bảo hành.
- Vật liệu xây dựng: công trình, dự án, bảng giá hợp đồng.
- F&B: quy cách, nguyên liệu, điểm bán.

## 6. Liên kết Mobile

Web và Mobile có task khác nhau nhưng phải dùng ngôn ngữ nghiệp vụ và trạng thái nhất quán. Không thay đổi API hoặc status chỉ để thuận tiện cho một giao diện. Mọi thay đổi BE phải đánh giá offline, retry, duplicate submission và conflict resolution của Mobile.

## 7. UI audit

Mỗi vertical slice phải có:

- wireframe/task flow;
- trạng thái loading/empty/error/success;
- permission state;
- company switch state;
- schema/industry variant;
- browser responsive check;
- visual regression;
- usability UAT với persona thật.
