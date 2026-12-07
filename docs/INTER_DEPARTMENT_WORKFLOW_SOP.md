# Quy trình Phối hợp Công việc Liên Bộ phận (SOP) — Hệ thống The 18th Place

> **Mã tài liệu:** `SOP-OPS-001`  
> **Phiên bản:** `1.0` (Cập nhật ngày `2026-12-06`)  
> **Phạm vi áp dụng:** Toàn bộ hệ sinh thái **LOM (`lom-the18thplace`)** và **Website / CMS đặt phòng (`cms-the18thplace`)**  
> **Đối tượng áp dụng:** 9 vai trò vận hành trên LOM (`owner`, `admin`, `location_manager`, `reception`, `housekeeping`, `maintenance`, `security`, `accountant`, `collaborator`) và bộ phận **Quản trị Nội dung / Marketing CMS** trên `cms-the18thplace`.

---

## Điều hướng Bộ tài liệu Vận hành

Tài liệu này là **SOP chuẩn cấp hệ thống** quy định dòng công việc, ranh giới phân quyền, điểm bàn giao và cơ chế kiểm soát chéo giữa các bộ phận. Nhân sự vận hành hằng ngày sử dụng thêm **Sổ tay thực hành theo nhóm vai trò** dưới đây:

| Tài liệu | Đối tượng sử dụng | Nội dung trọng tâm |
|---|---|---|
| **[Sổ tay Quản lý & Quản trị](./sop/PLAYBOOK_MANAGER_ADMIN.md)** | Chủ sở hữu (`owner`), Quản trị viên (`admin`), Quản lý cơ sở (`location_manager`) | Điều phối ca, gán việc tự sinh, bảng giá/voucher, mở/đóng bán online, xử lý sự cố `Nghiêm trọng`, nhập/chuyển kho, cấp & thu hồi tài khoản, cài Telegram & Web Push |
| **[Sổ tay Lễ tân & Bảo vệ](./sop/PLAYBOOK_RECEPTION_SECURITY.md)** | Lễ tân (`reception` — `Ca lễ tân`), Bảo vệ (`security` — `Chế độ nhân viên`) | Tiếp nhận đơn web & trực tiếp, `Tính theo bảng giá`, thu tiền cọc/thanh toán trước checkout, 6 điều kiện chặn check-in, yêu cầu khách, hủy/no-show, kiểm soát hiện diện & báo sự cố |
| **[Sổ tay Buồng phòng, Bảo trì & CTV](./sop/PLAYBOOK_HOUSEKEEPING_MAINTENANCE.md)** | Buồng phòng (`housekeeping`), Bảo trì (`maintenance`), Cộng tác viên (`collaborator`) | Cài PWA & bật Web Push, màn hình `Việc của tôi hôm nay`, phân biệt `Pre-arrival` vs `Turnover`, tick checklist để mở khóa trạng thái `Sạch`, xuất tiêu hao vật tư, chu trình sửa chữa bảo trì |
| **[Sổ tay Kế toán & Quản trị CMS](./sop/PLAYBOOK_FINANCE_CMS.md)** | Kế toán (`accountant`), Quản trị CMS / Marketing (`CMS Admin`) | Đối soát 4 tab `Tài chính`, sổ thu chi `booking_payments`, hoàn tiền/điều chỉnh, chi phí bảo trì, kiểm soát tài sản & kho, quản trị nội dung 4 tab `/admin` và đồng bộ 1 chiều từ LOM |

**Tài liệu kỹ thuật tham chiếu liên quan:**
- [Kiến trúc hệ thống LOM](./SYSTEM_ARCHITECTURE.md)
- [Hướng dẫn gắn CMS & Website đặt phòng ngoài](./EXTERNAL_CMS_GUIDE.md)
- [Đặc tả Public Booking API](./PUBLIC_BOOKING_API.md)
- [Hướng dẫn cài đặt Thông báo (Web Push & Telegram)](./NOTIFICATIONS_SETUP.md)
- [Quy trình cấp & thu hồi tài khoản nhân sự](./STAFF_ACCOUNT_PROVISIONING.md)
- [Bộ hướng dẫn triển khai Pilot nhân sự thật](./PILOT_EXECUTION_KIT_PHASE5.md)

---

## Phần I — Bản đồ Hệ sinh thái, Nguyên tắc Bất biến & Ranh giới Bảo mật

### 1.1. Luồng dữ liệu tổng thể giữa LOM và các Website CMS theo Địa điểm (Hướng A)

> **Kiến trúc chuẩn (Hướng A):** Tổ chức duy nhất trên LOM quản trị tập trung toàn bộ các cơ sở; mỗi địa điểm triển khai **1 Website CMS riêng** (từ cùng mã nguồn `cms-the18thplace`) đi kèm **1 project Firebase riêng** và khóa cứng qua biến **`LOM_LOCATION_CODE`**.

```mermaid
flowchart LR
  LOM_ADMIN["LOM (1 Tổ chức) — Quản lý cơ sở · Phòng · Giá · Lễ · Voucher"] -->|"Nguồn gốc duy nhất"| DB["LOM PostgreSQL & RLS/RPC"]
  DB -->|"Lọc theo LOM_LOCATION_CODE từng site"| PUB_API["Public Booking API"]
  CMS_ADMIN["CMS Admin Cơ sở A (/admin) — Studio Theme · Bài viết · Ảnh"] -->|"Lưu nội dung riêng"| FS_A["Firebase Project Riêng Cơ sở A"]
  PUB_API -->|"Đọc 1 chiều (Catalog/Lịch/Báo giá)"| WEB_A["Website CMS Cơ sở A"]
  FS_A -->|"Ghép giao diện & bài viết"| WEB_A
  KHACH["Khách hàng"] -->|"POST /bookings + Turnstile + Proxy IP"| PUB_API
  PUB_API -->|"Tạo đơn Chờ xác nhận + Khóa lịch + Sinh việc"| DB
  DB -->|"Realtime & Thông báo"| OPS["Web Push (PWA) & Nhóm Telegram Đúng Cơ sở"]
  OPS -->|"Lễ tân · Buồng phòng · Bảo trì · Quản lý"| DB
```

### 1.2. Sáu nguyên tắc vận hành bất biến

1. **LOM là nguồn dữ liệu gốc duy nhất (Single Source of Truth) & Khóa cứng cơ sở trên CMS:** Toàn bộ danh mục cơ sở, phòng, sức chứa, bảng giá ngày thường/cuối tuần, đợt Lễ/Khuyến mãi, mã voucher và lịch trống đều quản trị tại LOM. Mỗi Website CMS địa điểm khóa cứng **`LOM_LOCATION_CODE`**, **không tạo phòng ảo, không xóa phòng, không tự tính giá chốt** và không đọc/đặt chéo sang cơ sở khác.
2. **Cơ sở (`Location`) là ranh giới phân quyền và dữ liệu:** Nhân sự ngoài `owner`/`admin` chỉ nhìn thấy và thao tác trên đúng các cơ sở được gán (`assignedLocationIds`). Dữ liệu công việc, bảo trì, kho, tài sản không được gán chéo giữa hai cơ sở. Trên CMS, mỗi địa điểm có Firebase project riêng biệt (cô lập Firestore, Storage và tài khoản Admin).
3. **Không tồn tại đặt phòng trùng lịch:** Hệ thống khóa lịch nguyên tử bằng `space_reservations` và ràng buộc loại trừ ở PostgreSQL. Nhân sự không giữ phòng bằng tin nhắn hay bảng tính bên ngoài mà không tạo đơn trên LOM.
4. **Thao tác hoàn tất trên app là căn cứ bàn giao chính thức:** Không công nhận hoàn tất qua báo miệng/nhóm chat nếu trạng thái trên LOM chưa cập nhật (ví dụ: phòng chỉ được phép nhận khách khi nhiệm vụ `Pre-arrival` đã `Hoàn thành` và phòng ở trạng thái `Sạch`; phòng hậu trả phòng chỉ chuyển về `Sạch` sau khi hoàn thành phiếu `Post-checkout turnover`).
5. **100% tài khoản cá nhân, không dùng chung:** Mỗi nhân sự sở hữu tài khoản riêng gắn với email và vai trò cụ thể; đăng nhập lần đầu bằng mật khẩu tạm bắt buộc đổi mật khẩu mới (`must_change_password`). Mọi thay đổi đều ghi vết vào `Nhật ký hoạt động` theo đúng người thao tác.
6. **Kiểm soát chéo ở tầng cơ sở dữ liệu:** Quyền trên giao diện chỉ là hỗ trợ trải nghiệm; mọi hành động nhạy cảm (hoàn tiền, giảm giá sau check-in, đóng sự cố bảo trì, thanh lý tài sản, xuất kho không phải `consumption`, hoàn thành việc khi chưa đủ checklist) đều bị chặn cứng ở tầng database nếu sai vai trò hoặc sai trình tự.

### 1.3. Ranh giới hiển thị & Ẩn thông tin nhạy cảm (PII Redaction)

Theo hàm bảo mật `private.read_bookings_for_app` của LOM, cùng một đơn đặt phòng nhưng mỗi bộ phận chỉ thấy đúng phạm vi thông tin cần thiết cho công việc:

