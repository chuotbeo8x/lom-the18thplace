# Sổ tay Vận hành Hiện trường: Buồng phòng, Bảo trì & Cộng tác viên

> **Áp dụng cho:** Buồng phòng (`housekeeping`), Bảo trì (`maintenance`), Cộng tác viên (`collaborator`)  
> **Giao diện tối ưu điện thoại:** **`Chế độ nhân viên (`field_basic`)`** — màn hình chính là **`Việc của tôi hôm nay`**.  
> **Tài liệu gốc:** [Quy trình Phối hợp Liên Bộ phận (SOP-OPS-001)](../INTER_DEPARTMENT_WORKFLOW_SOP.md)

---

## 1. Cài đặt App (PWA) & Bật Thông báo khi nhận Tài khoản mới

1. **Đăng nhập lần đầu:** Mở đường dẫn LOM, nhập email và mật khẩu tạm do Quản lý/Admin gửi riêng → đặt **mật khẩu cá nhân mới (từ 12 ký tự)**.
2. **Cài LOM ra Màn hình chính điện thoại:**
   - **Android (Chrome / Edge):** Mở menu 3 chấm → **`Thêm vào màn hình chính / Cài đặt ứng dụng`**.
   - **iPhone / iPad (iOS 16.4+ — bắt buộc dùng Safari):** Mở LOM bằng **Safari** → bấm nút **Chia sẻ (Share)** → **`Thêm vào Màn hình chính`** → mở lại app từ biểu tượng ngoài màn hình chính.
3. **Bật nhận thông báo giao việc:**
   - Bấm biểu tượng **`Chuông (Cài đặt thông báo)`** (hoặc trong menu điều hướng) → bấm **`Bật thông báo trên máy này`** → chọn **`Cho phép (Allow)`** → bấm **`Gửi thử thông báo`** để xác nhận.
4. **Tham gia nhóm Telegram của cơ sở:** Theo hướng dẫn của Quản lý cơ sở để nhận tin cảnh báo chung của chi nhánh.

> **Lưu ý về bảo mật thông tin khách:** Để bảo vệ quyền riêng tư, tài khoản Buồng phòng và Bảo trì chỉ thấy lịch phòng, thời gian nhận/trả và mô tả công việc — **hệ thống tự động ẩn tên, số điện thoại khách và số tiền đơn hàng**. Cộng tác viên chỉ thấy công việc được giao cho mình.

---

## 2. Quy trình 3 bước dành cho Buồng phòng (`housekeeping`)

**4 tab nhanh trên điện thoại:** `Hôm nay` · `Công việc` · `Phòng` · `Sự cố` *(thêm `Lịch`, `Kho`, `Danh bạ` trong menu `Thêm`)*.

### Phân biệt 2 loại nhiệm vụ dọn phòng quan trọng
| Loại phiếu | Tên hiển thị trên LOM | Khi nào làm? | Kết quả khi bấm `Hoàn thành` |
|---|---|---|---|
| **Chuẩn bị đón khách** | `Pre-arrival inspection & turnover` | Trước giờ khách nhận phòng (hạn mặc định trước 2 giờ); chỉ hoàn thành được sau khi Lễ tân đã `Xác nhận đơn` | Đơn đủ điều kiện để Lễ tân làm thủ tục `Nhận phòng` |
| **Quay vòng sau trả phòng** | `Post-checkout housekeeping & space reset` | Mở khóa từ `Đang nghẽn` sang `Cần làm` ngay khi Lễ tân bấm `Trả phòng` (hạn sau trả phòng 1 giờ) | Tất cả phòng của đơn tự động chuyển từ `Cần dọn` sang **`Sạch`** |

### Các bước làm việc trong ca
1. **Bước 1 — Nhận việc trên `Việc của tôi hôm nay`:**
   - Mở tab `Hôm nay` để xem danh sách việc hôm nay của bạn và mục **`Phòng cần dọn`**.
   - Nếu thấy cảnh báo *"việc hôm nay chưa có người nhận"*, báo ngay **Quản lý cơ sở** gán tên bạn vào phiếu thì bạn mới bấm hoàn thành được.
