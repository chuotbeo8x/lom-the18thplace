# Sổ tay Vận hành: Lễ tân & Bảo vệ

> **Áp dụng cho:** Lễ tân (`reception` — chế độ `Ca lễ tân`) và Bảo vệ (`security` — chế độ `Chế độ nhân viên`)  
> **Tài liệu gốc:** [Quy trình Phối hợp Liên Bộ phận (SOP-OPS-001)](../INTER_DEPARTMENT_WORKFLOW_SOP.md)

---

## 1. Giao diện & Phạm vi Dữ liệu của Từng Vai trò

| Vai trò | Thanh điều hướng nhanh trên điện thoại | Dữ liệu được xem & thao tác | Dữ liệu bị ẩn / khóa theo quy định |
|---|---|---|---|
| **Lễ tân (`reception`)** | `Hôm nay` · `Đặt chỗ` · `Lịch` · `Công việc` *(menu `Thêm`: Phòng, Sự cố, Kho, Danh bạ)* | Xem đủ thông tin khách, giá, thanh toán; tạo/sửa đơn; xác nhận, `Nhận phòng`, `Trả phòng`, `Hủy`, `Khách không đến`; thu `deposit`/`payment` khi đơn mở; báo sự cố; xuất tiêu hao kho (`consumption`); tự tạo việc `Dịch vụ khách hàng` | **Không** tạo được `Hoàn tiền`/`Điều chỉnh`; **không** thu tiền sau khi đã `Trả phòng`; **không** giảm tổng tiền/tăng giảm giá sau khi đã `Nhận phòng`; **không** phân công việc cho người khác |
| **Bảo vệ (`security`)** | `Hôm nay` · `Công việc` · `Phòng` · `Sự cố` *(menu `Thêm`: Lịch, Kho, Danh bạ)* | Xem danh sách `Đang lưu trú` / lượt đến hôm nay kèm **tên khách** & thời gian; hoàn thành công việc được giao; xem danh mục kho & danh bạ; **`Báo cáo sự cố`** khẩn cấp | **Ẩn hoàn toàn** SĐT, email, CCCD khách, ghi chú và toàn bộ số tiền/thanh toán |

---

## 2. Sổ tay Nghiệp vụ dành cho Lễ tân (`reception`)

### 2.1. Checklist Ca trực Lễ tân
- **Đầu ca:**
  - [ ] Mở **`Hôm nay`**: rà soát danh sách `Lượt Nhận phòng & Trả phòng hôm nay` và các đơn `Chờ xác nhận` (đặc biệt đơn mới từ website/CMS).
  - [ ] Kiểm tra trạng thái phòng các đơn sắp đến trên `Lịch` / `Phòng`: nếu còn phòng `Cần dọn` hoặc phiếu `Pre-arrival` chưa xong sát giờ nhận phòng, nhắc Quản lý cơ sở / Buồng phòng ngay.
- **Trong ca:**
  - [ ] Phản hồi đơn mới từ website/CMS trong **≤ 15 phút** (giờ hành chính).
  - [ ] Thu đủ tiền còn lại **trước khi bấm `Trả phòng`**.
  - [ ] Ghi nhận ngay đồ tiêu hao (nước, vật tư bàn giao thêm cho khách) qua `Kho` → `Ghi nhận sử dụng vật tư`.
- **Giao ca / Cuối ngày:**
  - [ ] Đối chiếu tiền mặt/chuyển khoản thực nhận trong ca với các dòng thu trên tab `Đặt chỗ` (hoặc nhờ Quản lý đối chiếu trên `Sổ thu chi`).
  - [ ] Bàn giao danh sách khách `Đang lưu trú` và khách dự kiến về muộn cho Bảo vệ / ca sau.

### 2.2. Quy trình 5 bước Xử lý Đơn đặt phòng

#### Bước 1: Tiếp nhận đơn (Website/CMS hoặc Tạo trực tiếp)
- **Đơn từ Website/CMS:** Khi nhận thông báo Web Push *"Đặt chỗ mới từ website"* (hoặc tin nhắn nhóm Telegram), mở `Đặt chỗ`, kiểm tra số khách, ngày nhận/trả, mã voucher, yêu cầu đặc biệt và gọi/nhắn xác nhận với khách.
- **Tạo đơn trực tiếp:** Bấm **`Tạo đặt chỗ mới`** (hoặc `Tạo đặt chỗ nhanh` ở `Hôm nay`) → chọn `Cơ sở`, `Không gian / phòng`, ngày giờ, nhập số khách → bấm **`Tính theo bảng giá`** (nhập mã voucher nếu khách có) → kiểm tra `Chi tiết tính giá tự động` rồi bấm **`Xác nhận tạo đặt chỗ`**.
  - *(Hệ thống tự kiểm tra trùng lịch; nếu trùng hoặc phòng đang khóa bảo trì sẽ báo lỗi xung đột ngay).*

