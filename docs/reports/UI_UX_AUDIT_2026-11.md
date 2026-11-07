# LOM — Audit UI/UX (11/2026)

Ngày: 2026-11-06 · Phạm vi theo kế hoạch đã duyệt: ưu tiên **Lễ tân (máy tính/tablet)** và **Buồng phòng (điện thoại)**; chỉ sửa lỗi và tính nhất quán (không đổi nhận diện); công cụ audit được giữ trong repo; có giai đoạn kiểm chứng với nhân viên thật (phụ lục B).

## 1. Cách làm và bằng chứng

Khác các đợt audit responsive trước (chỉ đọc mã), đợt này **render giao diện thật trên Chromium**:

- **Harness** `audit/`: trang chỉ dùng khi phát triển, render đúng `MainRouter`/`AppShell` với dữ liệu mẫu thực tế (2 cơ sở, 30 không gian, ~70 đặt phòng, công việc, sự cố, tài sản, kho, nhật ký), lọc theo cơ sở được giao như RLS. Đồng hồ cố định 06/11/2026 09:30.
- **Quét tự động** `scripts/ui-audit.mjs`: 354 màn hình (6 vai trò × 19 màn hình × điện thoại 390 / tablet 768 / máy tính 1280, cùng các màn đăng nhập/đổi mật khẩu/lỗi) — ảnh chụp, **axe-core WCAG 2.2 AA**, vùng chạm, tràn ngang. Kết quả gộp: [`ui-audit-2026-11/automated-summary.md`](ui-audit-2026-11/automated-summary.md).
- **Đi thử theo vai trò** `scripts/ui-walkthrough.mjs`: 17 luồng (đăng nhập, đổi mật khẩu, việc buồng phòng, phòng, vật tư, sự cố, menu; nhận/trả phòng, tạo đặt phòng, danh sách, lịch; tổng quan quản lý; nhân sự), ảnh chụp từng bước.
- **Thao tác tay**: bàn phím (Tab, Esc, focus trong modal), đọc mã các điểm nghi vấn.

Chạy lại: `node scripts/ui-audit.mjs` và `node scripts/ui-walkthrough.mjs` (kết quả vào `ui-audit-output/`, không commit).

**Giới hạn:** dữ liệu mẫu, không phải Supabase thật; không thay được việc quan sát nhân viên dùng thật (phụ lục B).

## 2. Tổng quan

| Hạng | Số phát hiện | Ý nghĩa |
|---|---|---|
| P0 | 0 | Chặn công việc / sai dữ liệu |
| P1 | 10 | Gây nhầm lẫn hoặc tốn thao tác ở việc hằng ngày, hoặc vi phạm WCAG mức A |
| P2 | 9 | Khó chịu, thiếu nhất quán, hoặc vi phạm WCAG mức AA |
| P3 | 4 | Cải thiện nhỏ |

**Điểm tốt:** 0 lỗi runtime trên 354 màn hình; 0 trường hợp tràn ngang; menu ngăn kéo trên điện thoại hoạt động tốt; modal vừa khung màn hình; giao diện có phong cách thống nhất, chữ tiếng Việt hiển thị đúng; focus bàn phím vẫn thấy được (viền mặc định của trình duyệt).

**Kết quả axe-core (WCAG 2.2 AA):**

| Quy tắc | Mức | Số màn hình | Nguyên nhân chính |
|---|---|---|---|
| `color-contrast` | serious | 342/354 | Chữ phụ `text-slate-400` cỡ 10–12px (2,6:1); mã phòng `slate-300` (1,5:1); nút "Trả phòng" chữ trắng nền cam (3,2:1) |
| `select-name` | critical | 129 | Ô chọn bộ lọc không có tên |
| `button-name` | critical | 114 | Nút logo về trang chủ trên điện thoại không có tên |
| `scrollable-region-focusable` | serious | 34 | Khung cuộn `max-h-[380px]` ở Today không vào được bằng bàn phím |
| `label` | critical | 6 | Ô nhập ở màn đăng nhập / đổi mật khẩu không gắn nhãn |

**Sau khi sửa nhóm A–C (2026-11-07):** chạy lại `scripts/ui-audit.mjs` trên cùng 354 màn hình — `select-name`, `button-name`, `label` và `scrollable-region-focusable` về **0**; còn lại `color-contrast` (342 màn hình, thuộc nhóm D). Đã kiểm thử bàn phím: mở hộp thoại thì focus vào hộp thoại, Tab không ra ngoài, Esc trả focus về nút đã mở; Tab đầu tiên trên mọi trang là "Bỏ qua tới nội dung".