| Mức hiển thị | Vai trò áp dụng | Thông tin được xem | Thông tin bị ẩn tự động |
|---|---|---|---|
| **Đầy đủ (`Full`)** | Chủ sở hữu (`owner`), Quản trị viên (`admin`), Quản lý cơ sở (`location_manager`), Lễ tân (`reception`) | Tên khách, SĐT, Email, CCCD/hộ chiếu, ghi chú, yêu cầu đặc biệt, nguồn đặt, giá chi tiết, voucher, trạng thái thanh toán & lịch sử thu/hoàn | Không ẩn (trừ màn hình cơ sở không được phân công đối với Quản lý/Lễ tân) |
| **Tài chính (`Finance`)** | Kế toán (`accountant`) | Tên khách, thời gian lưu trú, phòng, nguồn, giá chi tiết, thuế/giảm giá/voucher, cọc, tổng tiền, sổ thu chi `booking_payments` | SĐT, Email, CCCD/hộ chiếu, ghi chú nội bộ, yêu cầu đặc biệt |
| **An ninh (`Security`)** | Bảo vệ (`security`) | Tên khách, thời gian đến/đi, phòng đang lưu trú/sắp đến để đối chiếu khách ra vào | SĐT, Email, CCCD, ghi chú, yêu cầu đặc biệt và **toàn bộ giá tiền/thanh toán** |
| **Vận hành (`Operations`)** | Buồng phòng (`housekeeping`), Bảo trì (`maintenance`) | Lịch phòng kín/trống, loại đơn, thời gian nhận/trả phòng và các nhiệm vụ liên quan để dọn phòng/sửa chữa | **Tên khách**, SĐT, Email, CCCD, ghi chú, yêu cầu đặc biệt và **toàn bộ giá tiền/thanh toán** |
| **Cộng tác (`Collaborator`)** | Cộng tác viên (`collaborator`) | Chỉ xem được công việc được giao cho mình, danh mục/tồn kho cơ bản và danh bạ vận hành | **Không xem được dữ liệu đặt chỗ** và toàn bộ dữ liệu tài chính/bảo trì |

---

## Phần II — Ma trận RACI & Không gian Làm việc theo Vai trò

### 2.1. Quy ước ký hiệu RACI

- **R (Responsible — Trực tiếp thực hiện):** Người bấm thao tác và hoàn thành công việc trên hệ thống.
- **A (Accountable — Chịu trách nhiệm cuối cùng / Phê duyệt):** Người kiểm soát, phân công, nghiệm thu hoặc giải quyết ngoại lệ (mỗi đầu việc chỉ có 1–2 đầu mối chịu trách nhiệm chính).
- **C (Consulted — Tham vấn / Phối hợp cung cấp thông tin):** Bộ phận được hỏi ý kiến hoặc cần phối hợp trước khi chốt.
- **I (Informed — Được thông báo kết quả):** Bộ phận nhận thông báo Web Push / Telegram / Realtime để nắm tình hình.

### 2.2. Ma trận RACI toàn hệ thống (18 nhóm nghiệp vụ × 10 vai trò)

> **Viết tắt tiêu đề cột:** `OWN/ADM`: Chủ sở hữu & Admin · `LM`: Quản lý cơ sở · `REC`: Lễ tân · `HK`: Buồng phòng · `MNT`: Bảo trì · `SEC`: Bảo vệ · `ACC`: Kế toán · `COL`: Cộng tác viên · `CMS`: Quản trị CMS.

| STT | Nhóm nghiệp vụ | OWN / ADM | LM | REC | HK | MNT | SEC | ACC | COL | CMS |
|---:|---|---|---|---|---|---|---|---|---|---|
| 1 | Quản trị Cơ sở & Không gian (tạo phòng, bật `Mở đặt trực tuyến`) | A / R | R | I | I | I | I | I | — | I |
| 2 | Thiết lập Giá phòng, Ngày cuối tuần, Quy tắc Lễ/KM & Voucher | A | R | I | — | — | — | C | — | I |
| 3 | Biên tập Nội dung, Ảnh, SEO, Bài viết & Giao diện Website | A | C | — | — | — | — | — | — | R |
| 4 | Tiếp nhận đơn Đặt chỗ (Website `pending` / Trực tiếp) & Xác nhận | A | C / I | R | I | — | I | I | — | — |
| 5 | Thu tiền Cọc (`deposit`) & Thanh toán (`payment`) khi đơn còn mở | A | R | R | — | — | — | I | — | — |
| 6 | Hoàn tiền (`refund`), Điều chỉnh (`adjustment`) & Thu bổ sung sau đóng đơn | A | R | I | — | — | — | R | — | — |
| 7 | Phân công & Thực hiện Chuẩn bị phòng trước khách đến (`Pre-arrival`) | A | A (gán) | I | R | — | — | — | C | — |
| 8 | Làm thủ tục Nhận phòng (`Check-in`) & Trả phòng (`Check-out`) | A | C | R | I | — | I | I | — | — |
| 9 | Kiểm soát Hiện diện khách ra vào & An ninh cơ sở | A | A | C | — | — | R | — | — | — |
| 10 | Tạo & Xử lý Yêu cầu Dịch vụ khách (`guest_service`) | A | A (gán) | R | C / R | — | — | — | C | — |
| 11 | Xử lý Hủy đơn (`cancelled`) & Khách không đến (`no_show`) | A | C | R | I | — | I | I (hoàn) | — | — |
| 12 | Quay vòng Dọn phòng hậu trả phòng (`Post-checkout turnover`) | A | A (gán) | I | R | — | — | — | — | — |
| 13 | Báo cáo Sự cố Bảo trì (`reported`) | R / A | R / A | R | R | R | R | — | — | — |
| 14 | Phân loại, Phân công & Nghiệm thu Đóng phiếu (`closed`) Bảo trì | A | R | I | I | C | I | — | — | — |
| 15 | Tiếp nhận & Khắc phục Kỹ thuật (`in_progress` → `resolved`) | A | C | I | I | R | — | — | — | — |
| 16 | Quản lý Tài sản (`assets`) & Chi phí sửa chữa bảo trì | A | R | — | — | R (kỹ thuật) | — | R (chi phí) | — | — |
| 17 | Quản trị Danh mục kho, Nhập/Chuyển kho & Ghi nhận Tiêu hao (`consumption`) | A (danh mục) | A / R (kho) | R (tiêu hao) | R (tiêu hao) | R (tiêu hao) | I | C / I (đối soát) | I | — |
| 18 | Quản trị Nhân sự, Cấp/Thu hồi tài khoản & Cấu hình Thông báo | A / R | C | I | I | I | I | I | I | — |

### 2.3. Không gian làm việc & Chế độ giao diện theo Vai trò

Hệ thống LOM tự động điều chỉnh thanh điều hướng theo vai trò (`src/services/staffMobileMode.ts`):

| Vai trò | Chế độ giao diện | Màn hình chính / Tab nhanh trên điện thoại | Lưu ý thao tác |
|---|---|---|---|
| **Chủ sở hữu (`owner`)**, **Quản trị viên (`admin`)** | Quản trị đầy đủ (`none`) | Toàn bộ 12 màn hình hệ thống và màn hình riêng từng cơ sở | Có quyền tạo cơ sở mới, quản lý nhân sự/cấp tài khoản, quản lý danh mục vật tư toàn tổ chức |
| **Quản lý cơ sở (`location_manager`)** | Quản trị cơ sở (`none`) | Đủ màn hình vận hành trong phạm vi cơ sở được giao (`loc_*`) | Không tạo cơ sở mới, không cấp/xóa tài khoản đăng nhập hệ thống |
| **Kế toán (`accountant`)** | Chuyên môn tài chính (`none`) | `Tổng quan hôm nay`, `Tài chính` (4 tab), `Tài sản & Thiết bị`, `Vật tư tiêu hao`, `Nhật ký hoạt động`, `Nhân sự & Phân công` | Không có màn hình tạo/sửa đặt phòng; thao tác thu/hoàn tiền thực hiện trực tiếp tại `Tài chính` |
| **Lễ tân (`reception`)** | **Ca lễ tân (`reception_shift`)** | 4 tab dưới màn hình: `Hôm nay`, `Đặt chỗ`, `Lịch`, `Công việc` + menu `Thêm` (`Phòng`, `Sự cố`, `Kho`, `Danh bạ`) | Tối ưu cho trực quầy và xử lý nhanh trên điện thoại |
| **Buồng phòng (`housekeeping`)** | **Chế độ nhân viên (`field_basic`)** | 4 tab: `Hôm nay` (`Việc của tôi hôm nay`), `Công việc`, `Phòng`, `Sự cố` + `Thêm` (`Lịch`, `Kho`, `Danh bạ`) | Làm việc trực tiếp từ danh sách việc và danh sách phòng cần dọn trên `Hôm nay` |
| **Bảo trì (`maintenance`)** | **Chế độ nhân viên (`field_basic`)** | 4 tab: `Hôm nay` (`Việc của tôi hôm nay`), `Sự cố`, `Công việc`, `Tài sản` + `Thêm` (`Lịch`, `Phòng`, `Kho`, `Danh bạ`) | Thấy danh sách sự cố được giao ngay tại màn hình `Hôm nay` |
| **Bảo vệ (`security`)** | **Chế độ nhân viên (`field_basic`)** | 4 tab: `Hôm nay`, `Công việc`, `Phòng`, `Sự cố` + `Thêm` (`Lịch`, `Kho`, `Danh bạ`) | Xem hiện diện phòng `Đang có khách`, báo sự cố khẩn |
| **Cộng tác viên (`collaborator`)** | **Chế độ nhân viên (`field_basic`)** | 4 tab: `Hôm nay`, `Công việc`, `Kho`, `Danh bạ` | Chỉ xem và hoàn thành công việc được giao cho bản thân |
| **Quản trị CMS / Marketing** | Trang quản trị CMS riêng từng địa điểm (`/admin`) | 4 tab: `1. Phòng tự sinh từ LOM`, `2. Bài viết giới thiệu`, `3. Visual Theme & Block Studio`, `4. Thương hiệu & Kết nối LOM` | Đăng nhập riêng tại website CMS của đúng địa điểm; khóa cứng `LOM_LOCATION_CODE`, chỉ đọc phòng thật từ LOM |

