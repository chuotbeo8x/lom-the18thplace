# Hướng dẫn cài đặt Thông báo vận hành (PWA Web Push & Telegram Bot)

Hệ thống LOM hỗ trợ đồng thời 2 kênh thông báo cho tất cả sự kiện vận hành quan trọng (`public_booking_created`, `booking_checkout_turnover`, `task_assigned`, `maintenance_reported`, `maintenance_assigned`):

1. **PWA Web Push**: Gửi trực tiếp tới điện thoại / máy tính từng nhân viên theo đúng quyền cơ sở và người được giao.
2. **Telegram Bot**: Gửi tin tức thời vào nhóm Telegram nội bộ (hỗ trợ cả nhóm thường và nhóm có Topic / Thread).

---

## Bước 1: Tạo cặp khóa VAPID (dùng cho Web Push)

Chạy lệnh một dòng dưới đây trên máy có sẵn Node.js 20+ hoặc Bun (không cần cài thêm thư viện ngoài):

```bash
node -e '
(async () => {
  const kp = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
  const rawPub = new Uint8Array(await crypto.subtle.exportKey("raw", kp.publicKey));
  const jwkPriv = await crypto.subtle.exportKey("jwk", kp.privateKey);
  const b64url = (u8) => Buffer.from(u8).toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
  console.log("VAPID_PUBLIC_KEY=" + b64url(rawPub));
  console.log("VAPID_PRIVATE_KEY=" + jwkPriv.d);
})();
'
```

- `VAPID_PUBLIC_KEY`: Chuỗi base64url 65 byte (bắt đầu bằng `B...`).
- `VAPID_PRIVATE_KEY`: Chuỗi base64url 32 byte dùng để ký JWT ES256 phía máy chủ.
- `VAPID_SUBJECT`: Địa chỉ liên hệ theo chuẩn RFC 8292, ví dụ `mailto:ops@the18thplace.vn`.

---

## Bước 2: Tạo Telegram Bot & lấy Chat ID nhóm nội bộ

1. Mở Telegram, nhắn tin cho `@BotFather`:
   - Gửi `/newbot`
   - Đặt tên hiển thị (ví dụ: `The 18th Place Ops`) và username kết thúc bằng `bot` (ví dụ: `the18thplace_ops_bot`)
   - Lưu lại **Bot Token** dạng `123456789:AA...` → đây là giá trị `TELEGRAM_BOT_TOKEN`.
2. Thêm Bot vừa tạo vào nhóm Telegram nội bộ của cơ sở / đội vận hành và **nhắn 1 tin bất kỳ** trong nhóm (ví dụ: `/ping`).
   - Nếu nhóm là Supergroup có bật **Topics**, nhắn tin ngay trong Topic bạn muốn nhận cảnh báo để lấy luôn `message_thread_id`.
   - Nếu Bot chưa đọc được tin nhắn trong nhóm, mở `@BotFather` → `/mybots` → chọn Bot → `Bot Settings` → `Group Privacy` → `Turn off` (chỉ cần tắt tạm thời lúc lấy Chat ID).
3. Mở trình duyệt hoặc dùng `curl` gọi API `getUpdates` để lấy `chat.id`:
   ```bash
   curl -s "https://api.telegram.org/bot<TELEGRAM_BOT_TOKEN>/getUpdates" | jq '.result[-1].message | {chat_id: .chat.id, thread_id: .message_thread_id, title: .chat.title}'
   ```
   - ID nhóm thường là số âm, ví dụ `-1001234567890` (hoặc `-987654321`).
   - Nếu là nhóm Topics, ghi nhận thêm `thread_id` (số nguyên dương, ví dụ `12`).

---

## Bước 3: Khai báo Secrets trên Supabase Edge Functions

Thiết lập các biến môi trường trong **Supabase Dashboard → Project Settings → Edge Functions → Secrets** (hoặc bằng Supabase CLI `supabase secrets set`):