**Sau khi sửa nhóm D–F (2026-11-07):** axe-core trên 354 màn hình **không còn vi phạm nào** (kể cả `color-contrast`, trước đó 342 màn hình); không còn vùng chạm dưới 24px, không tràn ngang; mọi bước trong `scripts/ui-walkthrough.mjs` chạy được và không còn hộp thoại `alert()`. Chưa làm: gom ~87 chuỗi viết thẳng trong mã vào `vi.ts` (U16, chỉ ảnh hưởng bảo trì mã, không thay đổi giao diện).

## 3. Phát hiện

### P1

**U1 — Mã kỹ thuật (UUID) hiện ra cho người dùng.**
Bảng Đặt phòng in nguyên `bk.id` làm "Mã đặt chỗ" (`BookingsView.tsx:282`); thẻ sự cố ở Bảo trì và Today dùng `issue.id` làm tiêu đề (`MaintenanceView.tsx:196`, `TodayView.tsx:494`). Với dữ liệu thật đây là chuỗi 36 ký tự vô nghĩa, chiếm chỗ và không đọc được qua điện thoại.
→ Đặt phòng: mã ngắn dễ đọc (ví dụ 6 ký tự cuối, in hoa); sự cố: tiêu đề = tên phòng/khu vực + dòng đầu mô tả.

**U2 — Trạng thái hiện chữ tiếng Anh.** `paid`, `partial`, `pending`, `inquiry` hiện nguyên văn ([ảnh 05](ui-audit-2026-11/05-reception-bookings-desktop.png)) vì `vi.statuses` dùng khoá `fully_paid`/`deposit_paid` trong khi dữ liệu dùng `paid`/`partial`, và thiếu `pending`/`inquiry`.
→ Bổ sung khoá đúng; thêm test bảo đảm mọi giá trị enum đều có bản dịch.

**U3 — Đơn vị tiền "($)" trong khi hệ thống dùng VND.** "Đơn giá theo đêm / giờ ($)", "Phí vệ sinh ($)", giá trị mặc định 500 và 50 ([ảnh 06](ui-audit-2026-11/06-reception-new-booking-desktop.png)); tương tự ở tài sản (`vi.ts:217-219, 404`, `BookingsView.tsx:537`). Rủi ro nhập nhầm giá 500 đồng.
→ Đổi thành "(₫)", bỏ giá trị mặc định vô nghĩa, định dạng nghìn khi nhập.

**U4 — Nhân viên chỉ thuộc một cơ sở vẫn mở app ở "Tất cả cơ sở (Toàn hệ thống)".** Bảng trạng thái phòng chỉ có trong không gian cơ sở, không có trong menu chung ([ảnh 02](ui-audit-2026-11/02-housekeeping-menu-phone.png)). Buồng phòng muốn đánh dấu phòng sạch phải tự đổi cơ sở trước, rồi mới thấy mục Phòng.
→ Tự chọn cơ sở khi người dùng chỉ được giao một cơ sở; nhãn bộ chọn phản ánh đúng phạm vi.

**U5 — Màn hình đầu của buồng phòng/kỹ thuật là danh sách lối tắt, không phải việc cần làm.** "Trung tâm điều hành vận hành" chỉ có các thẻ dẫn tới màn khác, kèm chữ khó hiểu ("workflow", "đã được tối thiểu hóa theo vai trò") ([ảnh 01](ui-audit-2026-11/01-housekeeping-home-phone.png)).
→ Hiện thẳng "Việc của tôi hôm nay" (công việc được giao, hạn trong ngày, theo thứ tự) và "Phòng cần dọn".

**U6 — Modal dùng chung không quản lý focus** (WCAG 2.4.3). Đã kiểm thử bằng bàn phím: mở "Tạo đặt chỗ mới" thì focus vẫn ở nút đã bấm, Tab đầu tiên đi **ra ngoài** hộp thoại, Esc xong focus rơi vào chỗ khác. Người dùng bàn phím/trình đọc màn hình bị lạc.
→ Đưa focus vào ô đầu tiên, giữ Tab trong hộp thoại, trả focus về nút mở khi đóng (giống menu ngăn kéo đã làm).

