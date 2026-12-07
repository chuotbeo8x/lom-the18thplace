# Sổ tay Vận hành: Quản lý Cơ sở & Quản trị Hệ thống

> **Áp dụng cho:** Chủ sở hữu (`owner`), Quản trị viên (`admin`), Quản lý cơ sở (`location_manager`)  
> **Tài liệu gốc:** [Quy trình Phối hợp Liên Bộ phận (SOP-OPS-001)](../INTER_DEPARTMENT_WORKFLOW_SOP.md)  
> **Giao diện sử dụng:** Chế độ đầy đủ (`none`) — trên Máy tính (Desktop) dùng **Thanh điều hướng bên trái** (chọn **`Phạm vi làm việc`** ở đầu thanh bên; menu chia 3 nhóm `Vận hành lưu trú`, `Cơ sở & Kho tài sản`, `Quản trị & Tài chính` và có nút `Thu gọn menu` / `Mở rộng menu`).

---

## 1. Phân biệt nhanh quyền hạn giữa 3 vai trò lãnh đạo

| Chức năng | Chủ sở hữu (`owner`) | Quản trị viên (`admin`) | Quản lý cơ sở (`location_manager`) |
|---|---|---|---|
| Phạm vi dữ liệu | Toàn tổ chức (mọi cơ sở) | Toàn tổ chức (mọi cơ sở) | Chỉ các cơ sở được phân công |
| Tạo cơ sở mới (`Thêm cơ sở mới`) | Có | Có | **Không** (chỉ sửa cơ sở mình quản lý) |
| Cấp, sửa quyền, reset mật khẩu & khóa tài khoản (`staff-accounts`) | Có (mọi vai trò kể cả `owner`/`admin`) | Có (trừ vai trò `owner`/`admin`) | **Không** (chỉ xem danh bạ & đề xuất lên Admin/Owner) |
| Tạo `Nhóm phân loại` & `Danh mục vật tư` toàn hệ thống | Có | Có | **Không** (chỉ tạo `Vị trí kho lưu trữ`, cài định mức & nhập/xuất/chuyển kho tại cơ sở) |
| Điều phối ca, gán `Task`, phân công/đóng `Sự cố`, cấu hình giá/lễ/voucher | Có | Có | Có (tại cơ sở phụ trách) |
| Sửa chi phí bảo trì khi phiếu đã `Đã đóng` | Có | Có | **Không** (đã chuyển sang Kế toán/Admin/Owner) |
| Mở lại tình trạng tài sản đã `Đã thanh lý` | Có | Có | **Không** |

---

## 2. Checklist Vận hành theo Nhịp Ca

### A. Đầu ca sáng (07:30 – 09:00)
- [ ] Mở **`Tổng quan hôm nay`** (hoặc bấm `Mở workspace` của từng cơ sở) kiểm tra 4 thẻ chỉ số: `Lượt đến hôm nay`, `Lượt đi hôm nay`, `Không gian chưa dọn`, `Sự cố bảo trì`.
- [ ] Xử lý khối **`Cảnh báo vận hành cần xử lý ngay`**: nhiệm vụ trễ hạn, sự cố `Nghiêm trọng`, phòng chưa vệ sinh.
- [ ] Mở **`Nhiệm vụ & Công việc`** → lọc `Chưa phân công`: gán ngay người làm cho toàn bộ phiếu tự sinh **`Pre-arrival inspection & turnover`** của khách đến trong ngày (hạn chót mặc định trước giờ nhận phòng 2 giờ).
- [ ] Mở **`Vật tư tiêu hao`** → tab **`Cảnh báo định mức`**: kiểm tra các mặt hàng `Sắp hết` / `Hết hàng` để lên kế hoạch nhập bổ sung.

