# Sổ tay Chuyên môn: Kế toán & Quản trị Website CMS

> **Áp dụng cho:** Kế toán (`accountant` trên LOM) và Quản trị CMS / Marketing (trên `/admin` của `cms-the18thplace`)  
> **Tài liệu gốc:** [Quy trình Phối hợp Liên Bộ phận (SOP-OPS-001)](../INTER_DEPARTMENT_WORKFLOW_SOP.md) · [Hướng dẫn gắn CMS ngoài](../EXTERNAL_CMS_GUIDE.md)

---

## Phần A — Sổ tay Kế toán (`accountant`)

### A.1. Phạm vi Quyền hạn & Bảo mật Dữ liệu trên LOM
- **Màn hình truy cập:** `Tổng quan hôm nay`, nhóm **`Quản trị & Tài chính`** (`Tài chính`, `Nhân sự & Phân công`, `Nhật ký hoạt động`) và nhóm **`Cơ sở & Kho tài sản`** (`Tài sản & Thiết bị`, `Vật tư tiêu hao`) trên **Thanh điều hướng bên trái** (chọn cơ sở hoặc `Tất cả cơ sở` tại mục **`Phạm vi làm việc`**).
- **Phạm vi dữ liệu đặt phòng (`Finance scope`):** Xem được tên khách, thời gian lưu trú, cơ sở/phòng, voucher, doanh thu, công nợ, sổ thu chi `booking_payments`. **Hệ thống tự động ẩn** SĐT, email, CCCD, ghi chú và yêu cầu đặc biệt của khách.
- **Thẩm quyền chuyên biệt của Kế toán:**
  - Được ghi nhận đủ **4 loại giao dịch** (`Thu tiền cọc`, `Thanh toán`, `Hoàn tiền`, `Điều chỉnh`) trên cả đơn đang mở lẫn đơn **đã đóng** (`Đã trả phòng`, `Đã hủy`, `Khách không đến`).
  - Được cập nhật **chi phí sửa chữa bảo trì** ngay cả khi Quản lý cơ sở đã bấm `Đóng phiếu`.
  - Được sửa thông tin tài chính của tài sản (`Giá trị mua`, `Ngày mua`, `Hạn bảo hành`, `Nhà cung cấp`) kể cả sau khi tài sản chuyển `Đã thanh lý` *(chỉ `owner`/`admin` mới mở lại được tình trạng từ `Đã thanh lý`)*.

### A.2. Nhịp Đối soát trên 4 Tab của Màn hình `Tài chính`

| Chu kỳ | Tab sử dụng | Việc cần kiểm tra & thao tác |
|---|---|---|
| **Hằng ngày** *(cuối ngày hoặc 09:00 sáng hôm sau)* | **1. `Đặt phòng & Công nợ`**<br/>**2. `Sổ thu chi`** | • Chọn bộ lọc `Tháng này`, bật **`Chỉ xem còn nợ / cần hoàn`** để phát hiện:<br/>  1) Cảnh báo **`Đơn đã trả phòng nhưng chưa thu đủ`** → đối soát sao kê ngân hàng/chuyển khoản công ty, thu bổ sung hoặc hỏi Lễ tân/Quản lý.<br/>  2) Cảnh báo **`Đơn đã hủy/không đến còn tiền chưa hoàn`** → xác nhận chính sách hủy với Quản lý và thực hiện giao dịch `Hoàn tiền`.<br/>• Đối chiếu từng dòng trên `Sổ thu chi` (tiền mặt, chuyển khoản, thẻ, OTA) với `Mã tham chiếu` và sao kê thực tế. |
| **Hằng tuần** | **3. `Bảo trì & Tài sản`** | • Rà soát các sự cố bảo trì đã `Đã giải quyết` hoặc `Đã đóng`: bấm **`Cập nhật chi phí`** theo đúng hóa đơn/chứng từ nhà thầu thực tế.<br/>• Kiểm tra tổng hợp nguyên giá tài sản theo cơ sở, các tài sản mới mua hoặc chuyển sang `Hư hỏng` / `Thất lạc` / `Đã thanh lý`. |
| **Cuối tháng / Kỳ báo cáo** | **4. `Đối soát kho`**<br/>+ **`Nhật ký hoạt động`** | • Kiểm tra toàn bộ giao dịch `Điều chỉnh tăng/giảm`, `Hư hỏng`, `Thất thoát` kho trong kỳ tại `Đối soát kho`; xác minh `Lý do / Diễn giải` với Quản lý cơ sở.<br/>• Bấm **`Xuất CSV`** trên cả 4 tab để lưu trữ bộ chứng từ tháng (kiểm tra lưu ý đa tiền tệ nếu có đơn ngoại tệ).<br/>• Rà soát `Nhật ký hoạt động` đối với các thay đổi giá, giảm giá sau check-in hoặc chỉnh sửa tài chính bất thường. |

