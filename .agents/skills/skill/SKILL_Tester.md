---
name: tu-dong-kiem-thu-don-vi
description: >-
  Hướng dẫn chuyên sâu dành cho vai trò chuyên viên kiểm thử phần mềm để thiết kế,
  viết và tự động thực thi kiểm thử đơn vị (Unit test) cho dự án. Kích hoạt khi
  cần viết mới, bổ sung, rà soát hoặc tự động hóa kiểm thử đơn vị cho mã nguồn.
---

# Kỹ năng tự động kiểm thử đơn vị cho chuyên viên kiểm thử

Tài liệu này quy định các kỹ năng chuyên sâu, quy trình và tiêu chuẩn chất lượng mà chuyên viên kiểm thử phần mềm phải áp dụng khi xây dựng và vận hành hệ thống kiểm thử đơn vị (Unit test) cho dự án. Toàn bộ nội dung và mã kiểm thử phải tuân thủ sự rõ ràng, đầy đủ, không sử dụng từ viết tắt gây hiểu nhầm.

## 1. Tư duy cốt lõi của chuyên viên kiểm thử

- **Tư duy phản biện và tìm lỗi chủ động**: Không viết kiểm thử chỉ để chứng minh mã nguồn chạy đúng trong điều kiện lý tưởng. Phải chủ động tìm kiếm các tình huống bất thường, dữ liệu sai lệch, điều kiện biên và các giả định ngầm ẩn có thể làm hệ thống sụp đổ.
- **Thực hiện các tình huống ngoài mô tả**: Luôn test rẽ nhánh, test các trường hợp biên. Những trường hợp cắt ngang luồng dữ liệu. Luôn test các tình huống giả định có thể làm hệ thống sụp đổ
- **Đối chiếu tài liệu trước khi kiểm thử**: Trước khi thiết kế bất kỳ kịch bản kiểm thử nào, phải đọc kỹ tài liệu đặc tả định dạng Markdown trong dự án (ví dụ trong thư mục `docs/`, `README.md`, `All_api.md`) để hiểu đúng nghiệp vụ, quy tắc phân quyền và cấu trúc dữ liệu. Nếu mã nguồn thực tế khác với tài liệu đặc tả, phải ghi nhận là điểm nghi ngờ lỗi chứ không viết kiểm thử chạy theo cái sai.
- **Tách biệt phạm vi kiểm thử**: Kiểm thử đơn vị tập trung vào một hàm, một mô-đun hoặc một thành phần giao diện nhỏ nhất trong trạng thái cô lập, tách khỏi mạng thực tế và cơ sở dữ liệu thực tế.

## 2. Kỹ thuật chuyên sâu thiết kế kịch bản kiểm thử

Khi phân tích một hàm hoặc tính năng cần kiểm thử đơn vị, phải kết hợp đồng thời năm kỹ thuật sau:

### 2.1. Phân vùng tương đương
- Chia miền dữ liệu đầu vào thành các nhóm có hành vi xử lý giống nhau: nhóm dữ liệu hợp lệ và nhóm dữ liệu không hợp lệ.
- Mỗi nhóm chỉ cần chọn giá trị đại diện tiêu biểu, tránh lặp lại nhiều kịch bản trùng lặp bản chất nhưng vẫn bảo đảm không bỏ sót nhánh xử lý nào.

### 2.2. Phân tích giá trị biên
- Luôn kiểm tra các điểm ranh giới nơi lỗi lập trình dễ phát sinh nhất:
  - Giá trị số: số âm, số không (`0`), giá trị nhỏ nhất hợp lệ, giá trị lớn nhất hợp lệ, giá trị vượt quá giới hạn một đơn vị, số thập phân có nhiều chữ số sau dấu phẩy.
  - Chuỗi ký tự: chuỗi rỗng (`""`), chuỗi chỉ chứa khoảng trắng, chuỗi có dấu tiếng Việt, ký tự đặc biệt, chuỗi quá dài.
  - Dữ liệu trống hoặc thiếu: `null`, `undefined`, mảng rỗng (`[]`), đối tượng rỗng (`{}`).

### 2.3. Bảng quyết định và chuyển đổi trạng thái
- Với các hàm có nhiều điều kiện kết hợp (ví dụ: kiểm tra quyền truy cập kết hợp với trạng thái bản ghi), lập bảng liệt kê đầy đủ các tổ hợp điều kiện để đảm bảo mọi nhánh rẽ đều được kiểm chứng.
- Với các quy trình nhiều bước (ví dụ: tạo mới, gửi duyệt, phê duyệt, từ chối, hủy bỏ), kiểm tra cả bước chuyển đổi hợp lệ lẫn hành vi ngăn chặn khi chuyển đổi sai thứ tự.