### B. Trong ca & Cao điểm Check-out (`12:00`) / Check-in (`14:00`)
- [ ] Theo dõi nhóm Telegram cơ sở các thông báo: đơn web mới (`public_booking_created`), khách trả phòng (`booking_checkout_turnover`), sự cố mới (`maintenance_reported`).
- [ ] Ngay khi Lễ tân bấm `Trả phòng`, kiểm tra phiếu **`Post-checkout housekeeping & space reset`** và gán nhân sự Buồng phòng (nếu chưa gán).
- [ ] Với sự cố bảo trì mới (`Đã báo cáo`): phân loại & bấm **`Phân công`** kỹ thuật viên trong vòng **≤ 15 phút** (nếu là mức `Nghiêm trọng`).
- [ ] Nếu phòng có sự cố `Nghiêm trọng` đang có khách lưu trú: phối hợp Lễ tân kiểm tra hiện trường, quyết định giữ phòng sửa gấp hay đổi phòng khác cho khách.
- [ ] Phê duyệt kịp thời nếu Lễ tân xin giảm giá cho khách đang lưu trú (do hệ thống khóa quyền Lễ tân giảm giá sau khi `Đã nhận phòng`).

### C. Cuối ca & Định kỳ Tuần / Tháng
- [ ] Nghiệm thu thực tế các sự cố đã `Đã giải quyết` và bấm **`Đóng phiếu`** (lưu ý: nếu nhập chi phí bảo trì cần đối soát hóa đơn sau khi đã đóng, báo Kế toán/Admin).
- [ ] Kiểm tra các đơn đặt chỗ `Chờ xác nhận` quá hạn liên hệ, đơn `Đã trả phòng` còn dư nợ hoặc đơn `Đã hủy` cần `Hoàn tiền`.
- [ ] Định kỳ kiểm kê kho: xử lý các dòng `Điều chỉnh tăng/giảm`, `Hư hỏng`, `Thất thoát` có ghi rõ **`Lý do / Diễn giải`**.

---

## 3. Hướng dẫn Thao tác các Nghiệp vụ Trọng yếu

### 3.1. Gán người làm cho Nhiệm vụ tự sinh từ Đặt phòng
*Hệ thống tự tạo `Pre-arrival inspection & turnover` và `Post-checkout housekeeping & space reset` ở trạng thái **Chưa phân công**. Nhân viên Buồng phòng không thể bấm hoàn thành nếu chưa được gán tên.*
1. Vào **`Nhiệm vụ & Công việc`** (chế độ `Bảng Kanban` hoặc `Danh sách`).
2. Tìm thẻ nhiệm vụ cần làm → tại ô chọn **`Phân công`**, chọn đúng nhân sự Buồng phòng đang hoạt động tại cơ sở đó.
3. Hệ thống tự động gửi thông báo `task_assigned` tới điện thoại nhân sự và nhóm Telegram cơ sở.

### 3.2. Mở bán phòng mới & Thiết lập Bảng giá / Lễ / Voucher
1. **Cấp cơ sở (`Cơ sở vật chất`):** kiểm tra `Múi giờ` (`Asia/Ho_Chi_Minh`), `Giờ nhận phòng chuẩn` (`14:00`), `Giờ trả phòng chuẩn` (`12:00`), chọn **`Ngày áp dụng giá cuối tuần`** (mặc định T6 & T7) và bật **`Mở đặt phòng trực tuyến (Public API)`**.
2. **Cấp phòng (`Không gian & Phòng` → tab `Danh sách phòng & không gian`):** nhập `Giá ngày thường / đêm`, `Giá cuối tuần / đêm`, `Phí vệ sinh / đơn`, `Số khách tiêu chuẩn`, `Phụ thu mỗi khách thêm / đêm`, chọn `Đơn vị tiền tệ` (`VND`), sau đó bật **`Hiển thị trên website đặt phòng trực tuyến`**.
3. **Đợt lễ & Khuyến mãi (tab `Giá ngày lễ & Khuyến mãi`):** bấm `Thêm quy tắc giá`, chọn `Loại quy tắc` (`Ngày lễ / Cao điểm`, `Khuyến mãi`, `Tùy chỉnh`), khoảng ngày, thứ áp dụng, kiểu tính giá, `Độ ưu tiên` và tích chọn cho phép cộng dồn khuyến mãi nếu cần.
4. **Mã giảm giá (tab `Mã giảm giá (Voucher)`):** bấm `Thêm voucher`, đặt mã code (tối đa 40 ký tự, không khoảng trắng), chọn `%` hoặc `Số tiền cố định`, thiết lập `Đơn tối thiểu`, `Số đêm tối thiểu`, `Số lượt dùng tối đa` và quy tắc áp dụng ngày lễ.
5. Bàn giao **Mã cơ sở** (tương ứng `LOM_LOCATION_CODE` của website CMS cơ sở đó), mã phòng và thể lệ voucher cho đội **Quản trị CMS** biên tập trên `/admin` của đúng cơ sở; nếu là cơ sở mới khai trương, nhắc Admin/Kỹ thuật bổ sung domain CMS mới vào `PUBLIC_BOOKING_ALLOWED_ORIGINS` trên Supabase LOM.