**Bố cục trên Máy tính (Desktop):** Hệ thống sử dụng **Thanh điều hướng bên trái** (có nút `Thu gọn menu` / `Mở rộng menu`), mục chọn **`Phạm vi làm việc`** (`Tất cả cơ sở` hoặc từng cơ sở) ở đầu thanh bên, và các màn hình được gom theo 3 nhóm bên dưới `Tổng quan hôm nay` / `Tổng quan cơ sở`:
- **`Vận hành lưu trú`:** `Không gian & Phòng`, `Lịch vận hành`, `Đặt chỗ & Nhận phòng`, `Nhiệm vụ & Công việc`, `Bảo trì & Sự cố`.
- **`Cơ sở & Kho tài sản`:** `Cơ sở vật chất`, `Tài sản & Thiết bị`, `Vật tư tiêu hao`.
- **`Quản trị & Tài chính`:** `Tài chính`, `Nhân sự & Phân công`, `Nhật ký hoạt động`.

---

## Phần III — 7 Quy trình Phối hợp Liên Bộ phận Cốt lõi

### QT-01: Mở bán phòng, Thiết lập Giá / Lễ / Voucher & Truyền thông CMS

- **Mục tiêu:** Đưa một cơ sở hoặc phòng mới lên hệ thống LOM và hiển thị bán trực tuyến đồng bộ trên website CMS riêng của cơ sở đó với giá, lịch và nội dung chính xác.
- **Điểm kích hoạt:** Khi khai trương cơ sở/phòng mới, thay đổi giá bán, mở chiến dịch Lễ/Khuyến mãi/Voucher hoặc tạm ngưng bán phòng.

```mermaid
sequenceDiagram
  autonumber
  actor Own as Chủ sở hữu / Admin
  actor LM as Quản lý cơ sở
  participant LOM as LOM PostgreSQL
  participant CMS as CMS Admin Cơ sở (/admin)
  participant Web as Website Cơ sở

  Own->>LOM: 1. Tạo Cơ sở (Mã code, múi giờ, giờ check-in/out, ngày cuối tuần)
  Note over Own,CMS: Nếu cơ sở mới: deploy CMS riêng (LOM_LOCATION_CODE + Firebase riêng + CORS)
  LM->>LOM: 2. Tạo Phòng, cấu hình giá, phụ thu khách, bật Đặt online
  LM->>LOM: 3. Cấu hình Quy tắc giá Lễ/KM & Mã Voucher
  LM-->>CMS: 4. Thông báo mã phòng/chương trình đã mở bán
  CMS->>LOM: 5. Đồng bộ tự động qua GET /catalog (lọc LOM_LOCATION_CODE)
  CMS->>CMS: 6. Biên tập phòng, bài viết, chỉnh Studio (Draft -> Xem nháp)
  CMS->>Web: 7. Bấm Xuất bản ra website & lưu Snapshot lịch sử
  Note over LM,Web: Khi LOM tắt Đặt online hoặc phòng bảo trì Nghiêm trọng, Web tự ẩn ngay (404)
```

#### Các bước phối hợp chi tiết

| Bước | Bộ phận | Màn hình & Thao tác cụ thể | Thay đổi hệ thống | Đầu ra & Bàn giao |
|---:|---|---|---|---|
| 1 | Chủ sở hữu / Admin *(+ Kỹ thuật khi mở cơ sở mới)* | Vào `Cơ sở vật chất` → `Thêm cơ sở mới` (hoặc chỉnh sửa): nhập `Mã cơ sở`, múi giờ (`Asia/Ho_Chi_Minh`), `Giờ nhận phòng chuẩn` (`14:00`), `Giờ trả phòng chuẩn` (`12:00`), `Ngày áp dụng giá cuối tuần` (mặc định T6–T7 `[5, 6]`), bật `Mở đặt phòng trực tuyến (Public API)` khi sẵn sàng. Nếu là chi nhánh mới: tạo Firebase project riêng, deploy CMS gắn cứng `LOM_LOCATION_CODE` + `LOM_PROXY_SECRET`, và thêm domain mới vào `PUBLIC_BOOKING_ALLOWED_ORIGINS` trên Supabase LOM. | Cơ sở đạt trạng thái `Đang hoạt động` và hiển thị trong `GET /locations`, `GET /catalog` của riêng CMS cơ sở đó. | Thông báo cho Quản lý cơ sở thiết lập danh mục phòng. |
| 2 | Quản lý cơ sở (hoặc Admin) | Vào `Không gian & Phòng` → tab `Danh sách phòng & không gian`: tạo/cập nhật từng phòng (`Mã không gian`, `Sức chứa tối đa`, `Giá ngày thường / đêm`, `Giá cuối tuần / đêm`, `Phí vệ sinh / đơn`, `Số khách tiêu chuẩn`, `Phụ thu mỗi khách thêm / đêm`, `Đơn vị tiền tệ` = `VND`), bật `Hiển thị trên website đặt phòng trực tuyến`. | Phòng hợp lệ (đang `Đang hoạt động` + có giá đêm + bật đặt online) tự xuất hiện trong `GET /catalog`. | Danh sách phòng bán online sẵn sàng trên LOM. |
| 3 | Quản lý cơ sở | Tại `Không gian & Phòng` → tab `Giá ngày lễ & Khuyến mãi` và `Mã giảm giá (Voucher)`: tạo quy tắc giá (`Ngày lễ / Cao điểm`, `Khuyến mãi`, `Tùy chỉnh`) và mã voucher (`%` hoặc số tiền cố định, đơn tối thiểu, số đêm tối thiểu, giới hạn lượt, cho phép ngày lễ/cộng dồn). | API `GET /availability` & `POST /quote` tự động tính giá mới theo thời gian thực. | Bàn giao mã cơ sở, mã phòng và thể lệ voucher cho Quản trị CMS của đúng cơ sở đó. |
| 4 | Quản trị CMS | Đăng nhập `/admin` trên website CMS của đúng cơ sở → mở tab `1. Phòng tự sinh từ LOM`: chọn đúng phòng vừa đồng bộ, nhập tên marketing, slug, mô tả Markdown, điểm nổi bật, tải album ảnh (PNG/JPG/WebP/GIF ≤ 5 MB) và SEO → lưu. | Lưu `cms_room_profiles` theo đúng `lomSpaceId` trên Firebase project của cơ sở. | Trang chi tiết phòng `/phong/[slug]` hoàn chỉnh nội dung. |
| 5 | Quản trị CMS | Mở tab `2. Bài viết giới thiệu`, `3. Visual Theme & Block Studio` và `4. Thương hiệu & Kết nối LOM`: viết bài ưu đãi và **gắn thẻ đặt phòng thật**; trên Studio chọn 1 trong 4 bộ giao diện (`Indochine Boutique`, `Nhiệt Đới Mộc Mạc`, `Tối Giản Hiện Đại`, `Indochine Đêm / Nocturne`), tinh chỉnh bảng màu W3C DTCG + OKLCH (đạt WCAG AA), dựng `Header`/`Footer` và bố cục 16 loại block; bấm `Lưu nháp` → kiểm tra qua `Xem nháp` (`/admin/preview`) → bấm `Xuất bản ra website` (tự động lưu `Snapshot` lịch sử). | Xuất bản bài viết & giao diện trên website công khai của cơ sở mà không ảnh hưởng các cơ sở khác. | Bàn giao link đặt phòng thật cho Lễ tân/Kinh doanh. |
| 6 | Quản lý / Chủ sở hữu *(Tình huống đóng bán gấp)* | Tắt nút `Hiển thị trên website đặt phòng trực tuyến` tại phòng (hoặc `Mở đặt phòng trực tuyến` ở cơ sở) trên LOM. | Website cơ sở lập tức ẩn phòng và trả `404` cho trang chi tiết; bài viết CMS vẫn được bảo toàn trên Firestore. | Thông báo ngắn cho đội CMS & Lễ tân lý do tạm đóng. |

> **Rào chắn hệ thống:** Trên LOM, một phòng **không thể** bật hiển thị đặt trực tuyến nếu chưa nhập `Giá ngày thường / đêm` hoặc đang bị khóa bảo trì/tạm ngưng. Trên CMS Hướng A, nếu có người cố truy cập `/co-so/<mã_khác>` hoặc gọi API với `locationId` của cơ sở khác, hệ thống tự động chặn ngay (`403`/`404`).

