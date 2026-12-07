# Public Booking API — LOM (The 18th Place)

Tài liệu tích hợp dành cho form đặt phòng bên ngoài đọc danh sách cơ sở, kiểm tra phòng trống kèm báo giá từ LOM (giá ngày thường, ngày cuối tuần cấu hình theo cơ sở, đợt lễ/giảm giá, phụ thu thêm khách, mã voucher) và gửi đơn đặt phòng ở trạng thái `pending` để lễ tân xác nhận trên LOM.

**Base URL (Supabase Edge Function):**

```text
https://<PROJECT_REF>.supabase.co/functions/v1/public-booking
```

- Không cần `SUPABASE_SERVICE_ROLE_KEY` hay Supabase SDK trên form đặt phòng.
- Nếu trình duyệt gọi từ tên miền ngoài, cấu hình `PUBLIC_BOOKING_ALLOWED_ORIGINS` trên Supabase Edge Function secrets.

---

## 1. Cấu hình biến môi trường (Supabase Secrets)

```bash
supabase secrets set \
  PUBLIC_BOOKING_ALLOWED_ORIGINS="https://booking.the18thplace.vn,http://localhost:3000" \
  TURNSTILE_SECRET_KEY="<cloudflare-turnstile-secret-key>" \
  PUBLIC_BOOKING_MAX_PENDING_PER_PHONE="3" \
  PUBLIC_BOOKING_PROXY_SECRET="<random-secret-shared-with-cms>"
```

| Biến | Bắt buộc trên production | Ý nghĩa |
|---|---|---|
| `PUBLIC_BOOKING_ALLOWED_ORIGINS` | **Có** | Danh sách origin được phép gọi từ trình duyệt (phân cách bởi dấu phẩy). Khi triển khai nhiều website CMS theo từng địa điểm (Hướng A), liệt kê đủ domain của từng CMS. |
| `TURNSTILE_SECRET_KEY` | **Có** | Secret key Cloudflare Turnstile. Trên hosted Supabase (`DENO_DEPLOYMENT_ID`), `POST /bookings` bắt buộc verify `turnstileToken` (fail-closed). |
| `PUBLIC_BOOKING_MAX_PENDING_PER_PHONE` | Không (mặc định `3`) | Số đơn `pending` tối đa đang mở cùng lúc cho 1 SĐT tại cùng 1 cơ sở (1–20). |
| `PUBLIC_BOOKING_PROXY_SECRET` | Không *(khuyến nghị)* | Khóa bí mật server-to-server khớp với `LOM_PROXY_SECRET` của CMS Next.js. Khi khớp `x-lom-proxy-secret`, LOM đọc `x-lom-client-ip` làm IP khách thật cho rate-limit & Turnstile thay vì dùng chung IP máy chủ Next.js. |

> `SUPABASE_URL` và `SUPABASE_DB_URL` được nền tảng Supabase tự cấp cho Edge Function.

---

## 2. Triển khai trên Supabase

1. Push migration DB:
   ```bash
   supabase db push
   ```
2. Deploy Edge Function (đã bật `verify_jwt = false` trong `supabase/config.toml`, bảo mật bằng CORS allow-list + rate limit DB + Cloudflare Turnstile + hàm `private.*`):
   ```bash
   supabase functions deploy public-booking
   ```
3. Trong giao diện LOM:
   - Vào **Địa điểm** → bật **"Mở đặt phòng trực tuyến"** và tích chọn **Ngày áp dụng giá cuối tuần** (mặc định T6 & T7).
   - Vào **Phòng / Không gian** → bật **"Cho phép đặt trực tuyến"** và nhập giá ngày thường, giá cuối tuần, phí vệ sinh, số khách tiêu chuẩn, phụ thu thêm khách.
   - Thiết lập **Đợt Lễ / Khuyến mãi** và **Mã voucher** theo cơ sở hoặc từng phòng.

---

## 3. Các Endpoint

### `GET /locations`

Lấy danh sách cơ sở đang hoạt động (`status = 'active'`) và đã bật mở đặt phòng trực tuyến (`public_bookable = true`). Không trả dữ liệu nội bộ hay thông tin khách hàng.