### 3.3. Tạm đóng bán trực tuyến khẩn cấp (Kill-switch)
Khi cơ sở mất điện/nước diện rộng, trùng sự cố hoặc cần kiểm tra lại giá:
- Để đóng **1 phòng**: vào `Không gian & Phòng` → sửa phòng đó → tắt **`Hiển thị trên website đặt phòng trực tuyến`**.
- Để đóng **cả cơ sở**: vào `Cơ sở vật chất` → sửa cơ sở → tắt **`Mở đặt phòng trực tuyến (Public API)`**.
- **Hiệu lực:** Website CMS lập tức ẩn phòng/trả `404` ngay, toàn bộ bài viết và ảnh trên CMS vẫn được giữ nguyên.

### 3.4. Phân công, Nghiệm thu & Đóng phiếu Bảo trì
1. Tại **`Bảo trì & Sự cố`**:
   - Nếu sự cố báo nhầm / báo trùng khi đang ở `Đã báo cáo` hoặc `Đã phân loại`: bấm **`Đóng phiếu`**, nhập `Lý do đóng phiếu` → hệ thống tự hủy luôn nhiệm vụ sửa chữa liên kết.
   - Nếu cần sửa: bấm **`Phân công`** chọn kỹ thuật viên bảo trì (hoặc Quản lý cơ sở).
2. Sau khi kỹ thuật viên bấm **`Đánh dấu đã giải quyết`**, Quản lý kiểm tra thực tế tại phòng → bấm **`Đóng phiếu`** (và nhập chi phí nếu có). Nếu là sự cố `Nghiêm trọng` cuối cùng của phòng, phòng tự khôi phục `Đang hoạt động`.

### 3.5. Nhập kho, Chuyển kho & Kiểm soát Vật tư
- **Chủ sở hữu / Admin:** Vào `Vật tư tiêu hao` → `Nhóm phân loại` & `Danh mục vật tư` để tạo danh mục chuẩn *(lưu ý: `Đơn vị tính` bị khóa sau khi phát sinh giao dịch đầu tiên)*.
- **Quản lý cơ sở:**
  1. Vào tab `Vị trí kho lưu trữ` → `Thêm kho/vị trí mới` (ví dụ: *Kho tổng*, *Tủ buồng phòng Tầng 2*). *(Không thể ngưng dùng kho nếu tồn > 0).*
  2. Vào tab `Cài đặt cơ sở` / `Cấu hình Định mức` để đặt ngưỡng cảnh báo riêng cho chi nhánh.
  3. Bấm **`Biến động kho (Nhập/Xuất/Chuyển)`**: chọn `Nhập kho`, `Xuất kho`, `Chuyển kho nội bộ`, hoặc `Điều chỉnh tăng/giảm`, `Hư hỏng`, `Thất thoát` (4 loại sau bắt buộc nhập rõ **`Lý do / Diễn giải`**).