**U7 — Nhãn không gắn với ô nhập; bộ lọc không có tên** (WCAG 1.3.1, 4.1.2 — mức A). Chỉ form Nhân sự dùng `htmlFor`; bấm vào nhãn không focus ô nhập, trình đọc màn hình không đọc được tên trường. axe báo `select-name` trên 129 màn hình và `label` ở màn đăng nhập/đổi mật khẩu.
→ Gắn `label`↔`id` cho mọi form; `aria-label` cho ô tìm kiếm/bộ lọc.

**U8 — Nút logo về trang chủ không có tên trên điện thoại** (WCAG 4.1.2, 114 màn hình): ảnh `alt=""` và chữ bị ẩn ở màn hình nhỏ.
→ `aria-label="Về Tổng quan hôm nay"`.

**U9 — Danh sách đặt phòng trên điện thoại là bảng cuộn ngang** ([ảnh 08](ui-audit-2026-11/08-reception-bookings-phone.png)): trạng thái, thanh toán và nút Nhận/Trả phòng nằm ngoài màn hình.
→ Dưới `md` hiển thị dạng thẻ: khách, phòng, ngày, trạng thái và nút thao tác chính.

**U15 — Hoàn thành công việc bị từ chối mà không có thông báo nào.** Với công việc chuẩn bị đón khách hoặc dọn phòng sau trả phòng, database (`complete_task_with_operations`) từ chối hoàn thành khi checklist còn mục chưa tích. Giao diện vẫn cho bấm "Hoàn thành", vì `canCompleteTask` chỉ kiểm tra checklist cho việc sau trả phòng, không kiểm tra việc chuẩn bị đón khách. Sau khi xác nhận, modal vẫn mở và **không hiện lỗi**: lỗi chỉ hiện ở đầu trang, bị lớp phủ của modal che mất ([ảnh 10](ui-audit-2026-11/10-housekeeping-complete-rejected-phone.png)). Nếu thấy được, đó cũng là câu tiếng Anh thô của database ("pre-arrival preparation checklist is incomplete"). Buồng phòng sẽ tưởng app bị treo.
→ Khoá nút và ghi rõ "Còn 2/3 mục chưa xong" khi checklist chưa đủ (cho cả hai loại việc); hiện lỗi ngay trong modal; dịch thông báo của database sang tiếng Việt.

### P2

**U10 — Độ tương phản thấp** (342/354 màn hình, WCAG 1.4.3): chữ phụ `slate-400` (2,6:1), mã phòng `slate-300` (1,5:1), nút "Trả phòng" trắng/cam (3,2:1), nhãn xanh `emerald-600` cỡ nhỏ (3,7:1).
→ Chữ phụ dùng `slate-500`; mã dùng `slate-500`; nút cam dùng tông đậm hơn; kiểm lại bằng axe.

**U11 — Chữ quá nhỏ**: 79 chỗ dùng cỡ 10–11px, nhiều nhất ở nhãn, mã và thời gian — khó đọc trên điện thoại ngoài ánh sáng.
→ Tối thiểu 12px cho thông tin cần đọc; 10–11px chỉ cho nhãn trang trí.

**U12 — Vùng chạm nhỏ**: ô tích checklist 16×16px (tới 31 ô/màn ở Công việc trên điện thoại).
→ Cả dòng checklist là vùng chạm ≥ 44px (nhãn bao ô tích).

**U13 — Thông báo dùng `alert()` của trình duyệt** cho lỗi/cảnh báo nhận–trả phòng (`BookingsView.tsx:176-178`, `TodayView.tsx:112`); thông báo kiểm tra form là bong bóng mặc định "Please fill out this field." bằng tiếng Anh ([ảnh 06](ui-audit-2026-11/06-reception-new-booking-desktop.png)).
→ Thông báo trong trang bằng tiếng Việt, đặt cạnh thao tác; tự kiểm tra form và báo lỗi theo từng trường.

**U14 — Form đặt phòng**: email là trường bắt buộc (khách vãng lai thường không có); giờ nhận phòng mặc định là "bây giờ" thay vì giờ nhận phòng mặc định của cơ sở (14:00).
→ Email tuỳ chọn; mặc định theo `defaultCheckInTime`/`defaultCheckOutTime` của cơ sở.