---

### QT-02: Tiếp nhận Đặt chỗ, Xác nhận & Chuẩn bị Đón khách (Pre-arrival)

- **Mục tiêu:** Mọi đơn đặt phòng (từ website CMS hoặc Lễ tân nhận trực tiếp) được xác nhận chính xác, thu cọc đúng hạn và phòng được chuẩn bị sẵn sàng trước giờ khách đến tối thiểu **2 giờ**.
- **Điểm kích hoạt:** Khách đặt phòng trên website CMS (`POST /bookings`) hoặc liên hệ trực tiếp qua điện thoại/Zalo/OTA/vãng lai.

```mermaid
sequenceDiagram
  autonumber
  participant Web as Khách / Website CMS
  actor Rec as Lễ tân
  participant LOM as LOM DB & Thông báo
  actor LM as Quản lý cơ sở
  actor HK as Buồng phòng

  alt Đặt từ Website / CMS
    Web->>LOM: POST /bookings (Turnstile & Idempotency-Key)
    LOM-->>Rec: Thông báo Khẩn — Đặt chỗ mới từ website
    LOM-->>LM: Telegram nhóm cơ sở + Web Push
  else Đặt trực tiếp / OTA / Zalo
    Rec->>LOM: Tạo đặt chỗ mới + Tính theo bảng giá + Voucher
  end
  Note over LOM: Tự động tạo đơn Chờ xác nhận, giữ lịch & sinh 2 việc (Pre-arrival, Turnover blocked)
  Rec->>Rec: Liên hệ khách xác nhận & thu cọc (nếu có)
  Rec->>LOM: Ghi nhận thu tiền cọc -> Bấm Xác nhận đơn (confirmed)
  LM->>LOM: Phân công việc Chuẩn bị đón khách (booking_pre_arrival) cho Buồng phòng
  LOM-->>HK: Thông báo task_assigned (Web Push + Telegram)
  HK->>LOM: Dọn/kiểm tra phòng -> Tick checklist -> Hoàn thành
  Note over LOM,Rec: Đơn chuyển trạng thái Sẵn sàng nhận phòng
```

#### Các bước phối hợp chi tiết

| Bước | Bộ phận | Màn hình & Thao tác cụ thể | Thay đổi hệ thống | Đầu ra & Bàn giao |
|---:|---|---|---|---|
| 1A | Khách hàng / Website CMS | Khách chọn ngày, số khách, mã voucher và gửi đơn đặt phòng trên website. | DB tạo đơn `Chờ xác nhận (pending)` nguồn `website`, khóa `space_reservations`, tự sinh `booking_pre_arrival` (hạn `start_at - 2 giờ`) và `booking_post_checkout` (`Đang nghẽn`), đồng thời bắn thông báo `public_booking_created`. | Đơn xuất hiện ngay tại `Đặt chỗ & Nhận phòng` và `Hôm nay` của Lễ tân/Quản lý. |
| 1B | Lễ tân *(nếu khách đặt trực tiếp)* | Vào `Đặt chỗ & Nhận phòng` (hoặc `Tạo đặt chỗ nhanh` ở `Hôm nay`): nhập thông tin khách, chọn cơ sở/phòng, thời gian, bấm **`Tính theo bảng giá`** (nhập mã voucher nếu có) rồi lưu. *(Lưu ý: đơn loại `Sử dụng nội bộ` hoặc `Khóa để bảo trì` không sinh nhiệm vụ đón/trả khách).* | DB tạo đơn `Chờ xác nhận (pending)`, khóa lịch phòng và tự sinh 2 nhiệm vụ vận hành cho đơn khách lưu trú. | Chuyển sang Bước 2. |
| 2 | Lễ tân | Kiểm tra số điện thoại/yêu cầu đặc biệt của khách; gọi/nhắn xác nhận lịch và hướng dẫn đặt cọc (theo chính sách cơ sở). Khi nhận tiền, bấm **`Ghi nhận thu / hoàn tiền`** → chọn loại `Thu tiền cọc` (`deposit`), phương thức thanh toán và nhập **`Mã giao dịch / Chứng từ`**. | Sổ `booking_payments` ghi nhận giao dịch; `Trạng thái thanh toán` tự chuyển sang `Đã cọc` hoặc `Đã thanh toán đủ`. | Chuyển sang Bước 3. |
| 3 | Lễ tân | Bấm **`Xác nhận đơn`** (`Xác nhận`) trên thẻ đơn. | Đơn chuyển từ `Chờ xác nhận` sang `Đã xác nhận (confirmed)`. | Quản lý và Buồng phòng thấy nhiệm vụ chuẩn bị đón khách cần thực hiện. |
| 4 | Quản lý cơ sở | Mở `Nhiệm vụ & Công việc` (hoặc trên `Tổng quan hôm nay`): chọn nhiệm vụ **`Pre-arrival inspection & turnover`** (hệ thống tạo sẵn nhưng chưa có người nhận) → chọn `Người phụ trách` là nhân sự Buồng phòng phù hợp. | Hệ thống gán người làm và bắn thông báo `task_assigned` tới đúng nhân sự Buồng phòng. | Nhân sự Buồng phòng nhận việc trên app. |
| 5 | Buồng phòng | Mở `Việc của tôi hôm nay` → chạm vào phiếu chuẩn bị phòng → kiểm tra tiện nghi, điện nước, độ sạch phòng, tick toàn bộ `Danh sách kiểm tra` (nếu có) và bấm **`Hoàn thành`**. | Nhiệm vụ `booking_pre_arrival` chuyển `Hoàn thành`. | Lễ tân thấy phòng đạt trạng thái sẵn sàng để làm thủ tục `Nhận phòng`. |

#### 6 rào chắn kiểm tra trước khi Check-in (`booking_check_in_readiness`)
Hệ thống **chặn cứng nút `Nhận phòng`** nếu vi phạm bất kỳ điều kiện nào dưới đây:
1. Cơ sở đang không ở trạng thái `Đang hoạt động` (hoặc đơn thuộc loại `Khóa để bảo trì`).
2. Đơn chưa ở trạng thái `Đã xác nhận (confirmed)`.
3. Giữ chỗ `space_reservations` bị thiếu, hết hiệu lực hoặc không khớp thời gian/cơ sở.
4. Một trong các phòng của đơn đang `Đang bảo trì`, `Tạm ngưng`, `Đang có khách`, hoặc trạng thái vệ sinh chưa phải `Sạch`.
5. Phòng đang có khóa bảo trì hoặc sự cố `Nghiêm trọng (critical)` chưa giải quyết/đóng.
6. Nhiệm vụ `booking_pre_arrival` chưa `Hoàn thành` hoặc còn mục checklist chưa tick (áp dụng với mọi đơn ngoài `Sử dụng nội bộ`).

> **Lưu ý khi đổi phòng hoặc đổi ngày trước Check-in:** Nếu Lễ tân cập nhật lại phòng hoặc ngày đến/đi cho đơn đang `Chờ xác nhận`/`Đã xác nhận`, hệ thống tự động đặt lại nhiệm vụ `booking_pre_arrival` về `Cần làm` và bỏ tick checklist để Buồng phòng kiểm tra lại đúng phòng/ngày mới.

---

### QT-03: Nhận phòng (Check-in), Lưu trú, Yêu cầu Phát sinh & Hủy / No-show

- **Mục tiêu:** Đón khách đúng quy chuẩn an ninh và dịch vụ; xử lý minh bạch các thay đổi trong thời gian khách ở, hủy đơn hoặc khách không đến.
- **Điểm kích hoạt:** Khách đến nhận phòng, khách gửi yêu cầu phục vụ trong lúc lưu trú, hoặc khách báo hủy/quá giờ không đến.

```mermaid
flowchart TD
  A["Đơn Đã xác nhận + Phòng Sạch + Pre-arrival Hoàn thành"] --> B{"Khách có đến?"}
  B -->|"Có"| C["Lễ tân bấm Nhận phòng -> Đã nhận phòng"]
  C --> D["Phòng sang Đang có khách · Bảo vệ thấy tên khách hiện diện"]
  D --> E{"Phát sinh trong lưu trú?"}
  E -->|"Yêu cầu dịch vụ"| F["Lễ tân tạo việc Dịch vụ khách hàng hoặc báo Quản lý gán Buồng phòng/KTV"]
  E -->|"Giảm giá / điều chỉnh tiền"| G["Bị khóa với Lễ tân -> Chuyển Quản lý / Kế toán"]
  B -->|"Khách báo hủy / Không đến"| H["Lễ tân bấm Hủy / Khách không đến"]
  H --> I["DB giải phóng lịch phòng & tự hủy việc mở"]
  I --> J{"Đơn đã thu cọc/tiền?"}
  J -->|"Có"| K["Lễ tân báo Quản lý / Kế toán tạo giao dịch Hoàn tiền"]
  J -->|"Không"| L["Kết thúc quy trình"]
```

#### Các bước phối hợp chi tiết