### A.3. Quy trình xử lý Hoàn tiền (`refund`) & Thu bổ sung
1. Nhận yêu cầu hoàn tiền (từ Lễ tân/Quản lý khi khách hủy đơn đã cọc, hoặc hoàn chênh lệch do điều chỉnh).
2. Vào `Tài chính` → `Đặt phòng & Công nợ` → tìm đúng mã đơn `#XXXXXX` → kiểm tra mục `Đã thu` và chính sách hủy.
3. Thực hiện chuyển khoản hoàn tiền qua ngân hàng/kênh thanh toán theo quy chế công ty.
4. Quay lại LOM bấm **`Ghi nhận thu / hoàn tiền`** → chọn loại **`Hoàn tiền`** (`refund`), phương thức tương ứng, nhập đúng số tiền hoàn (**không vượt quá `Thực thu ròng`**), điền **`Mã giao dịch / Chứng từ`** ngân hàng và ghi chú đối soát → lưu.

---

## Phần B — Sổ tay Quản trị CMS & Marketing (`/admin` trên `cms-the18thplace`)

### B.1. Kiến trúc Hướng A & Nguyên tắc Đồng bộ 1 Chiều
1. **Mỗi địa điểm 1 Website CMS & 1 Firebase riêng (`LOM_LOCATION_CODE` khóa cứng):** Mỗi cơ sở có trang quản trị `/admin` riêng và project Firebase riêng. CMS cơ sở nào chỉ đọc và đặt phòng của đúng cơ sở đó (mọi truy vấn sang cơ sở khác bị chặn `403`/`404`).
2. **Không tạo/xóa phòng và không sửa giá trên CMS:** CMS tự động đọc danh sách phòng, sức chứa, tiện nghi gốc, giá ngày thường/cuối tuần, đợt Lễ/Khuyến mãi và lịch trống từ LOM qua Public Booking API (`GET /catalog`, `GET /calendar`, `GET /availability`, `POST /quote`, `POST /bookings`).
3. **CMS quản lý lớp nội dung tiếp thị & Studio giao diện:** Tên marketing, slug đẹp, mô tả Markdown chi tiết, điểm nổi bật, album ảnh, SEO, bài viết cẩm nang/ưu đãi và cấu hình trên **`3. Visual Theme & Block Studio`**.
4. **Khi LOM tắt mở bán (`public_bookable = false` hoặc phòng bảo trì `Nghiêm trọng`):** Website cơ sở tự ẩn phòng ngay (`404`), toàn bộ bài viết và ảnh của phòng đó vẫn được lưu nguyên trên Cloud Firestore để dùng lại ngay khi LOM mở bán lại.

### B.2. Quy trình Biên tập trên 4 Tab Quản trị CMS (`/admin`)

