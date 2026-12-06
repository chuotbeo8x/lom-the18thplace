# Kế hoạch kiểm thử chi tiết hệ thống LOM — The 18th Place

Tài liệu kế hoạch kiểm thử toàn diện cho hệ thống **Location Operations Management (LOM)** (`chuotbeo8x/lom-the18thplace`), bao gồm hiện trạng hạ tầng Supabase, khoảng trống kiểm thử, chiến lược 6 tầng, ma trận kịch bản kiểm thử chi tiết theo từng phân hệ, lộ trình thực thi và tiêu chí nghiệm thu.

---

## 1. Hiện trạng hệ thống & Khoảng trống kiểm thử (Gap Analysis)

### Hiện trạng đã xác minh
- **Backend Supabase (`nuqvsubteppsopuubgza`, PostgreSQL 17.11, `ap-southeast-1`, `ACTIVE_HEALTHY`)**:
  - Đã áp dụng đủ **49/49 migrations** (bao gồm các đợt gần nhất: hardening P0/P1/v2, sổ thu chi `booking_payments`, workflow fixes, dynamic pricing & vouchers, public CMS `/catalog` & `/calendar`).
  - **Edge Functions đang hoạt động**: `staff-accounts` (v5, `verify_jwt: false`), `public-booking` (v1, `verify_jwt: false`), và function cũ `auth-phase1-fixture-bootstrap` (v4, trả `410` — tồn dư cần dọn).
  - **Supabase Advisors**:
    - Security: `auth_leaked_password_protection` đang tắt (giới hạn gói Free); 41 hàm wrapper `public.*` dạng `SECURITY DEFINER` (có chủ đích từ migration [20261204100000_security_hardening_p0_private_grants_and_auth.sql](../supabase/migrations/20261204100000_security_hardening_p0_private_grants_and_auth.sql)); 3 bảng `private.*` bật RLS không có policy (chặn truy cập trực tiếp).
    - Performance: 3 khóa ngoại mới chưa có index (`private.public_booking_idempotency.booking_id`, `private.public_booking_idempotency.location_id`, `public.booking_payments.recorded_by_person_id`).
- **Tự động hóa sẵn có**: 73 file test (`bun test --isolate` + Vitest/PGlite), [native-concurrency-audit.mjs](../scripts/native-concurrency-audit.mjs), [ui-walkthrough.mjs](../scripts/ui-walkthrough.mjs), [ui-audit.mjs](../scripts/ui-audit.mjs), [full-product-hosted-uat.mjs](../scripts/full-product-hosted-uat.mjs), [full-product-browser-uat.mjs](../scripts/full-product-browser-uat.mjs), [staff-account-hosted-test.mjs](../scripts/staff-account-hosted-test.mjs).

