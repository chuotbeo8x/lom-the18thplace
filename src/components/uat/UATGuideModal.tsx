import React, { useState } from 'react';
import { useApp } from '../../context/AppContext';
import {
  CheckCircle2,
  XCircle,
  Clock,
  RotateCcw,
  User,
  Shield,
  FileText,
  AlertTriangle,
  Send,
  X,
  HelpCircle,
  ChevronRight,
  Sparkles,
} from 'lucide-react';

interface UATScenario {
  id: string;
  title: string;
  objective: string;
  startingState: string;
  steps: string[];
  expectedResult: string;
}

export const UAT_SCENARIOS: UATScenario[] = [
  {
    id: 'UAT-01',
    title: 'Tạo mới Cơ sở (Location)',
    objective: 'Tạo một cơ sở mới và xác minh cơ sở xuất hiện chính xác trong danh sách & workspace.',
    startingState: 'Vai trò: Owner hoặc Admin. Đang ở màn hình Tất cả cơ sở (/locations).',
    steps: [
      '1. Nhấn nút "Thêm Cơ sở Mới".',
      '2. Nhập thông tin: Tên cơ sở ("Khu Biệt thự Nha Trang Bay"), Mã ("NTR-BAY"), Loại ("Resort"), Địa chỉ ("Nha Trang").',
      '3. Lưu cơ sở.',
      '4. Kiểm tra danh sách cơ sở có hiển thị "Khu Biệt thự Nha Trang Bay".',
      '5. Nhấn "Mở Không gian Vận hành" để vào workspace của cơ sở mới.',
    ],
    expectedResult: 'Cơ sở mới tạo hiển thị đúng tên, mã, số lượng phòng = 0 và vào được workspace riêng.',
  },
  {
    id: 'UAT-02',
    title: 'Cấu hình Không gian (Spaces)',
    objective: 'Tạo nhiều không gian thuộc các loại và trạng thái khác nhau. Xác minh 3 chiều trạng thái độc lập.',
    startingState: 'Đang ở workspace một Cơ sở hoặc danh sách Không gian (/spaces).',
    steps: [
      '1. Nhấn nút "Thêm Không gian".',
      '2. Tạo Phòng ngủ (Bedroom), Phòng họp (Meeting Room) hoặc Bếp (Kitchen).',
      '3. Thay đổi Trạng thái Vận hành (Active / Maintenance), Hiện diện (Vacant / Occupied) và Vệ sinh (Clean / Dirty).',
      '4. Kiểm tra hiển thị trên thẻ không gian.',
    ],
    expectedResult: 'Ba trạng thái Vận hành - Hiện diện - Vệ sinh cập nhật độc lập mà không bị đè trạng thái của nhau.',
  },
  {
    id: 'UAT-03',
    title: 'Phân quyền & Nhân sự (Personnel)',
    objective: 'Tạo nhân sự mới, gán vai trò và cơ sở phụ trách. Xác minh phạm vi truy cập.',
    startingState: 'Màn hình Nhân sự (/people). Vai trò: Owner hoặc Admin.',
    steps: [
      '1. Nhấn nút "Thêm Nhân sự Mới".',
      '2. Điền tên, email, sđt, chọn vai trò (ví dụ: Lễ tân) và gán cơ sở phụ trách (ví dụ: Sài Gòn Riverside).',
      '3. Lưu nhân sự.',
      '4. Chuyển sang vai trò nhân sự mới trên thanh Header để kiểm tra phân quyền.',
    ],
    expectedResult: 'Nhân sự chỉ xem và thao tác được trên cơ sở được gán.',
  },
  {
    id: 'UAT-04',
    title: 'Đặt phòng Đơn lẻ (Normal Booking)',
    objective: 'Tạo một đơn đặt phòng cho 1 không gian, xác nhận và kiểm tra trạng thái giữ chỗ.',
    startingState: 'Màn hình Đặt phòng (/bookings) hoặc Lịch (/calendar).',
    steps: [
      '1. Nhấn "Thêm Đặt phòng Mới".',
      '2. Chọn cơ sở, không gian (ví dụ: R101), ngày nhận/trả phòng, tên khách hàng và số tiền.',
      '3. Chọn trạng thái "Đã xác nhận" (Confirmed).',
      '4. Lưu đơn đặt phòng.',
      '5. Mở danh sách Không gian để kiểm tra.',
    ],
    expectedResult: 'Đơn đặt phòng tạo thành công, không gian tương ứng đổi sang trạng thái "Đã giữ chỗ" (Reserved).',
  },
  {
    id: 'UAT-05',
    title: 'Đặt phòng Đa Không gian (Multi-space Booking)',
    objective: 'Tạo 1 đơn đặt phòng chọn đồng thời nhiều không gian.',
    startingState: 'Màn hình Đặt phòng Mới.',
    steps: [
      '1. Nhấn "Thêm Đặt phòng Mới".',
      '2. Tích chọn từ 2 không gian trở lên (ví dụ: R101 và R102).',
      '3. Điền thông tin đoàn khách và lưu đơn với trạng thái "Đã xác nhận".',
    ],
    expectedResult: 'Đơn đặt phòng hiển thị đủ danh sách các phòng chọn và TẤT CẢ các phòng chọn đều chuyển sang "Đã giữ chỗ".',
  },
  {
    id: 'UAT-06',
    title: 'Ngăn chặn Đặt trùng Lịch (Booking Conflict)',
    objective: 'Thử tạo một đơn đặt phòng trùng thời gian với đơn có sẵn.',
    startingState: 'Màn hình Đặt phòng Mới.',
    steps: [
      '1. Chọn không gian R101 đã có lịch đặt trước.',
      '2. Nhập khoảng thời gian trùng hoặc đè lên lịch cũ.',
      '3. Nhấn "Tạo đơn đặt phòng".',
    ],
    expectedResult: 'Hệ thống chặn tạo đơn và thông báo bằng tiếng Việt rõ ràng: chỉ rõ mã đơn trùng, tên khách và khoảng thời gian trùng.',
  },
  {
    id: 'UAT-07',
    title: 'Chỉnh sửa Ngày Đặt phòng (Modify Booking Dates)',
    objective: 'Thay đổi ngày của đơn đặt phòng hiện có và kiểm tra lại kiểm soát xung đột.',
    startingState: 'Màn hình Danh sách Đặt phòng.',
    steps: [
      '1. Chọn 1 đơn đặt phòng hiện có và nhấn "Chỉnh sửa".',
      '2. Đổi ngày nhận/trả phòng sang khoảng thời gian mới.',
      '3. Nếu đè lên đơn khác -> Phải báo xung đột. Nếu khoảng thời gian trống -> Cập nhật thành công.',
    ],
    expectedResult: 'Động cơ kiểm tra xung đột chạy lại chính xác khi chỉnh sửa ngày.',
  },
  {
    id: 'UAT-08',
    title: 'Hủy Đơn Đặt phòng (Cancel Booking)',
    objective: 'Hủy một đơn đặt phòng đã xác nhận và xác minh không gian được giải phóng.',
    startingState: 'Đơn đặt phòng ở trạng thái "Đã xác nhận".',
    steps: [
      '1. Tìm đơn đặt phòng đã xác nhận.',
      '2. Chuyển trạng thái đơn sang "Đã hủy" (Cancelled).',
      '3. Kiểm tra lại màn hình Không gian.',
    ],
    expectedResult: 'Đơn đặt phòng chuyển sang Hủy và phòng được giải phóng về trạng thái "Còn trống" (Vacant).',
  },
  {
    id: 'UAT-09',
    title: 'Thủ tục Nhận phòng (Check-in)',
    objective: 'Thực hiện làm thủ tục nhận phòng cho khách.',
    startingState: 'Đơn đặt phòng ở trạng thái "Đã xác nhận".',
    steps: [
      '1. Nhấn nút "Nhận phòng" (Check In) trên đơn đặt phòng.',
      '2. Xác nhận nhận phòng.',
      '3. Kiểm tra màn hình Không gian và Nhật ký hoạt động.',
    ],
    expectedResult: 'Đơn đổi sang "Đã nhận phòng" (Checked-in), phòng đổi sang "Đang ở" (Occupied), và hành động được ghi trong Activity Log.',
  },
  {
    id: 'UAT-10',
    title: 'Cảnh báo Nhận phòng khi Phòng Chưa dọn (Dirty Space Check-in)',
    objective: 'Thử làm thủ tục nhận phòng khi không gian được chọn chưa vệ sinh (Dirty).',
    startingState: 'Phòng R101 có trạng thái vệ sinh là "Chưa dọn" (Dirty) và có booking chuẩn bị Check-in.',
    steps: [
      '1. Chọn đơn đặt phòng cho R101.',
      '2. Nhấn nút "Nhận phòng".',
      '3. Quan sát thông báo cảnh báo.',
    ],
    expectedResult: 'Hệ thống hiển thị Cảnh báo Vệ sinh bằng tiếng Việt dễ hiểu ("Phòng hiện CHƯA DỌN, khuyến nghị dọn dẹp trước khi bàn giao") để Lễ tân cân nhắc.',
  },
  {
    id: 'UAT-11',
    title: 'Xử lý Sự cố Vận hành & Bảo trì (Operational Issue & Repair)',
    objective: 'Báo cáo sự cố tài sản, phân công kỹ thuật, hoàn thành sửa chữa và đóng sự cố.',
    startingState: 'Màn hình Bảo trì (/maintenance) hoặc Tài sản (/assets).',
    steps: [
      '1. Báo cáo sự cố mới cho 1 Thiết bị/Phòng (ví dụ: Điều hòa chảy nước).',
      '2. Phân công cho Kỹ sư bảo trì.',
      '3. Chuyển trạng thái sự cố sang "Đang sửa" và tạo Nhiệm vụ bảo trì tương ứng.',
      '4. Kỹ sư hoàn thành sửa chữa -> Đổi trạng thái sự cố sang "Đã giải quyết" (Resolved).',
      '5. Kiểm tra Nhật ký Hoạt động.',
    ],
    expectedResult: 'Sự cố và Nhiệm vụ liên kết hoạt động đồng bộ, ghi lại đầy đủ quy trình trong Activity Log.',
  },
  {
    id: 'UAT-12',
    title: 'Thủ tục Trả phòng (Check-out)',
    objective: 'Thực hiện làm thủ tục trả phòng cho đoàn khách đang ở.',
    startingState: 'Đơn đặt phòng ở trạng thái "Đã nhận phòng" (Checked-in).',
    steps: [
      '1. Nhấn "Trả phòng" (Check Out) trên đơn đặt phòng.',
      '2. Xác nhận trả phòng.',
      '3. Kiểm tra trạng thái phòng.',
    ],
    expectedResult: 'Phòng chuyển sang "Còn trống" (Vacant) đồng thời tự động chuyển trạng thái Vệ sinh sang "Chưa dọn" (Dirty) và tự động sinh nhiệm vụ Dọn dẹp turnover.',
  },
  {
    id: 'UAT-13',
    title: 'Quy trình Buồng phòng Turnover (Housekeeping Turnover)',
    objective: 'Hoàn thành nhiệm vụ dọn phòng và đưa phòng trở lại sẵn sàng đón khách.',
    startingState: 'Phòng ở trạng thái Dirty và có Nhiệm vụ buồng phòng trong màn hình Tasks (/tasks).',
    steps: [
      '1. Vào màn hình Nhiệm vụ (/tasks) với vai trò Housekeeping.',
      '2. Đánh dấu tích hoàn thành các mục checklist dọn dẹp.',
      '3. Nhấn "Hoàn thành Nhiệm vụ".',
      '4. Kiểm tra lại màn hình Không gian.',
    ],
    expectedResult: 'Phòng tự động chuyển sang trạng thái "Sạch" (Clean) và "Còn trống" (Vacant) sẵn sàng đón khách mới.',
  },
  {
    id: 'UAT-14',
    title: 'Di chuyển Tài sản (Asset Movement)',
    objective: 'Chuyển vị trí 1 tài sản từ phòng này sang phòng khác và kiểm tra lịch sử.',
    startingState: 'Màn hình Quản lý Tài sản (/assets).',
    steps: [
      '1. Chọn 1 tài sản (ví dụ: Tivi OLED 65 inch).',
      '2. Nhấn "Chỉnh sửa / Di chuyển".',
      '3. Thay đổi không gian gán (ví dụ: Chuyển từ R101 sang R102).',
      '4. Lưu tài sản và kiểm tra thông tin vị trí mới.',
    ],
    expectedResult: 'Vị trí tài sản được cập nhật chính xác và hành động được ghi trong nhật ký.',
  },
  {
    id: 'UAT-15',
    title: 'Kiểm thử Phân quyền Vai trò (Permission Testing)',
    objective: 'Chuyển qua các vai trò Reception, Housekeeping, Maintenance, Viewer và thử các hành động bị cấm.',
    startingState: 'Header -> Dropdown Chuyển vai trò thử nghiệm.',
    steps: [
      '1. Đổi sang vai trò "Viewer" -> Thử thêm/sửa/xóa phòng hoặc booking.',
      '2. Đổi sang "Housekeeping" -> Thử truy cập quản lý cấu hình cơ sở hoặc tài chính.',
      '3. Đổi sang "Reception" -> Thử truy cập cấu hình bảo trì kỹ thuật.',
    ],
    expectedResult: 'Hệ thống ẩn hoặc chặn các thao tác ngoài thẩm quyền với thông báo từ chối rõ ràng.',
  },
  {
    id: 'UAT-16',
    title: 'Trải nghiệm trên Thiết bị Di động (Mobile Viewport)',
    objective: 'Thực hiện các thao tác chính trên giao diện di động (Mobile phone screen).',
    startingState: 'Thu nhỏ cửa sổ trình duyệt hoặc bật Mobile Emulation trong DevTools.',
    steps: [
      '1. Kiểm tra menu điều hướng di động (Hamburger menu).',
      '2. Thử thao tác tạo booking, xem lịch và hoàn thành nhiệm vụ trên di động.',
      '3. Kiểm tra các hộp thoại (Modal), biểu mẫu (Form) và bảng danh sách.',
    ],
    expectedResult: 'Giao diện co giãn mượt mà, nút bấm to rõ (≥44px touch target), không bị vỡ khung hay khuất thông tin.',
  },
  {
    id: 'UAT-17',
    title: 'Kiểm thử Nhập liệu Bất hợp lệ (Invalid Input Handling)',
    objective: 'Thử nhập ngày trả phòng trước ngày nhận phòng, bỏ trống trường bắt buộc, nhập số khách âm.',
    startingState: 'Biểu mẫu Tạo/Sửa Đặt phòng hoặc Không gian.',
    steps: [
      '1. Nhập Ngày trả phòng SỚM HƠN Ngày nhận phòng -> Nhấn Lưu.',
      '2. Bỏ trống Tên khách hàng hoặc Tên phòng -> Nhấn Lưu.',
      '3. Nhập số lượng khách = 0 hoặc số âm.',
    ],
    expectedResult: 'Hệ thống bắt lỗi ngay tại form, hiển thị thông báo lỗi bằng tiếng Việt và không crash ứng dụng.',
  },
  // --- INVENTORY UAT SCENARIOS (v1.1-M1) ---
  {
    id: 'UAT-INV-01',
    title: 'Tạo Vật tư Mới (Create Inventory Item)',
    objective: 'Tạo một vật tư tiêu hao mới và gán danh mục, đơn vị tính, ngưỡng cảnh báo tồn kho tối thiểu.',
    startingState: 'Đang ở màn hình Kho & Vật tư (/inventory). Vai trò Owner/Admin hoặc Manager.',
    steps: [
      '1. Nhấn nút "Thêm Vật tư Mới".',
      '2. Chọn Danh mục (ví dụ: Đồ dùng khách), nhập Tên ("Khăn tắm lớn 70x140cm"), Mã ("TOWEL-70140"), Đơn vị tính ("cái"), Tồn tối thiểu (20).',
      '3. Nhấn "Tạo mới".',
    ],
    expectedResult: 'Vật tư tạo thành công, xuất hiện trên danh sách với số lượng ban đầu = 0 (Hết hàng).',
  },
  {
    id: 'UAT-INV-02',
    title: 'Tạo Kho Lữu trữ Mới (Create Stock Location)',
    objective: 'Tạo một điểm lưu trữ / tủ kho mới gắn với cơ sở chỉ định.',
    startingState: 'Màn hình Kho & Vật tư -> Tab "Điểm lưu trữ & Kho".',
    steps: [
      '1. Nhấn nút "Thêm Kho / Điểm Lưu Trữ Mới".',
      '2. Chọn Cơ sở, nhập Tên kho ("Kho Tủ Buồng Phòng Tầng 3"), Mã ("SGN-WH-HK3"), Mô tả.',
      '3. Nhấn "Thêm kho".',
    ],
    expectedResult: 'Kho mới tạo hiển thị trong danh sách kho của cơ sở tương ứng.',
  },
  {
    id: 'UAT-INV-03',
    title: 'Nhập kho Vật tư (Receive Stock - Stock In)',
    objective: 'Thực hiện nhập kho số lượng mới từ nhà cung cấp.',
    startingState: 'Màn hình Kho & Vật tư -> Thao tác "Nhập kho".',
    steps: [
      '1. Chọn vật tư "Nước suối 500ml", nhấn "Nhập kho".',
      '2. Chọn kho nhận ("Kho tổng T1 Sài Gòn"), nhập Số lượng (100 chai), Lý do ("Nhập hàng tháng 8").',
      '3. Nhấn "Xác nhận biến động".',
    ],
    expectedResult: 'Tồn kho tại Kho tổng T1 tăng 100 chai. Tự động ghi nhật ký biến động (StockMovement) và ActivityLog.',
  },
  {
    id: 'UAT-INV-04',
    title: 'Chuyển kho Nội bộ (Transfer Stock)',
    objective: 'Chuyển vật tư từ kho tổng sang kho quầy lễ tân hoặc tủ buồng phòng.',
    startingState: 'Kho tổng đang có sẵn 100 chai nước suối.',
    steps: [
      '1. Chọn "Nước suối 500ml" -> Nhấn "Chuyển kho".',
      '2. Chọn Kho nguồn ("Kho tổng T1 Sài Gòn"), Kho đích ("Kho quầy lễ tân Sài Gòn"), Số lượng (20 chai).',
      '3. Nhấn "Xác nhận biến động".',
    ],
    expectedResult: 'Kho tổng giảm 20 chai (còn 80), Kho quầy lễ tân tăng 20 chai. Tổng tồn kho toàn cơ sở giữ nguyên 100 chai.',
  },
  {
    id: 'UAT-INV-05',
    title: 'Sử dụng / Xuất tiêu hao (Consume Stock)',
    objective: 'Ghi nhận sử dụng vật tư trong quá trình dọn dẹp buồng phòng hoặc vận hành.',
    startingState: 'Kho tổng có 80 chai nước suối.',
    steps: [
      '1. Nhấn "Sử dụng" trên mặt hàng "Nước suối 500ml".',
      '2. Chọn kho xuất ("Kho tổng T1 Sài Gòn"), nhập Số lượng (5 chai), Lý do ("Phục vụ phòng Biệt thự 101").',
      '3. Nhấn "Xác nhận".',
    ],
    expectedResult: 'Kho tổng giảm 5 chai (còn 75). Lịch sử biến động ghi nhận thao tác "Sử dụng buồng phòng / vận hành".',
  },
  {
    id: 'UAT-INV-06',
    title: 'Ngăn chặn Xuất vượt Tồn kho (Excessive Consumption Rejection)',
    objective: 'Thử xuất/sử dụng số lượng vượt quá tồn kho hiện có.',
    startingState: 'Kho quầy lễ tân hiện chỉ có 20 chai nước.',
    steps: [
      '1. Nhấn "Xuất kho" hoặc "Sử dụng" từ "Kho quầy lễ tân Sài Gòn".',
      '2. Nhập Số lượng xuất = 50 chai (lớn hơn 20).',
      '3. Nhấn "Xác nhận".',
    ],
    expectedResult: 'Hệ thống chặn thao tác và hiển thị thông báo lỗi bằng tiếng Việt chỉ rõ số lượng hiện có (20) không đủ.',
  },
  {
    id: 'UAT-INV-07',
    title: 'Kiểm kê & Điều chỉnh Tồn kho (Physical-Count Adjustment)',
    objective: 'Ghi nhận điều chỉnh tăng/giảm sau khi kiểm kê thực tế.',
    startingState: 'Màn hình Biến động kho.',
    steps: [
      '1. Nhấn "Tạo biến động" -> Chọn loại "Điều chỉnh tăng" hoặc "Điều chỉnh giảm".',
      '2. Chọn kho, nhập Số lượng lệch và Lý do kiểm kê thực tế.',
      '3. Xác nhận biến động.',
    ],
    expectedResult: 'Tồn kho được điều chỉnh chính xác, số liệu lưu trong sổ nhật ký ledger kèm ghi chú lý do kiểm kê.',
  },
  {
    id: 'UAT-INV-08',
    title: 'Ghi nhận Hư hỏng / Thất thoát (Damaged / Lost Stock)',
    objective: 'Báo giảm vật tư bị hỏng vỡ hoặc thất thoát trong kiểm kê.',
    startingState: 'Màn hình Biến động kho.',
    steps: [
      '1. Chọn loại biến động "Ghi nhận hư hỏng" hoặc "Ghi nhận thất thoát".',
      '2. Chọn kho xuất, nhập số lượng (ví dụ: 2 chai vỡ nắp).',
      '3. Nhấn "Xác nhận".',
    ],
    expectedResult: 'Giảm lượng tồn tương ứng, lưu vết rõ ràng dưới dạng biến động Hư hỏng/Thất thoát.',
  },
  {
    id: 'UAT-INV-09',
    title: 'Cảnh báo Tồn tối thiểu theo Cơ sở (Location Minimum Stock Calculation)',
    objective: 'Xác minh logic tính trạng thái Tồn tối thiểu theo cấu hình riêng từng cơ sở.',
    startingState: 'Cấu hình tồn tối thiểu cho Nước suối tại Sài Gòn là 60 chai, tại Đà Nẵng là 40 chai.',
    steps: [
      '1. Giảm tồn kho Nước suối Sài Gòn xuống 55 chai (< 60).',
      '2. Kiểm tra nhãn cảnh báo tại Sài Gòn -> Hiển thị "Sắp hết" (Low Stock).',
      '3. Chuyển sang cơ sở Đà Nẵng (Tồn 100 > 40) -> Hiển thị "Đủ hàng" (Healthy).',
    ],
    expectedResult: 'Trạng thái tồn kho đánh giá độc lập chính xác theo từng cơ sở dựa trên LocationInventorySetting.',
  },
  {
    id: 'UAT-INV-10',
    title: 'Xem Chi tiết & Lịch sử Biến động Vật tư (Inventory Detail & Movement Ledger)',
    objective: 'Xác minh sổ nhật ký biến động hiển thị đầy đủ, không thể chỉnh sửa/xóa (Append-only).',
    startingState: 'Màn hình Vật tư -> Tab "Nhật ký Biến động".',
    steps: [
      '1. Mở tab "Nhật ký Biến động Kho".',
      '2. Lọc theo vật tư, kho hoặc loại biến động.',
      '3. Kiểm tra thông tin: thời gian, người thực hiện, kho nguồn, kho đích, lý do.',
    ],
    expectedResult: 'Toàn bộ biến động hiển thị theo thứ tự thời gian, đầy đủ thông tin minh bạch, không có nút xóa/sửa.',
  },
  {
    id: 'UAT-INV-11',
    title: 'Phân quyền Thao tác Kho (Role Permissions)',
    objective: 'Kiểm tra quyền thao tác kho của Housekeeping, Maintenance và Viewer.',
    startingState: 'Header -> Chuyển đổi vai trò kiểm thử.',
    steps: [
      '1. Đổi sang vai trò "Viewer" -> Mọi nút tạo/nhập/xuất/chuyển kho đều bị ẩn/chặn.',
      '2. Đổi sang "Housekeeping" -> Có thể ghi nhận Sử dụng/Xuất kho tại cơ sở phụ trách, không được thêm/xóa vật tư hay kho mới.',
    ],
    expectedResult: 'Phân quyền thực thi chuẩn xác từ UI tới Firestore Security Rules.',
  },
  {
    id: 'UAT-INV-12',
    title: 'Kiểm thử Đồng thời Tồn kho (Concurrent Stock Safety)',
    objective: 'Xác minh an toàn giao dịch khi 2 người dùng thao tác đồng thời trên cùng lượng tồn kho.',
    startingState: 'Kho chỉ còn 5 chai nước.',
    steps: [
      '1. Người dùng A gửi yêu cầu xuất 4 chai.',
      '2. Đồng thời Người dùng B gửi yêu cầu xuất 4 chai.',
    ],
    expectedResult: 'Động cơ Firestore runTransaction đảm bảo đúng 1 giao dịch thành công, giao dịch còn lại báo lỗi không đủ hàng. Tồn kho còn lại = 1 chai, không bị âm.',
  },
];