### 3.6. Cấp, Đặt lại mật khẩu & Khóa tài khoản Nhân sự *(Chỉ Chủ sở hữu / Admin)*
1. Vào **`Nhân sự & Phân công`** → bấm **`Thêm nhân sự mới`** (hoặc mở hồ sơ có sẵn).
2. Tích chọn **`Cho phép đăng nhập (cấp mới / khôi phục quyền)`**: nhập `Email đăng nhập` riêng của nhân viên, vai trò vận hành, cơ sở phụ trách và tạo **`Mật khẩu tạm`** dài **12–72 ký tự** (khuyến nghị mật khẩu mạnh ≥ 12 ký tự ASCII).
3. Gửi email + mật khẩu tạm **qua tin nhắn riêng 1-1** cho nhân sự (tuyệt đối không gửi lên nhóm chat). Yêu cầu nhân sự đăng nhập để tự đổi mật khẩu riêng tại màn hình bắt buộc.
4. **Khi nhân sự nghỉ việc hoặc nghi ngờ lộ tài khoản:** Mở hồ sơ → đổi trạng thái sang **`Ngưng hoạt động`** (hoặc bấm **`Đặt lại mật khẩu tài khoản đã liên kết`**). Hệ thống khóa tài khoản và đá văng mọi phiên đăng nhập cũ ngay lập tức.

### 3.7. Cài đặt Thông báo Web Push & Nhóm Telegram từng Cơ sở
1. Bấm biểu tượng **`Chuông (Cài đặt thông báo)`** trên thanh tiêu đề.
2. Mục **`1. Thông báo Web Push trên thiết bị này`**: bấm `Bật thông báo trên máy này` → `Cho phép` → `Gửi thử thông báo`.
3. Mục **`2. Nhóm Telegram theo từng cơ sở`**:
   - Chọn đúng **`Cơ sở áp dụng`** (lặp lại riêng cho từng chi nhánh).
   - Bật `Bật gửi thông báo qua nhóm Telegram`, nhập `Telegram Chat ID` (số âm dạng `-100...`) và `Topic / Thread ID` (nếu nhóm dùng Topics).
   - Tích chọn các sự kiện cần báo, bấm **`Gửi tin thử Telegram`** (kiểm tra tên cơ sở trong tin thử) → bấm **`Lưu cấu hình`**.
   - **Lưu ý cô lập:** Giữ tắt mục `Mặc định dự phòng toàn tổ chức` nếu mỗi cơ sở có nhóm riêng.

---

## 4. Xử lý nhanh các Tình huống hay vướng

| Tình huống trên màn hình | Nguyên nhân hệ thống | Cách xử lý đúng |
|---|---|---|
| Không bật được nút `Hiển thị trên website đặt phòng trực tuyến` của phòng | Phòng đang `Đang bảo trì` / `Tạm ngưng` hoặc chưa nhập `Giá ngày thường / đêm` | Chuyển trạng thái phòng về `Đang hoạt động` và nhập đủ giá đêm |
| Nhân viên Buồng phòng báo *"Không có nút Hoàn thành / bị từ chối"* | Nhiệm vụ đang để `Chưa phân công` hoặc gán cho người khác | Mở `Nhiệm vụ & Công việc` và phân công đúng tên nhân sự đang làm ca |
| Không bấm tay đổi phòng về `Sạch` được | Phòng vẫn còn phiếu `Post-checkout housekeeping & space reset` (hoặc phiếu dọn khác) chưa hoàn thành | Tìm đúng phiếu turnover của đơn đã trả phòng, hoàn thành checklist & bấm `Hoàn thành` |
| Không khôi phục được phòng từ `Đang bảo trì` về `Đang hoạt động` | Phòng vẫn còn sự cố `Nghiêm trọng` đang mở (`reported`/`triaged`/`assigned`/`in_progress`) | Hoàn tất xử lý và `Đánh dấu đã giải quyết` / `Đóng phiếu` sự cố đó trước |
| Không sửa được chi phí sửa chữa trên phiếu bảo trì đã `Đã đóng` | Khóa kiểm soát tài chính sau khi đóng phiếu đối với Quản lý cơ sở | Báo `Kế toán`, `Admin` hoặc `Chủ sở hữu` cập nhật tại `Tài chính` → `Bảo trì & Tài sản` |