### 6 khoảng trống kiểm thử cần xử lý
1. **Script UAT cũ chưa khớp bản mới**: [full-product-browser-uat.mjs](../scripts/full-product-browser-uat.mjs) và [full-product-hosted-uat.mjs](../scripts/full-product-hosted-uat.mjs) viết từ PR #33, chưa xử lý bắt buộc đổi mật khẩu lần đầu (`must_change_password`), thiếu điều hướng mới (`Không gian & Phòng`, `Tài chính`), chưa kiểm thử sổ thu chi `booking_payments` và hệ thống giá/voucher.
2. **Thiếu hosted test cho `public-booking`**: mới có unit/PGlite test ([publicBookingEdgeBoundary.test.ts](../src/__tests__/publicBookingEdgeBoundary.test.ts), [publicBookingPricingDb.test.ts](../src/__tests__/publicBookingPricingDb.test.ts)), chưa có kịch bản chạy trực tiếp trên hosted Edge Function (CORS, Turnstile, Rate limit DB, Idempotency, 6 endpoints).
3. **Thiếu test `deactivate` trên hosted**: [staff-account-hosted-test.mjs](../scripts/staff-account-hosted-test.mjs) mới test `provision`, `reset`, `self_password`, chưa test `deactivate` (ban Auth + revoke session + tắt membership).
4. **Thiếu walkthrough UI cho Giá & Voucher**: [ui-walkthrough.mjs](../scripts/ui-walkthrough.mjs) chưa phủ [RateRulesTab.tsx](../src/components/views/pricing/RateRulesTab.tsx), [VouchersTab.tsx](../src/components/views/pricing/VouchersTab.tsx), bật đặt trực tuyến ở Location/Space và nút tính báo giá trong [BookingsView.tsx](../src/components/views/BookingsView.tsx).
5. **Thiếu test đồng thời cho tính năng mới**: [native-concurrency-audit.mjs](../scripts/native-concurrency-audit.mjs) chưa kiểm tra tranh chấp song song khi gọi `public_create_booking` (cùng phòng / lượt voucher cuối / trùng `Idempotency-Key`) và hoàn tiền song song `record_booking_payment`.
6. **Chưa có E2E liên hệ thống LOM ↔ CMS** và **Backup/Restore drill thực tế** vào Supabase mới; [REMOTE_HISTORY.md](../supabase/migrations/REMOTE_HISTORY.md) đang bị lệch (mới ghi đến #26).

---

## 2. Chiến lược kiểm thử theo 6 tầng (Test Layers)

| Tầng | Mục tiêu | Công cụ / Lệnh | Môi trường |
|---|---|---|---|
| **T1 — Static, Unit & PGlite DB** | TypeScript, logic domain, RLS/RPC trên toàn bộ 49 migrations (PGlite), boundary Edge Function, React UI | `bun run lint`, `bun test --isolate`, `bun run test`, `bun audit`, `bun run build` | Local / CI (không đụng DB thật) |
| **T2 — Native PG 17 Concurrency** | Tranh chấp khóa thật (GiST `23P01`, deadlock `40P01`, idempotency, lock order) | [native-concurrency-audit.mjs](../scripts/native-concurrency-audit.mjs) | Embedded PG 17 local / CI |
| **T3 — UI/UX, Responsive & A11y** | 743 màn hình thực tế (`phone`: 213, `tablet`: 213, `desktop`: 213, `desktopLg`: 52, `ultrawide`: 52; `README.md` đang ghi số cũ 354), WCAG 2.2 AA, touch target ≥24px, walkthrough | `bun run ui:walkthrough`, `bun run ui:audit` | Audit harness ([audit/main.tsx](../audit/main.tsx)) + Playwright |
| **T4 — Hosted Supabase & Edge UAT** | Auth thật (GoTrue), Realtime, RLS, `staff-accounts`, `public-booking`, vòng đời nghiệp vụ đầy đủ | [full-product-hosted-uat.mjs](../scripts/full-product-hosted-uat.mjs), [staff-account-hosted-test.mjs](../scripts/staff-account-hosted-test.mjs), [full-product-browser-uat.mjs](../scripts/full-product-browser-uat.mjs) + script `public-booking` mới | Org tổng hợp cô lập (tự cleanup 100% sau chạy) |
| **T5 — E2E LOM ↔ CMS** | Đồng bộ 1 chiều phòng/giá/lịch bận & đẩy đơn đặt từ website ngoài về LOM | Repo `cms-the18thplace` (`src/lib/lom-client.ts`) kết nối `LOM_API_BASE` thật | Local/Staging CMS + Hosted LOM |
| **T6 — Ops, Security, PWA & Pilot** | HTTP headers, CSP, Sentry scrubbing, PWA offline, Backup/Restore drill, chạy thử nhân sự thật | Vercel deployment + trình duyệt di động + [database-backup.yml](../.github/workflows/database-backup.yml) | Production/Pilot có kiểm soát |

---

## 3. Ma trận Test Cases chi tiết theo từng phân hệ

### 3.1. Xác thực, Bootstrap & Quản lý tài khoản nhân sự (`staff-accounts`)
*Nguồn kiểm chiếu: [handler.ts](../supabase/functions/staff-accounts/handler.ts), [execute.ts](../supabase/functions/staff-accounts/execute.ts), [STAFF_ACCOUNT_PROVISIONING.md](./STAFF_ACCOUNT_PROVISIONING.md).*

| ID | Ưu tiên | Kịch bản kiểm thử | Kết quả kỳ vọng |
|---|---|---|---|
| `TC-AUTH-01` | P0 | Đăng nhập email/mật khẩu hợp lệ, sai mật khẩu, F5 reload giữ phiên, đăng xuất | Sai mật khẩu hiển thị lỗi tiếng Việt, không lộ dữ liệu; reload giữ đúng phiên; logout xóa sạch snapshot trong state |
| `TC-AUTH-02` | P0 | Kiểm tra đủ 6 trạng thái cổng truy cập (`signed_out`, `password_change_required`, `no_access`, `needs_organization`, `loading`, `error`) + `NoLocationAccess` | Không bao giờ nháy dữ liệu nghiệp vụ cũ; `needs_organization` chỉ mở khi hệ thống chưa có Org và email đã xác thực |
| `TC-AUTH-03` | P0 | Cấp tài khoản mới qua `staff-accounts` (`action: provision`) | Tạo Auth user đã xác thực email, gắn `must_change_password = true`, tạo Person + Membership + Location assignments nguyên tử; mật khẩu lưu tạm bị xóa khỏi UI sau đóng modal |
| `TC-AUTH-04` | P0 | **Chặn tầng DB khi chưa đổi mật khẩu tạm**: dùng JWT có `app_metadata.must_change_password = true` gọi trực tiếp PostgREST/RPC đọc `locations`, `bookings`, `people` | Mọi predicate `private.is_org_member/is_org_admin/can_access_location/has_location_role` trả `false` → không đọc/ghi được bất kỳ dòng dữ liệu nào ngoài `self_password` và đăng xuất |
| `TC-AUTH-05` | P0 | Đổi mật khẩu bắt buộc (`action: self_password`): nhập trùng mật khẩu tạm, mật khẩu yếu, mật khẩu >72 UTF-8 bytes (tiếng Việt có dấu), mật khẩu hợp lệ (12–128 ký tự, ≤72 bytes) | Trùng mật khẩu tạm → `staff_same_password`; yếu → `staff_weak_password`; >72 bytes → `staff_invalid_password`; hợp lệ → đổi thành công, xóa cờ `must_change_password`, revoke phiên cũ, đăng nhập lại vào app bình thường |
| `TC-AUTH-06` | P0 | Reset mật khẩu (`action: reset`): Owner reset cho nhân sự đang hoạt động; Admin thử reset Owner; tự reset chính mình; reset tài khoản đa Org | Reset hợp lệ xóa toàn bộ `auth.sessions` cũ (refresh token hỏng ngay) và bật lại `must_change_password = true`; Admin reset Owner → `staff_owner_required`; tự reset → `staff_self_reset`; tài khoản đa Org → `staff_shared_account` |
| `TC-AUTH-07` | P0 | Ngừng tài khoản nguyên tử (`action: deactivate`): Owner/Admin vô hiệu hóa nhân sự; thử tự vô hiệu hóa; thử vô hiệu hóa Owner cuối cùng | Nhân sự bị đặt `inactive`, membership tắt, lời mời pending bị thu hồi, Auth user bị ban (`876000h`) & xóa `auth.sessions`; tự deactivate → `staff_self_deactivate`; Owner cuối → `staff_last_owner` |
| `TC-AUTH-08` | P1 | Lời mời thành viên (`claim_membership_invitation`): claim đúng email đã xác thực; đổi email trên hồ sơ Person làm thu hồi lời mời cũ; kiểm tra trùng email không phân biệt hoa/thường | Claim gắn đúng `person_id` không chiếm đoạt Person khác; email khác hoa thường bị chặn bởi `people_org_lower_email_uidx` |
| `TC-AUTH-09` | P1 | Bảo vệ biên Edge Function `staff-accounts`: vượt quá 10 req/60s; gọi từ `Origin` ngoài `STAFF_ACCOUNTS_ALLOWED_ORIGINS`; gọi không có Bearer token hoặc session đã bị xóa trong `auth.sessions` | Quá hạn mức → `429 staff_rate_limited`; sai Origin → `403 staff_origin_not_allowed`; thiếu/hết hạn session → `401` |

---

### 3.2. Phân quyền 9 vai trò, Đa vai trò & Cô lập dữ liệu (RBAC & RLS)
*Nguồn kiểm chiếu: [permissionService.ts](../src/services/permissionService.ts), [SUPABASE_DATA_INTEGRITY.md](./SUPABASE_DATA_INTEGRITY.md).*

| ID | Ưu tiên | Kịch bản kiểm thử | Kết quả kỳ vọng |
|---|---|---|---|
| `TC-RBAC-01` | P0 | Kiểm tra ma trận hiển thị điều hướng & quyền đọc/ghi của đủ **9 vai trò** (`owner`, `admin`, `location_manager`, `reception`, `housekeeping`, `maintenance`, `security`, `accountant`, `collaborator`) + `multi-role` (`reception + housekeeping`) | Chính xác từng màn hình cho phép trong `APP_VIEW_ROLES`; dữ liệu nhạy cảm khách hàng (`bookings`) bị lọc theo mức `full`/`operations`/`security`; `accountant` thấy Tài chính/Tài sản/Vật tư/Nhật ký nhưng không tạo được Booking |
| `TC-RBAC-02` | P0 | Cô lập đa Tổ chức (Org A vs Org B) và đa Cơ sở (Loc A vs Loc B) trực tiếp qua Supabase REST & RPC | Tài khoản Org A đọc/ghi Org B = 0 dòng / lỗi quyền; nhân sự chỉ gán Loc A không thể đọc/ghi bất kỳ tài nguyên nào của Loc B |
| `TC-RBAC-03` | P0 | Truy cập ẩn danh (`anon`) tới mọi bảng `public.*`, mọi RPC `public.*` và mọi hàm `private.*` | Từ chối hoàn toàn (`permission denied` / 0 rows); không thể gọi trực tiếp `private.*` từ vai trò `authenticated` (trừ 4 predicate RLS) |
| `TC-RBAC-04` | P0 | Chặn ghi trực tiếp (Direct DML bypass) vào các bảng có trusted boundary: `bookings`, `space_reservations`, `tasks`, `task_checklist_items`, `maintenance_issues`, `stock_balances`, `stock_movements`, `people`, `booking_payments`, `space_rate_rules`, `booking_vouchers`, `organization_memberships` | Mọi `INSERT`/`UPDATE`/`DELETE` trực tiếp từ client `authenticated` đều bị Postgres từ chối; chỉ thay đổi được qua trusted RPC tương ứng |
| `TC-RBAC-05` | P0 | Thu hồi quyền & gỡ Cơ sở live: nhân sự đang mở app tại Loc A, Owner hạ vai trò hoặc gỡ sạch danh sách Cơ sở của nhân sự đó | Backend chặn RPC ngay lập tức; phía trình duyệt nhân sự khi reload hoặc Realtime refresh tự chuyển sang `NoLocationAccess` (còn nút Đăng xuất, ẩn toàn bộ menu & dữ liệu cũ) |
| `TC-RBAC-06` | P0 | Chuyển đổi tài khoản trên cùng trình duyệt (Owner → Housekeeping → Owner) | Không sót dữ liệu tài khoản trước, không còn `currentLocationId` cũ không hợp lệ |

---

### 3.3. Cơ sở (`Locations`) & Không gian / Phòng (`Spaces`)
*Nguồn kiểm chiếu: [LocationsView.tsx](../src/components/views/LocationsView.tsx), [SpacesView.tsx](../src/components/views/SpacesView.tsx), [20261205120000_operational_workflow_fixes.sql](../supabase/migrations/20261205120000_operational_workflow_fixes.sql).*

| ID | Ưu tiên | Kịch bản kiểm thử | Kết quả kỳ vọng |
|---|---|---|---|
| `TC-LOC-01` | P1 | Owner/Admin tạo Cơ sở mới; Manager cập nhật Cơ sở được gán (`update_location_operational`) | Lưu và đọc lại chính xác; Location Manager không tạo được Cơ sở mới (`canCreateLocation` = false) |
| `TC-LOC-02` | P1 | Kiểm tra validate `timezone` (chuỗi IANA sai như `Invalid/TZ`) và `cover_image_url` (`javascript:alert(1)`, `http://`, khoảng trắng/ký tự điều khiển) | DB và UI đều từ chối; chỉ chấp nhận `https://...` hoặc đường dẫn tương đối `/...` (không bắt đầu bằng `//`) |
| `TC-LOC-03` | P1 | Cấu hình đặt trực tuyến trên Cơ sở (`update_location_booking_settings`): bật/tắt `public_bookable`, chọn `weekend_days` (VD: `[5,6]`, `[6,7]`, rỗng `[]`, sai `[0,8]`) | Giá trị ngoài `1..7` hoặc chứa `null` bị chặn bởi CHECK constraint; lưu hợp lệ phản ánh ngay ở báo giá & Public API |
| `TC-SPC-01` | P1 | Tạo/sửa Không gian (`create_space`, `update_space_definition`) và cấu hình giá (`update_space_pricing`: giá ngày thường, cuối tuần, phí vệ sinh, số khách tiêu chuẩn, phụ thu thêm khách, tiền tệ, bật `public_bookable`) | Số âm / `NaN` / `Infinity` / tiền tệ ngoài 8 mã hỗ trợ bị chặn; khi tắt `public_bookable` hoặc để trống `nightly_rate`, phòng ẩn khỏi Public API |
| `TC-SPC-02` | P0 | Guard chuyển trạng thái phòng (`set_space_operational_status`, `set_space_housekeeping_status`): phòng đang `occupied` thử chuyển thẳng sang `unavailable`/`maintenance`; phòng còn task dọn hậu checkout thử chuyển sang `clean`; gọi lặp cùng trạng thái (idempotent) | Phòng đang có khách không thể chuyển thẳng `unavailable`/`maintenance`; còn task turnover mở không thể đánh dấu `clean`; gọi lặp trạng thái hiện tại trả thành công không bị chặn bởi guard |
| `TC-SPC-03` | P1 | Hiển thị & bộ lọc trạng thái buồng phòng thực tế (`effectiveHousekeepingStatus`): phòng đang chờ dọn hậu checkout trên [SpacesView.tsx](../src/components/views/SpacesView.tsx) & `OperationalSpacesView` | Phòng chờ dọn hậu checkout **không bao giờ** hiển thị `"Sạch"` và xuất hiện đúng khi lọc `"Cần dọn"`; mọi thay đổi housekeeping ghi `SPACE_UPDATED` vào `activity_logs` |
| `TC-SPC-04` | P2 | Stale edit guard (`editSnapshotGuard`): 2 tab cùng mở sửa 1 Space/Location, tab A lưu trước, tab B bấm lưu sau | Tab B phát hiện bản ghi đã thay đổi và cảnh báo thay vì ghi đè âm thầm |

---

### 3.4. Vòng đời Đặt chỗ (`Bookings`) & Lịch vận hành (`Calendar`)
*Nguồn kiểm chiếu: [BookingsView.tsx](../src/components/views/BookingsView.tsx), [20261205110000_accounting_controls_and_finance_ledger.sql](../supabase/migrations/20261205110000_accounting_controls_and_finance_ledger.sql), [20261205120000_operational_workflow_fixes.sql](../supabase/migrations/20261205120000_operational_workflow_fixes.sql).*

| ID | Ưu tiên | Kịch bản kiểm thử | Kết quả kỳ vọng |
|---|---|---|---|
| `TC-BKG-01` | P0 | Vòng đời chuẩn trọn vẹn: Tạo (`pending`) → Xác nhận (`confirmed`) → Hoàn thành task `booking_pre_arrival` → Nhận phòng (`checked_in`) → Trả phòng (`checked_out`) → Hoàn thành task `booking_post_checkout` | `confirmed` tạo 2 task chuẩn bị & hậu checkout; `checked_in` chuyển phòng sang `occupied`; `checked_out` nhả reservation + chuyển phòng sang `vacant`/`dirty`; hoàn thành `booking_post_checkout` đưa phòng về `clean` |
| `TC-BKG-02` | P0 | Chống trùng lịch (Collision Protection): đặt đè khung giờ cùng phòng; đặt liền kề `[T1, T2)` và `[T2, T3)`; đặt cùng giờ khác phòng; sửa booking sang phòng/giờ bị trùng | Đè cùng phòng → lỗi GiST `23P01` (rollback nguyên tử, không tạo task rác); liền kề & khác phòng → thành công; sửa bị trùng → dữ liệu booking & reservation cũ giữ nguyên |
| `TC-BKG-03` | P0 | Máy trạng thái & guard nghiệp vụ: thử nhảy cóc `pending → checked_in`, thử mở lại `checked_out`/`cancelled`/`no_show`, thử tạo/check-in trên Location không `active` hoặc Space `unavailable` | Mọi chuyển trạng thái trái phép đều bị DB từ chối; trạng thái kết thúc không thể sửa ngày/phòng |
| `TC-BKG-04` | P1 | Sửa phòng/ngày trước khi check-in khi `booking_pre_arrival` đang `in_progress`/`blocked`/`completed`; thử hủy `booking_pre_arrival` trên booking đang active | Sửa ngày/phòng tự mở lại & reset checklist `booking_pre_arrival`; không cho hủy task `booking_pre_arrival` khi booking còn active |
| `TC-BKG-05` | P1 | Hủy (`cancelled`) & Không đến (`no_show`) từ `pending`/`confirmed` | Nhả `space_reservations` (`active = false`), phòng đặt lại được ngay cho khách khác, dọn/hủy task chuẩn bị chưa làm |
| `TC-BKG-06` | P1 | Đủ 5 loại booking (`overnight`, `day_use`, `event`, `internal`, `maintenance_block`) | Lưu đúng loại; `internal` và `maintenance_block` **không sinh** task dọn phòng khách (guest turnover) |
| `TC-BKG-07` | P0 | Công thức & ràng buộc tài chính trên Booking: gửi `discount > base + cleaning + tax`, `deposit > total`, số âm/`NaN`, tiền tệ lạ, hoặc gửi `total_amount` giả lệch công thức | DB chặn vi phạm; server luôn tự tính lại `total_amount = base + cleaning + tax - discount`; lễ tân bị chặn chiết khấu trái phép sau check-in |
| `TC-BKG-08` | P1 | Lịch vận hành (`CalendarView`), tìm kiếm theo mã ngắn 6 ký tự / tên khách & phân trang cửa sổ lịch sử (`HistoryFooter` / `ensureBookingRange`) | Hiển thị đúng khối thời gian theo múi giờ cơ sở, lọc theo trạng thái booking/thanh toán, bấm tải thêm lịch sử không làm mất dữ liệu hiện có |

---

### 3.5. Tài chính, Sổ thu chi & Báo cáo (`FinanceReportsView` & `booking_payments`)
*Nguồn kiểm chiếu: [FinanceReportsView.tsx](../src/components/views/FinanceReportsView.tsx), [20261205110000_accounting_controls_and_finance_ledger.sql](../supabase/migrations/20261205110000_accounting_controls_and_finance_ledger.sql).*

| ID | Ưu tiên | Kịch bản kiểm thử | Kết quả kỳ vọng |
|---|---|---|---|
| `TC-FIN-01` | P0 | Ghi nhận thanh toán qua `record_booking_payment`: đặt cọc (`deposit`) → thanh toán phần còn lại (`payment`) → hoàn tiền một phần (`refund`) → hoàn tiền vượt mức thực thu | Cập nhật sổ `booking_payments` nguyên tử và tự suy ra `payment_status` (`unpaid` → `partial` → `paid` → `refunded`); hoàn tiền vượt thực thu bị DB từ chối |
| `TC-FIN-02` | P0 | Phân quyền thu/chi theo vai trò: `reception` thử ghi `refund`/`adjustment` hoặc ghi thanh toán trên đơn đã `checked_out`/`cancelled`/`no_show`; `housekeeping`/`security`/`collaborator` thử gọi `record_booking_payment` hoặc `read_booking_payments_for_app` | Lễ tân chỉ ghi được `deposit`/`payment` trên đơn chưa kết thúc; mọi thao tác vượt quyền bị từ chối ở cả UI lẫn DB |
| `TC-FIN-03` | P1 | Tính toán 4 tab trong [FinanceReportsView.tsx](../src/components/views/FinanceReportsView.tsx): `Công nợ & Đặt phòng`, `Sổ thu chi`, `Bảo trì & Tài sản`, `Kiểm kê & Hao hụt` + bộ lọc kỳ (`Tháng này`, `Tháng trước`, `Quý này`, `Tất cả`) | Doanh thu & công nợ loại trừ đúng `draft`/`inquiry`/`cancelled`/`no_show` và `internal`/`maintenance_block`; đổi kỳ tự gọi `ensureBookingRange` tải đúng dữ liệu lịch sử |
| `TC-FIN-04` | P1 | Chỉnh chi phí bảo trì (`set_maintenance_issue_cost`) và giá trị tài sản: thử sửa chi phí trên sự cố đã `closed` bằng `location_manager` vs `accountant`/`owner`; thử sửa tài chính tài sản đã `disposed` bằng `location_manager` vs `owner` | Sự cố `closed`: chỉ Owner/Admin/Accountant được sửa; tài sản `disposed`: chỉ Owner/Admin được sửa |
| `TC-FIN-05` | P1 | Xuất CSV báo cáo tài chính (`csvExport.ts`) với dữ liệu chứa ký tự nguy hiểm (`=CMD()`, `+1`, `-2`, `@SUM`, dấu phẩy, xuống dòng, tiếng Việt có dấu) | File UTF-8 BOM mở đúng tiếng Việt trong Excel, mọi ô bắt đầu bằng `=`, `+`, `-`, `@` được vô hiệu hóa (chống CSV injection) |
| `TC-FIN-06` | P1 | Audit diff tài chính trong `activity_logs` khi tạo/sửa giá booking, ghi thanh toán, sửa chi phí bảo trì | Ghi nhận đầy đủ `previous_data` và `new_data` các trường tiền tệ, không tạo bản ghi trùng từ frontend |

---

### 3.6. Bảng giá động, Đợt Lễ/Khuyến mãi & Mã Voucher
*Nguồn kiểm chiếu: [RateRulesTab.tsx](../src/components/views/pricing/RateRulesTab.tsx), [VouchersTab.tsx](../src/components/views/pricing/VouchersTab.tsx), [20261206100000_public_booking_pricing_and_vouchers.sql](../supabase/migrations/20261206100000_public_booking_pricing_and_vouchers.sql).*

| ID | Ưu tiên | Kịch bản kiểm thử | Kết quả kỳ vọng |
|---|---|---|---|
| `TC-PRC-01` | P0 | Tính giá từng đêm (`nightlyBreakdown`) qua `quote_booking_pricing`: kỳ nghỉ vắt qua cả ngày thường & cuối tuần (theo `weekend_days` của Location) + phụ thu khách thêm (`guestCount > includedGuests`) + phí vệ sinh | Mỗi đêm lấy đúng `nightlyRate` hoặc `weekendRate`; phụ thu = `(guestCount - includedGuests) × extraGuestFee × số đêm`; tổng = `roomSubtotal + extraGuestFeeTotal + cleaningFee - discount` |
| `TC-PRC-02` | P0 | Quy tắc giá (`space_rate_rules`): tạo/sửa/xóa `holiday`, `promotion`, `custom` với 3 kiểu `fixed_price`, `percent`, `fixed_delta`, lọc `days_of_week`, `min_nights`, `priority`, `allow_promotion` (áp toàn cơ sở vs áp riêng 1 phòng) | Khi trùng ngày, rule cụ thể theo phòng / độ ưu tiên cao hơn thắng; `promotion` không được tăng giá (`adjustment_value <= 0` với percent/delta); chỉ áp `promotion` chồng lên `holiday` khi `allow_promotion = true` |
| `TC-PRC-03` | P0 | Đủ **8 điều kiện từ chối Voucher** (`booking_vouchers`): sai/tắt (`voucher_invalid`), chưa tới/quá hạn (`voucher_expired`), hết lượt (`voucher_exhausted`), thiếu đêm (`voucher_min_nights`), thiếu giá trị tối thiểu (`voucher_min_subtotal`), trùng ngày lễ khi `allow_on_holiday = false` (`voucher_not_allowed_on_holiday`), trùng khuyến mãi khi `stackable_with_promotion = false` (`voucher_not_stackable`), sai phòng (`voucher_space_mismatch`) | Trả chính xác mã lỗi tiếng Anh & thông báo tiếng Việt tương ứng; voucher phần trăm tôn trọng trần `max_discount_amount`; không bao giờ giảm vượt tổng đơn (tổng ≥ 0) |
| `TC-PRC-04` | P1 | Báo giá gộp nhiều phòng trong 1 đơn (`spaceIds` ≥ 2): kiểm tra tổng `capacity`, tổng `includedGuests`, và thử gộp 2 phòng khác đơn vị tiền tệ (`VND` + `USD`) | Gộp cùng tiền tệ tính đúng tổng giá & sức chứa; khác tiền tệ trả lỗi `mixed_currency_spaces` |
| `TC-PRC-05` | P1 | Quản trị UI & phân quyền: `owner`/`admin`/`location_manager` tạo/sửa/xóa ở tab `Đợt Lễ & Khuyến mãi` và `Mã voucher` trong [SpacesView.tsx](../src/components/views/SpacesView.tsx); `reception` dùng nút "Tính báo giá" trong [BookingsView.tsx](../src/components/views/BookingsView.tsx) nhưng không chỉnh/xóa được rule/voucher | Lễ tân đọc và báo giá được nhưng bị chặn mọi RPC `upsert_*`/`delete_*` |

---

### 3.7. Cổng Public Booking API (`public-booking`) & Tích hợp External CMS
*Nguồn kiểm chiếu: [PUBLIC_BOOKING_API.md](./PUBLIC_BOOKING_API.md), [EXTERNAL_CMS_GUIDE.md](./EXTERNAL_CMS_GUIDE.md), [handler.ts](../supabase/functions/public-booking/handler.ts), repo `cms-the18thplace` (`src/lib/lom-client.ts`).*

| ID | Ưu tiên | Kịch bản kiểm thử | Kết quả kỳ vọng |
|---|---|---|---|
| `TC-PUB-01` | P0 | `GET /locations` & `GET /catalog` (không filter và filter theo `locationCode`, `locationId`, `spaceId`) | Chỉ trả Cơ sở `active` + `public_bookable = true` và Phòng `active` + `public_bookable = true` + có `nightly_rate`; có `catalogVersion` thay đổi khi dữ liệu đổi; **tuyệt đối không rò rỉ** voucher, khách hàng hay phòng nội bộ |
| `TC-PUB-02` | P0 | `GET /calendar`: phòng có booking `pending`/`confirmed`/`checked_in`, booking `cancelled`, và sự cố bảo trì `critical`; khoảng >90 ngày; `from < hôm nay`; `to > +210 ngày` | Chỉ liệt kê ngày bận của reservation `active = true` (không gồm `cancelled`), không chứa PII; vi phạm giới hạn trả `400` đúng mã (`calendar_range_too_long`, `check_in_in_past`, `booking_too_far_ahead`) |
| `TC-PUB-03` | P0 | `GET /availability` & `POST /quote`: tìm phòng trống theo số khách + mã voucher (gồm trường hợp voucher chỉ hợp lệ cho phòng lớn, không đạt `min_subtotal` cho phòng nhỏ) | Phòng đang bận hoặc `capacity < guests` không xuất hiện; phòng không đạt điều kiện voucher vẫn hiển thị kèm `voucherError` và báo giá gốc chưa áp mã |
| `TC-PUB-04` | P0 | `POST /bookings` hợp lệ + **Server-authoritative pricing**: gửi kèm trường `totalAmount: 1` giả mạo trong JSON | Tạo đơn `pending`, `paymentStatus: unpaid`, trả `bookingCode` 6 ký tự; giá lưu DB là giá server tự tính lại, bỏ qua hoàn toàn giá client gửi; khóa lịch GiST và tăng `voucher.used_count` nguyên tử |
| `TC-PUB-05` | P0 | **Idempotency & Anti-abuse**: gửi lặp `POST /bookings` cùng `Idempotency-Key` + cùng payload; gửi lại cùng key nhưng đổi ngày/phòng; tạo quá `PUBLIC_BOOKING_MAX_PENDING_PER_PHONE` (mặc định 3) đơn `pending` cùng SĐT tại 1 cơ sở | Cùng key + cùng payload → trả đúng đơn cũ không tạo trùng; cùng key + khác payload → `409 idempotency_conflict`; vượt số đơn pending/SĐT → `429 phone_pending_limit_reached` |
| `TC-PUB-06` | P0 | **Bảo mật biên Public API (Hosted)**: gọi từ `Origin` lạ; thiếu `turnstileToken` hoặc token giả trên production; gọi dồn dập vượt ngưỡng rate limit IP đọc/ghi; truyền SQL/payload độc hại | Sai Origin → `403 origin_not_allowed`; thiếu/sai Turnstile → `400`/`403` (fail-closed); vượt tần suất → `429 rate_limited`; lỗi nội bộ không bao giờ lộ stacktrace/SQL raw |
| `TC-CMS-01` | P0 | **E2E CMS ↔ LOM (Đồng bộ 1 chiều)**: cấu hình `cms-the18thplace` trỏ `LOM_API_BASE` thật (`CMS_DEMO_LOM_SNAPSHOT=false`); thêm/sửa giá phòng trên LOM → kiểm tra `/phong` và `/co-so/[code]` trên CMS; tắt `public_bookable` trên LOM → truy cập lại URL phòng cũ trên CMS | CMS hiển thị đúng giá/sức chứa từ LOM; khi tắt mở bán trên LOM, CMS trả `404` ẩn phòng ngay nhưng bài viết Firestore vẫn được giữ khi bật lại |
| `TC-CMS-02` | P0 | **E2E CMS ↔ LOM (Đặt phòng hoàn chỉnh)**: khách xem lịch trống trên CMS → chọn ngày + nhập voucher → xem báo giá → đặt phòng → Lễ tân mở LOM kiểm tra `BookingsView` & `CalendarView` → xác nhận hoặc hủy đơn | Đơn mới xuất hiện ngay trên LOM ở trạng thái `pending` kèm mã 6 ký tự & giá khớp 100%; ngày vừa đặt lập tức khóa trên lịch CMS; nếu Lễ tân hủy trên LOM, lịch CMS mở trống lại ngay |

---

### 3.8. Nhiệm vụ (`Tasks`), Bảo trì (`Maintenance`), Tài sản (`Assets`), Vật tư (`Inventory`) & Nhật ký (`Activity`)

| ID | Ưu tiên | Kịch bản kiểm thử | Kết quả kỳ vọng |
|---|---|---|---|
| `TC-TSK-01` | P1 | Tạo task có checklist (`create_task_with_checklist`), đổi người phụ trách (`update_task_core`), tick từng mục (`set_task_checklist_item_completed`), hoàn thành (`complete_task_with_operations`) ở cả Kanban & Danh sách | Nút "Hoàn thành" chỉ mở khi checklist xong; nhân sự không được gán bị chặn thao tác; `update_task_core` không cho shortcut nhảy thẳng `completed`; gọi hoàn thành 2 lần là idempotent (đúng 1 log) |
| `TC-TSK-02` | P0 | Chặn tham chiếu chéo Cơ sở: tạo/sửa Task ở Loc A nhưng truyền `space_id`, `booking_id`, `asset_id`, hoặc `maintenance_issue_id` của Loc B | DB từ chối hoàn toàn |
| `TC-MNT-01` | P0 | Bảo trì mức `critical` trên phòng trống vs phòng đang `occupied`: tạo sự cố → triage → gán → `in_progress` → `resolved` → `closed` | Trên phòng trống: tự tạo reservation bảo trì & chuyển phòng sang `maintenance`, khi giải quyết/đóng thì nhả reservation & phục hồi `active`. Trên phòng đang có khách: không phá booking hiện tại nhưng chặn tạo booking mới chồng lấn |
| `TC-MNT-02` | P0 | **Đa sự cố critical trên cùng 1 phòng**: tạo 2 sự cố `critical` cùng lúc trên Space A → giải quyết sự cố 1 → giải quyết sự cố 2 | Giải quyết sự cố 1 giữ phòng ở trạng thái `maintenance` và tiếp tục khóa khoảng trống; chỉ sau khi giải quyết sự cố 2 phòng mới trở về `active` |
| `TC-MNT-03` | P1 | Cơ sở không có nhân sự `maintenance` & báo động giả: Manager tự bắt đầu sửa từ `reported`/`triaged`, hoặc đóng trực tiếp `reported`/`triaged → closed` | Hoạt động trơn tru không bị tắc; đóng báo động giả tự chuyển task bảo trì liên kết sang `cancelled` |
| `TC-MNT-04` | P0 | Chống existence/status oracle: nhân sự không có quyền gọi `set_maintenance_issue_status` với ID tồn tại vs không tồn tại | Trả cùng lỗi `maintenance transition not authorized` trước khi lộ trạng thái hay khóa dòng |
| `TC-AST-01` | P1 | Tạo/sửa tài sản (`assets`), gắn phòng, đổi tình trạng (`good` → `needs_attention` → `damaged` → `disposed`); thử chuyển `location_id` sang cơ sở ngoài quyền | Chuyển `location_id` ra ngoài phạm vi bị chặn bởi RLS (0 dòng bị ảnh hưởng / lỗi) |
| `TC-INV-01` | P0 | Vòng đời kho (`record_stock_movement`): `stock_in` → `transfer` giữa 2 kho → `consumption` → `adjustment_in/out` → `damaged`/`lost`; thử xuất quá tồn kho; thử ghi sai `base_unit` hoặc mặt hàng `active = false` | Tồn kho (`stock_balances`) và lịch sử (`stock_movements`) cập nhật nguyên tử; xuất quá tồn bị từ chối và tồn kho không đổi; sai đơn vị / hàng ngừng hoạt động bị chặn |
| `TC-INV-02` | P0 | Phân quyền vật tư: `housekeeping`/`reception`/`maintenance` chỉ ghi được `consumption`, bị chặn `stock_in`/`transfer`/`adjustment`; `security`/`accountant`/`collaborator` chỉ xem; chặn sửa đổi phạm vi `location_inventory_settings` | Thực thi chuẩn cả UI lẫn DB |
| `TC-ACT-01` | P1 | Nhật ký hoạt động (`activity_logs`): kiểm tra sau mỗi luồng trusted (Booking, Task, Maintenance, Inventory, Staff) | Đúng 1 bản ghi cho mỗi hành động (không trùng do frontend ghi thêm), đủ `actor_user_id` & `created_at`; vai trò ngoài `owner`/`admin`/`location_manager`/`accountant` đọc được 0 dòng |

---

### 3.9. Realtime & Kiểm thử Đồng thời (Concurrency)
*Nguồn kiểm chiếu: [native-concurrency-audit.mjs](../scripts/native-concurrency-audit.mjs).*

| ID | Ưu tiên | Kịch bản kiểm thử | Kết quả kỳ vọng |
|---|---|---|---|
| `TC-RT-01` | P1 | Mở 2 trình duyệt độc lập (Owner & Housekeeping): Owner cập nhật Task/Booking → quan sát tab Housekeeping | Nhận sự kiện Realtime và đồng bộ lại snapshot sau debounce mà không cần F5; không tạo trùng channel, không bị vòng lặp refresh, dọn channel khi logout |
| `TC-CONC-01` | P0 | **5 kịch bản Native PG 17 sẵn có**: (1) 2 phiên đặt cùng phòng; (2) 2 phiên hoàn thành cùng task; (3) Booking rồi Critical Maintenance; (4) Critical Maintenance rồi Booking; (5) Chuyển kho đối nghịch A→B và B→A | Đúng 1 giao dịch thắng khi tranh phòng (`23P01`), 1 effect cho task, 0 active overlap, bảo toàn tổng tồn kho và không tồn âm |
| `TC-CONC-02` | P0 | **Kịch bản đồng thời cần bổ sung cho tính năng mới**: (1) 5 request `public_create_booking` song song tranh suất phòng cuối & lượt voucher cuối (`max_uses = 1`); (2) 2 request song song cùng `Idempotency-Key`; (3) 2 request `record_booking_payment` hoàn tiền song song trên cùng booking | Đúng 1 đơn lấy được phòng/lượt voucher cuối (`used_count` không vượt `max_uses`); trùng `Idempotency-Key` chỉ tạo 1 booking; tổng hoàn tiền không bao giờ vượt số thực thu |

---

### 3.10. UI/UX, Accessibility (WCAG 2.2 AA), PWA, Bảo mật & Vận hành (Ops)
*Nguồn kiểm chiếu: [ui-audit.mjs](../scripts/ui-audit.mjs), [ui-walkthrough.mjs](../scripts/ui-walkthrough.mjs), [vercel.json](../vercel.json), [errorReporting.ts](../src/services/errorReporting.ts), [PWA_PLAN.md](./PWA_PLAN.md), [DATABASE_BACKUP.md](./DATABASE_BACKUP.md).*

| ID | Ưu tiên | Kịch bản kiểm thử | Kết quả kỳ vọng |
|---|---|---|---|
| `TC-UI-01` | P1 | Chạy [ui-audit.mjs](../scripts/ui-audit.mjs) `--check` (743 màn hình thực tế: `phone`/`tablet`/`desktop` × (6 gates + 9 vai trò × 23 tab) = 213×3; `desktopLg`/`ultrawide` × (6 gates + 2 vai trò × 23 tab) = 52×2) | **0** vi phạm axe WCAG 2.2 AA, **0** runtime error, **0** tràn ngang (`overflowX`), **0** touch target < 24×24px trên phone/tablet |
| `TC-UI-02` | P1 | Chạy [ui-walkthrough.mjs](../scripts/ui-walkthrough.mjs) `--check` + mở rộng cho Pricing/Vouchers/Quote | Tất cả bước PASS, **0** native browser dialog (`alert`/`confirm`/`prompt`), mọi lỗi hiển thị trong dialog, 100% tiếng Việt chuẩn |
| `TC-PWA-01` | P1 | Kiểm thử PWA trên Android Chrome, iOS Safari (Add to Home Screen) và Desktop Chrome ([manifest.webmanifest](../public/manifest.webmanifest), [sw.js](../public/sw.js), [offline.html](../public/offline.html)) | Cài đặt standalone đúng logo The 18th Place; tắt mạng hiển thị `offline.html`; kiểm tra DevTools Application → Cache Storage xác nhận **không cache** bất kỳ request Supabase Auth/REST/Realtime nào; có mạng lại hoạt động bình thường |
| `TC-SEC-01` | P0 | Kiểm tra bundle `dist/` sau `bun run build` và HTTP Headers trên URL Vercel deploy | Bundle không chứa `SERVICE_ROLE_KEY`, `SUPABASE_DB_URL`; production CSP `connect-src` khóa đúng `VITE_SUPABASE_URL` (không wildcard); response có đủ 6 header trong [vercel.json](../vercel.json) (`CSP frame-ancestors 'none'`, `HSTS`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`) |
| `TC-SEC-02` | P1 | Kiểm tra Sentry opt-in ([errorReporting.ts](../src/services/errorReporting.ts)): tắt khi không có `VITE_SENTRY_DSN`; khi bật, thử ném lỗi chứa email, SĐT, JWT, Bearer token, query string REST | Toàn bộ PII/token bị thay bằng `[email]`, `[phone]`, `[jwt]`, `Bearer [token]`, bỏ query string và bỏ DOM breadcrumbs |
| `TC-OPS-01` | P0 | **Backup & Restore Drill** ([database-backup.yml](../.github/workflows/database-backup.yml) & [DATABASE_BACKUP.md](./DATABASE_BACKUP.md)) | Chạy workflow tạo artifact mã hóa `age` → kiểm tra `sha256sum -c` → giải mã → `pg_restore --list` → restore thử vào PostgreSQL 17 tạm sạch (tuyệt đối không restore vào DB thật), đối chiếu số bảng & dữ liệu |
| `TC-OPS-02` | P1 | **Real-Staff Pilot (3–5 ngày)** theo [PRODUCTION_READINESS_REAL_STAFF_PILOT.md](./PRODUCTION_READINESS_REAL_STAFF_PILOT.md) với 4–6 nhân sự thật (Manager, Reception, Housekeeping, Maintenance, + Accountant/Security) | Nhân sự thực hiện ca làm việc thật không cần cầm tay chỉ việc; mọi ghi nhận được phân loại đúng 1 trong 5 nhãn (`Product defect`, `UX friction`, `Training/wording`, `Missing capability`, `Operational policy gap`), không còn P0/P1 mở |

---

## 4. Lộ trình thực thi (5 Giai đoạn)

1. **Giai đoạn 1 — Local & CI Automated Gate (~15 phút, an toàn 100%)**
   - Chạy toàn bộ cổng kiểm tra tiêu chuẩn trong `lom-the18thplace`:
     - `bun run lint`
     - `bun test --isolate`
     - `bun run test` (Vitest + PGlite trên 49 migrations)
     - `bun audit`
     - `bun run build` (+ quét bundle `dist/` kiểm tra không rò secret)
     - Chạy [native-concurrency-audit.mjs](../scripts/native-concurrency-audit.mjs) trên PG 17 native
     - Chạy `bun run ui:walkthrough` & `bun run ui:audit`
2. **Giai đoạn 2 — Vá các khoảng trống tự động hóa (Test Script Hardening)**
   - Cập nhật [full-product-hosted-uat.mjs](../scripts/full-product-hosted-uat.mjs) & [full-product-browser-uat.mjs](../scripts/full-product-browser-uat.mjs) (thêm bước đổi mật khẩu lần đầu `self_password`, kiểm thử tab `Tài chính`/`Không gian & Phòng`, sổ thu chi `booking_payments`, rate rules & vouchers).
   - Bổ sung case `deactivate` vào [staff-account-hosted-test.mjs](../scripts/staff-account-hosted-test.mjs).
   - Thêm script `scripts/public-booking-hosted-test.mjs` cho 6 endpoints của `public-booking` (kèm CORS, rate limit, Turnstile, idempotency, voucher, cleanup).
   - Mở rộng [native-concurrency-audit.mjs](../scripts/native-concurrency-audit.mjs) cho `TC-CONC-02` và [ui-walkthrough.mjs](../scripts/ui-walkthrough.mjs) cho Pricing/Vouchers.
3. **Giai đoạn 3 — Hosted Supabase, Edge Functions & E2E LOM ↔ CMS**
   - Chạy UAT hosted trên tổ chức tổng hợp cô lập (`disposable-fixtures`), đối chiếu kết quả từng test case `TC-AUTH`, `TC-RBAC`, `TC-BKG`, `TC-FIN`, `TC-PRC`, `TC-PUB`, `TC-RT`.
   - Chạy E2E `TC-CMS-01` & `TC-CMS-02` giữa repo `cms-the18thplace` và LOM hosted.
   - **Cleanup bắt buộc**: xóa sạch 100% dữ liệu tổng hợp & Auth user test, xác minh lại còn 0 bản ghi tồn dư.
4. **Giai đoạn 4 — Ops, Security, PWA & Hygiene trước Pilot/Go-Live**
   - Kiểm tra URL deploy Vercel đúng commit `main`, HTTP headers (`TC-SEC-01`), PWA trên thiết bị thật (`TC-PWA-01`), Sentry scrubbing (`TC-SEC-02`).
   - Thực hiện Backup & Restore drill (`TC-OPS-01`).
   - Dọn hygiene đã phát hiện: xóa Edge Function cũ `auth-phase1-fixture-bootstrap`, cập nhật [REMOTE_HISTORY.md](../supabase/migrations/REMOTE_HISTORY.md) cho đủ 49 migrations, cân nhắc bổ sung 3 FK index theo Performance Advisor, và chốt phương án cho `leaked-password-protection` (nâng gói Pro hoặc ghi nhận biện pháp bù trừ).
5. **Giai đoạn 5 — Controlled Real-Staff Pilot & Nghiệm thu (Go/No-Go)**
   - Triển khai nhóm nhân sự thật quy mô nhỏ 3–5 ngày, tổng hợp phát hiện, sửa dứt điểm `Product defect` kèm regression test trước khi mở rộng toàn hệ thống.

---

## 5. Tiêu chí nghiệm thu (Exit Criteria) & Phân mức lỗi

- **Mức lỗi**:
  - **P0 (Blocker)**: Lộ dữ liệu/vượt quyền RLS, rò rỉ đa tổ chức/cơ sở, sai lệch tài chính/tồn kho/đặt trùng phòng, vượt qua trusted RPC hoặc `must_change_password`. → **0 lỗi P0**.
  - **P1 (Critical)**: Hỏng luồng nghiệp vụ cốt lõi, mất cập nhật/trạng thái cũ sau thu hồi quyền, lỗi Public API/CMS đồng bộ, lỗi backup/restore. → **0 lỗi P1**.
  - **P2 (Major)**: Lỗi UX/responsive/accessibility nhẹ, hiệu năng chậm đo đạc được, tồn dư tài liệu/index. → Có kế hoạch xử lý hoặc chấp nhận có văn bản.
  - **P3 (Minor)**: Thẩm mỹ/câu chữ nhỏ → ghi nhận backlog.
- **Điều kiện PASS toàn hệ thống**: 100% Giai đoạn 1–3 PASS, 0 tồn dư dữ liệu test trên Supabase, Backup/Restore drill đã kiểm chứng thực tế, Frontend Vercel đã chứng minh chạy đúng bản `main`, và Pilot không còn lỗi P0/P1 mở.