| Tab trên `/admin` | Đầu việc của Quản trị CMS / Marketing | Phối hợp với LOM |
|---|---|---|
| **`1. Phòng tự sinh từ LOM`** | Chọn phòng mới đồng bộ từ LOM → điền Tên marketing, Slug, Mô tả phụ, Bài viết Markdown, Điểm nổi bật, Album ảnh, Video URL, Tiêu đề/Mô tả SEO, Đánh dấu nổi bật (`featured`) & thứ tự sắp xếp → Lưu. | Chỉ thấy phòng của đúng cơ sở `LOM_LOCATION_CODE` sau khi Quản lý trên LOM đã bật `Hiển thị trên website đặt phòng trực tuyến` và nhập `Giá ngày thường / đêm`. |
| **`2. Bài viết giới thiệu`** | Soạn bài viết giới thiệu cơ sở, cẩm nang du lịch, chương trình ưu đãi; tải ảnh bìa, **gắn thẻ phòng thật (`attachedSpaceIds`)** ngay trong bài viết, chọn `Xuất bản công khai` hoặc `Lưu nháp nội bộ`. | Dùng để quảng bá chiến dịch Lễ/Khuyến mãi/Voucher vừa thiết lập trên LOM (ghi rõ mã voucher và điều kiện tối thiểu). |
| **`3. Visual Theme & Block Studio`** | • **Chủ đề & Màu sắc:** Chọn 1 trong 4 preset (`Indochine Boutique`, `Nhiệt Đới Mộc Mạc`, `Tối Giản Hiện Đại`, `Indochine Đêm / Nocturne`), sinh bảng màu OKLCH (14 token màu semantic đạt chuẩn tương phản WCAG AA), nhập/xuất JSON chuẩn W3C DTCG.<br/>• **Đầu trang (`Header`) & Chân trang (`Footer`):** Tùy biến thanh menu, logo, nút CTA và thông tin liên hệ.<br/>• **Kéo-thả 16 loại block:** Sắp xếp và tùy biến các khối LOM (`Hero đầu trang`, `Thanh tìm phòng LOM`, `Danh sách phòng LOM`, `Ưu đãi & Đợt Lễ LOM`, `Bài viết tạp chí CMS`), nội dung (`Câu chuyện thương hiệu`, `Khối nội dung tự do`, `Tiện ích & Điểm nổi bật`, `Đánh giá từ khách hàng`, `FAQ`), media (`Album ảnh`, `Video`, `Bản đồ`), chuyển đổi (`Đếm ngược ưu đãi & Voucher`, `Banner liên hệ`) và `Khoảng trống & Đường kẻ`.<br/>• **Quy trình Nháp → Xem trước → Xuất bản:** Bấm **`Lưu nháp`** → kiểm tra đa màn hình (`1280` / `768` / `390`) hoặc mở **`Xem nháp`** (`/admin/preview`, `/?preview=draft`) → bấm **`Xuất bản ra website`** (hệ thống tự lưu tối đa 10 `Lịch sử` Snapshot để `Khôi phục` nhanh khi cần). | Bố cục có nút hoàn tác/làm lại (`Ctrl/Cmd+Z`), chỉnh sửa nháp không làm xáo trộn website đang chạy. |
| **`4. Thương hiệu & Kết nối LOM`** | Cập nhật tên thương hiệu, câu chuyện thương hiệu, thông tin liên hệ và kiểm tra trạng thái kết nối LOM (`GET /catalog`). | Lưu tại Tab 4 cập nhật trực tiếp thông tin thương hiệu đang sống mà **không ghi đè bản nháp Studio**. Nếu thấy cảnh báo `Demo Snapshot`, báo kỹ thuật kiểm tra `LOM_API_BASE` / `CMS_DEMO_LOM_SNAPSHOT`. |

### B.3. Checklist Mở bán Phòng mới & Chạy Chiến dịch Khuyến mãi
- [ ] Nhận thông báo từ Quản lý LOM rằng cơ sở & phòng đã bật mở bán online và đã cấu hình đủ giá.
- [ ] Vào `/admin` của đúng website cơ sở → tab `1. Phòng tự sinh từ LOM` kiểm tra phòng đã tự hiện lên chưa.
- [ ] Chuẩn bị và tải ảnh hợp lệ: định dạng **PNG, JPG, WebP hoặc GIF**, dung lượng **≤ 5 MB/ảnh** (hệ thống kiểm tra chữ ký nhị phân khi upload qua `/api/admin/upload`).
- [ ] Hoàn thành bài mô tả Markdown, điểm nổi bật, SEO và lưu phòng.
- [ ] Nếu chạy chiến dịch mới: cập nhật khối `Đếm ngược ưu đãi & Voucher` hoặc bài viết trên Studio → **`Lưu nháp`** → kiểm tra bằng **`Xem nháp`** → **`Xuất bản ra website`**.
- [ ] Mở thử trang công khai `/phong/[slug]`, kiểm tra lịch bận/trống hiển thị khớp với LOM, thử nhập ngày & mã voucher tại khung đặt phòng để xác nhận báo giá hiển thị đúng như LOM.

### B.4. Chẩn đoán nhanh khi Phòng không hiện trên Website CMS
1. **Sai `LOM_LOCATION_CODE` hoặc phòng thuộc cơ sở khác:** Kiểm tra lại biến `LOM_LOCATION_CODE` trên bản deploy CMS xem có trùng với `Mã cơ sở` trên LOM không.
2. **Phòng chưa bật đặt online trên LOM:** Nhờ Quản lý cơ sở vào LOM kiểm tra cả 2 công tắc: `Mở đặt phòng trực tuyến` ở **Cơ sở** VÀ `Hiển thị trên website đặt phòng trực tuyến` ở **Không gian & Phòng**.
3. **Phòng thiếu giá hoặc đang bảo trì:** Kiểm tra trên LOM xem phòng có đang ở trạng thái `Đang bảo trì` / `Tạm ngưng` hay chưa nhập `Giá ngày thường / đêm` không.
4. **Cơ sở đang tạm ngưng:** Kiểm tra trạng thái cơ sở trên LOM có phải `Đang hoạt động` không.