**Response `200 OK`:**
```json
{
  "locations": [
    {
      "id": "uuid",
      "code": "HN",
      "name": "The 18th Place Hà Nội",
      "type": "Villa / Homestay",
      "description": "Cơ sở trung tâm...",
      "address": "Số 18...",
      "contactPhone": "0912345678",
      "coverImageUrl": "https://...",
      "timezone": "Asia/Ho_Chi_Minh",
      "defaultCheckInTime": "14:00",
      "defaultCheckOutTime": "12:00",
      "weekendDays": [5, 6]
    }
  ]
}
```
> Quy ước `weekendDays`: chuẩn ISO `1` = Thứ 2 … `5` = Thứ 6, `6` = Thứ 7, `7` = Chủ nhật.

---

### `GET /catalog` *(tự sinh cơ sở & phòng cho CMS ngoài)*

Trả về danh mục chuẩn toàn bộ cơ sở đang mở bán trực tuyến (`status = 'active'`, `public_bookable = true`), danh sách phòng thật đang hoạt động có giá (`public_bookable = true`, `nightly_rate` khác rỗng) và các quy tắc giá Lễ / Khuyến mãi đang còn hiệu lực (`activeRateRules`). **Không bao giờ** trả mã voucher hay thông tin khách hàng.

**Query params *(tùy chọn)*:**
- `locationCode` *(chuỗi 1–32 ký tự `[A-Za-z0-9_-]`, không phân biệt hoa thường)*
- `locationId` *(UUID)*
- `spaceId` *(UUID)*

**Response `200 OK`:**
```json
{
  "generatedAt": "2026-12-05T10:00:00Z",
  "catalogVersion": "9b74c9897bac770ffc029102a200c5de",
  "locations": [
    {
      "id": "uuid",
      "code": "HN",
      "name": "The 18th Place Hà Nội",
      "timezone": "Asia/Ho_Chi_Minh",
      "defaultCheckInTime": "14:00",
      "defaultCheckOutTime": "12:00",
      "weekendDays": [5, 6],
      "spaces": [
        {
          "id": "uuid",
          "locationId": "uuid",
          "code": "P101",
          "name": "Phòng Deluxe 101",
          "type": "bedroom",
          "capacity": 4,
          "includedGuests": 2,
          "extraGuestFee": 200000,
          "nightlyRate": 1000000,
          "weekendRate": 1400000,
          "cleaningFee": 150000,
          "currency": "VND"
        }
      ],
      "activeRateRules": []
    }
  ]
}
```

---

### `GET /calendar` *(lịch ngày bận theo từng phòng, không PII)*

Lấy danh sách các ngày không còn trống (`unavailableDates`) của một phòng trong khoảng tối đa 90 ngày (tính từ hôm nay đến tối đa +210 ngày) để CMS ngoài hiển thị lịch ngày trống/kín trực quan.

**Query params *(bắt buộc)*:**
- `locationId` *(UUID)*
- `spaceId` *(UUID)*
- `from` *(`YYYY-MM-DD`)*
- `to` *(`YYYY-MM-DD`, sau `from`, chênh tối đa 90 ngày)*

**Response `200 OK`:**
```json
{
  "locationId": "uuid",
  "spaceId": "uuid",
  "timezone": "Asia/Ho_Chi_Minh",
  "from": "2026-12-20",
  "to": "2027-01-20",
  "unavailableDates": ["2026-12-24", "2026-12-25"]
}
```

---

### `GET /availability`

Lấy danh sách phòng còn trống trong khoảng ngày và tính sẵn báo giá chi tiết từ LOM.

**Query params:**
- `locationId` *(bắt buộc, UUID)*
- `checkIn` *(bắt buộc, `YYYY-MM-DD`, từ hôm nay trở đi, tối đa trước 180 ngày theo múi giờ cơ sở)*
- `checkOut` *(bắt buộc, `YYYY-MM-DD`, tối đa 30 đêm)*
- `guests` *(tùy chọn, số nguyên `1..100`, mặc định `1`)*
- `voucherCode` *(tùy chọn, tối đa 40 ký tự)*

