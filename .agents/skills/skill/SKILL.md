---
name: doc-first-coding
description: Bắt buộc đọc và đối chiếu tài liệu Markdown (.md) trong dự án trước khi lập kế hoạch, tạo mới hoặc chỉnh sửa code. Luôn kích hoạt khi người dùng yêu cầu viết tính năng, sửa bug, thiết kế API hoặc thay đổi mã nguồn.
---

# Quy trình bắt buộc đọc tài liệu `.md` trước khi code

Khi nhận bất kỳ yêu cầu nào liên quan đến mã nguồn, phải thực hiện nghiêm ngặt 3 bước sau:

## Bước 1: Tìm và đọc tài liệu `.md`
- Quét các tệp `.md` liên quan trong dự án (trong thư mục `docs/`, `README.md`, hoặc thư mục tài liệu của tính năng đang làm).
- Dùng công cụ đọc tệp để đọc nội dung các file `.md` liên quan. Tuyệt đối không bỏ qua bước này.

## Bước 2: Báo cáo bằng chứng đã đọc
Trước khi sinh bất kỳ dòng code nào, bắt buộc in ra mục **"Tài liệu đã đọc & Ràng buộc áp dụng"** gồm:
- Tên các tệp `.md` vừa đọc.
- Các quy tắc kiến trúc, schema dữ liệu, luồng nghiệp vụ hoặc quy ước code rút ra từ tài liệu.
- Các điểm mâu thuẫn hoặc còn thiếu thông tin trong tài liệu (nếu có).

## Bước 3: Viết code hoặc dừng lại hỏi
- Nếu tài liệu đã đủ rõ: tiến hành viết hoặc sửa code tuân thủ 100% nội dung đã đọc.
- Nếu thiếu file `.md` mô tả hoặc yêu cầu mâu thuẫn với tài liệu: dừng lại ở Bước 2 và hỏi xác nhận từ người dùng trước khi sửa code.