2. **Bước 2 — Dọn phòng, Kiểm tra đồ & Ghi nhận phát sinh:**
   - Chạm vào thẻ công việc → xem **`Danh sách kiểm tra`** (checklist) và thực hiện đúng từng hạng mục trong phòng.
   - **Nếu phát hiện hư hỏng / rò rỉ / mất đồ:** Bấm nút **`Báo sự cố nhanh`** tại `Hôm nay` (hoặc tab `Sự cố` → `Báo cáo sự cố`), chọn đúng `Không gian`, `Mức độ nghiêm trọng` và mô tả rõ để đội Bảo trì nhận tin ngay. Nếu nghi ngờ khách mới trả phòng làm hỏng hoặc bỏ quên tài sản, báo ngay cho Lễ tân/Quản lý.
   - **Nếu lấy vật tư tiêu hao (nước suối, bàn chải, dầu gội, hóa chất…):** Vào nút **`Xuất vật tư`** tại `Hôm nay` (hoặc tab `Kho`) → **`Ghi nhận sử dụng vật tư`**: chọn đúng mặt hàng, `Kho nguồn`, nhập `Số lượng` thực dùng và lý do (ghi kèm mã phòng/đơn).
3. **Bước 3 — Hoàn thành đúng phiếu để phòng tự về `Sạch`:**
   - Tick đủ 100% các mục trong `Danh sách kiểm tra`, nhập ghi chú (nếu có) và bấm **`Hoàn thành`**.
   - **Lưu ý quan trọng:** Với phòng đang ở trạng thái **`Chờ dọn sau trả phòng`**, bạn **không thể** bấm tay nút `Đánh dấu đã dọn` trực tiếp trên thẻ phòng; phải chạm **`Mở phiếu dọn`** để hoàn thành đúng phiếu `Post-checkout housekeeping & space reset` thì hệ thống mới chuyển phòng về `Sạch`.

---

## 3. Quy trình 3 bước dành cho Bảo trì (`maintenance`)

**4 tab nhanh trên điện thoại:** `Hôm nay` · `Sự cố` · `Công việc` · `Tài sản` *(thêm `Lịch`, `Phòng`, `Kho`, `Danh bạ` trong menu `Thêm`)*.

### Mức độ sự cố cần ưu tiên
- **`Nghiêm trọng (critical)`:** Khóa không gian & nguy cơ mất an toàn — **ưu tiên xử lý ngay**.
  - Trên phòng trống: hệ thống đã tự chuyển phòng sang `Đang bảo trì` và ẩn khỏi website đặt phòng.
  - Trên phòng `Đang có khách`: hệ thống giữ nguyên đơn khách đang ở nhưng chặn mọi lượt đặt/check-in kế tiếp — phối hợp ngay với **Quản lý cơ sở & Lễ tân** để vào phòng kiểm tra thuận tiện cho khách.
- **`Cao` / `Bình thường` / `Thấp`:** Xử lý theo thứ tự ưu tiên và hạn chót của Quản lý.

### Các bước xử lý phiếu sự cố
1. **Bước 1 — Tiếp nhận & Bắt đầu sửa (`in_progress`):**
   - Khi nhận thông báo `maintenance_reported` hoặc `maintenance_assigned`, mở mục **`Sự cố được giao cho tôi`** trên `Hôm nay` (hoặc tab `Sự cố`).
   - Nếu bạn tự phát hiện sự cố mới và tự sửa luôn: khi tạo phiếu tại `Báo cáo sự cố`, tích chọn **`tự nhận xử lý`** để phiếu chuyển thẳng sang `Đã phân công` cho bạn.
   - Khi bắt đầu sửa, bấm **`Bắt đầu xử lý`** (trạng thái chuyển `Đang thực hiện`).