**U16 — Không nhất quán modal và lời văn**: 4 modal Kho và modal Vật tư vận hành tự viết thay vì dùng `Modal` chung (khác cách đóng/cuộn/focus); ~87 chuỗi tiếng Việt viết thẳng trong mã ngoài `vi.ts`; thuật ngữ tiếng Anh lẫn vào giao diện: "consumption", "checkout", "turnover", "workflow", "(Inventory)" ([ảnh 03](ui-audit-2026-11/03-housekeeping-spaces-phone.png), [04](ui-audit-2026-11/04-housekeeping-consumption-phone.png)).
→ Chuyển về `Modal` chung; gom chuỗi vào `vi.ts`; dùng thuật ngữ tiếng Việt thống nhất.

**U17 — Lịch**: không có chú giải màu (tím/vàng là gì); chữ "Trống" ở mọi ô trống gây nhiễu; tên khách dài làm hàng rất cao ([ảnh 07](ui-audit-2026-11/07-reception-calendar-desktop.png)).
→ Chú giải màu theo trạng thái; ô trống để trống; cắt tên dài kèm tooltip.

**U18 — Thẻ phòng trên điện thoại**: khối ảnh trống cao ~120px khi phòng chưa có ảnh; mỗi thẻ cao gần nửa màn hình, 19 phòng phải cuộn rất dài; có thể hiện đồng thời "Vệ sinh: Sạch sẽ" và cảnh báo "đang chờ vệ sinh sau checkout" ([ảnh 03](ui-audit-2026-11/03-housekeeping-spaces-phone.png)).
→ Bỏ khối ảnh trống; chế độ danh sách gọn cho buồng phòng; một trạng thái duy nhất khi hai nguồn mâu thuẫn.

**U19 — Khung cuộn ở Today không vào được bằng bàn phím** (axe `scrollable-region-focusable`, 34 màn hình).
→ `tabIndex={0}` + `aria-label` cho khung cuộn, hoặc bỏ giới hạn chiều cao.

### P3

**U20 — Không có lối tắt "Bỏ qua tới nội dung"**: 10 lần Tab mới tới nội dung chính.
**U21 — Nhãn trùng ý**: "Chưa dọn (Cần dọn)", "Sạch sẽ (Sẵn sàng)".
**U22 — Màn đăng nhập** ([ảnh 09](ui-audit-2026-11/09-login-phone.png)): không có logo, không có nút hiện mật khẩu, không hướng dẫn khi quên mật khẩu ("liên hệ quản lý để đặt lại").
**U23 — Không tôn trọng "giảm chuyển động"** (`prefers-reduced-motion`) cho hiệu ứng trượt/nhấp nháy.

## 4. Kế hoạch sửa đề xuất (mỗi nhóm một PR, có test chống tái phát)

| PR | Nội dung | Phát hiện | Ước lượng |
|---|---|---|---|
| A | Hiển thị dữ liệu đúng: mã ngắn, tiêu đề sự cố, dịch trạng thái + test enum, đơn vị ₫, mặc định form đặt phòng | U1, U2, U3, U14 | 0,5 ngày |
| B | Nhân viên một cơ sở: tự chọn cơ sở; màn đầu "Việc của tôi hôm nay" cho buồng phòng/kỹ thuật; hoàn thành công việc báo lỗi rõ ràng | U4, U5, U15 | 1,5 ngày |
| C | Nền tảng trợ năng: focus trong Modal, nhãn form, tên nút/bộ lọc, khung cuộn, lối tắt bỏ qua menu | U6, U7, U8, U19, U20 | 1 ngày |
| D | Điện thoại & lịch: thẻ đặt phòng trên điện thoại, chú giải lịch, thẻ phòng gọn | U9, U17, U18 | 1 ngày |
| E | Token thị giác: tương phản, cỡ chữ tối thiểu, vùng chạm checklist | U10, U11, U12 | 0,5 ngày |
| F | Phản hồi & lời văn: bỏ `alert()`, kiểm tra form tiếng Việt, gộp modal Kho, gom chuỗi vào `vi.ts`, thuật ngữ, màn đăng nhập, giảm chuyển động | U13, U16, U21–U23 | 1,5 ngày |

Thứ tự đề xuất: **A → B → C** trước pilot (ảnh hưởng trực tiếp lễ tân/buồng phòng và mức A của WCAG), sau đó D → E → F. Sau mỗi PR chạy lại `scripts/ui-audit.mjs` để so sánh số liệu axe.

## Phụ lục A — Luồng đã đi thử