#### Bước 2: Thu tiền cọc & Xác nhận đơn (`confirmed`)
1. Khi khách chuyển cọc, mở đơn → bấm **`Ghi nhận thu / hoàn tiền`** → chọn loại **`Thu tiền cọc`** (hoặc `Thanh toán`), chọn phương thức (`Tiền mặt`, `Chuyển khoản`, `Thẻ ngân hàng`, `Kênh OTA`), nhập số tiền và **`Mã giao dịch / Chứng từ`**.
2. Bấm **`Xác nhận đơn`** để chuyển đơn sang `Đã xác nhận`.
3. Nhắc Quản lý cơ sở phân công phiếu chuẩn bị đón khách (`Pre-arrival`) cho Buồng phòng nếu thấy phiếu chưa có người phụ trách.

#### Bước 3: Làm thủ tục Nhận phòng (`Nhận phòng` → `checked_in`)
1. Khi khách tới, kiểm tra giấy tờ tùy thân (bổ sung thông tin nếu thiếu) và thu phần tiền theo quy định cơ sở.
2. Bấm **`Nhận phòng`**. Nếu màn hình báo **`Không thể nhận phòng!`**, xử lý đúng theo từng nguyên nhân:

| Thông báo chặn trên LOM | Cách xử lý ngay của Lễ tân |
|---|---|
| Đơn chưa ở trạng thái `Đã xác nhận` | Bấm `Xác nhận đơn` trước khi nhận phòng |
| Phòng đang `Cần dọn` / `Đang kiểm tra` | Liên hệ Buồng phòng & Quản lý kiểm tra và hoàn tất dọn phòng |
| Nhiệm vụ chuẩn bị `Pre-arrival` chưa hoàn thành / chưa đủ checklist | Nhắn Buồng phòng được giao (hoặc Quản lý cơ sở gán người) hoàn thành phiếu `Pre-arrival` |
| Phòng đang `Đang có khách` (đơn trước chưa checkout) | Kiểm tra lại đơn trước tại phòng đó để làm `Trả phòng` (nếu khách cũ đã đi) |
| Phòng có khóa bảo trì / sự cố `Nghiêm trọng` | Báo ngay **Quản lý cơ sở** xem xét xử lý sự cố hoặc chuyển phòng khác cho khách |
| Cơ sở đang ngưng hoạt động / bảo trì | Báo Quản lý cơ sở hoặc Chủ sở hữu kiểm tra |

#### Bước 4: Xử lý Phát sinh trong Lưu trú (Đổi phòng, Dịch vụ, Hủy, No-show)
- **Yêu cầu dịch vụ của khách:**
  - Nếu Lễ tân tự phục vụ (giao khăn, giữ đồ, đặt xe): vào `Công việc` → `Tạo nhiệm vụ` → chọn loại **`Dịch vụ khách hàng`** (hệ thống mặc định gán cho chính bạn).
  - Nếu cần Buồng phòng / Kỹ thuật / CTV làm: nhắn **Quản lý cơ sở** tạo và gán nhiệm vụ cho đúng người; nếu là hư hỏng thiết bị thì bấm **`Báo cáo sự cố`** tại `Sự cố`.
- **Khách muốn giảm giá sau khi đã `Nhận phòng`:** Hệ thống khóa không cho Lễ tân giảm giá sau check-in → báo **Quản lý cơ sở** hoặc **Kế toán** phê duyệt và cập nhật.
- **Khách muốn đổi phòng sau khi đã `Nhận phòng`:** Không sửa phòng trực tiếp trên đơn đã check-in; báo Quản lý cơ sở hướng dẫn phương án tách/đổi đơn chuẩn.
- **Khách báo hủy hoặc quá giờ không đến:**
  - Bấm **`Hủy`** hoặc **`Khách không đến`** trên đơn (lịch phòng được mở lại ngay).
  - Nếu đơn **đã có tiền cọc/thanh toán**: gửi mã đơn `#XXXXXX` + thông tin hoàn trả cho **Quản lý cơ sở / Kế toán** tạo giao dịch `Hoàn tiền`.