2. **Bước 2 — Xuất linh kiện/vật tư & Cập nhật Tài sản (nếu có):**
   - Nếu sử dụng vật tư tiêu hao từ kho kỹ thuật: dùng **`Xuất vật tư`** (`Ghi nhận sử dụng vật tư`) ghi rõ mã sự cố.
   - Nếu thiết bị hỏng thuộc danh mục **`Tài sản & Thiết bị`**: vào tab `Tài sản`, cập nhật tình trạng kỹ thuật (`Tốt`, `Cần chú ý`, `Hư hỏng`). *(Các thông tin giá mua, nhà cung cấp, bảo hành hoặc đánh dấu `Thất lạc`/`Đã thanh lý` do Quản lý/Kế toán thực hiện).*
3. **Bước 3 — Hoàn tất kỹ thuật (`Đánh dấu đã giải quyết`) & Chờ nghiệm thu:**
   - Sau khi kiểm tra chạy ổn định, bấm **`Đánh dấu đã giải quyết`**: nhập **`Tóm tắt giải pháp *`** (ví dụ: *Thay gioăng van xả, test không rò nước*) và nhập **`Chi phí sửa chữa thực tế`** (nếu bạn trực tiếp mua linh kiện có hóa đơn).
   - **Hoàn tất cả nhiệm vụ sửa chữa đi kèm** (nếu được giao trên tab `Công việc`).
   - **Lưu ý kiểm soát chéo:** Kỹ thuật viên **không tự bấm `Đóng phiếu`**; **Quản lý cơ sở** sẽ kiểm tra lại hiện trường và bấm `Đóng phiếu` (`closed`). Khi sự cố `Nghiêm trọng` cuối cùng trên phòng được giải quyết/đóng, phòng sẽ tự động mở lại `Đang hoạt động`.

---

## 4. Quy trình dành cho Cộng tác viên (`collaborator`)

**4 tab nhanh trên điện thoại:** `Hôm nay` · `Công việc` · `Kho` · `Danh bạ`.

1. Mở **`Việc của tôi hôm nay`** (hoặc `Công việc`) để xem các nhiệm vụ được Quản lý giao riêng cho bạn (dọn phụ, chuẩn bị sự kiện, giao nhận đồ, kiểm tra cơ sở…).
2. Chạm vào thẻ công việc → bấm **`Bắt đầu`** khi bắt tay làm. Nếu gặp trở ngại không làm tiếp được, chuyển **`Tạm nghẽn`** và báo ngay cho Quản lý cơ sở.
3. Tick toàn bộ mục trong `Danh sách kiểm tra` → nhập ghi chú kết quả (nếu có) → bấm **`Hoàn thành`**.

---

## 5. Xử lý nhanh khi Mất mạng hoặc gặp Lỗi trên Điện thoại

- **Khi điện thoại hiện thanh vàng/đỏ *"Đang mất kết nối mạng"*:**
  - App chỉ xem được dữ liệu đã tải trước đó, không lưu được thay đổi lên máy chủ.
  - Ghi lại giờ xong phòng / số vật tư đã lấy ra giấy hoặc tin nhắn nháp; ngay khi có Wi-Fi/4G trở lại, mở lại LOM kiểm tra trạng thái mới nhất rồi bấm cập nhật lại một lần.
- **Nếu bấm `Hoàn thành` công việc nhưng báo lỗi:**
  1. Kiểm tra đã tick **đủ tất cả các ô** trong `Danh sách kiểm tra` chưa.
  2. Với phiếu `Pre-arrival`: hỏi Lễ tân xem đơn đã bấm **`Xác nhận đơn`** chưa (đơn còn `Chờ xác nhận` không thể hoàn thành chuẩn bị).
  3. Với phiếu `Turnover`: kiểm tra Lễ tân đã bấm **`Trả phòng`** chưa (đơn chưa trả phòng thì phiếu turnover đang bị khóa `Đang nghẽn`).
  4. Kiểm tra lại xem Quản lý đã gán đúng tên bạn vào ô `Người phụ trách` chưa.
