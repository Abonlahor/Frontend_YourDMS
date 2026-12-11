---
name: doc-first-coding
description: Bắt buộc đọc tài liệu trước khi code và cập nhật tài liệu sau thay đổi; áp dụng cho FE, BE contract và Mobile integration.
---

# Quy trình làm việc theo tài liệu

## 1. Trước khi code

1. Đọc `README.md`, `All_api.md` và tài liệu trong `docs/` liên quan đến domain.
2. Nếu thay đổi API hoặc domain, đối chiếu tài liệu backend tại `E:\github\backend_YourDMS` nếu có.
3. Ghi rõ mục **Tài liệu đã đọc & Ràng buộc áp dụng** trong báo cáo.
4. Ghi nhận mâu thuẫn giữa code, FE contract, BE contract và Mobile contract trước khi sửa.

## 2. Nguyên tắc kiến trúc bắt buộc

- FE không tự quyết định quyền truy cập dữ liệu; backend là nguồn kiểm soát cuối cùng.
- Không fail-open khi thiếu `enabledModules`, permission, company context hoặc industry schema.
- Mọi request phải gắn đúng workspace context và không được dùng response của context cũ.
- Không thay đổi hoặc loại bỏ API hiện hữu nếu chưa có kế hoạch tương thích cho Mobile app.
- API mới phải ghi rõ consumer: Web FE, Mobile app, hoặc dùng chung.
- Nếu BE thay đổi response, phải dùng additive change hoặc versioning; không đổi tên field phá vỡ client cũ.
- Module, ngành nghề, kênh, loại đối tượng và form field phải đi theo metadata/configuration, không mở rộng bằng danh sách hard-code nếu nghiệp vụ có khả năng thay đổi.

## 3. Sau khi code

- Cập nhật `README.md`, `All_api.md` và tài liệu domain bị ảnh hưởng.
- Ghi rõ tác động đến Web FE, Mobile app, API compatibility, migration và rollback.
- Bổ sung test cho luồng thành công, lỗi, quyền, đổi công ty, đổi ngành và request bất đồng bộ.
- Chỉ commit khi test pass và tài liệu không mâu thuẫn.

## 4. Quy ước code, UI và test

- Tên biến, hàm và class dùng camelCase/PascalCase.
- Comment, log, lỗi hiển thị và test mô tả bằng tiếng Việt rõ ràng.
- Không hiển thị tên bảng DB, stack trace, token hoặc mã kỹ thuật cho người dùng.
- Không dùng modal cho workflow dài; dùng workspace nhiều bước.
- Mọi lỗi form phải gắn với field và giữ lại dữ liệu người dùng đã nhập.
- Mọi danh sách phải có loading, empty, error, pagination, permission guard và trạng thái thao tác rõ ràng.