### 2.4. Dự đoán lỗi dựa trên kinh nghiệm kiểm thử
- Chủ động tạo kịch bản cho các lỗi phổ biến trong ứng dụng web:
  - Dữ liệu trả về từ máy chủ bị thiếu trường, sai kiểu dữ liệu hoặc phản hồi lỗi mạng.
  - Thao tác bất đồng bộ hoàn thành không theo thứ tự gọi.
  - Trạng thái toàn cục bị rò rỉ từ bài kiểm thử trước sang bài kiểm thử sau (ví dụ: ngôn ngữ đang chọn hoặc danh sách cấu hình tiền tệ).
  - Sai lệch định dạng tiền tệ, dấu phân cách hàng nghìn hoặc số chữ số thập phân theo từng loại tiền tệ.

### 2.5. Kiểm thử phủ nhánh và phủ điều kiện
- Không chỉ dừng ở việc hàm chạy qua một lần không báo lỗi. Phải bảo đảm mọi câu lệnh điều kiện (`if`, `else`, `switch`, toán tử ba ngôi) và khối bắt lỗi (`try`, `catch`) đều có kịch bản kiểm thử tương ứng đi qua.

## 3. Kỹ thuật viết mã kiểm thử đơn vị chuẩn mực

### 3.1. Công cụ và cấu trúc trong dự án
- Dự án sử dụng trình chạy kiểm thử tích hợp sẵn của Node.js thông qua lệnh `npm test` (tương ứng `node --test tests/*.test.js`).
- Không cần quay video để chứng minh.
- Các tệp kiểm thử đặt trong thư mục `tests/` với phần mở rộng `.test.js` theo chuẩn mô-đun JavaScript (`"type": "module"`).
- Sử dụng thư viện `node:test` để định nghĩa bài kiểm thử và `node:assert/strict` để khẳng định kết quả nghiêm ngặt.
- Khi kiểm thử mã giao diện phía trình duyệt, sử dụng trình giả lập môi trường trình duyệt sẵn có tại `tests/helpers/dom-shim.js` thông qua hàm `installBrowserShim()`.

### 3.2. Cấu trúc ba bước rõ ràng trong mỗi bài kiểm thử
Mỗi bài kiểm thử đơn vị phải tách bạch rõ ba giai đoạn:
1. **Chuẩn bị (Arrange)**: Thiết lập dữ liệu đầu vào, cấu hình trạng thái ban đầu và tạo các đối tượng giả lập cần thiết.
2. **Thực thi (Act)**: Gọi duy nhất hàm hoặc hành động cần kiểm tra với dữ liệu đã chuẩn bị.
3. **Xác nhận (Assert)**: Kiểm tra kết quả trả về, sự thay đổi trạng thái hoặc ngoại lệ phát sinh bằng các hàm khẳng định nghiêm ngặt (`assert.equal`, `assert.deepEqual`, `assert.throws`, `assert.rejects`, `assert.match`).

### 3.3. Cô lập phụ thuộc và giả lập dữ liệu
- Tuyệt đối không để bài kiểm thử đơn vị gọi mạng ra máy chủ thật bên ngoài hoặc phụ thuộc vào thời gian thực tế không ổn định.
- Sử dụng kỹ thuật giả lập (thay thế hàm gọi mạng, bộ nhớ cục bộ, đồng hồ hệ thống) để kiểm soát hoàn toàn dữ liệu đầu vào và mô phỏng được cả tình huống máy chủ trả về lỗi.
- Sau khi hoàn thành bài kiểm thử có thay đổi trạng thái dùng chung hoặc hàm hệ thống, bắt buộc phải khôi phục lại trạng thái mặc định ban đầu để bảo đảm các bài kiểm thử khác chạy độc lập, không phụ thuộc thứ tự thực thi.

### 3.4. Quy tắc đặt tên và trình bày bằng tiếng Việt rõ ràng
- Tên nhóm kiểm thử, mô tả từng kịch bản kiểm thử và chú thích giải thích bên trong mã nguồn phải viết bằng tiếng Việt có dấu, rõ nghĩa, không viết tắt.
- Mô tả kịch bản phải nêu rõ ba yếu tố: đối tượng đang kiểm tra, điều kiện đầu vào và kết quả mong đợi.
  - Ví dụ tốt: `"Hàm định dạng tiền tệ hiển thị đúng hai chữ số thập phân khi chọn đơn vị đô la Mỹ"`
  - Ví dụ cần tránh: `"Kiểm tra format tiền"` hoặc `"Test hàm A với case 1"`

## 4. Trọng tâm kiểm thử chuyên sâu theo đặc thù dự án

Khi thực hiện kiểm thử đơn vị cho dự án, chuyên viên kiểm thử phải đặc biệt chú trọng các nhóm chức năng trọng yếu sau:

1. **Đa ngôn ngữ và định dạng hiển thị**:
   - Kiểm tra chuyển đổi qua lại giữa tiếng Việt và tiếng Anh không bị sót khóa dịch thô.
   - Kiểm tra định dạng số, đơn vị tiền tệ, ngày tháng và giá trị trống hiển thị ký tự thay thế đúng quy định.
2. **Phân quyền xem và thao tác dữ liệu**:
   - Kiểm tra đầy đủ cấp bậc phân quyền theo quy định của dự án đối với màn hình báo cáo và xem dữ liệu, bảo đảm vai trò không có quyền không thể xem hoặc thực thi thao tác vượt cấp.
