// Giải nghĩa trường dữ liệu, giá trị/tham số và quy định nghiệp vụ toàn hệ thống FE
// Tự động gắn icon (?) có tooltip khi hover/focus cho form, cấu hình và chi tiết bản ghi.

const FIELD_TOOLTIPS = {
  // --- Chung / Định danh ---
  code: {
    meaning: "Mã định danh duy nhất của bản ghi trong phạm vi công ty.",
    params: "Chuỗi ký tự viết liền không dấu (VD: Route-01, NPP-GT-HCM01, SP-001).",
    rules: "Không được trùng lặp trong cùng công ty. Một số module (như Tuyến) tự sinh tăng dần khi tạo mới."
  },
  name: {
    meaning: "Tên hiển thị chính thức của đối tượng trên toàn hệ thống.",
    params: "Chuỗi ký tự tiếng Việt/Anh, tối đa 150–200 ký tự.",
    rules: "Bắt buộc nhập; dùng để tìm kiếm không dấu và hiển thị trên báo cáo, đơn hàng."
  },
  channel: {
    meaning: "Kênh bán hàng áp dụng cho bản ghi.",
    params: "GT (General Trade - Kênh truyền thống qua NPP) hoặc MT (Modern Trade - Kênh siêu thị/chuỗi).",
    rules: "Dữ liệu cùng kênh mới được gắn kết với nhau (Tuyến GT chỉ gắn Địa bàn GT, NPP GT, Nhân sự GT và Outlet GT)."
  },
  businessChannel: {
    meaning: "Kênh phụ trách của nhân sự hoặc phân hệ.",
    params: "GT, MT hoặc Shared (dùng chung cả 2 kênh).",
    rules: "Khóa phạm vi dữ liệu và quyền tạo đơn (nhân sự MT bị khóa tạo đơn Sell-out khi check-in)."
  },
  status: {
    meaning: "Trạng thái xử lý hoặc vòng đời hiện tại của bản ghi.",
    params: "Đang hoạt động, Ngưng hoạt động, Nháp, Chờ duyệt, Đã duyệt, Từ chối...",
    rules: "Chuyển đổi trạng thái tuân theo quy trình duyệt DOA hoặc quy tắc nghiệp vụ của từng chứng từ."
  },
  isActive: {
    meaning: "Cờ bật/tắt hiệu lực sử dụng của bản ghi.",
    params: "Đang bật (true) hoặc Đã tắt (false).",
    rules: "Bản ghi bị tắt sẽ không xuất hiện trong các danh sách chọn tạo mới giao dịch."
  },
  effectiveFrom: {
    meaning: "Ngày bắt đầu có hiệu lực áp dụng.",
    params: "Định dạng ngày YYYY-MM-DD.",
    rules: "Phải nhỏ hơn hoặc bằng Ngày kết thúc (nếu có)."
  },
  effectiveTo: {
    meaning: "Ngày hết hạn hiệu lực áp dụng.",
    params: "Định dạng ngày YYYY-MM-DD; để trống nếu áp dụng vô thời hạn.",
    rules: "Qua ngày này, bản ghi (như Tuyến/MCP/CTKM) sẽ không còn được xử lý tiếp trong vận hành."
  },

  // --- Địa giới hành chính & Địa bàn ---
  provinceCode: {
    meaning: "Tỉnh/Thành phố theo danh mục hành chính Việt Nam 2 cấp.",
    params: "Mã tỉnh/thành (load động từ danh mục hành chính).",
    rules: "Chọn Tỉnh/Thành trước thì danh sách Phường/Xã mới được kích hoạt và tải dữ liệu con."
  },
  wardCode: {
    meaning: "Phường/Xã trực thuộc Tỉnh/Thành phố đã chọn.",
    params: "Mã phường/xã.",
    rules: "Phụ thuộc cha–con theo Tỉnh/Thành; không chọn khi chưa chọn Tỉnh/Thành."
  },
  wardCodes: {
    meaning: "Danh sách nhiều Phường/Xã thuộc phạm vi phủ của Địa bàn hoặc NPP.",
    params: "Mảng mã phường/xã (chọn nhiều).",
    rules: "Kênh GT: 1 Phường/Xã chỉ thuộc tối đa 1 Địa bàn GT đang hiệu lực. Kênh MT: khác Chuỗi được trùng, cùng Chuỗi không trùng."
  },
  territoryId: {
    meaning: "Địa bàn phân phối quản lý trực tiếp đối tượng.",
    params: "ID Địa bàn (cấp lá trong cây Vùng → Miền → Địa bàn).",
    rules: "Phải cùng kênh (GT/MT) với Tuyến/Outlet và thuộc phạm vi dữ liệu của nhân sự."
  },
  distributorId: {
    meaning: "Nhà Phân Phối (NPP) trực tiếp giao hàng và quản lý tồn kho kênh GT.",
    params: "ID NPP đang hoạt động.",
    rules: "Kênh GT bắt buộc gắn 1 NPP (1 Địa bàn GT = 1 NPP). Kênh MT không giao hàng qua NPP."
  },
  chainId: {
    meaning: "Hệ thống Chuỗi bán lẻ (ví dụ WinMart, Bách Hóa Xanh...) thuộc kênh MT.",
    params: "ID Chuỗi đang hoạt động.",
    rules: "Bắt buộc đối với Địa bàn, Tuyến và Outlet thuộc kênh MT."
  },

  // --- Tuyến bán hàng (Route) ---
  startLocation: {
    meaning: "Điểm xuất phát khi nhân viên bắt đầu đi tuyến.",
    params: "Chuỗi địa chỉ/tên địa điểm (tối đa 250 ký tự).",
    rules: "Mặc định tự động load theo tên & địa chỉ NPP mà nhân viên phụ trách đang làm việc; có thể sửa tay nếu cần."
  },
  endLocation: {
    meaning: "Điểm kết thúc lộ trình cuối ngày của tuyến.",
    params: "Chuỗi địa chỉ/tên địa điểm (tối đa 250 ký tự).",
    rules: "Mặc định tự động load theo tên & địa chỉ NPP mà nhân viên phụ trách đang làm việc."
  },
  allowedGpsRadiusMeters: {
    meaning: "Sai số GPS tối đa cho phép khi nhân viên check-in/out trên tuyến này.",
    params: "Số nguyên >= 0 (đơn vị: mét).",
    rules: "Mặc định để trống để kế thừa từ Cấu hình công ty theo kênh (GT/MT). Nếu nhập giá trị riêng, hệ thống ưu tiên dùng giá trị của tuyến."
  },
  cycleType: {
    meaning: "Chu kỳ lặp lại của tuyến bán hàng.",
    params: "Để trống (1 lần theo lịch), Weekly (hàng tuần), Biweekly (2 tuần/lần), Monthly (hàng tháng).",
    rules: "Nếu để trống, tuyến chỉ tạo 1 lần theo lịch và không tự tạo lại; khi quá Đến ngày, tuyến ngừng xử lý."
  },

  // --- Cấu hình công ty (Company Settings) ---
  timeZoneId: {
    meaning: "Múi giờ hiển thị và tính toán mốc chốt ngày/giờ trên toàn công ty.",
    params: "IANA TimeZone ID (mặc định: Asia/Ho_Chi_Minh).",
    rules: "Ảnh hưởng đến mốc 0h chốt kỳ doanh số, chấm công và lịch sử audit log."
  },
  defaultCurrencyCode: {
    meaning: "Đồng tiền hạch toán mặc định cho báo giá, đơn hàng và báo cáo.",
    params: "Mã tiền tệ ISO (VND, USD...) đã khai báo trong bảng Tiền tệ công ty.",
    rules: "Không thể tắt/xóa đồng tiền đang được chọn làm mặc định."
  },
  gpsRadiusMeters: {
    meaning: "Bán kính sai số GPS hợp lệ mặc định chung khi chấm công / viếng thăm điểm bán.",
    params: "Số nguyên >= 0 (mét, mặc định 200m).",
    rules: "Áp dụng làm fallback khi kênh GT/MT hoặc Tuyến chưa cấu hình sai số riêng."
  },
  gtGpsRadiusMeters: {
    meaning: "Sai số GPS mặc định áp dụng riêng cho tất cả tuyến và lượt viếng thăm kênh GT.",
    params: "Số nguyên >= 0 (mét); để trống nếu dùng mức mặc định chung.",
    rules: "Tuyến GT không nhập sai số riêng sẽ kế thừa trực tiếp giá trị này."
  },
  mtGpsRadiusMeters: {
    meaning: "Sai số GPS mặc định áp dụng riêng cho tất cả tuyến và lượt viếng thăm kênh MT.",
    params: "Số nguyên >= 0 (mét); để trống nếu dùng mức mặc định chung.",
    rules: "Tuyến MT không nhập sai số riêng sẽ kế thừa trực tiếp giá trị này."
  },
  minTimeVisitMinutes: {
    meaning: "Thời gian viếng thăm tối thiểu tại điểm bán để lượt check-out được tính hợp lệ.",
    params: "Số nguyên >= 0 (phút); 0 = không giới hạn thời gian tối thiểu.",
    rules: "Nếu check-out trước thời gian này, hệ thống cảnh báo hoặc đánh dấu viếng thăm chưa đạt chuẩn."
  },
  maxBusinessTripDaysPerMonth: {
    meaning: "Số ngày công tác tối đa mỗi nhân viên được phép đăng ký trong 1 tháng.",
    params: "Số nguyên từ 0 đến 31.",
    rules: "Vượt quá hạn mức này sẽ bị chặn khi tạo đơn đăng ký lịch công tác."
  },
  workPlanLockDayOfMonth: {
    meaning: "Ngày khóa sổ đăng ký/chỉnh sửa kế hoạch công tác hàng tháng.",
    params: "Số nguyên từ 1 đến 28.",
    rules: "Sau ngày này trong tháng, nhân sự không thể tự sửa lịch công tác nếu không có duyệt đặc biệt."
  },
  sellOutAutoCancelHours: {
    meaning: "Số giờ tối đa chờ NPP xác nhận đơn Sell-out trước khi tự động hủy.",
    params: "Số nguyên >= 0 (giờ, mặc định 48h); 0 = tắt tự động hủy.",
    rules: "Đơn Sell-out ở trạng thái chờ NPP duyệt quá số giờ này sẽ tự chuyển sang Hủy quá hạn."
  },
  salesPeriodCutoffDay: {
    meaning: "Ngày chốt kỳ doanh số hàng tháng.",
    params: "0 = ngày cuối tháng; hoặc 1..28 = ngày cố định trong tháng.",
    rules: "Đơn phát sinh sau giờ chốt của ngày này sẽ tính sang kỳ doanh số kế tiếp."
  },
  salesPeriodCutoffHour: {
    meaning: "Giờ chốt doanh số trong ngày chốt kỳ.",
    params: "Số nguyên 0..24 (mặc định 24 = cuối ngày).",
    rules: "Kết hợp với Ngày chốt kỳ để xác định thời điểm khóa kỳ doanh số."
  },
  allowOfflineCheckIn: {
    meaning: "Cho phép nhân sự thị trường check-in khi thiết bị mất kết nối mạng.",
    params: "Bật / Tắt.",
    rules: "Dữ liệu check-in offline sẽ lưu cục bộ và đồng bộ lên server ngay khi có mạng."
  },
  requireOutletPhoneOtp: {
    meaning: "Yêu cầu xác thực OTP qua số điện thoại chủ điểm bán khi mở mới hoặc sửa nhạy cảm.",
    params: "Bật / Tắt.",
    rules: "Khi bật, luồng tạo/duyệt Outlet mới phải xác nhận mã OTP hợp lệ."
  },
  allowMultipleOrdersPerOutletPerDay: {
    meaning: "Cho phép tạo nhiều đơn hàng Sell-out cho cùng 1 điểm bán trong cùng 1 ngày.",
    params: "Bật / Tắt.",
    rules: "Khi tắt, mỗi điểm bán chỉ được lên tối đa 1 đơn Sell-out/ngày."
  },
  enableMobileOrderCreation: {
    meaning: "Cho phép nhân sự kênh GT lên đơn hàng trực tiếp trên Mobile App khi check-in.",
    params: "Bật / Tắt.",
    rules: "Kênh MT luôn bị khóa nút tạo đơn Sell-out trên Mobile App bất kể cấu hình này."
  },
  enableLotDateFefo: {
    meaning: "Áp dụng xuất kho theo nguyên tắc FEFO (Hết hạn trước xuất trước) và quản lý Lô/HSD.",
    params: "Bật / Tắt.",
    rules: "Khi bật, các phiếu nhập/xuất kho bắt buộc theo dõi số Lô và Hạn sử dụng."
  },
  enableMinMaxStockAlert: {
    meaning: "Bật cảnh báo tồn kho tối thiểu / tối đa tại kho NPP.",
    params: "Bật / Tắt.",
    rules: "Hiển thị cảnh báo khi tồn kho thực tế thấp hơn MinStock hoặc vượt MaxStock."
  },
  shareCatalogInGroup: {
    meaning: "Chia sẻ danh mục Sản phẩm & Bảng giá từ công ty mẹ xuống các công ty thành viên trong Tập đoàn.",
    params: "Bật / Tắt.",
    rules: "Chỉ áp dụng cho mô hình Group/Subsidiary."
  },

  // --- Điểm bán (Outlet) & MCP ---
  outletId: {
    meaning: "Điểm bán lẻ (cửa hàng tạp hóa, mini mart, siêu thị...) được gán lịch hoặc phát sinh giao dịch.",
    params: "ID Điểm bán đã được duyệt (Approved).",
    rules: "Điểm bán ở trạng thái Nháp/Chờ duyệt DOA chưa thể lên đơn chính thức."
  },
  employeeId: {
    meaning: "Nhân sự phụ trách thực hiện tuyến, kế hoạch viếng thăm hoặc đơn hàng.",
    params: "ID Nhân sự đang hoạt động (Active).",
    rules: "Phải cùng kênh (GT/MT/Shared) và được phân công địa bàn/NPP tương ứng."
  },
  frequencyType: {
    meaning: "Tần suất lặp lại của kế hoạch viếng thăm MCP.",
    params: "Weekly (hàng tuần), Biweekly (2 tuần/lần), Monthly (hàng tháng).",
    rules: "Weekly/Biweekly chọn thứ trong tuần (Thứ 2..CN); Monthly chọn ngày 1–28 trong tháng."
  },
  preferredDays: {
    meaning: "Các ngày ưu tiên ghé thăm điểm bán trong mỗi chu kỳ.",
    params: "Danh sách thứ trong tuần (0=CN, 1..6=Thứ 2..7) hoặc ngày trong tháng (1..28).",
    rules: "Số lượng ngày đã chọn sẽ tự động quyết định Số lượt viếng thăm / chu kỳ."
  },
  latitude: {
    meaning: "Vĩ độ GPS của điểm bán trên bản đồ.",
    params: "Số thực trong khoảng -90 đến 90 (VD: 10.801234).",
    rules: "Dùng làm tọa độ chuẩn để đối chiếu sai số GPS khi nhân viên check-in."
  },
  longitude: {
    meaning: "Kinh độ GPS của điểm bán trên bản đồ.",
    params: "Số thực trong khoảng -180 đến 180 (VD: 106.712345).",
    rules: "Kết hợp với Vĩ độ và Sai số GPS (m) để xác định check-in hợp lệ."
  },
  address: {
    meaning: "Địa chỉ chi tiết (số nhà, tên đường) của điểm bán/NPP/nhân sự.",
    params: "Chuỗi ký tự địa chỉ đầy đủ.",
    rules: "Kết hợp với Tỉnh/Thành và Phường/Xã để hiển thị trên hồ sơ và làm Start/End location mặc định cho NPP."
  },
  taxCode: {
    meaning: "Mã số thuế doanh nghiệp/hộ kinh doanh.",
    params: "Chuỗi 10 hoặc 13 chữ số.",
    rules: "Dùng để xuất hóa đơn và định danh pháp lý NPP/Chuỗi/Outlet."
  },
  phone: {
    meaning: "Số điện thoại liên hệ chính.",
    params: "Chuỗi số điện thoại hợp lệ (10–11 số).",
    rules: "Dùng để liên hệ giao nhận và xác thực OTP điểm bán (nếu bật)."
  },

  // --- Sản phẩm, Biến thể, Combo, Giá & Kho ---
  productType: {
    meaning: "Loại cấu trúc sản phẩm trong danh mục.",
    params: "Standard (Sản phẩm đơn), VariantParent (Sản phẩm có biến thể), Combo (Gói combo Phantom BOM).",
    rules: "Combo không giữ tồn kho riêng mà tự tính tồn khả dụng động từ các thành phần con."
  },
  sku: {
    meaning: "Mã lưu kho (Stock Keeping Unit) của sản phẩm hoặc biến thể.",
    params: "Chuỗi mã duy nhất (VD: KC-G7-3IN1-20G).",
    rules: "Không được trùng lặp trong toàn công ty; dùng trên đơn hàng và phiếu kho."
  },
  basePrice: {
    meaning: "Giá bán niêm yết cơ bản trước thuế/chiết khấu.",
    params: "Số >= 0 theo đồng tiền mặc định của công ty.",
    rules: "Làm giá gốc nếu sản phẩm chưa có dòng giá riêng trong Bảng giá áp dụng."
  },
  costPrice: {
    meaning: "Giá vốn nhập kho tham chiếu của sản phẩm.",
    params: "Số >= 0.",
    rules: "Dùng để tính giá trị tồn kho và biên lợi nhuận gộp."
  },
  vatRate: {
    meaning: "Thuế suất VAT áp dụng cho sản phẩm.",
    params: "Phần trăm (VD: 0, 5, 8, 10).",
    rules: "Tự động cộng vào tổng thanh toán khi lập đơn Sell-in / Sell-out."
  },
  minStock: {
    meaning: "Ngưỡng tồn kho tối thiểu cần duy trì tại kho.",
    params: "Số nguyên >= 0.",
    rules: "Tồn kho giảm xuống dưới mức này sẽ kích hoạt cảnh báo thiếu hàng."
  },
  maxStock: {
    meaning: "Ngưỡng tồn kho tối đa khuyến nghị tại kho.",
    params: "Số nguyên >= MinStock.",
    rules: "Tồn kho vượt mức này sẽ cảnh báo tồn dư."
  },
  quantity: {
    meaning: "Số lượng sản phẩm trong dòng chứng từ (đơn hàng, nhập/xuất kho, thành phần combo).",
    params: "Số > 0.",
    rules: "Đơn Sell-out không được vượt quá tồn khả dụng tại kho NPP."
  },
  discountPercent: {
    meaning: "Tỷ lệ chiết khấu phần trăm trên dòng hàng hoặc đơn hàng.",
    params: "Số từ 0 đến 100 (%).",
    rules: "Không được vượt quá 100%."
  },

  // --- Nhân sự, Phân quyền & KPI ---
  dmsRole: {
    meaning: "Cấp bậc chức danh trong cây phân cấp DMS.",
    params: "RSM, ASM, SS, SR (Sales Rep), PG...",
    rules: "Quản lý cấp trên tự động kế thừa phạm vi dữ liệu của nhân sự cấp dưới trực thuộc."
  },
  roleId: {
    meaning: "Vai trò phân quyền động gán cho nhân sự/tài khoản.",
    params: "ID Vai trò đã cấu hình quyền Xem/Tạo/Sửa/Xóa/Duyệt/Xuất.",
    rules: "Quyết định quyền thao tác trên từng màn hình và API."
  },
  managerId: {
    meaning: "Người quản lý trực tiếp của nhân sự.",
    params: "ID Nhân sự cấp trên.",
    rules: "Hình thành cây phân cấp nhân sự để kế thừa phạm vi dữ liệu và luồng duyệt DOA."
  },
  salesTarget: {
    meaning: "Chỉ tiêu doanh số giao cho nhân sự/tuyến trong kỳ.",
    params: "Số >= 0 theo đồng tiền mặc định.",
    rules: "Dùng làm mẫu số tính tỷ lệ hoàn thành KPI doanh số."
  },
  actionType: {
    meaning: "Hành động tự động được hệ thống thực thi khi Automation Flow đến lịch.",
    params: "Danh sách hành động whitelist an toàn (hủy Sell-out quá hạn, ngừng tuyến hết hạn, kiểm tra Min/Max...).",
    rules: "Không cho phép chạy mã/SQL tùy ý; chỉ thực thi các handler nghiệp vụ đã kiểm duyệt."
  },
  runAtTime: {
    meaning: "Giờ kích hoạt chạy luồng tự động trong ngày.",
    params: "Định dạng HH:mm (VD: 08:00), tính theo múi giờ công ty.",
    rules: "Kết hợp với Chu kỳ để tính NextRunAtUtc chính xác."
  },
  dayOfWeek: {
    meaning: "Thứ trong tuần sẽ thực thi luồng tự động (áp dụng cho Weekly/Biweekly).",
    params: "0 = Chủ nhật, 1..6 = Thứ 2..Thứ 7.",
    rules: "Chỉ hiển thị khi chọn chu kỳ Weekly hoặc Biweekly."
  },
  dayOfMonth: {
    meaning: "Ngày trong tháng sẽ thực thi luồng tự động (áp dụng cho Monthly).",
    params: "Số nguyên từ 1 đến 28.",
    rules: "Giới hạn 1–28 để đảm bảo chạy ổn định ở tất cả các tháng kể cả tháng 2."
  },
  fromUnit: {
    meaning: "Đơn vị tính sử dụng khi xuất kho hoặc giao dịch (VD: Thùng, Lốc).",
    params: "Chọn từ Danh mục Đơn vị tính đã khai báo.",
    rules: "Phải khai báo hệ số quy đổi về ĐVT gốc của sản phẩm trước khi xuất kho."
  },
  conversionFactor: {
    meaning: "Hệ số quy đổi từ 1 đơn vị xuất sang đơn vị lưu kho gốc của sản phẩm.",
    params: "Số dương > 0 (VD: 1 Thùng = 24 Hộp → nhập 24).",
    rules: "Khi xuất kho, hệ thống tự nhân Số lượng xuất × Hệ số để trừ tồn kho gốc."
  },
  exportUnit: {
    meaning: "Đơn vị tính chọn để xuất kho trên phiếu xuất quy đổi.",
    params: "ĐVT gốc của sản phẩm hoặc các ĐVT đã khai báo quy đổi cho sản phẩm đó.",
    rules: "Tồn kho khả dụng được kiểm tra và trừ theo ĐVT gốc sau quy đổi."
  },
  exportQuantity: {
    meaning: "Số lượng cần xuất kho theo Đơn vị xuất đã chọn.",
    params: "Số dương > 0.",
    rules: "Tổng số lượng quy đổi (Số lượng xuất × Hệ số) không được vượt quá tồn khả dụng tại kho."
  },
  targetModel: {
    meaning: "Đối tượng dữ liệu mà quy tắc tự động theo dõi và tác động.",
    params: "Đơn hàng bán, Tuyến bán hàng, Điểm bán, Kế hoạch viếng thăm, Tồn kho, Điểm bán tiềm năng, Nhân sự, Lịch công tác.",
    rules: "Mỗi quy tắc gắn với 1 đối tượng chính."
  },
  triggerType: {
    meaning: "Điều kiện kích hoạt quy tắc tự động hoặc lịch chạy định kỳ.",
    params: "Lịch chạy định kỳ, Khi tạo mới, Khi cập nhật, Theo điều kiện thời gian.",
    rules: "Lịch chạy định kỳ thực thi tự động theo chu kỳ; các điều kiện còn lại kích hoạt theo sự kiện bản ghi."
  },
  intervalNumber: {
    meaning: "Số lượng đơn vị thời gian giữa 2 lần chạy của lịch chạy định kỳ.",
    params: "Số nguyên >= 1 (VD: 15 phút, 1 ngày).",
    rules: "Kết hợp với đơn vị lặp để xác định lần chạy kế tiếp."
  },
  intervalUnit: {
    meaning: "Đơn vị chu kỳ của lịch chạy định kỳ.",
    params: "Phút, Giờ, Ngày, Tuần, Tháng.",
    rules: "Phút/Giờ chạy lặp liên tục trong ngày; Ngày/Tuần/Tháng chạy theo giờ chạy đã cấu hình."
  },
  numberOfCalls: {
    meaning: "Số lần chạy còn lại của lịch chạy định kỳ.",
    params: "-1 = lặp vô hạn; 1 = chạy 1 lần rồi tự tắt; N > 0 = giảm dần 1 sau mỗi lần chạy.",
    rules: "Khi về 0, quy tắc tự động tạm dừng và không chạy lại."
  },
  priority: {
    meaning: "Độ ưu tiên thực thi khi nhiều lịch chạy định kỳ đến hạn cùng lúc.",
    params: "Số nguyên 1..100 (1 = ưu tiên cao nhất).",
    rules: "Hệ thống xử lý theo thứ tự thời gian đến hạn và độ ưu tiên."
  },
  filterDomainJson: {
    meaning: "Điều kiện lọc nâng cao xác định bản ghi thỏa mãn trước khi thực thi.",
    params: "Cấu hình điều kiện lọc hợp lệ (tùy chọn).",
    rules: "Để trống = áp dụng cho tất cả bản ghi hợp lệ của đối tượng đã chọn."
  },
  watchFields: {
    meaning: "Danh sách trường theo dõi sự thay đổi khi kích hoạt theo cập nhật.",
    params: "Tên các trường cách nhau bởi dấu phẩy.",
    rules: "Chỉ kích hoạt khi ít nhất 1 trường trong danh sách bị thay đổi."
  },

  // --- Chương trình khuyến mãi (CTKM) ---
  promotionType: {
    meaning: "Hình thức thưởng khi khách hàng đạt điều kiện chương trình khuyến mãi.",
    params: "DiscountPercent (chiết khấu %), DiscountAmount (giảm tiền cố định), FreeGift (tặng sản phẩm), PosmGift (tặng vật phẩm trưng bày POSM), FreeShipping (miễn phí vận chuyển), LoyaltyPoints (tích điểm thưởng).",
    rules: "Chọn đúng loại để hệ thống tự tính khuyến mãi trên đơn hàng. FreeGift và PosmGift yêu cầu khai báo thêm sản phẩm/vật phẩm tặng."
  },
  rewardValue: {
    meaning: "Giá trị phần thưởng áp dụng cho chương trình khuyến mãi.",
    params: "Số >= 0. Với DiscountPercent: nhập % giảm (VD: 10 = giảm 10%). Với DiscountAmount: nhập số tiền giảm (VD: 50000 = giảm 50.000đ). Với FreeGift/PosmGift: thường để 0 vì thưởng qua quà tặng.",
    rules: "Giá trị được áp dụng trên mỗi đơn hàng đạt điều kiện. Kết hợp Trần giảm tối đa để kiểm soát mức giảm."
  },
  maxDiscountAmount: {
    meaning: "Số tiền giảm giá tối đa cho phép trên mỗi đơn hàng (trần giảm).",
    params: "Số >= 0 (VND). Để trống = không giới hạn mức giảm.",
    rules: "Áp dụng cho DiscountPercent để tránh giảm quá nhiều trên đơn lớn. VD: Giảm 10% nhưng tối đa 100.000đ/đơn."
  },
  minOrderAmount: {
    meaning: "Giá trị đơn hàng tối thiểu để được hưởng chương trình khuyến mãi.",
    params: "Số >= 0 (VND). 0 = không yêu cầu giá trị tối thiểu.",
    rules: "Đơn hàng có tổng tiền < giá trị này sẽ không được áp dụng CTKM."
  },
  maxRegistrationsPerOutlet: {
    meaning: "Số lần (suất) tối đa mà mỗi điểm bán (outlet) được phép đăng ký tham gia chương trình.",
    params: "Số nguyên >= 1 (mặc định 1).",
    rules: "Dùng để giới hạn số lượt hưởng khuyến mãi tại mỗi điểm bán, tránh lạm dụng."
  },
  posmItem: {
    meaning: "Tên vật phẩm trưng bày POSM (Point of Sale Material) dùng làm quà tặng trong chương trình PosmGift.",
    params: "Chuỗi mô tả vật phẩm (VD: Standee, Kệ trưng bày, Ô dù, Tủ mát, Bảng hiệu).",
    rules: "Chỉ áp dụng khi Loại thưởng = PosmGift. Nếu loại thưởng khác, để trống."
  },
  conditionJson: {
    meaning: "Điều kiện nâng cao dạng JSON để lọc đối tượng áp dụng CTKM (loại điểm bán, khu vực, số lượng POSM...).",
    params: "Chuỗi JSON hợp lệ. VD: {\"outletTypes\":[\"Retail\",\"Minimart\"],\"provinces\":[\"HCM\",\"HN\"]}. Để trống hoặc {} = áp dụng cho tất cả.",
    rules: "Dành cho admin/kỹ thuật. Người dùng thông thường nên để trống {} — hệ thống sẽ áp dụng CTKM cho mọi đối tượng hợp lệ."
  },
  isBackgroundDefault: {
    meaning: "Đánh dấu CTKM là chương trình nền mặc định: tự động áp dụng vào mọi đơn hàng hợp lệ, nhân viên bán hàng không thể bỏ chọn.",
    params: "Bật / Tắt.",
    rules: "Khi bật: CTKM tự động được gắn vào đơn và khóa, không cho phép nhân viên bỏ chọn. Thường dùng cho các chính sách giảm giá bắt buộc áp dụng toàn hệ thống."
  },
  allowStacking: {
    meaning: "Cho phép CTKM này được áp dụng đồng thời (gộp) cùng các CTKM khác trên cùng một đơn hàng.",
    params: "Bật / Tắt.",
    rules: "Khi tắt: đơn hàng chỉ được áp dụng 1 CTKM duy nhất, chương trình nào ưu tiên hơn sẽ được chọn. Khi bật: có thể gộp nhiều CTKM cùng lúc."
  },
  isComboCondition: {
    meaning: "Yêu cầu khách phải mua đủ TẤT CẢ các SKU điều kiện bên dưới (mua kèm combo) mới được hưởng thưởng.",
    params: "Bật / Tắt.",
    rules: "Khi bật: phải mua đủ mọi SKU trong danh sách 'Sản phẩm điều kiện' với số lượng tối thiểu. Khi tắt: chỉ cần mua BẤT KỲ SKU nào trong danh sách."
  },
  multiplyByComboCount: {
    meaning: "Tự động nhân bội phần thưởng theo số lần khách đạt đủ bộ điều kiện (suất combo).",
    params: "Bật / Tắt.",
    rules: "VD: Điều kiện mua 10 hộp thì tặng 1 quà. Khách mua 30 hộp → đạt 3 suất → tặng 3 quà. Khi tắt: luôn chỉ tặng 1 lần dù mua nhiều."
  },
  requireRegistration: {
    meaning: "Yêu cầu điểm bán phải đăng ký suất tham gia trước khi được hưởng khuyến mãi.",
    params: "Bật / Tắt.",
    rules: "Khi bật: chỉ những outlet đã đăng ký suất (và suất còn hiệu lực) mới được áp dụng CTKM khi lên đơn. Dùng để kiểm soát ngân sách khuyến mãi."
  },
  ruleProductId: {
    meaning: "Sản phẩm SKU điều kiện — khách phải mua sản phẩm này để đạt điều kiện hưởng CTKM.",
    params: "Chọn SKU từ danh mục sản phẩm.",
    rules: "Kết hợp với SL tối thiểu và Tiền tối thiểu. Nếu bật 'Điều kiện combo' thì phải mua đủ TẤT CẢ SKU điều kiện."
  },
  ruleMinQuantity: {
    meaning: "Số lượng tối thiểu của SKU điều kiện mà khách cần mua để hưởng khuyến mãi.",
    params: "Số >= 0 (mặc định 1). 0 = không yêu cầu số lượng tối thiểu.",
    rules: "Áp dụng cho từng SKU trong danh sách sản phẩm điều kiện."
  },
  ruleMinAmount: {
    meaning: "Giá trị tiền tối thiểu của SKU điều kiện mà khách cần đạt để hưởng khuyến mãi.",
    params: "Số >= 0 (VND). 0 = không yêu cầu giá trị tối thiểu.",
    rules: "Có thể dùng song song với SL tối thiểu hoặc độc lập."
  }
};