| Tình huống | Bộ phận | Thao tác phối hợp trên hệ thống | Hiệu ứng & Rào chắn hệ thống |
|---|---|---|---|
| **Nhận phòng (`Check-in`)** | Lễ tân → Bảo vệ | Khi khách tới và đủ 6 điều kiện sẵn sàng, Lễ tân đối chiếu giấy tờ khách (cập nhật CCCD nếu cần), thu thêm tiền nếu thiếu và bấm **`Nhận phòng`**. | Đơn sang `Đã nhận phòng (checked_in)`; tất cả phòng của đơn sang `Đang có khách (occupied)`. Bảo vệ xem được tên khách và thời gian lưu trú để kiểm soát cổng/an ninh. |
| **Yêu cầu dịch vụ phát sinh** | Lễ tân ↔ Quản lý ↔ Buồng phòng / CTV | • Việc Lễ tân tự làm (giao chìa khóa, gửi đồ): tại `Công việc` bấm `Tạo nhiệm vụ`, chọn loại `Dịch vụ khách hàng`, hệ thống mặc định gán cho chính Lễ tân.<br/>• Việc cần bộ phận khác làm (thêm gối, dọn phụ, set up): Lễ tân nhắn Quản lý cơ sở tạo nhiệm vụ và phân công Buồng phòng / CTV. | Lễ tân chỉ được tạo task `Dịch vụ khách hàng` gán cho chính mình; mọi phân công chéo cho nhân sự khác do Quản lý cơ sở thực hiện. |
| **Đổi phòng / Giảm giá khi đang ở** | Lễ tân → Quản lý / Kế toán | Sau khi đã `checked_in`, không thể đổi danh sách phòng trên cùng đơn. Nếu cần phát sinh giảm giá hoặc giảm tổng tiền, Lễ tân trình Quản lý cơ sở hoặc Kế toán kiểm tra và cập nhật. | Database chặn thao tác đổi phòng sau check-in và chặn Lễ tân tự ý giảm tổng tiền / tăng giảm giá trên đơn `checked_in`. |
| **Hủy đơn (`cancelled`) / Khách không đến (`no_show`)** | Lễ tân → Kế toán / Quản lý → Bảo vệ / Buồng phòng | Quá hạn nhận phòng không liên lạc được hoặc khách báo hủy: Lễ tân bấm `Hủy` hoặc `Khách không đến`. Nếu màn hình báo *"Đơn đã phát sinh thanh toán/đặt cọc"*, Lễ tân gửi mã đơn + thông tin chuyển khoản của khách cho Quản lý/Kế toán. | Database lập tức giải phóng `space_reservations` để mở bán lại, hủy các nhiệm vụ chưa hoàn thành của đơn (giữ nguyên lịch sử việc đã xong). Quản lý/Kế toán xử lý giao dịch `Hoàn tiền (refund)`. |

---

### QT-04: Trả phòng (Check-out) & Quay vòng Dọn phòng (Turnover)

- **Mục tiêu:** Đảm bảo không thất thoát công nợ trước khi khách rời cơ sở và đưa phòng về trạng thái `Sạch` nhanh chóng, đúng quy trình kiểm tra hư hại/tiêu hao.
- **Điểm kích hoạt:** Đến giờ khách trả phòng hoặc khách báo trả phòng sớm.

```mermaid
sequenceDiagram
  autonumber
  actor Rec as Lễ tân
  participant LOM as LOM DB & Thông báo
  actor LM as Quản lý cơ sở
  actor HK as Buồng phòng
  actor MNT as Bảo trì (nếu có hỏng)

  Rec->>LOM: 1. Kiểm tra công nợ & thu đủ phần còn lại (TRƯỚC khi trả phòng)
  Rec->>LOM: 2. Bấm Trả phòng (checked_out)
  Note over LOM: Phòng -> Phòng trống + Cần dọn | Việc booking_post_checkout mở khóa (Cần làm)
  LOM-->>HK: 3. Thông báo booking_checkout_turnover (Web Push + Telegram)
  LM->>LOM: 4. Gán người phụ trách phiếu turnover (nếu chưa gán)
  HK->>HK: 5. Kiểm tra phòng, tài sản, minibar
  opt Phát hiện hỏng hóc
    HK->>LOM: Báo cáo sự cố (nếu cần)
    LOM-->>MNT: Bắn cảnh báo sự cố
  end
  opt Có tiêu hao vật tư kho
    HK->>LOM: Kho -> Ghi nhận sử dụng vật tư (consumption)
  end
  HK->>LOM: 6. Tick checklist phiếu turnover -> Bấm Hoàn thành
  Note over LOM: Phòng tự động chuyển sang Sạch
```

#### Các bước phối hợp chi tiết

| Bước | Bộ phận | Màn hình & Thao tác cụ thể | Thay đổi hệ thống | Đầu ra & Bàn giao |
|---:|---|---|---|---|
| 1 | Lễ tân | Mở chi tiết đơn trên `Đặt chỗ` hoặc `Hôm nay`: kiểm tra dòng `Đã thu / Còn lại`. Nếu còn dư nợ, thực hiện thu tiền **ngay trước khi trả phòng** (`Ghi nhận thu / hoàn tiền` → `Thanh toán`). Nếu khách rời gấp chưa kịp thanh toán, ghi nhận lý do vào ghi chú và báo ngay Quản lý/Kế toán thu bổ sung ở màn `Tài chính`. | Cập nhật số dư thực thu trên sổ `booking_payments`. *(Sau khi đơn chuyển `checked_out`, Lễ tân bị khóa quyền tạo thanh toán mới trên đơn đó).* | Đủ điều kiện đóng lưu trú. |
| 2 | Lễ tân | Bấm **`Trả phòng`**. | Đơn sang `Đã trả phòng (checked_out)`; toàn bộ phòng sang `Phòng trống` + `Cần dọn`; nhiệm vụ `booking_post_checkout` chuyển từ `Đang nghẽn` sang `Cần làm` (hạn `end_at + 1 giờ`); hệ thống gửi thông báo `booking_checkout_turnover`. | Buồng phòng và Quản lý nhận thông báo dọn phòng. |
| 3 | Quản lý cơ sở | Kiểm tra nhanh phiếu `Post-checkout housekeeping & space reset` trong `Nhiệm vụ & Công việc`; nếu chưa có người nhận thì gán nhân sự Buồng phòng trong ca. | Bắn thông báo `task_assigned` tới Buồng phòng được giao. | Buồng phòng tiếp nhận và vào phòng kiểm tra. |
| 4 | Buồng phòng | Kiểm tra toàn bộ phòng và đồ dùng: báo ngay cho Lễ tân nếu khách để quên đồ hoặc làm hỏng/mất tài sản; nếu có hỏng hóc kỹ thuật bấm **`Báo sự cố`**; nếu lấy vật tư tiêu hao từ kho bổ sung vào phòng, ghi nhận **`Ghi nhận sử dụng vật tư`** (`consumption`). | Ghi nhận tiêu hao kho nguyên tử; tạo phiếu bảo trì nếu có hư hỏng. | Phòng được dọn sạch và bổ sung đủ đồ. |
| 5 | Buồng phòng | Mở đúng phiếu `Post-checkout housekeeping & space reset` trên `Việc của tôi hôm nay` hoặc `Công việc` → tick đủ checklist → bấm **`Hoàn thành`**. | Nhiệm vụ chuyển `Hoàn thành`; hệ thống **tự động** cập nhật tất cả phòng của đơn về trạng thái `Sạch (clean)` (nếu không còn task buồng phòng mở nào khác). | Phòng sẵn sàng cho lượt đón khách kế tiếp. |

> **Rào chắn hệ thống:** Buồng phòng và Quản lý **không thể** bấm tay chuyển trạng thái vệ sinh sang `Sạch` ở màn hình `Phòng` khi phiếu `booking_post_checkout` chưa được hoàn thành. Phải hoàn thành đúng phiếu dọn phòng đó để giữ trọn vẹn nhật ký kiểm toán.

---

### QT-05: Báo cáo, Xử lý Sự cố Bảo trì & Kiểm soát Tài sản

- **Mục tiêu:** Mọi hư hỏng cơ sở vật chất và thiết bị được ghi nhận kịp thời, phòng hư hỏng nặng được chặn đặt trùng tự động, sửa chữa có nghiệm thu 2 lớp và hạch toán đủ chi phí.
- **Điểm kích hoạt:** Bất kỳ nhân sự vận hành nào phát hiện hư hỏng tại phòng, khu vực chung hoặc thiết bị/tài sản.