**Response `200 OK`:**
```json
{
  "location": {
    "id": "uuid",
    "code": "HN",
    "name": "The 18th Place Hà Nội",
    "timezone": "Asia/Ho_Chi_Minh",
    "defaultCheckInTime": "14:00",
    "defaultCheckOutTime": "12:00",
    "weekendDays": [5, 6]
  },
  "checkIn": "2026-12-24",
  "checkOut": "2026-12-26",
  "guests": 3,
  "spaces": [
    {
      "id": "uuid",
      "code": "P101",
      "name": "Phòng Deluxe 101",
      "type": "bedroom",
      "description": "...",
      "capacity": 4,
      "includedGuests": 2,
      "extraGuestFee": 200000,
      "floorZone": "Tầng 1",
      "images": ["https://..."],
      "amenities": ["Giường King", "Điều hòa"],
      "nightlyRate": 1000000,
      "weekendRate": 1400000,
      "cleaningFee": 150000,
      "currency": "VND",
      "voucherError": null,
      "quote": {
        "nights": 2,
        "guestCount": 3,
        "includedGuests": 2,
        "extraGuests": 1,
        "roomSubtotal": 2400000,
        "extraGuestFeeTotal": 400000,
        "baseAmount": 2800000,
        "cleaningFee": 150000,
        "promotionDiscount": 0,
        "voucherDiscount": 295000,
        "discountAmount": 295000,
        "totalAmount": 2655000,
        "currency": "VND",
        "voucherCode": "WELCOME10",
        "appliedRules": [],
        "nightlyBreakdown": [
          {
            "date": "2026-12-24",
            "spaceId": "uuid",
            "spaceName": "Phòng Deluxe 101",
            "dayOfWeek": 4,
            "baseKind": "weekday",
            "baseRate": 1000000,
            "afterOverride": 1000000,
            "promotionDiscount": 0,
            "finalRate": 1000000,
            "overrideRule": null,
            "promotionRule": null
          }
        ]
      }
    }
  ]
}
```
> Nếu `voucherCode` không đạt điều kiện cho riêng 1 phòng nhỏ (ví dụ chưa đủ giá tối thiểu), phòng vẫn được trả về kèm `voucherError` (ví dụ `"voucher_min_subtotal"`) và `quote` tính theo giá chưa áp mã.

---

### `POST /quote`

Tính báo giá chính xác cho một hoặc nhiều phòng (ví dụ khi khách chọn gộp 2 phòng + nhập voucher) trước khi bấm đặt.

**Request JSON:**
```json
{
  "locationId": "uuid",
  "spaceIds": ["uuid-1", "uuid-2"],
  "checkIn": "2026-12-24",
  "checkOut": "2026-12-26",
  "guestCount": 5,
  "voucherCode": "WELCOME10"
}
```

**Response `200 OK`:** `{ "quote": { ... } }` (cấu trúc `quote` giống ở `/availability`).

---

### `POST /bookings`

Tạo đơn đặt phòng mới ở trạng thái `pending` (khóa lịch nguyên tử bằng GiST `space_reservations`), tự động tính lại toàn bộ giá/phụ thu/khuyến mãi/voucher ở server (mọi giá trị tiền gửi từ trình duyệt đều bị bỏ qua).

**Headers bắt buộc:**
- `Content-Type: application/json`
- `Idempotency-Key: <uuid-hoac-chuoi-duy-nhat-8-128-ky-tu>` (khi retry do rớt mạng với cùng payload, LOM trả lại đúng kết quả đơn cũ mà không tạo đơn trùng).

**Request JSON:**
```json
{
  "locationId": "uuid",
  "spaceIds": ["uuid-1"],
  "checkIn": "2026-12-24",
  "checkOut": "2026-12-26",
  "guestCount": 3,
  "customerName": "Nguyễn Văn A",
  "customerPhone": "0901234567",
  "customerEmail": "a@example.com",
  "specialRequests": "Nhận phòng muộn 18h",
  "voucherCode": "WELCOME10",
  "turnstileToken": "<cloudflare-turnstile-token>"
}
```