| Vai trò / thiết bị | Luồng |
|---|---|
| Nhân viên mới / điện thoại | Đăng nhập; đổi mật khẩu tạm |
| Buồng phòng / điện thoại | Màn đầu; Công việc (Kanban ↔ danh sách, tích checklist, hoàn thành khi checklist chưa đủ); Phòng; ghi nhận dùng vật tư; báo sự cố; menu |
| Lễ tân / máy tính | Today; Đặt phòng (tạo mới, gửi form trống, tìm kiếm); trả phòng; Lịch |
| Lễ tân / tablet, điện thoại | Today; danh sách Đặt phòng |
| Quản lý cơ sở / máy tính | Tổng quan cơ sở |
| Chủ / máy tính | Nhân sự |

## Phụ lục B — Kịch bản kiểm chứng với nhân viên thật (pilot)

**Người tham gia:** 5 người — 2 lễ tân, 2 buồng phòng, 1 quản lý cơ sở. Mỗi buổi 25–30 phút, trên thiết bị họ dùng hằng ngày, tài khoản thật trong cơ sở pilot.

**Cách quan sát:** người điều phối đọc nhiệm vụ, **không hướng dẫn**; ghi lại: hoàn thành (có/không/có trợ giúp), thời gian, chỗ ngập ngừng, câu nói "tôi tưởng…". Khuyến khích nghĩ thành lời.

**Nhiệm vụ**

| # | Vai trò | Nhiệm vụ | Thành công khi |
|---|---|---|---|
| 1 | Tất cả | Đăng nhập lần đầu bằng mật khẩu tạm và đặt mật khẩu riêng | Vào được app, không cần trợ giúp |
| 2 | Lễ tân | Khách *[tên]* vừa tới — làm thủ tục nhận phòng | Đặt phòng chuyển "Đã nhận phòng" |
| 3 | Lễ tân | Khách gọi đặt phòng 2 đêm từ ngày mai cho 2 người — tạo đặt phòng | Đặt phòng đúng phòng, ngày, giá (VND) |
| 4 | Lễ tân | Khách phòng *[x]* trả phòng sớm — làm thủ tục trả phòng | Trả phòng xong, thấy công việc dọn phòng phát sinh |
| 5 | Lễ tân | Tìm đặt phòng của khách *[tên]* tuần trước | Tìm thấy trong ≤ 1 phút |
| 6 | Buồng phòng | Xem hôm nay mình phải dọn những phòng nào | Nói đúng danh sách |
| 7 | Buồng phòng | Dọn xong phòng *[x]*: tích checklist và báo hoàn thành | Công việc "Hoàn thành", phòng thành "Sạch" |
| 8 | Buồng phòng | Lấy 4 chai dầu gội cho phòng *[x]* — ghi nhận xuất vật tư | Giao dịch đúng vật tư, số lượng, kho |
| 9 | Buồng phòng | Vòi sen phòng *[x]* bị rò — báo sự cố | Sự cố được tạo đúng phòng |
| 10 | Quản lý | Hôm nay có việc nào trễ hạn? Giao một việc cho *[người]* | Trả lời đúng, giao việc thành công |

**Sau buổi:** bảng hỏi SUS (10 câu, thang 1–5, bản tiếng Việt):

1. Tôi nghĩ tôi sẽ muốn dùng hệ thống này thường xuyên.
2. Tôi thấy hệ thống phức tạp một cách không cần thiết.
3. Tôi thấy hệ thống dễ dùng.
4. Tôi nghĩ tôi cần người kỹ thuật hỗ trợ mới dùng được.
5. Các chức năng trong hệ thống được kết nối hợp lý.
6. Tôi thấy hệ thống có quá nhiều chỗ không nhất quán.
7. Tôi nghĩ hầu hết mọi người sẽ học dùng hệ thống rất nhanh.
8. Tôi thấy hệ thống rất rườm rà khi sử dụng.
9. Tôi rất tự tin khi dùng hệ thống.
10. Tôi cần học nhiều thứ trước khi dùng được hệ thống.

Cách tính: câu lẻ (điểm − 1), câu chẵn (5 − điểm), cộng lại × 2,5 → thang 0–100. Mục tiêu ≥ 70.

Thêm 3 câu mở: *Việc gì mất thời gian nhất? Chỗ nào làm bạn lúng túng? Bạn muốn thêm/bớt gì trên màn hình đầu tiên?*

Kết quả nên được ghi vào một báo cáo ngắn trong `docs/reports/` và đối chiếu với danh sách U1–U23 để điều chỉnh thứ tự sửa.
