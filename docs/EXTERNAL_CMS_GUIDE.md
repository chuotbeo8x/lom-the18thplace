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

## 2. Kiến trúc triển khai chuẩn (Hướng A: Mỗi địa điểm 1 Website CMS riêng)

Hệ thống chạy theo mô hình **1 Tổ chức duy nhất trên LOM → N Website CMS độc lập theo từng địa điểm** (deploy từ cùng một mã nguồn `cms-the18thplace`):
- Mỗi địa điểm có **1 website/domain riêng**, **1 project Firebase riêng** (cô lập tuyệt đối Firestore + Firebase Storage + tài khoản Admin CMS) và khóa cứng **`LOM_LOCATION_CODE=<MÃ_CƠ_SỞ>`** (mọi request trang/API `/api/lom/*` sang cơ sở khác đều bị chặn ngay tại proxy CMS).
- Website CMS được thiết kế theo 3 lớp độc lập:
  - **Lớp 1 — Động cơ đồng bộ & đặt phòng dùng chung:** Gọi `GET /catalog`, `GET /calendar`, `GET /availability`, `POST /quote`, `POST /bookings` thông qua proxy server-side Next.js (kèm `LOM_PROXY_SECRET` chuyển tiếp IP khách thật sang `PUBLIC_BOOKING_PROXY_SECRET` của LOM).
  - **Lớp 2 — Visual Theme & Block Studio (`4 preset` gồm `Indochine Boutique`, `Nhiệt Đới Mộc Mạc`, `Tối Giản Hiện Đại`, `Indochine Đêm (Nocturne)`):** Hỗ trợ design token chuẩn W3C DTCG + OKLCH, cảnh báo tương phản WCAG AA, dựng `Header`/`Footer`, kéo-thả 16 loại block, lưu bản nháp (`Draft`), xem trước trực tiếp (`/admin/preview`) và lưu lịch sử phiên bản (`Snapshot`).
  - **Lớp 3 — Nội dung & Bài viết SEO:** Trình soạn thảo Markdown an toàn, album ảnh trên Firebase Storage và **nhúng thẻ phòng thật từ LOM** vào giữa bài viết.