```mermaid
flowchart TD
  A["Phát hiện hỏng: Lễ tân / Buồng phòng / Bảo vệ / KTV / Quản lý"] --> B["Tạo phiếu tại Sự cố (hoặc Báo sự cố nhanh)"]
  B --> C{"Mức độ Nghiêm trọng?"}
  C -->|"Không (Thấp/Bình thường/Cao)"| D["Phiếu trạng thái Đã báo cáo + Tự tạo Task sửa chữa (hạn +1 ngày)"]
  C -->|"Có (Nghiêm trọng)"| E{"Phòng Đang có khách?"}
  E -->|"Không (Phòng trống)"| F["Phòng -> Đang bảo trì · Khóa lịch · Website CMS tự ẩn"]
  E -->|"Có (Đang có khách)"| G["Giữ đơn hiện tại · Chặn đặt mới/check-in kế tiếp · Lễ tân & Quản lý xử lý với khách"]
  D --> H["Quản lý phân loại / Phân công KTV (hoặc KTV tự nhận)"]
  F --> H
  G --> H
  H --> I["KTV bấm Bắt đầu xử lý (in_progress)"]
  I --> J["Sửa xong -> KTV bấm Đánh dấu đã giải quyết (resolved) + Nhập giải pháp & chi phí"]
  J --> K["Quản lý kiểm tra hiện trường -> Bấm Đóng phiếu (closed)"]
  K --> L["Nếu là lỗi Nghiêm trọng cuối cùng -> Phòng tự mở lại Đang hoạt động"]
  K --> M["Kế toán cập nhật / đối soát chi phí chứng từ thực tế"]
```

#### Các bước phối hợp chi tiết

| Bước | Bộ phận | Màn hình & Thao tác cụ thể | Thay đổi hệ thống | Đầu ra & Bàn giao |
|---:|---|---|---|---|
| 1 | Người phát hiện *(Lễ tân, Buồng phòng, Bảo vệ, Kỹ thuật, Quản lý)* | Mở `Sự cố` (hoặc nút **`Báo sự cố nhanh`** tại `Hôm nay`): chọn `Cơ sở`, `Không gian` (hoặc `Toàn bộ cơ sở`), `Thiết bị / Tài sản hỏng` (nếu có), chọn **`Mức độ nghiêm trọng`**, mô tả hiện tượng rõ vị trí. | Tạo phiếu `Đã báo cáo` + tự tạo 1 nhiệm vụ sửa chữa (hạn `+1 ngày`) + bắn thông báo `maintenance_reported` tới Quản lý & Bảo trì. Nếu KTV tự báo có thể chọn `tự nhận xử lý`. | Đội Bảo trì & Quản lý nắm thông tin ngay lập tức. |
| 2 | Lễ tân & Quản lý *(nếu `Nghiêm trọng` trên phòng đang có khách)* | Hệ thống vẫn giữ nguyên đơn `Đã nhận phòng` của khách hiện tại nhưng **chặn mọi đơn mới và check-in tiếp theo** trên phòng đó. Quản lý & Lễ tân đánh giá mức an toàn: sắp xếp đổi phòng (tạo đơn mới/điều chỉnh nếu còn phòng trống) hoặc hỗ trợ khách trong thời gian KTV xử lý gấp. | Bảo toàn lịch sử lưu trú và tránh mất dữ liệu sự cố. | Khách được thông báo phương án kịp thời; KTV tiếp cận phòng. |
| 3 | Quản lý cơ sở *(hoặc KTV tự nhận)* | Tại `Sự cố`: Quản lý bấm **`Phân công`** chọn Kỹ thuật viên tại đúng cơ sở (hoặc đóng thẳng nếu báo nhầm từ `Đã báo cáo`/`Đã phân loại` — hệ thống tự hủy task liên kết). | Phiếu chuyển `Đã phân công (assigned)` và bắn thông báo `maintenance_assigned` cho đúng KTV. | KTV nhận việc và chuẩn bị dụng cụ. |
| 4 | Bảo trì (KTV) | Bấm **`Bắt đầu xử lý`** khi bắt tay vào sửa. Nếu cần linh kiện/vật tư tiêu hao trong kho, ghi nhận **`Xuất sử dụng vật tư`** (`consumption`). Sau khi sửa xong, bấm **`Đánh dấu đã giải quyết`**, nhập **`Tóm tắt giải pháp *`** và **`Chi phí sửa chữa thực tế`** (nếu có hóa đơn lẻ). | Phiếu chuyển `Đã giải quyết (resolved)`. Nếu là sự cố `Nghiêm trọng` cuối cùng trên phòng, trạng thái vận hành phòng được tự khôi phục `Đang hoạt động` (nếu trước đó là `Đang hoạt động`). | Chờ Quản lý nghiệm thu và đóng phiếu. |
| 5 | Quản lý cơ sở | Kiểm tra thực tế tại phòng/thiết bị → bấm **`Đóng phiếu`** trên `Sự cố` và hoàn tất nghiệm thu. *(KTV không có quyền tự đóng phiếu để đảm bảo kiểm soát chéo).* | Phiếu chuyển `Đã đóng (closed)`. | Chuyển sang Kế toán đối soát chi phí (nếu phát sinh). |
| 6 | Bảo trì ↔ Quản lý / Kế toán *(liên quan `Tài sản & Thiết bị`)* | • KTV cập nhật tình trạng kỹ thuật của thiết bị (`Tốt`, `Cần chú ý`, `Hư hỏng`).<br/>• Khi thiết bị `Thất lạc`, `Đã thanh lý` hoặc cần cập nhật giá mua, bảo hành, nhà cung cấp: KTV báo Quản lý cơ sở hoặc Kế toán thực hiện. | Database khóa các trường tài chính & trạng thái thanh lý đối với KTV; khi tài sản đã `Đã thanh lý`, chỉ Admin/Owner/Kế toán được sửa dữ liệu tài chính và chỉ Owner/Admin được mở lại tình trạng. | Sổ tài sản khớp thực tế hiện trường và sổ sách. |

---

### QT-06: Cung ứng, Tiêu hao & Kiểm kê Vật tư tiêu hao

- **Mục tiêu:** Đảm bảo đồ dùng buồng phòng, vật tư bảo trì luôn đủ định mức tối thiểu tại cơ sở, ghi nhận tiêu hao minh bạch và không âm kho.
- **Điểm kích hoạt:** Nhập hàng mới từ nhà cung cấp, xuất tiêu hao trong ca dọn phòng/sửa chữa, hoặc cảnh báo tồn kho chạm ngưỡng tối thiểu.

```mermaid
flowchart LR
  ADM["Chủ sở hữu / Admin"] -->|"Tạo Nhóm & Danh mục vật tư chuẩn"| ITEM["Danh mục vật tư (base_unit cố định)"]
  LM["Quản lý cơ sở"] -->|"Tạo Kho lưu trữ & Định mức tối thiểu"| LOC["Điểm kho (Kho tổng / Tủ tầng / Quầy lễ tân)"]
  LM -->|"Nhập kho / Chuyển kho / Điều chỉnh / Hỏng mất"| STOCK["Số dư kho theo điểm (stock_balances)"]
  OPS["Buồng phòng · Lễ tân · Bảo trì"] -->|"Ghi nhận sử dụng (consumption) gắn Task/Booking/Space"| STOCK
  STOCK -->|"Tự động tính cảnh báo Sắp hết / Hết hàng"| ALERT["Cảnh báo định mức -> LM đặt bổ sung"]
  STOCK -->|"Lịch sử biến động"| ACC["Kế toán đối soát tại tab Đối soát kho"]
```

#### Các bước phối hợp chi tiết

| Bước | Bộ phận | Màn hình & Thao tác cụ thể | Thay đổi hệ thống | Đầu ra & Bàn giao |
|---:|---|---|---|---|
| 1 | Chủ sở hữu / Admin | Tại `Vật tư tiêu hao`: tạo `Nhóm phân loại` và `Danh mục vật tư` dùng chung toàn hệ thống (tên, mã, đơn vị tính gốc `baseUnit`, ngưỡng mặc định). | Vật tư sẵn sàng sử dụng tại tất cả cơ sở. *(Lưu ý: `Đơn vị tính` bị khóa sau khi đã phát sinh biến động).* | Quản lý cơ sở thiết lập điểm lưu trữ và định mức riêng. |
| 2 | Quản lý cơ sở | Tạo `Vị trí kho lưu trữ` (ví dụ: *Kho tổng*, *Tủ buồng phòng Tầng 2*, *Quầy lễ tân*), cài `Định mức Tồn kho Tối thiểu` cho cơ sở, và thực hiện **`Nhập kho`** (`stock_in`) khi nhận hàng từ nhà cung cấp hoặc **`Chuyển kho`** (`transfer`) ra tủ tầng. | Số dư `stock_balances` tăng tại kho đích, lưu vết `stock_movements`. Không thể ngưng hoạt động kho khi vẫn còn tồn > 0. | Kho sẵn sàng để bộ phận vận hành sử dụng. |
| 3 | Buồng phòng / Lễ tân / Bảo trì | Khi lấy đồ dùng tiêu hao cho khách/phòng/sửa chữa, vào `Kho` (hoặc `Ghi nhận sử dụng vật tư` tại `Hôm nay`): chọn mặt hàng, kho nguồn, số lượng và lý do (gắn mã phòng/đơn/công việc nếu có). | Ghi nhận biến động loại `Sử dụng buồng phòng / vận hành (consumption)` và trừ tồn kho nguyên tử (chặn nếu vượt số dư hiện có). | Tồn kho phản ánh đúng thực tế ca làm việc. |
| 4 | Quản lý cơ sở & Kế toán | Khi màn hình báo `Sắp hết` / `Hết hàng`, Quản lý lên kế hoạch nhập hàng. Định kỳ kiểm kê: Quản lý thực hiện `Điều chỉnh tăng/giảm`, `Hư hỏng`, `Thất thoát` (bắt buộc ghi rõ **`Lý do / Diễn giải`**). Kế toán đối soát toàn bộ các dòng điều chỉnh/hao hụt tại `Tài chính` → `Đối soát kho` và xuất CSV. | Nhật ký kho và tài chính khớp số liệu kiểm kê thực tế. | Chốt báo cáo vật tư kỳ. |