// Ánh xạ nhãn tiếng Việt chuẩn hóa -> key trong FIELD_TOOLTIPS (cho các trường không có thuộc tính [name], như bảng Chi tiết)
const LABEL_TO_KEY = {
  "ma": "code",
  "ma tuyen": "code",
  "ma npp": "code",
  "ma chuoi": "code",
  "ma sp": "code",
  "ten": "name",
  "ten tuyen": "name",
  "ten npp": "name",
  "ten chuoi": "name",
  "ten diem ban": "name",
  "kenh": "channel",
  "kenh phu trach": "businessChannel",
  "trang thai": "status",
  "dang bat": "isActive",
  "tu ngay": "effectiveFrom",
  "den ngay": "effectiveTo",
  "tinh/thanh": "provinceCode",
  "tinh / thanh pho": "provinceCode",
  "phuong/xa": "wardCode",
  "phuong / xa": "wardCode",
  "dia ban": "territoryId",
  "npp": "distributorId",
  "npp (gt)": "distributorId",
  "chuoi": "chainId",
  "chuoi (mt)": "chainId",
  "nhan su phu trach": "employeeId",
  "nhan su": "employeeId",
  "diem bat dau": "startLocation",
  "diem bat dau (start location)": "startLocation",
  "diem ket thuc": "endLocation",
  "diem ket thuc (end location)": "endLocation",
  "sai so gps cho phep (m)": "allowedGpsRadiusMeters",
  "sai so gps rieng (m)": "allowedGpsRadiusMeters",
  "sai so gps ap dung (m)": "allowedGpsRadiusMeters",
  "sai so gps mac dinh kenh (m)": "gtGpsRadiusMeters",
  "sai so gps kenh gt (m)": "gtGpsRadiusMeters",
  "sai so gps kenh mt (m)": "mtGpsRadiusMeters",
  "ban kinh gps hop le mac dinh (m)": "gpsRadiusMeters",
  "ban kinh gps hop le (m)": "gpsRadiusMeters",
  "chu ky": "cycleType",
  "chu ky tuyen": "cycleType",
  "thoi gian vieng tham toi thieu (phut)": "minTimeVisitMinutes",
  "so ngay cong tac toi da / thang": "maxBusinessTripDaysPerMonth",
  "ngay khoa ke hoach cong tac": "workPlanLockDayOfMonth",
  "tu dong huy sell-out (gio)": "sellOutAutoCancelHours",
  "ngay chot ky doanh so": "salesPeriodCutoffDay",
  "gio chot ky doanh so": "salesPeriodCutoffHour",
  "diem ban": "outletId",
  "ngay uu tien": "preferredDays",
  "vi do": "latitude",
  "kinh do": "longitude",
  "dia chi": "address",
  "ma so thue": "taxCode",
  "dien thoai": "phone",
  "so dien thoai": "phone",
  "gia co ban": "basePrice",
  "gia von": "costPrice",
  "thue vat (%)": "vatRate",
  "ton toi thieu": "minStock",
  "ton toi da": "maxStock",
  "so luong": "quantity",
  "chiet khau (%)": "discountPercent",
  "cap bac dms": "dmsRole",
  "vai tro": "roleId",
  "quan ly truc tiep": "managerId",
  "chi tieu doanh so": "salesTarget",
  // --- CTKM ---
  "loai thuong": "promotionType",
  "gia tri thuong": "rewardValue",
  "tran giam toi da": "maxDiscountAmount",
  "don toi thieu": "minOrderAmount",
  "don toi thieu (vnd)": "minOrderAmount",
  "so suat toi da / outlet": "maxRegistrationsPerOutlet",
  "vat pham posm (neu posmgift)": "posmItem",
  "vat pham posm": "posmItem",
  "dieu kien nang cao (conditionjson)": "conditionJson",
  "dieu kien nang cao": "conditionJson",
  "ctkm nen mac dinh": "isBackgroundDefault",
  "cho phep ap dung dong thoi": "allowStacking",
  "dieu kien combo (du tat ca sku)": "isComboCondition",
  "nhan boi theo so suat dat": "multiplyByComboCount",
  "yeu cau dang ky suat truoc": "requireRegistration",
  "san pham dieu kien (tuy chon)": "ruleProductId",
  "them sku dieu kien": "ruleProductId"
};

