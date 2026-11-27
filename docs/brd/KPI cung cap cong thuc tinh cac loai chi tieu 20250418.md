Bao gồm các chỉ tiêu:

- Doanh số: Doanh số phát sinh trong kỳ.

`	`=> Cần liệt kê áp dụng cho các đơn hàng nào:

`	`ví dụ: đơn hàng bán chưa được npp xác nhận ( bước xác nhận xuất kho), hay doanh số sẽ được tính khi sale vừa lên đơn hàng?

`	`=> Tính doanh số nhưng ghi nhận là doanh số chờ xác nhận.

`	`Chị Lan chốt:

`	`=> Doanh số có 3 cột.



- AO (Activated Outlet): Cửa hàng phát sinh mua hàng trong kỳ.

`	`=> Đối với đơn hàng đã huỷ do npp huỷ đơn hoặc do npp chưa xác nhận ( bước xác nhận xuất kho) thì ra sao?

`	`=> nếu một cửa hàng mua nhiều đơn trong tháng thì tính ra sao?

`	`=> ko tính, và chỉ tính là 1 cửa hàng mua hàng dù có nhiều đơn.



- ORDER: Số lượng đơn hàng phát sinh trong kỳ.

`	`=> Đối với đơn hàng đã huỷ do npp huỷ đơn hoặc do npp chưa xác nhận ( bước xác nhận xuất kho) thì ra sao?

`	`=> tính tổng số đơn hàng. và có 3 cột như doanh số.



- SKU: Số lượng SKU được bán trong kỳ.

`	`=> Đối với đơn hàng đã huỷ thì ra sao?

`	`=> nếu một cửa hàng mua nhiều đơn trong tháng, có trùng các SKU thì tính ra sao?

`	`=> nếu nhiều cửa hàng có nhiều đơn, nhưng cũng cùng các SKU như nhau thì tính ra sao?

`	`=> chỉ đếm sku , là 1.



- MANDAY: Tổng số ngày làm việc thực tế của nhân viên bán hàng trong kỳ.

`	`=> tính tổng ngày công đi làm thực tế là 26 công đối với tháng có 4 ngày chủ nhật hoặc 27 công đối với tháng có 5 ngày chủ nhật hay như thế nào?

`	`=> dựa vào checkin checkout trừ các ngày chủ nhật và ngày lễ tết.



- VPO (Value per Outlet): Giá trị bình quân của mỗi cửa hàng. Tính bằng tổng doanh số chia cho số lượng cửa hàng phát sinh đơn (AO).



- COVERAGE: Độ phủ - được tính bằng Cửa hàng phát sinh mua hàng chia cho số lượng cửa hàng đang quản lý.

`	`=> Từ khoá "Cửa hàng" , thì phát sinh nhiều đơn trong tháng thì sẽ tính ra sao?

`	`=> AO/MCP, MCP do sale đưa lên, giá trị là %



- PC (Productivity per Call): Đơn hàng bình quân mà một nhân viên bán hàng xử lý mỗi ngày. Tính bằng tổng số đơn hàng chia cho số ngày làm việc.

`	`=> Đối với đơn hàng đã huỷ do npp huỷ đơn hoặc do npp chưa xác nhận ( bước xác nhận xuất kho) thì ra sao?

`	`=> doanh số chưa xác nhận, / cho số ngày làm việc trong tháng ( trừ các ngày lễ tết và chủ nhật).



- LPPC (Lines per Product Call): Số lượng SKU trung bình trên mỗi đơn hàng. Tính bằng tổng số SKU bán ra chia cho tổng số đơn hàng (ORDER).

`	`=> Đối với đơn hàng đã huỷ do npp huỷ đơn hoặc do npp chưa xác nhận ( bước xác nhận xuất kho) thì ra sao?

`	`=> ko áp dụng. và tính vào cuối tháng là 9 xác nhất.



- DROPSIZE: Giá trị bình quân của mỗi đơn hàng. Tính bằng tổng doanh số chia cho tổng số đơn hàng.

`	`=> Đối với đơn hàng đã huỷ do npp huỷ đơn hoặc do npp chưa xác nhận ( bước xác nhận xuất kho) thì ra sao?

`	`=> ko áp dụng. và tính vào cuối tháng là 9 xác nhất.