---

### QT-07: Thu chi, Hoàn tiền, Đối soát Tài chính & Quản trị Tài khoản / Bảo mật

- **Mục tiêu:** Mọi dòng tiền thu, hoàn, chi phí sửa chữa và giá trị tài sản được ghi nhận minh bạch trên sổ cái bất biến; quyền truy cập của nhân sự được cấp đúng và thu hồi tức thời khi thay đổi công việc.
- **Điểm kích hoạt:** Phát sinh thu/hoàn tiền đơn đặt chỗ, kết thúc ngày/tháng tài chính, tiếp nhận nhân sự mới hoặc nhân sự nghỉ việc/đổi cơ sở.

#### 7A. Chu trình Thu chi & Đối soát Tài chính

```mermaid
flowchart LR
  REC["Lễ tân"] -->|"Đơn còn mở: Thu cọc / Thanh toán"| LED["Sổ thu chi (booking_payments)"]
  LM_ACC["Quản lý cơ sở / Kế toán"] -->|"Hoàn tiền (refund) · Điều chỉnh · Thu bổ sung sau đóng đơn"| LED
  MNT["Bảo trì"] -->|"Nhập chi phí dự kiến khi Giải quyết"| COST["Chi phí phiếu bảo trì"]
  LM_ACC -->|"Kiểm tra chứng từ & cập nhật chi phí (Kế toán/Admin sửa được sau khi Đóng)"| COST
  LED --> FIN["Tài chính (4 tab) & Xuất CSV"]
  COST --> FIN
  STK["Biến động Kho điều chỉnh/hao hụt"] --> FIN
```

| Nghiệp vụ tài chính | Ai được thao tác | Quy định & Rào chắn hệ thống |
|---|---|---|
| **Thu cọc (`deposit`) & Thanh toán (`payment`)** | Chủ sở hữu, Admin, Quản lý cơ sở, Kế toán, Lễ tân | Lễ tân **chỉ** thu được khi đơn chưa kết thúc (`pending`, `confirmed`, `checked_in`). Luôn nhập `Phương thức` và `Mã giao dịch / Chứng từ` (với chuyển khoản/thẻ/OTA). |
| **Hoàn tiền (`refund`) & Điều chỉnh (`adjustment`)** | Chủ sở hữu, Admin, Quản lý cơ sở, Kế toán | Lễ tân **không** được tạo giao dịch hoàn tiền hoặc điều chỉnh. Số tiền hoàn không được vượt quá `Thực thu ròng` của đơn. |
| **Thu bổ sung sau khi đã `Trả phòng`** | Chủ sở hữu, Admin, Quản lý cơ sở, Kế toán | Thực hiện tại `Tài chính` → tab `Đặt phòng & Công nợ` (lọc `Chỉ xem còn nợ / cần hoàn`). |
| **Cập nhật chi phí sửa chữa bảo trì** | Chủ sở hữu, Admin, Quản lý cơ sở, Kế toán *(KTV chỉ nhập lúc `Đánh dấu đã giải quyết`)* | Khi sự cố đã `Đã đóng (closed)`, Quản lý cơ sở bị khóa sửa chi phí; chỉ **Kế toán, Admin, Chủ sở hữu** được chỉnh theo hóa đơn thực tế tại `Tài chính` → `Bảo trì & Tài sản`. |
| **Đối soát cuối kỳ & Xuất chứng từ** | Kế toán, Quản lý cơ sở, Chủ sở hữu, Admin | Rà soát đủ 4 tab tại `Tài chính`: `Đặt phòng & Công nợ`, `Sổ thu chi`, `Bảo trì & Tài sản`, `Đối soát kho`; bấm `Xuất CSV` lưu hồ sơ kế toán; kiểm tra biến động bất thường trên `Nhật ký hoạt động`. |

#### 7B. Chu trình Quản trị Nhân sự, Cấp & Thu hồi Tài khoản

1. **Cấp tài khoản nhân sự mới (Chỉ Chủ sở hữu / Admin):**
   - Quản lý cơ sở đề xuất thông tin (họ tên, email đăng nhập riêng, SĐT, vai trò, cơ sở làm việc).
   - Chủ sở hữu/Admin vào `Nhân sự & Phân công` → `Thêm nhân sự mới` → bật **`Cho phép đăng nhập`**, tạo mật khẩu tạm mạnh **từ 12 ký tự** (tối đa 72 byte UTF-8) và gửi **riêng tư trực tiếp** cho nhân sự (tuyệt đối không gửi mật khẩu lên nhóm chat chung).
   - *(Lưu ý quyền cao nhất: chỉ `owner` được cấp/chỉnh sửa tài khoản vai trò `owner` hoặc `admin`).*
2. **Kích hoạt lần đầu của nhân sự:**
   - Nhân sự đăng nhập tại ứng dụng → hệ thống tự chặn tại màn hình **`Đổi mật khẩu`** (`must_change_password`), bắt buộc tự đặt mật khẩu riêng ≥ 12 ký tự mới xem được dữ liệu.
   - Nhân sự thực hiện ngay: cài đặt PWA ra màn hình chính điện thoại + bấm biểu tượng **`Chuông (Cài đặt thông báo)`** → **`Bật thông báo trên máy này`** (xem [Sổ tay Buồng phòng/Bảo trì](./sop/PLAYBOOK_HOUSEKEEPING_MAINTENANCE.md)).
3. **Điều chuyển / Đổi vai trò / Nghỉ việc hoặc Lộ tài khoản:**
   - Khi nghỉ việc hoặc nghi ngờ lộ mật khẩu: Chủ sở hữu/Admin vào hồ sơ nhân sự chọn **`Ngưng hoạt động`** (hoặc **`Đặt lại mật khẩu tài khoản đã liên kết`**). Hệ thống lập tức khóa Auth và xóa sạch toàn bộ phiên đăng nhập `auth.sessions` hiện hành.
   - Quy tắc bất biến: không thể tự ngưng hoạt động chính mình và không thể khóa/xóa `Chủ sở hữu` cuối cùng của tổ chức.

---

## Phần IV — Thông báo Tự động, Nhịp Vận hành Ngày, SLA & Leo thang

### 4.1. Ma trận 5 Sự kiện Thông báo Tự động (Web Push & Telegram)

| Mã sự kiện | Thời điểm kích hoạt | Đối tượng nhận Web Push cá nhân | Kênh Telegram | Hành động tiếp theo |
|---|---|---|---|---|
| `public_booking_created` | Khách gửi đơn mới từ website/CMS | Chủ sở hữu, Admin, Quản lý cơ sở, Lễ tân | Nhóm Telegram cơ sở | Lễ tân kiểm tra đơn, liên hệ khách & thu cọc |
| `booking_checkout_turnover` | Lễ tân bấm `Trả phòng` (`checked_out`) | Buồng phòng, Quản lý cơ sở, Chủ sở hữu, Admin | Nhóm Telegram cơ sở | Quản lý gán việc (nếu chưa gán), Buồng phòng dọn phòng & hoàn tất turnover |
| `task_assigned` | Giao nhiệm vụ mới hoặc đổi người phụ trách | Đúng nhân sự được gán (`assigned_to_person_id`) | Nhóm Telegram cơ sở | Nhân sự được giao mở `Việc của tôi hôm nay` kiểm tra hạn & bắt đầu |
| `maintenance_reported` | Có phiếu sự cố bảo trì mới | Chủ sở hữu, Admin, Quản lý cơ sở, Bảo trì | Nhóm Telegram cơ sở | Quản lý phân loại/phân công (hoặc KTV tự nhận); ưu tiên gấp nếu `Nghiêm trọng` |
| `maintenance_assigned` | Phân công hoặc đổi KTV xử lý sự cố | Đúng Kỹ thuật viên được giao | Nhóm Telegram cơ sở | KTV tiếp cận hiện trường và bấm `Bắt đầu xử lý` |

> **Nguyên tắc cô lập thông báo:** Mỗi cơ sở cấu hình 1 nhóm Telegram riêng (hỗ trợ Topic/Thread ID) tại nút **Chuông → `Cài đặt thông báo`**. Giữ tắt tùy chọn *Mặc định dự phòng toàn tổ chức* nếu các cơ sở vận hành độc lập để tránh bắn nhầm tin giữa các chi nhánh.

### 4.2. Nhịp Vận hành Chuẩn trong Ngày (Daily Cadence)

*(Khung giờ tham chiếu theo giờ nhận/trả phòng chuẩn `14:00` / `12:00` tại múi giờ `Asia/Ho_Chi_Minh`, có thể điều chỉnh theo đặc thù từng cơ sở.)*