```bash
supabase secrets set \
  VAPID_PUBLIC_KEY="<VAPID_PUBLIC_KEY_CUA_BAN>" \
  VAPID_PRIVATE_KEY="<VAPID_PRIVATE_KEY_CUA_BAN>" \
  VAPID_SUBJECT="mailto:ops@the18thplace.vn" \
  TELEGRAM_BOT_TOKEN="<BOT_TOKEN_TU_BOTFATHER>" \
  LOM_APP_URL="https://lom-the18thplace.vercel.app"
```

### Các biến tùy chọn bổ sung
- `NOTIFICATIONS_ALLOWED_ORIGINS`: Danh sách origin trình duyệt được phép gọi hàm `notifications` (phân tách bằng dấu phẩy). Nếu để trống, hàm tự dùng lại `STAFF_ACCOUNTS_ALLOWED_ORIGINS`. Khi triển khai thật, đảm bảo URL ứng dụng LOM (ví dụ `https://lom-the18thplace.vercel.app`) nằm trong danh sách này.
- `NOTIFICATION_WEBHOOK_SECRET`: Khóa bí mật nội bộ dùng cho luồng `public-booking` gọi `notifications` `drain` ngay lập tức sau khi khách đặt phòng qua web/CMS. Nếu không đặt riêng, hệ thống tự dùng `SUPABASE_SERVICE_ROLE_KEY` có sẵn trong Supabase runtime.

---

## Bước 4: Bật & kiểm thử trực tiếp trong ứng dụng LOM

1. Đăng nhập tài khoản **Chủ sở hữu (`owner`)** hoặc **Quản trị (`admin`)**.
2. Bấm nút **Chuông (`Cài đặt thông báo`)** trên thanh tiêu đề (hoặc trong menu điều hướng di động).
3. **Kiểm tra Web Push trên máy đang dùng**:
   - Ở mục **1. Thông báo Web Push trên thiết bị này**, bấm **Bật thông báo trên máy này** và chọn **Cho phép (Allow)** trên trình duyệt.
   - Bấm **Gửi thử thông báo** để kiểm tra thông báo hệ thống + click mở đúng app.
4. **Kết nối nhóm Telegram nội bộ**:
   - Ở mục **2. Nhóm Telegram Bot nội bộ**, bật **Bật gửi thông báo qua nhóm Telegram**.
   - Nhập **Telegram Chat ID** (ví dụ `-1001234567890`) và **Topic / Thread ID** (nếu dùng nhóm chia chủ đề).
   - Chọn các sự kiện cần thông báo (Đặt phòng mới từ web/CMS, Khách trả phòng cần dọn dẹp, Giao việc, Sự cố bảo trì mới, Phân công kỹ thuật viên).
   - Bấm **Gửi tin thử Telegram** → xác nhận tin nhắn test xuất hiện trong nhóm → bấm **Lưu cấu hình**.

---

## Bước 5: Hướng dẫn bật thông báo trên điện thoại nhân viên

### Android (Chrome / Edge)
1. Mở LOM bằng trình duyệt Chrome → bấm menu 3 chấm → **Thêm vào màn hình chính / Cài đặt ứng dụng**.
2. Mở app LOM từ icon ngoài màn hình chính (hoặc dùng trực tiếp trên Chrome).
3. Bấm biểu tượng **Chuông (`Cài đặt thông báo`)** → **Bật thông báo trên máy này** → **Cho phép**.

### iPhone / iPad (iOS / iPadOS 16.4 trở lên)
> Apple yêu cầu PWA phải được cài ra màn hình chính thì `PushManager` mới hoạt động.

1. Mở đường dẫn LOM bằng **Safari** (không dùng Chrome/Zalo webview).
2. Bấm nút **Chia sẻ (Share)** ở thanh dưới → chọn **Thêm vào Màn hình chính (Add to Home Screen)** → **Thêm**.
3. Đóng Safari, mở lại app **The 18th Place** từ icon trên màn hình chính.
4. Bấm biểu tượng **Chuông** → **Bật thông báo trên máy này** → chọn **Cho phép**.
5. Nếu từng bấm nhầm Từ chối, mở **Cài đặt iPhone → Thông báo → The 18th Place** để bật lại.
