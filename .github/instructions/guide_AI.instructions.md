---
description: Quy tắc bắt buộc đọc và đối chiếu tài liệu Markdown (.md) trong dự án trước khi tạo mới hoặc chỉnh sửa mã nguồn.
applyTo: '**'
---

# Nguyên tắc làm việc bắt buộc (Doc-First)

1. **Kích hoạt quy trình đọc tài liệu:** Trước khi tạo mới, sửa đổi hoặc refactor bất kỳ tệp mã nguồn nào, bạn BẮT BUỘC phải tuân thủ skill `doc-first-coding` để tìm và đọc các tệp `.md` liên quan trong dự án (`docs/`, `README.md`, hoặc tài liệu spec/API của tính năng).
2. **Báo cáo bằng chứng trước khi code:** Luôn tóm tắt ngắn gọn các tệp `.md` đã đọc và các ràng buộc kiến trúc/schema rút ra được trước khi sinh mã nguồn.
3. **Không tự suy diễn:** Nếu không tìm thấy tài liệu `.md` cho tính năng đang làm hoặc phát hiện mâu thuẫn với tài liệu hiện có, hãy dừng lại và hỏi xác nhận từ người dùng thay vì tự đoán.
4. **Tuân thủ ràng buộc:** Mọi thay đổi mã nguồn phải tuân thủ các ràng buộc, quy tắc, và hướng dẫn được nêu trong tài liệu `.md` đã đọc. Nếu có bất kỳ xung đột nào, hãy báo cáo và tìm giải pháp thay vì bỏ qua.
5. **Cập nhật tài liệu khi cần:** Nếu bạn phát hiện ra rằng tài liệu `.md` không còn chính xác hoặc thiếu thông tin quan trọng, hãy đề xuất cập nhật tài liệu trước khi thực hiện thay đổi mã nguồn.
6. **Ghi chú và tham chiếu:** Khi tạo mới hoặc chỉnh sửa mã nguồn, hãy ghi chú rõ ràng các tham chiếu đến tài liệu `.md` đã đọc để người khác có thể dễ dàng theo dõi và hiểu lý do của các thay đổi.
7. **Tuân thủ quy trình kiểm tra:** Trước khi merge hoặc deploy, hãy đảm bảo rằng tất cả các thay đổi mã nguồn đã được kiểm tra và xác nhận rằng chúng tuân thủ các ràng buộc từ tài liệu `.md` đã đọc.
8. **Cập nhật tài liệu từ backend:** Trước khi tạo mới hoặc chỉnh sửa mã nguồn, hãy kiểm tra xem có bất kỳ tài liệu backend nào cần được cập nhật để phản ánh các thay đổi trong mã nguồn không. Nếu có, hãy đảm bảo rằng các thay đổi ở các tài liệu backend đã được cập nhật đồng bộ với các thay đổi mã nguồn.
9. **Link đến tài liệu backend:** Backend ở đường dẫn "E:\github\backend_YourDMS" có thể có các tài liệu liên quan đến API, cấu trúc dữ liệu, hoặc các quy tắc nghiệp vụ. Khi tạo mới hoặc chỉnh sửa mã nguồn, hãy đảm bảo rằng các liên kết đến tài liệu backend được cập nhật và chính xác, để người khác có thể dễ dàng truy cập và tham khảo thông tin liên quan.
10. **Tuân thủ quy trình review:** Khi gửi pull request hoặc yêu cầu review, hãy đảm bảo rằng các reviewer được thông báo về các tài liệu `.md` đã đọc và các ràng buộc liên quan, để họ có thể đánh giá mã nguồn dựa trên thông tin đầy đủ.