| Khung giờ | Nhịp vận hành | Bộ phận chủ trì | Đầu việc bắt buộc trên LOM |
|---|---|---|---|
| **07:30 – 09:00** | **Khởi ca sáng & Giao ban 10 phút** | Quản lý cơ sở, Lễ tân, Buồng phòng, Bảo trì | Rà `Tổng quan hôm nay`: kiểm tra lượt đến/đi trong ngày, nhiệm vụ quá hạn, sự cố còn mở, phòng `Cần dọn`, cảnh báo tồn kho; gán hết các phiếu `Pre-arrival` và `Turnover` chưa có người nhận. |
| **11:30 – 14:30** | **Cao điểm Check-out (`12:00`) & Check-in (`14:00`)** | Lễ tân ↔ Buồng phòng ↔ Bảo trì | Lễ tân thu đủ tiền & làm `Trả phòng` đúng hạn → Buồng phòng dọn turnover & hoàn tất phiếu `Pre-arrival` cho khách chiều → Bảo vệ nắm danh sách khách mới nhận phòng. |
| **17:30 – 21:30** | **Ca tối & Bàn giao Bảo vệ đêm** | Lễ tân, Bảo vệ, Quản lý cơ sở | Xử lý khách check-in muộn, rà soát yêu cầu khách, xử lý đơn `Chờ xác nhận` phát sinh buổi chiều; Lễ tân bàn giao danh sách khách `Đang lưu trú` cho Bảo vệ trực đêm. |
| **21:30 – 22:00** *(hoặc 09:00 sáng hôm sau)* | **Khóa sổ đối soát ngày** | Lễ tân, Quản lý cơ sở, Kế toán | Đối chiếu tiền mặt/chuyển khoản thực tế với sổ `Sổ thu chi` (`booking_payments`), kiểm tra đơn `Đã trả phòng` còn dư nợ hoặc đơn hủy chưa hoàn tiền; đối chiếu sổ dự phòng (trong giai đoạn Pilot). |

### 4.3. Bảng SLA Mục tiêu (Đề xuất Chuẩn vận hành)

> *Ghi chú: Các mốc thời gian dưới đây được thiết lập phù hợp với nhịp vận hành chuẩn của The 18th Place và có nhãn **[Điều chỉnh theo cơ sở]** để Ban Quản lý tinh chỉnh theo quy mô từng chi nhánh.*

| Hạng mục phối hợp | Bộ phận chịu trách nhiệm | Mục tiêu SLA *(Điều chỉnh theo cơ sở)* | Điểm kiểm chứng trên hệ thống |
|---|---|---|---|
| Xử lý đơn đặt từ Website/CMS (`pending`) | Lễ tân | **≤ 15 phút** (trong giờ trực 08:00–22:00) / **≤ 08:30 sáng hôm sau** (đơn đêm) | Thời gian từ `createdAt` đến lúc chuyển `Đã xác nhận` hoặc `Đã hủy` |
| Phân công phiếu `Pre-arrival` & `Turnover` chưa gán | Quản lý cơ sở | **≤ 15 phút** kể từ khi đơn `confirmed` hoặc ngay khi khách `checked_out` | Phiếu có `Người phụ trách` trong `Nhiệm vụ & Công việc` |
| Hoàn tất chuẩn bị phòng trước khách đến (`Pre-arrival`) | Buồng phòng | Hoàn tất **trước giờ nhận phòng tối thiểu 2 giờ** (khớp hạn mặc định `start_at - 2 giờ`) | Phiếu `booking_pre_arrival` đạt `Hoàn thành` & phòng `Sạch` |
| Quay vòng dọn phòng hậu trả phòng (`Turnover`) | Buồng phòng | **≤ 60 phút** sau khi Lễ tân bấm `Trả phòng` (khớp hạn `end_at + 1 giờ`) | Phiếu `booking_post_checkout` đạt `Hoàn thành` & phòng về `Sạch` |
| Phân công & Tiếp cận sự cố `Nghiêm trọng (critical)` | Quản lý cơ sở & Bảo trì | Phân công/tự nhận **≤ 15 phút** · Tiếp cận hiện trường **≤ 30 phút** | Phiếu chuyển `Đang thực hiện` và có phương án xử lý ban đầu |
| Nghiệm thu & Đóng phiếu sự cố `Nghiêm trọng` | Quản lý cơ sở | **≤ 2 giờ** sau khi KTV bấm `Đánh dấu đã giải quyết` | Phiếu chuyển `Đã đóng` và phòng khôi phục `Đang hoạt động` |
| Xử lý sự cố mức `Cao` / `Bình thường` / `Thấp` | Bảo trì & Quản lý | `Cao`: **≤ 4 giờ** · `Bình thường`: **≤ 24 giờ** · `Thấp`: **≤ 72 giờ** | Phiếu chuyển `Đã giải quyết` → `Đã đóng` |
| Hoàn tiền đơn hủy (`refund`) & Đối soát công nợ | Kế toán / Quản lý | Hoàn tất lệnh hoàn tiền & ghi nhận trên LOM trong **≤ 24–48 giờ làm việc** | Giao dịch `Hoàn tiền` có mã tham chiếu trên `Sổ thu chi` |
| Cập nhật tin/ảnh phòng mới lên CMS sau khi mở bán | Quản trị CMS | **≤ 24 giờ** kể từ khi nhận bàn giao mã phòng từ LOM | Trang `/phong/[slug]` xuất bản đầy đủ ảnh, mô tả, SEO |
| Thu hồi tài khoản khi nhân sự nghỉ việc/lộ mật khẩu | Chủ sở hữu / Admin | **≤ 15 phút** kể từ khi có yêu cầu khẩn | Trạng thái nhân sự chuyển `Ngưng hoạt động` trên `Nhân sự` |

### 4.4. Ma trận Leo thang & Ứng phó Sự cố Đặc biệt

#### A. Bậc Leo thang khi Vướng Quy trình hoặc Trễ SLA

| Cấp độ | Tình huống điển hình | Đầu mối xử lý tức thời | Thời gian leo thang lên cấp trên |
|---|---|---|---|
| **Cấp 1 — Tại chỗ** | Khách đến sớm khi phòng chưa xong `Pre-arrival`; thiếu đồ dùng nhỏ trong phòng; đơn cần đổi giờ check-out | Lễ tân ↔ Buồng phòng phối hợp trực tiếp hoặc báo Quản lý cơ sở | Ngay lập tức nếu sát giờ khách đến < 30 phút |
| **Cấp 2 — Quản lý cơ sở** | Sự cố `Cao`/`Nghiêm trọng` khi đang có khách; quá SLA dọn phòng > 60 phút; khách yêu cầu giảm giá sau check-in; tồn kho hết hàng đột xuất | **Quản lý cơ sở** quyết định đổi phòng, điều chuyển nhân sự hoặc phê duyệt điều chỉnh giá | Báo cáo Chủ sở hữu nếu không còn phòng trống để đổi hoặc phát sinh bồi hoàn lớn |
| **Cấp 3 — Chuyên môn chéo** | Lệch sổ thu chi / hoàn tiền quá hạn; hóa đơn sửa chữa lớn phát sinh sau đóng phiếu; mất/thanh lý tài sản giá trị cao | **Kế toán** ↔ **Quản lý cơ sở** ↔ **Admin/Chủ sở hữu** | Trong ngày làm việc |
| **Cấp 4 — Khẩn cấp Hệ thống / Bảo mật (P0)** | Nghi ngờ lộ tài khoản; lỗi trùng lịch phòng, lệch số dư kho/tiền hoặc rò quyền cơ sở; website đặt phòng bán nhầm phòng đang đóng | **Chủ sở hữu / Admin** + Nhóm Kỹ thuật | **Ngay lập tức (< 15 phút)** |

#### B. Quy trình Ứng phó Mất mạng, Lỗi P0 & Đóng bán Khẩn cấp

1. **Khi mất mạng Wi-Fi/4G tại cơ sở (PWA Offline):**
   - Ứng dụng hiện banner *"Đang mất kết nối mạng — chỉ xem được dữ liệu đã tải"*. Nhân sự **không bấm lưu liên tục** khi mất mạng; dùng tạm bản ghi giấy/sổ ca để ghi giờ check-in/out hoặc đồ tiêu hao, sau khi có mạng lại phải kiểm tra tải lại dữ liệu mới nhất rồi mới nhập bổ sung lên LOM.
2. **Khi nghi ngờ lỗi hệ thống nghiêm trọng (P0 — lệch tiền, âm kho, trùng lịch, rò quyền):**
   - Dừng ngay thao tác trên màn hình đang lỗi.
   - Chụp ảnh màn hình, ghi lại thời điểm xảy ra và mã ngắn đơn/phiếu (`#XXXXXX`).
   - Chuyển sang quy trình ghi nhận dự phòng (sổ/sheet song song) để không gián đoạn đón khách và báo ngay Quản lý/Chủ sở hữu kiểm tra `Nhật ký hoạt động` cùng bộ phận kỹ thuật.
3. **Khi cần ngưng nhận đơn trực tuyến khẩn cấp (sự cố điện/nước toàn khu, bảo trì diện rộng, sai cấu hình giá):**
   - Chủ sở hữu / Admin / Quản lý cơ sở vào `Cơ sở vật chất` (hoặc `Không gian & Phòng`) → tắt ngay nút **`Mở đặt phòng trực tuyến (Public API)`** (hoặc nút mở bán từng phòng). Website CMS lập tức ẩn phòng và trả `404` trong vòng vài giây mà không làm mất bài viết đã biên tập.