function stripAccents(str) {
  return String(str || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .replace(/[*:\n\r]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

export function resolveFieldTooltip(fieldKey, labelText = "") {
  if (fieldKey && FIELD_TOOLTIPS[fieldKey]) return FIELD_TOOLTIPS[fieldKey];
  const norm = stripAccents(labelText);
  const mappedKey = LABEL_TO_KEY[norm];
  if (mappedKey && FIELD_TOOLTIPS[mappedKey]) return FIELD_TOOLTIPS[mappedKey];
  if (!norm) return null;
  // Fallback mô tả gọn cho các trường chưa có trong từ điển tĩnh
  return {
    meaning: `Thông tin "${String(labelText).replace(/\*+$/, "").trim()}" của bản ghi hiện tại.`,
    params: "Nhập hoặc chọn giá trị đúng định dạng hiển thị trên trường.",
    rules: "Các trường có dấu (*) là bắt buộc trước khi lưu dữ liệu."
  };
}

function formatTooltipText(info) {
  if (!info) return "";
  return `Ý nghĩa: ${info.meaning}\nGiá trị / Tham số: ${info.params}\nQuy định: ${info.rules}`;
}

let activePopover = null;

function ensurePopover() {
  if (typeof document === "undefined" || typeof document.createElement !== "function") return null;
  if (activePopover && document.body?.contains(activePopover)) return activePopover;
  const pop = document.createElement("div");
  pop.id = "field-tooltip-popover";
  pop.className = "field-tooltip-popover";
  pop.setAttribute("role", "tooltip");
  pop.hidden = true;
  document.body?.appendChild(pop);
  activePopover = pop;
  return pop;
}

function showPopoverForIcon(iconEl) {
  const pop = ensurePopover();
  if (!pop || !iconEl) return;
  const raw = iconEl.dataset.tooltip || "";
  if (!raw) return;

  const lines = raw.split("\n").map((line) => {
    const idx = line.indexOf(":");
    if (idx > 0) {
      return `<div class="ftp-row"><strong>${escapeBasic(line.slice(0, idx + 1))}</strong> ${escapeBasic(line.slice(idx + 1).trim())}</div>`;
    }
    return `<div class="ftp-row">${escapeBasic(line)}</div>`;
  }).join("");

  pop.innerHTML = lines;
  pop.hidden = false;

  const rect = iconEl.getBoundingClientRect();
  const popRect = pop.getBoundingClientRect();
  const vw = window.innerWidth || 1280;
  const vh = window.innerHeight || 720;

  let left = rect.left + rect.width / 2 - popRect.width / 2;
  left = Math.max(12, Math.min(left, vw - popRect.width - 12));

  let top = rect.top - popRect.height - 8;
  if (top < 12) top = Math.min(vh - popRect.height - 12, rect.bottom + 8);

  pop.style.left = `${Math.round(left)}px`;
  pop.style.top = `${Math.round(top)}px`;
}

function hidePopover() {
  if (activePopover) activePopover.hidden = true;
}

function escapeBasic(s) {
  return String(s ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function createHelpIcon(info) {
  const icon = document.createElement("span");
  icon.className = "field-help-icon";
  icon.tabIndex = 0;
  icon.setAttribute("role", "note");
  icon.setAttribute("aria-label", info.meaning);
  icon.dataset.tooltip = formatTooltipText(info);
  icon.textContent = "?";
  return icon;
}

/**
 * Tự động gắn icon giải nghĩa (?) vào toàn bộ các trường form (<label class="field">, .field),
 * mục cấu hình (.check-item) và thẻ chi tiết (.detail-item) trong container.
 */
export function enhanceFieldTooltips(root) {
  if (!root || typeof root.querySelectorAll !== "function") return;
  if (typeof document === "undefined" || typeof document.createElement !== "function") return;

  // 1. Form fields: <label class="field"> hoặc <div class="field">
  root.querySelectorAll(".field").forEach((fieldEl) => {
    if (fieldEl.dataset.tooltipBound === "1") return;
    if (fieldEl.classList.contains("field-no-tooltip")) return;
    const ctrl = fieldEl.querySelector("input, select, textarea");
    const fieldKey = fieldEl.dataset.fieldKey || ctrl?.getAttribute("name") || "";

    // Tìm text nhãn đầu tiên hoặc span đầu tiên trong .field
    let labelHost = null;
    for (const node of fieldEl.childNodes) {
      if (node.nodeType === 3 && node.textContent.trim()) {
        const wrapper = document.createElement("span");
        wrapper.className = "field-label-line";
        wrapper.textContent = node.textContent.trim();
        fieldEl.insertBefore(wrapper, node);
        node.remove();
        labelHost = wrapper;
        break;
      }
      if (node.nodeType === 1 && (node.tagName === "SPAN" || node.classList?.contains("field-label-text")) && !node.classList?.contains("field-hint")) {
        node.classList.add("field-label-line");
        labelHost = node;
        break;
      }
    }
    if (!labelHost) return;
    const info = resolveFieldTooltip(fieldKey, labelHost.textContent);
    if (!info) return;

    fieldEl.dataset.tooltipBound = "1";
    labelHost.appendChild(createHelpIcon(info));
  });

  // 2. Detail modal items (.detail-item small) - chỉ gắn khi thực sự là nhãn trường, bỏ qua chuỗi giá trị/thời gian/số lượng
  root.querySelectorAll(".detail-item small, .detail-route-stat small").forEach((smallEl) => {
    if (smallEl.dataset.tooltipBound === "1") return;
    if (smallEl.closest(".detail-item")?.dataset?.noTooltip === "1") return;
    const labelText = smallEl.textContent?.trim() || "";
    if (!labelText || labelText.length > 48 || /[×₫$]|:\d{2}|\d+\s*thg/i.test(labelText)) return;
    const info = resolveFieldTooltip("", labelText);
    if (!info) return;
    smallEl.dataset.tooltipBound = "1";
    smallEl.classList.add("field-label-line");
    smallEl.appendChild(createHelpIcon(info));
  });

  // 3. Checkbox / toggle rows (.check-item)
  root.querySelectorAll(".check-item").forEach((checkEl) => {
    if (checkEl.dataset.tooltipBound === "1") return;
    const ctrl = checkEl.querySelector("input");
    const fieldKey = ctrl?.getAttribute("name") || "";
    const span = checkEl.querySelector("span");
    const labelText = span?.textContent?.trim() || checkEl.textContent?.trim() || "";
    const info = resolveFieldTooltip(fieldKey, labelText);
    if (!info) return;
    checkEl.dataset.tooltipBound = "1";
    (span || checkEl).appendChild(createHelpIcon(info));
  });
}

let observerBound = false;
export function initFieldTooltipObserver() {
  if (observerBound) return;
  if (typeof document === "undefined" || typeof document.addEventListener !== "function") return;
  observerBound = true;

  document.addEventListener("mouseover", (ev) => {
    const icon = ev.target?.closest?.(".field-help-icon");
    if (icon) showPopoverForIcon(icon);
  });
  document.addEventListener("mouseout", (ev) => {
    const icon = ev.target?.closest?.(".field-help-icon");
    if (icon) hidePopover();
  });
  document.addEventListener("focusin", (ev) => {
    const icon = ev.target?.closest?.(".field-help-icon");
    if (icon) showPopoverForIcon(icon);
  });
  document.addEventListener("focusout", (ev) => {
    const icon = ev.target?.closest?.(".field-help-icon");
    if (icon) hidePopover();
  });
  document.addEventListener("scroll", hidePopover, true);
  document.addEventListener("keydown", (ev) => {
    if (ev.key === "Escape") hidePopover();
  });

  if (typeof MutationObserver === "function" && document.body) {
    let rafPending = false;
    const obs = new MutationObserver(() => {
      if (rafPending) return;
      rafPending = true;
      const run = () => {
        rafPending = false;
        const appRoot = document.getElementById("app");
        const modalRoot = document.getElementById("modal-root");
        if (appRoot) enhanceFieldTooltips(appRoot);
        if (modalRoot) enhanceFieldTooltips(modalRoot);
      };
      if (typeof requestAnimationFrame === "function") requestAnimationFrame(run);
      else setTimeout(run, 16);
    });
    obs.observe(document.body, { childList: true, subtree: true });
  }
}