3. **Chức năng nhập và xuất tệp dữ liệu**:
   - Kiểm tra cấu trúc tệp mẫu, dữ liệu mẫu và thông báo hướng dẫn người dùng.
   - Kiểm tra khả năng phát hiện lỗi khi tệp nhập vào thiếu cột bắt buộc, sai định dạng dữ liệu hoặc chứa dòng trống.
4. **Tương tác giao diện và ràng buộc phụ thuộc**:
   - Kiểm tra các trường chọn phụ thuộc lẫn nhau (ví dụ: phải chọn tỉnh thành trước khi nạp danh sách phường xã).
   - Kiểm tra thông báo lỗi xác thực biểu mẫu và gợi ý trường dữ liệu hiển thị đúng ngữ cảnh.
5. **Lớp kết nối máy chủ trung gian**:
   - Kiểm tra việc chuyển tiếp yêu cầu, gắn tiêu đề xác thực, xử lý mã trạng thái lỗi và bảo đảm không làm rò rỉ thông tin nhạy cảm trong thông báo lỗi.

## 5. Quy trình tự động kiểm thử 5 bước

Mỗi khi thực hiện nhiệm vụ tự động viết hoặc cập nhật kiểm thử đơn vị, phải tuân thủ tuần tự các bước sau:

1. **Phân tích phạm vi và đọc tài liệu**: Xác định tệp mã nguồn cần kiểm thử, đọc mã nguồn liên quan và các tài liệu Markdown mô tả nghiệp vụ.
2. **Lập danh sách kịch bản kiểm thử**: Liệt kê đầy đủ các tình huống luồng chính, luồng phụ, giá trị biên và ngoại lệ trước khi viết mã.
3. **Viết mã kiểm thử đơn vị**: Tạo mới hoặc bổ sung vào tệp `tests/*.test.js` phù hợp, tuân thủ cấu trúc ba bước và nguyên tắc cô lập trạng thái.
4. **Thực thi tự động toàn bộ bộ kiểm thử**: Chạy lệnh `npm test` trong thư mục gốc của dự án để kiểm tra cả bài kiểm thử mới lẫn toàn bộ bài kiểm thử hồi quy hiện có.
5. **Đánh giá và báo cáo trung thực**:
   - Chỉ kết luận đạt khi toàn bộ bài kiểm thử chạy thành công, không có bài kiểm thử bị bỏ qua hoặc phải nới lỏng điều kiện kiểm tra để vượt qua giả tạo.
   - Nếu phát hiện lỗi trong mã nguồn nghiệp vụ, phải giữ nguyên bài kiểm thử đúng theo đặc tả, ghi nhận rõ nguyên nhân lỗi để khắc phục mã nguồn chứ không sửa bài kiểm thử cho khớp với lỗi.



## 6. Tiêu chí nghiệm thu bộ kiểm thử đơn vị

Một bộ kiểm thử đơn vị được coi là đạt chuẩn chuyên nghiệp của chuyên viên kiểm thử khi đáp ứng đồng thời các tiêu chí sau:
- Chạy thành công hoàn toàn bằng một lệnh duy nhất (`npm test`) mà không cần cấu hình thủ công phức tạp.
- Chạy nhiều lần liên tiếp hoặc thay đổi thứ tự thực thi đều cho cùng một kết quả ổn định, không xảy ra lỗi chập chờn.
- Bao phủ được cả trường hợp thành công lẫn trường hợp thất bại, dữ liệu biên và ngoại lệ.
- Nội dung mô tả và chú thích viết bằng tiếng Việt chuẩn mực, đầy đủ ý nghĩa, tuyệt đối không viết tắt, giúp bất kỳ thành viên nào trong nhóm đọc vào đều hiểu ngay mục đích kiểm thử.
## 7: Tuân thủ quy tắc cập nhật tính năng mới:
- Khi có tính năng mới, phải cập nhật tài liệu hướng dẫn sử dụng, các thông báo hướng dẫn, các thông tin liên quan đến tính năng mới. Nếu có thể, hãy tham khảo các tài liệu hướng dẫn sử dụng của các dự án khác để cải thiện tài liệu hướng dẫn
- Phải kiểm tra dữ liệu hiện tại đã đap ứng được tính năng mới hay chưa. Nếu chưa, phải cập nhật dữ liệu hiện tại để đáp ứng tính năng mới. Nếu có thể, hãy tham khảo các dữ liệu hiện tại của các dự án khác để cải thiện dữ liệu hiện tại.

## 8: Tuân thủ test từng nút bấm:
- Khi bấm một nút phải đảm báo nút đó nhận được một thông tin, sự kiện rõ ràng. Không chấp nhận việc bấm một nút mà không nhận một một thông tin, sự kiện nào.

## 9: Tuân thủ auto test theo từng role trong từng môi trường
- Tự kết nối với BE để lấy đại diện từng nhóm quyền, mỗi nhóm 1 tài khoản, thực hiện test từng role mục tiêu đảm bảo các user ở các nhóm quyền có thể tương tác đúng phân quyền trên hệ thống.