#### Bước 5: Làm thủ tục Trả phòng (`Trả phòng` → `checked_out`)
1. **Kiểm tra công nợ trước tiên:** Mở chi tiết đơn, xem dòng `Còn lại`. Nếu còn nợ, thu đủ tiền bằng nút **`Ghi nhận thu / hoàn tiền`** → `Thanh toán` **trước khi** bấm `Trả phòng`. *(Sau khi đã bấm `Trả phòng`, Lễ tân không thể nhập thêm giao dịch thu tiền nào cho đơn đó nữa).*
2. Nếu bắt buộc phải checkout khi khách nợ (khách chuyển khoản sau/công nợ công ty): xác nhận hộp thoại cảnh báo và báo ngay Quản lý/Kế toán thu bổ sung tại màn `Tài chính`.
3. Khi bấm **`Trả phòng`**, hệ thống tự bật thông báo cho Buồng phòng dọn turnover. Nếu khách báo quên đồ hoặc phát hiện đồ hỏng khi khách trả chìa khóa, báo ngay cho Buồng phòng kiểm tra gấp.

---

## 3. Sổ tay Nghiệp vụ dành cho Bảo vệ (`security`)

### 3.1. Nhiệm vụ cốt lõi trong Ca trực
1. **Kiểm soát khách ra/vào theo Hiện diện thực tế:**
   - Mở **`Hôm nay`** hoặc **`Phòng` / `Lịch`**: đối chiếu danh sách phòng đang ở trạng thái **`Đang có khách`** và tên khách hiển thị trên LOM khi đón khách check-in muộn, kiểm tra xe/người ra vào ban đêm.
   - Tuyệt đối không yêu cầu Lễ tân gửi ảnh CCCD hay thông tin cá nhân nhạy cảm qua nhóm chat công cộng nếu không phục vụ xác minh an ninh trực tiếp.
2. **Thực hiện Công việc được giao:**
   - Khi có nhiệm vụ kiểm tra an ninh, khóa cổng, kiểm tra bãi xe trên **`Việc của tôi hôm nay`**, bấm `Bắt đầu`, tick danh sách kiểm tra và bấm `Hoàn thành` đúng hạn.
3. **Báo cáo Sự cố Khẩn cấp (`Báo sự cố nhanh`):**
   - Trong ca đêm hoặc tuần tra, nếu phát hiện cháy nổ, rò rỉ nước, chập điện, hỏng khóa cửa, mất an toàn: bấm ngay **`Báo sự cố nhanh`** tại `Hôm nay` (hoặc vào `Sự cố` → `Báo cáo sự cố`), chọn đúng `Cơ sở`, `Không gian`, chọn mức độ **`Cao`** hoặc **`Nghiêm trọng (Khóa không gian & nguy cơ mất an toàn)`** và mô tả rõ vị trí.
   - Đồng thời gọi điện trực tiếp cho **Quản lý cơ sở** & **Kỹ thuật viên trực** nếu sự cố ảnh hưởng ngay đến khách đang lưu trú.

---

## 4. Bảng tra cứu nhanh: "Bị chặn / Phát sinh thì gọi ai?"

| Tình huống gặp phải | Đầu mối gọi / bàn giao |
|---|---|
| Phòng vẫn còn `Cần dọn` hoặc thiếu phiếu `Pre-arrival` sát giờ khách đến | **Buồng phòng** + **Quản lý cơ sở** |
| Cần phân công lại việc dọn phòng, yêu cầu khách cho Buồng phòng | **Quản lý cơ sở** |
| Sự cố kỹ thuật tại phòng hoặc lỗi `Nghiêm trọng` chặn check-in | **Quản lý cơ sở** + **Bảo trì** |
| Khách hủy đơn đã thu cọc, cần `Hoàn tiền` / `Điều chỉnh` | **Quản lý cơ sở** hoặc **Kế toán** |
| Lỡ bấm `Trả phòng` khi khách chưa thanh toán đủ | **Quản lý cơ sở** hoặc **Kế toán** (thu bổ sung ở màn `Tài chính`) |
| Khách đang ở xin giảm giá / bù trừ chi phí | **Quản lý cơ sở** hoặc **Kế toán** |
| Cần đổi mật khẩu / khóa tài khoản gấp khi quên mật khẩu hoặc mất điện thoại | **Chủ sở hữu** hoặc **Quản trị viên (`admin`)** |