export interface UATFinding {
  id: string;
  scenarioId: string;
  title: string;
  category: 'Bug' | 'UX / Khó hiểu' | 'Missing business requirement';
  severity: 'Critical' | 'High' | 'Medium' | 'Low';
  testerRole: string;
  location: string;
  stepsToReproduce: string;
  expectedBehavior: string;
  actualBehavior: string;
  notes: string;
  createdAt: string;
}

export const UATGuideModal: React.FC<{ isOpen: boolean; onClose: () => void }> = ({
  isOpen,
  onClose,
}) => {
  const { resetToDemoData, currentUser, activeLocation, locations } = useApp();
  const [activeTab, setActiveTab] = useState<'checklist' | 'findings' | 'env'>('checklist');
  
  // Test Results State
  const [testResults, setTestResults] = useState<Record<string, { status: 'pass' | 'fail' | 'pending'; notes: string }>>(() => {
    const saved = localStorage.getItem('nexus_uat_results');
    return saved ? JSON.parse(saved) : {};
  });

  // Findings List State
  const [findings, setFindings] = useState<UATFinding[]>(() => {
    const saved = localStorage.getItem('nexus_uat_findings');
    return saved ? JSON.parse(saved) : [];
  });

  // New Finding Form
  const [selectedScenarioId, setSelectedScenarioId] = useState<string>('UAT-01');
  const [findingTitle, setFindingTitle] = useState('');
  const [category, setCategory] = useState<UATFinding['category']>('Bug');
  const [severity, setSeverity] = useState<UATFinding['severity']>('Medium');
  const [steps, setSteps] = useState('');
  const [expected, setExpected] = useState('');
  const [actual, setActual] = useState('');
  const [notes, setNotes] = useState('');

  const saveResults = (newResults: typeof testResults) => {
    setTestResults(newResults);
    localStorage.setItem('nexus_uat_results', JSON.stringify(newResults));
  };

  const handleSetStatus = (scenarioId: string, status: 'pass' | 'fail' | 'pending') => {
    const updated = {
      ...testResults,
      [scenarioId]: {
        status,
        notes: testResults[scenarioId]?.notes || '',
      },
    };
    saveResults(updated);
  };

  const handleUpdateNotes = (scenarioId: string, text: string) => {
    const updated = {
      ...testResults,
      [scenarioId]: {
        status: testResults[scenarioId]?.status || 'pending',
        notes: text,
      },
    };
    saveResults(updated);
  };

  const handleAddFinding = (e: React.FormEvent) => {
    e.preventDefault();
    if (!findingTitle) return;

    const newFinding: UATFinding = {
      id: `FIND-${Date.now()}`,
      scenarioId: selectedScenarioId,
      title: findingTitle,
      category,
      severity,
      testerRole: currentUser.roles.join(', '),
      location: activeLocation ? activeLocation.name : 'Toàn hệ thống',
      stepsToReproduce: steps,
      expectedBehavior: expected,
      actualBehavior: actual,
      notes,
      createdAt: new Date().toLocaleTimeString('vi-VN') + ' ' + new Date().toLocaleDateString('vi-VN'),
    };

    const updated = [newFinding, ...findings];
    setFindings(updated);
    localStorage.setItem('nexus_uat_findings', JSON.stringify(updated));

    // Reset form
    setFindingTitle('');
    setSteps('');
    setExpected('');
    setActual('');
    setNotes('');
    alert('Đã ghi nhận vướng mắc / góp ý UAT thành công!');
  };

  if (!isOpen) return null;

  const passedCount = Object.values(testResults).filter((r: { status: 'pass' | 'fail' | 'pending' }) => r.status === 'pass').length;
  const failedCount = Object.values(testResults).filter((r: { status: 'pass' | 'fail' | 'pending' }) => r.status === 'fail').length;

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-6 overflow-y-auto">
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-5xl max-h-[90vh] flex flex-col overflow-hidden animate-in fade-in zoom-in-95 duration-150">
        {/* Modal Header */}
        <div className="px-6 py-4 bg-slate-900 text-white flex items-center justify-between border-b border-slate-800">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-blue-600 flex items-center justify-center text-white font-bold">
              <Sparkles className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-bold text-lg leading-tight flex items-center gap-2">
                Bộ Hướng dẫn & Kiểm thử UAT Round 1
                <span className="bg-blue-500/20 text-blue-300 text-xs px-2 py-0.5 rounded-full border border-blue-400/30 font-medium">
                  Core v1 Ready
                </span>
              </h2>
              <p className="text-xs text-slate-400">
                The 18th Place • Hệ thống Quản lý Vận hành Cơ sở Vật chất Đa cơ sở
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <button
              onClick={() => {
                if (window.confirm('Bạn có chắc chắn muốn khôi phục toàn bộ dữ liệu mẫu UAT ban đầu không?')) {
                  resetToDemoData();
                  alert('Đã khôi phục thành công dữ liệu mẫu UAT!');
                }
              }}
              className="hidden sm:flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium transition-colors border border-slate-700"
            >
              <RotateCcw className="w-3.5 h-3.5 text-amber-400" />
              Reset Dữ liệu UAT
            </button>
            <button
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="px-6 bg-slate-100 border-b border-slate-200 flex items-center justify-between gap-4">
          <div className="flex space-x-1 py-2">
            <button
              onClick={() => setActiveTab('checklist')}
              className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-all ${
                activeTab === 'checklist'
                  ? 'bg-white text-blue-700 shadow-xs border border-slate-200'
                  : 'text-slate-600 hover:bg-slate-200/60'
              }`}
            >
              <CheckCircle2 className="w-4 h-4 text-blue-600" />
              <span>Bảng kiểm Kịch bản UAT ({UAT_SCENARIOS.length})</span>
              <span className="ml-1 bg-emerald-100 text-emerald-800 text-[10px] px-1.5 py-0.5 rounded-full font-bold">
                Pass: {passedCount}
              </span>
              {failedCount > 0 && (
                <span className="bg-rose-100 text-rose-800 text-[10px] px-1.5 py-0.5 rounded-full font-bold">
                  Fail: {failedCount}
                </span>
              )}
            </button>

            <button
              onClick={() => setActiveTab('findings')}
              className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-all ${
                activeTab === 'findings'
                  ? 'bg-white text-blue-700 shadow-xs border border-slate-200'
                  : 'text-slate-600 hover:bg-slate-200/60'
              }`}
            >
              <AlertTriangle className="w-4 h-4 text-amber-600" />
              <span>Ghi nhận Vướng mắc / Lỗi UAT</span>
              {findings.length > 0 && (
                <span className="bg-amber-100 text-amber-800 text-[10px] px-2 py-0.5 rounded-full font-bold">
                  {findings.length}
                </span>
              )}
            </button>

            <button
              onClick={() => setActiveTab('env')}
              className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-all ${
                activeTab === 'env'
                  ? 'bg-white text-blue-700 shadow-xs border border-slate-200'
                  : 'text-slate-600 hover:bg-slate-200/60'
              }`}
            >
              <Shield className="w-4 h-4 text-purple-600" />
              <span>Môi trường & Vai trò Tester</span>
            </button>
          </div>

          <div className="hidden md:flex items-center gap-2 text-xs text-slate-500 font-medium">
            <User className="w-3.5 h-3.5 text-blue-600" />
            <span>Đang đóng vai: <strong className="text-slate-900">{currentUser.name}</strong></span>
          </div>
        </div>

        {/* Modal Content Body */}
        <div className="flex-1 overflow-y-auto p-6 bg-slate-50 space-y-6">
          {/* TAB 1: CHECKLIST */}
          {activeTab === 'checklist' && (
            <div className="space-y-4">
              <div className="bg-blue-50/80 border border-blue-200 rounded-xl p-4 text-xs text-blue-900 flex items-start gap-3">
                <HelpCircle className="w-5 h-5 text-blue-600 shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <p className="font-semibold text-blue-950">
                    Hướng dẫn dành cho Nhân viên Kiểm thử (Tester / End User):
                  </p>
                  <p>
                    Vui lòng lần lượt thực hiện theo 17 kịch bản dưới đây. Đối với mỗi kịch bản, nhấn nút 
                    <strong className="text-emerald-700 mx-1">PASS (Đạt)</strong> hoặc 
                    <strong className="text-rose-700 mx-1">FAIL (Chưa đạt)</strong> và điền ghi chú nếu có. 
                    Nếu gặp lỗi hoặc giao diện khó hiểu, chuyển sang tab <strong>"Ghi nhận Vướng mắc / Lỗi UAT"</strong> để tạo phiếu ghi nhận.
                  </p>
                </div>
              </div>

              <div className="space-y-3">
                {UAT_SCENARIOS.map((sc) => {
                  const result = testResults[sc.id] || { status: 'pending', notes: '' };
                  return (
                    <div
                      key={sc.id}
                      className={`bg-white rounded-xl border p-4 shadow-2xs transition-all ${
                        result.status === 'pass'
                          ? 'border-emerald-200 bg-emerald-50/20'
                          : result.status === 'fail'
                          ? 'border-rose-200 bg-rose-50/20'
                          : 'border-slate-200'
                      }`}
                    >
                      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pb-3 border-b border-slate-100">
                        <div className="flex items-center gap-2.5">
                          <span className="font-mono font-bold text-xs bg-slate-900 text-white px-2 py-1 rounded-lg">
                            {sc.id}
                          </span>
                          <h3 className="font-bold text-sm text-slate-900">{sc.title}</h3>
                        </div>

                        {/* Status Toggle Buttons */}
                        <div className="flex items-center gap-2">
                          <button
                            onClick={() => handleSetStatus(sc.id, 'pass')}
                            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                              result.status === 'pass'
                                ? 'bg-emerald-600 text-white shadow-xs'
                                : 'bg-slate-100 text-slate-600 hover:bg-emerald-50 hover:text-emerald-700'
                            }`}
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            PASS (Đạt)
                          </button>

                          <button
                            onClick={() => handleSetStatus(sc.id, 'fail')}
                            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                              result.status === 'fail'
                                ? 'bg-rose-600 text-white shadow-xs'
                                : 'bg-slate-100 text-slate-600 hover:bg-rose-50 hover:text-rose-700'
                            }`}
                          >
                            <XCircle className="w-3.5 h-3.5" />
                            FAIL (Lỗi)
                          </button>

                          <button
                            onClick={() => handleSetStatus(sc.id, 'pending')}
                            className={`p-1.5 rounded-lg text-xs text-slate-400 hover:text-slate-600 ${
                              result.status === 'pending' ? 'bg-slate-200 text-slate-700' : ''
                            }`}
                            title="Reset trạng thái"
                          >
                            <Clock className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      {/* Scenario Details */}
                      <div className="pt-3 grid grid-cols-1 lg:grid-cols-2 gap-4 text-xs">
                        <div className="space-y-2">
                          <div>
                            <span className="font-semibold text-slate-500 uppercase tracking-wider text-[10px] block">
                              Mục tiêu (Objective):
                            </span>
                            <p className="text-slate-800 font-medium">{sc.objective}</p>
                          </div>
                          <div>
                            <span className="font-semibold text-slate-500 uppercase tracking-wider text-[10px] block">
                              Trạng thái ban đầu:
                            </span>
                            <p className="text-slate-600">{sc.startingState}</p>
                          </div>
                        </div>

                        <div className="space-y-2">
                          <div>
                            <span className="font-semibold text-slate-500 uppercase tracking-wider text-[10px] block">
                              Các bước thực hiện:
                            </span>
                            <ul className="space-y-0.5 text-slate-700">
                              {sc.steps.map((st, i) => (
                                <li key={i}>{st}</li>
                              ))}
                            </ul>
                          </div>
                          <div>
                            <span className="font-semibold text-slate-500 uppercase tracking-wider text-[10px] block">
                              Kết quả kỳ vọng (Expected):
                            </span>
                            <p className="text-emerald-800 font-medium">{sc.expectedResult}</p>
                          </div>
                        </div>
                      </div>

                      {/* Tester Notes */}
                      <div className="mt-3 pt-2 border-t border-slate-100">
                        <input
                          type="text"
                          placeholder="Ghi chú của Tester cho kịch bản này (ví dụ: Thao tác nhanh, thông báo rõ ràng...)"
                          value={result.notes}
                          onChange={(e) => handleUpdateNotes(sc.id, e.target.value)}
                          className="w-full text-xs px-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50/50 focus:bg-white focus:outline-hidden focus:ring-1 focus:ring-blue-500"
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* TAB 2: FINDINGS LOGGING */}
          {activeTab === 'findings' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              {/* Form Column */}
              <div className="lg:col-span-5 bg-white p-5 rounded-2xl border border-slate-200 shadow-2xs space-y-4">
                <h3 className="font-bold text-sm text-slate-900 flex items-center gap-2 border-b border-slate-100 pb-3">
                  <AlertTriangle className="w-4 h-4 text-amber-600" />
                  Ghi nhận Vướng mắc / Lỗi UAT mới
                </h3>

                <form onSubmit={handleAddFinding} className="space-y-3 text-xs">
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      Kịch bản UAT liên quan:
                    </label>
                    <select
                      value={selectedScenarioId}
                      onChange={(e) => setSelectedScenarioId(e.target.value)}
                      className="w-full rounded-lg border border-slate-200 px-3 py-2 bg-white"
                    >
                      {UAT_SCENARIOS.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.id} — {s.title}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      Tiêu đề vấn đề (Title):
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="Mô tả ngắn gọn vướng mắc..."
                      value={findingTitle}
                      onChange={(e) => setFindingTitle(e.target.value)}
                      className="w-full rounded-lg border border-slate-200 px-3 py-2"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">
                        Phân loại (Category):
                      </label>
                      <select
                        value={category}
                        onChange={(e) => setCategory(e.target.value as any)}
                        className="w-full rounded-lg border border-slate-200 px-3 py-2 bg-white"
                      >
                        <option value="Bug">Bug (Lỗi hệ thống)</option>
                        <option value="UX / Khó hiểu">UX / Khó hiểu</option>
                        <option value="Missing business requirement">Thiếu nghiệp vụ (Missing req)</option>
                      </select>
                    </div>

                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">
                        Mức độ nghiêm trọng (Severity):
                      </label>
                      <select
                        value={severity}
                        onChange={(e) => setSeverity(e.target.value as any)}
                        className="w-full rounded-lg border border-slate-200 px-3 py-2 bg-white"
                      >
                        <option value="Critical">Critical (Rất nghiêm trọng)</option>
                        <option value="High">High (Cao)</option>
                        <option value="Medium">Medium (Trung bình)</option>
                        <option value="Low">Low (Thấp)</option>
                      </select>
                    </div>
                  </div>

                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      Các bước tái hiện (Steps to Reproduce):
                    </label>
                    <textarea
                      rows={2}
                      placeholder="1. Vào màn hình... 2. Nhấn nút..."
                      value={steps}
                      onChange={(e) => setSteps(e.target.value)}
                      className="w-full rounded-lg border border-slate-200 px-3 py-2"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">
                        Kết quả kỳ vọng:
                      </label>
                      <textarea
                        rows={2}
                        placeholder="Nên hiển thị..."
                        value={expected}
                        onChange={(e) => setExpected(e.target.value)}
                        className="w-full rounded-lg border border-slate-200 px-3 py-2"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">
                        Kết quả thực tế:
                      </label>
                      <textarea
                        rows={2}
                        placeholder="Thực tế xảy ra..."
                        value={actual}
                        onChange={(e) => setActual(e.target.value)}
                        className="w-full rounded-lg border border-slate-200 px-3 py-2"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Ghi chú thêm:</label>
                    <input
                      type="text"
                      placeholder="Đề xuất cải tiến hoặc chú thích..."
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      className="w-full rounded-lg border border-slate-200 px-3 py-2"
                    />
                  </div>

                  <button
                    type="submit"
                    className="w-full bg-blue-600 hover:bg-blue-700 text-white font-bold py-2.5 rounded-xl transition-colors flex items-center justify-center gap-2 shadow-xs"
                  >
                    <Send className="w-4 h-4" />
                    Lưu Ghi nhận Vướng mắc UAT
                  </button>
                </form>
              </div>

              {/* Findings List Column */}
              <div className="lg:col-span-7 space-y-3">
                <div className="flex items-center justify-between pb-2 border-b border-slate-200">
                  <h3 className="font-bold text-sm text-slate-900">
                    Danh sách Phiếu Ghi nhận UAT ({findings.length})
                  </h3>
                  {findings.length > 0 && (
                    <button
                      onClick={() => {
                        if (window.confirm('Xóa danh sách phiếu đã ghi nhận?')) {
                          setFindings([]);
                          localStorage.removeItem('nexus_uat_findings');
                        }
                      }}
                      className="text-xs text-rose-600 hover:underline"
                    >
                      Xóa tất cả
                    </button>
                  )}
                </div>

                {findings.length === 0 ? (
                  <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center text-slate-500 text-xs">
                    <FileText className="w-8 h-8 text-slate-300 mx-auto mb-2" />
                    Chưa có phiếu vướng mắc / lỗi nào được ghi nhận. Vui lòng thử nghiệm ứng dụng và ghi nhận nếu phát hiện điểm chưa tối ưu.
                  </div>
                ) : (
                  <div className="space-y-3 max-h-[500px] overflow-y-auto pr-1">
                    {findings.map((item) => (
                      <div
                        key={item.id}
                        className="bg-white rounded-xl border border-slate-200 p-4 shadow-2xs text-xs space-y-2"
                      >
                        <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-2">
                          <div className="flex items-center gap-2">
                            <span className="font-mono font-bold bg-slate-100 text-slate-700 px-2 py-0.5 rounded text-[10px]">
                              {item.scenarioId}
                            </span>
                            <span className="font-bold text-slate-900">{item.title}</span>
                          </div>

                          <div className="flex items-center gap-1.5">
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                item.category === 'Bug'
                                  ? 'bg-rose-100 text-rose-800'
                                  : item.category === 'UX / Khó hiểu'
                                  ? 'bg-amber-100 text-amber-800'
                                  : 'bg-blue-100 text-blue-800'
                              }`}
                            >
                              {item.category}
                            </span>
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                item.severity === 'Critical'
                                  ? 'bg-purple-100 text-purple-800'
                                  : item.severity === 'High'
                                  ? 'bg-rose-100 text-rose-700'
                                  : item.severity === 'Medium'
                                  ? 'bg-amber-100 text-amber-700'
                                  : 'bg-slate-100 text-slate-600'
                              }`}
                            >
                              {item.severity}
                            </span>
                          </div>
                        </div>

                        <div className="grid grid-cols-2 gap-2 text-[11px] text-slate-600">
                          <p>
                            <strong>Vai trò Tester:</strong> {item.testerRole}
                          </p>
                          <p>
                            <strong>Cơ sở:</strong> {item.location}
                          </p>
                        </div>

                        {item.stepsToReproduce && (
                          <p className="text-slate-700 bg-slate-50 p-2 rounded border border-slate-100">
                            <strong>Thao tác:</strong> {item.stepsToReproduce}
                          </p>
                        )}

                        <div className="grid grid-cols-2 gap-2 text-[11px]">
                          <p className="text-emerald-800">
                            <strong>Kỳ vọng:</strong> {item.expectedBehavior || 'N/A'}
                          </p>
                          <p className="text-rose-800">
                            <strong>Thực tế:</strong> {item.actualBehavior || 'N/A'}
                          </p>
                        </div>

                        <div className="text-[10px] text-slate-400 text-right pt-1">
                          Thời gian: {item.createdAt}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 3: ENVIRONMENT & ROLES */}
          {activeTab === 'env' && (
            <div className="space-y-6 text-xs">
              <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-2xs space-y-3">
                <h3 className="font-bold text-sm text-slate-900 flex items-center gap-2">
                  <Shield className="w-4 h-4 text-purple-600" />
                  Môi trường Thử nghiệm (UAT Environment Status)
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
                  <div className="bg-slate-50 p-3 rounded-xl border border-slate-200">
                    <span className="text-slate-500 block text-[10px]">Trạng thái Bộ Dữ liệu:</span>
                    <span className="font-bold text-emerald-700 text-sm">Sẵn sàng (UAT Ready)</span>
                  </div>
                  <div className="bg-slate-50 p-3 rounded-xl border border-slate-200">
                    <span className="text-slate-500 block text-[10px]">Cơ sở thử nghiệm:</span>
                    <span className="font-bold text-slate-900 text-sm">3 Cơ sở ({locations.length} không gian)</span>
                  </div>
                  <div className="bg-slate-50 p-3 rounded-xl border border-slate-200">
                    <span className="text-slate-500 block text-[10px]">Phương thức Khôi phục:</span>
                    <span className="font-bold text-blue-700 text-sm">Reset 1-Click trên Header</span>
                  </div>
                </div>
              </div>

              <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-2xs space-y-4">
                <h3 className="font-bold text-sm text-slate-900">
                  Danh sách Vai trò Chân thực dành cho Tester (Test Personas)
                </h3>
                <p className="text-slate-600">
                  Bạn có thể chuyển đổi giữa 7 vai trò bất kỳ lúc nào bằng nút Dropdown Người dùng ở góc trên bên phải thanh Header:
                </p>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div className="border border-slate-200 p-3 rounded-xl bg-slate-50">
                    <span className="font-bold text-blue-700 block">1. Owner (Chủ sở hữu - Vũ Quốc Bảo)</span>
                    <p className="text-slate-600 text-[11px] mt-1">
                      Toàn quyền truy cập tất cả cơ sở, quản lý tổ chức, cấu hình cơ sở và xem tài chính.
                    </p>
                  </div>

                  <div className="border border-slate-200 p-3 rounded-xl bg-slate-50">
                    <span className="font-bold text-indigo-700 block">2. Admin (Quản trị viên - Đặng Châu Anh)</span>
                    <p className="text-slate-600 text-[11px] mt-1">
                      Quản trị toàn bộ các cơ sở, phân quyền nhân sự, cấu hình phòng và tài sản.
                    </p>
                  </div>

                  <div className="border border-slate-200 p-3 rounded-xl bg-slate-50">
                    <span className="font-bold text-emerald-700 block">3. Location Manager (Giám đốc Cơ sở - Trần Văn Quản Lý)</span>
                    <p className="text-slate-600 text-[11px] mt-1">
                      Điều hành toàn bộ hoạt động đặt phòng, nhân sự và sự cố tại cơ sở Sài Gòn Riverside.
                    </p>
                  </div>

                  <div className="border border-slate-200 p-3 rounded-xl bg-slate-50">
                    <span className="font-bold text-sky-700 block">4. Reception (Lễ tân - Nguyễn Thị Lễ Tân)</span>
                    <p className="text-slate-600 text-[11px] mt-1">
                      Chuyên trách làm thủ tục Nhận phòng/Trả phòng, tạo và quản lý đơn đặt phòng.
                    </p>
                  </div>

                  <div className="border border-slate-200 p-3 rounded-xl bg-slate-50">
                    <span className="font-bold text-amber-700 block">5. Housekeeping (Buồng phòng - Phạm Thị Buồng Phòng)</span>
                    <p className="text-slate-600 text-[11px] mt-1">
                      Thực hiện nhiệm vụ làm sạch, kiểm tra trạng thái Clean/Dirty của không gian.
                    </p>
                  </div>

                  <div className="border border-slate-200 p-3 rounded-xl bg-slate-50">
                    <span className="font-bold text-purple-700 block">6. Maintenance (Kỹ thuật - Hoàng Văn Kỹ Thuật)</span>
                    <p className="text-slate-600 text-[11px] mt-1">
                      Tiếp nhận báo cáo sự cố, thực hiện nhiệm vụ bảo trì và cập nhật tình trạng tài sản.
                    </p>
                  </div>

                  <div className="border border-slate-200 p-3 rounded-xl bg-slate-50 md:col-span-2">
                    <span className="font-bold text-slate-700 block">7. Viewer (Quan sát viên - Đỗ Phương Thảo)</span>
                    <p className="text-slate-600 text-[11px] mt-1">
                      Chỉ có quyền xem thông tin, không thể sửa đổi dữ liệu hoặc tạo mới đơn đặt phòng.
                    </p>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Modal Footer */}
        <div className="px-6 py-3 bg-slate-100 border-t border-slate-200 flex items-center justify-between text-xs text-slate-500">
          <span>Nexus Ops UAT Framework v1.0</span>
          <button
            onClick={onClose}
            className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white font-bold rounded-xl transition-colors"
          >
            Đóng Hướng dẫn & Tiếp tục Thử nghiệm
          </button>
        </div>
      </div>
    </div>
  );
};
