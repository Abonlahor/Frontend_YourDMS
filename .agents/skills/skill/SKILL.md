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

## Bước 4: Ghi chú và cập nhật tài liệu
- Sau khi hoàn thành code, nếu có thay đổi về kiến trúc, luồng nghiệp vụ hoặc quy ước, phải cập nhật ngay các tệp `.md` liên quan để đảm bảo tính nhất quán.
- Ghi chú rõ ràng trong commit message về các thay đổi đã thực hiện và các tệp `.md` đã được cập nhật.
## Bước 5: Kiểm tra lại
- Trước khi merge code vào nhánh chính, kiểm tra lại các tệp `.md` để đảm bảo rằng tất cả các thay đổi đã được phản ánh và không có mâu thuẫn với tài liệu hiện có.
- Nếu phát hiện bất kỳ vấn đề nào, quay lại Bước 2 để xác nhận và điều chỉnh trước khi tiếp tục.
## Bước 6: Tuân thủ quy tắc thiết kế giao diện và code
- Chỉ viết hoa ở đầu câu. Các chữ còn lại không tự ý viết hoa.
## Bước 7: Tuân thủ quy tắc đặt tên biến, hàm, class
- Tên biến, hàm, class phải tuân thủ quy tắc camelCase hoặc PascalCase, không sử dụng dấu gạch dưới hoặc ký tự đặc biệt.
- Tên biến, hàm, class phải có ý nghĩa rõ ràng, phản ánh đúng chức năng hoặc dữ liệu mà chúng đại diện. Tránh sử dụng các tên chung chung như `temp`, `data`, `value` mà không có ngữ cảnh rõ ràng.
- Tên biến, hàm, class phải tuân thủ quy tắc đặt tên theo ngôn ngữ lập trình đang sử dụng (ví dụ: JavaScript, Python, C#, v.v.) và theo chuẩn của dự án. Tránh sử dụng các từ khóa hoặc tên đã được định nghĩa sẵn trong ngôn ngữ lập trình.
- Tên biến, hàm, class phải tuân thủ quy tắc đặt tên theo ngữ cảnh và phạm vi sử dụng. Ví dụ, nếu biến chỉ được sử dụng trong một hàm, tên biến nên phản ánh chức năng của nó trong hàm đó. Nếu biến được sử dụng trong toàn bộ lớp, tên biến nên phản ánh chức năng của nó trong toàn bộ lớp. Tránh sử dụng các tên biến, hàm, class quá dài hoặc quá ngắn mà không có ý nghĩa rõ ràng.
- Tên biến, hàm, class phải tuân thủ quy tắc đặt tên theo chuẩn của dự án và nhóm phát triển. Nếu dự án có quy tắc đặt tên riêng, phải tuân thủ theo quy tắc đó. Nếu không có quy tắc riêng, phải tuân thủ theo chuẩn chung của ngôn ngữ lập trình và cộng đồng phát triển. Tránh sử dụng các tên biến, hàm, class không nhất quán với các phần còn lại của dự án hoặc nhóm phát triển.
## Bước 8: Tuân thủ quy tắc viết comment
- Comment phải được viết bằng tiếng Việt, rõ ràng, ngắn gọn và dễ hiểu. Tránh viết comment quá dài hoặc quá ngắn mà không có ý nghĩa rõ ràng.
- Comment phải được viết ở nơi thích hợp, gần với đoạn code mà nó giải thích.
- Comment phải được viết theo chuẩn của dự án và nhóm phát triển. Nếu dự án có quy tắc viết comment riêng, phải tuân thủ theo quy tắc đó. Nếu không có quy tắc riêng, phải tuân thủ theo chuẩn chung của ngôn ngữ lập trình và cộng đồng phát triển. Tránh viết comment không nhất quán với các phần còn lại của dự án hoặc nhóm phát triển.
## Bước 9: Tuân thủ quy tắc viết unit test
- Unit test phải được viết bằng tiếng Việt, rõ ràng, ngắn gọn và dễ hiểu. Tránh viết unit test quá dài hoặc quá ngắn mà không có ý nghĩa rõ ràng.
- Unit test phải được viết ở nơi thích hợp, gần với đoạn code mà nó kiểm tra. Unit test phải được viết theo chuẩn của dự án và nhóm phát triển. Nếu dự án có quy tắc viết unit test riêng, phải tuân thủ theo quy tắc đó.
## Bước 10: Tuân thủ quy tắc viết tài liệu
- Tài liệu phải được viết bằng tiếng Việt, rõ ràng, ngắn gọn và dễ hiểu. Tránh viết tài liệu quá dài hoặc quá ngắn mà không có ý nghĩa rõ ràng.
- Tài liệu phải được viết ở nơi thích hợp, gần với đoạn code mà nó giải thích. Tài liệu phải được viết theo chuẩn của dự án và nhóm phát triển. Nếu dự án có quy tắc viết tài liệu riêng, phải tuân thủ theo quy tắc đó. Nếu không có quy tắc riêng, phải tuân thủ theo chuẩn chung của ngôn ngữ lập trình và cộng đồng phát triển. Tránh viết tài liệu không nhất quán với các phần còn lại của dự án hoặc nhóm phát triển.
## Bước 11: Tuân thủ quy tắc viết commit message
- Commit message phải được viết bằng tiếng Việt, rõ ràng, ngắn gọn và dễ hiểu. Tránh viết commit message quá dài hoặc quá ngắn mà không có ý nghĩa rõ ràng.
- Commit message phải được viết ở nơi thích hợp, gần với đoạn code mà nó giải thích. Commit message phải được viết theo chuẩn của dự án và nhóm phát triển. Nếu dự án có quy tắc viết commit message riêng, phải tuân thủ theo quy tắc đó.  
- Nếu không có quy tắc riêng, phải tuân thủ theo chuẩn chung của ngôn ngữ lập trình và cộng đồng phát triển. Tránh viết commit message không nhất quán với các phần còn lại của dự án hoặc nhóm phát triển.
## buoc 12: Tuân thủ quy tắc viết log
- Log phải được viết bằng tiếng Việt, rõ ràng, ngắn gọn và dễ hiểu. Tránh viết log quá dài hoặc quá ngắn mà không có ý nghĩa rõ ràng.
- Log phải được viết ở nơi thích hợp, gần với đoạn code mà nó giải thích.
- Log phải được viết theo chuẩn của dự án và nhóm phát triển. Nếu dự án có quy tắc viết log riêng, phải tuân thủ theo quy tắc đó. Nếu không có quy tắc riêng, phải tuân thủ theo chuẩn chung của ngôn ngữ lập trình và cộng đồng phát triển. Tránh viết log không nhất quán với các phần còn lại của dự án hoặc nhóm phát triển.
## Bước 13: Tuân thủ quy tắc viết exception
- Exception phải được viết bằng tiếng Việt, rõ ràng, ngắn gọn và dễ hiểu. Tránh viết exception quá dài hoặc quá ngắn mà không có ý nghĩa rõ ràng.
- Exception phải được viết ở nơi thích hợp, gần với đoạn code mà nó giải thích.
- Exception phải được viết theo chuẩn của dự án và nhóm phát triển. Nếu dự án có  quy tắc viết exception riêng, phải tuân thủ theo quy tắc đó. Nếu không có quy tắc riêng, phải tuân thủ theo chuẩn chung của ngôn ngữ lập trình và cộng đồng phát triển. Tránh viết exception không nhất quán với các phần còn lại của dự án hoặc nhóm phát triển. 