**Response `201 Created`:**
```json
{
  "booking": {
    "bookingId": "uuid",
    "bookingCode": "3F9A1C",
    "bookingStatus": "pending",
    "paymentStatus": "unpaid",
    "locationId": "uuid",
    "locationName": "The 18th Place Hà Nội",
    "spaceIds": ["uuid-1"],
    "checkIn": "2026-12-24",
    "checkOut": "2026-12-26",
    "startAt": "2026-12-24T07:00:00+00:00",
    "endAt": "2026-12-26T05:00:00+00:00",
    "guestCount": 3,
    "pricing": {
      "roomSubtotal": 2400000,
      "extraGuestFeeTotal": 400000,
      "baseAmount": 2800000,
      "cleaningFee": 150000,
      "promotionDiscount": 0,
      "voucherDiscount": 295000,
      "discountAmount": 295000,
      "totalAmount": 2655000,
      "currency": "VND"
    },
    "voucherCode": "WELCOME10",
    "appliedRules": []
  }
}
```

---

## 4. Mã lỗi HTTP chuẩn

Mọi lỗi đều trả JSON dạng `{ "error": "<code_tieng_anh>", "message": "<thong_bao_tieng_viet>" }`:

| HTTP | Mã `error` | Ý nghĩa |
|---|---|---|
| `400` | `invalid_dates` / `check_in_in_past` / `stay_too_long` / `booking_too_far_ahead` / `calendar_range_too_long` | Ngày nhận/trả hoặc khoảng xem lịch trống không hợp lệ / vượt phạm vi cho phép |
| `400` | `invalid_location_id` / `invalid_location_code` / `invalid_space_id` / `space_not_bookable` | Mã cơ sở hoặc mã phòng không hợp lệ hoặc phòng chưa mở bán trực tuyến |
| `400` | `guest_count_exceeds_capacity` | Số khách vượt tổng sức chứa các phòng đã chọn |
| `400` | `voucher_invalid` / `voucher_expired` / `voucher_exhausted` / `voucher_min_nights` / `voucher_min_subtotal` / `voucher_not_allowed_on_holiday` / `voucher_not_stackable` / `voucher_space_mismatch` | Mã voucher không hợp lệ hoặc chưa thỏa điều kiện |
| `400` | `invalid_idempotency_key` / `turnstile_required` / `invalid_customer_*` | Thiếu header hoặc dữ liệu đầu vào chưa hợp lệ |
| `403` | `origin_not_allowed` / `turnstile_verification_failed` | Origin không nằm trong allow-list hoặc Turnstile thất bại |
| `404` | `location_not_available` | Cơ sở không tồn tại hoặc chưa bật mở bán trực tuyến |
| `409` | `space_not_available` | Phòng vừa có người khác đặt hoặc bị khóa bảo trì trong khoảng ngày chọn |
| `409` | `idempotency_conflict` | Trùng `Idempotency-Key` nhưng nội dung đặt phòng khác |
| `429` | `rate_limited` / `phone_pending_limit_reached` | Gửi quá nhiều yêu cầu từ IP hoặc quá giới hạn đơn `pending` theo SĐT |

---

## 5. Ví dụ gọi API từ form booking mới (`fetch`)

```ts
const API_BASE = 'https://<PROJECT_REF>.supabase.co/functions/v1/public-booking';

// 1. Lấy danh sách cơ sở đang mở bán
const { locations } = await fetch(`${API_BASE}/locations`).then((r) => r.json());

// 2. Tìm phòng trống kèm giá từ LOM
const qs = new URLSearchParams({
  locationId: locations[0].id,
  checkIn: '2026-12-24',
  checkOut: '2026-12-26',
  guests: '2',
  voucherCode: 'WELCOME10',
});
const availability = await fetch(`${API_BASE}/availability?${qs}`).then((r) => r.json());

// 3. Gửi đơn đặt pending
const res = await fetch(`${API_BASE}/bookings`, {
  method: 'POST',
  headers: {
    'Content-Type': 'application/json',
    'Idempotency-Key': crypto.randomUUID(),
  },
  body: JSON.stringify({
    locationId: locations[0].id,
    spaceIds: [availability.spaces[0].id],
    checkIn: '2026-12-24',
    checkOut: '2026-12-26',
    guestCount: 2,
    customerName: 'Nguyễn Văn A',
    customerPhone: '0901234567',
    turnstileToken,
  }),
});
const data = await res.json();
if (!res.ok) throw new Error(data.message);
// data.booking.bookingCode => mã 6 ký tự hiển thị cho khách
```
