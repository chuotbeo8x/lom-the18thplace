# Hướng dẫn gắn CMS & Website đặt phòng ngoài vào LOM

Tài liệu này mô tả chuẩn kiến trúc khi gắn một **CMS + Website giới thiệu/đặt phòng bên ngoài** vào hệ thống LOM (`lom-the18thplace`).

---

## 1. Nguyên tắc vàng: Client / CMS KHÔNG được tự sáng tác phòng

1. **LOM là nguồn dữ liệu gốc duy nhất về cơ sở, phòng, giá và lịch trống.**
   - Toàn bộ danh sách cơ sở (`locations`) và phòng (`spaces`) trên website ngoài **chỉ được đọc** từ endpoint `GET /catalog` (hoặc lọc theo `locationCode`) của LOM.
   - CMS **không có quyền tạo phòng ảo, xóa phòng hay tự đặt giá/sức chứa** độc lập với LOM.
2. **CMS chỉ gắn thêm lớp nội dung truyền thông (`room_editorial_profiles`) lên `lom_space_id` thật:**
   - Khi phòng có mặt trong `GET /catalog`, website tự sinh trang chi tiết phòng và ghép bài giới thiệu dài, album ảnh marketing, tiêu đề SEO và slug tương ứng.
   - Khi phòng bị tắt **Cho phép đặt trực tuyến** (`public_bookable = false`) hoặc chuyển sang bảo trì trên LOM, website **ẩn phòng ngay lập tức**; bài viết đã soạn trong CMS vẫn giữ nguyên ở trạng thái lưu trữ, không mất công viết lại khi mở lại phòng.
3. **Giá và lịch trống luôn tính thời gian thực tại LOM:**
   - Lịch bận từng ngày của từng phòng lấy từ `GET /calendar` (không chứa bất kỳ thông tin cá nhân khách hàng nào).
   - Bảng giá áp dụng ngày thường, ngày cuối tuần cấu hình theo cơ sở, quy tắc Lễ/Khuyến mãi, phụ thu khách thêm và mã voucher luôn do `GET /availability`, `POST /quote`, `POST /bookings` phía PostgreSQL LOM tính lại từ đầu.

---

## 2. Hỗ trợ đa giao diện (`Multiple Theme` & `Custom Theme`)

Website CMS ngoài tiêu chuẩn được thiết kế theo 3 lớp độc lập:
- **Lớp 1 — Động cơ đồng bộ & đặt phòng dùng chung:** Gọi `GET /catalog`, `GET /calendar`, `GET /availability`, `POST /quote`, `POST /bookings` thông qua proxy server-side (ẩn `LOM_API_BASE` hoặc kiểm soát CORS chặt chẽ).
- **Lớp 2 — Bộ Theme đa giao diện (`Multiple Theme`):** Cho phép chuyển đổi giao diện hiển thị toàn site hoặc riêng từng mã cơ sở (ví dụ: Boutique Nghỉ dưỡng, Homestay Gia đình, Tối giản Đặt nhanh) mà không chạm vào logic đặt phòng.
- **Lớp 3 — Tùy biến giao diện (`Custom Theme`) & Hệ thống bài viết:** Chỉnh bảng màu, font chữ, logo, ảnh bìa, bố cục khối trang chủ và viết bài giới thiệu chuẩn SEO kèm tính năng **nhúng thẻ phòng thật từ LOM** vào giữa bài viết.
