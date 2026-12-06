# Giai đoạn 5 — Bộ Hướng Dẫn Triển Khai Pilot Nhân Sự Thật (`The 18th Place`)

**Tổ chức mục tiêu:** `The 18th Place` (`code: the-18th-place`, Supabase project `nuqvsubteppsopuubgza`)  
**Cơ sở tham chiếu:** [INTER_DEPARTMENT_WORKFLOW_SOP.md](./INTER_DEPARTMENT_WORKFLOW_SOP.md), [Sổ tay vai trò (`docs/sop/`)](./sop/PLAYBOOK_MANAGER_ADMIN.md), [PRODUCTION_READINESS_REAL_STAFF_PILOT.md](./PRODUCTION_READINESS_REAL_STAFF_PILOT.md), [TEST_PLAN_LOM.md](./TEST_PLAN_LOM.md), [PHASE4_OPS_SECURITY_PWA_READINESS_REPORT.md](./reports/PHASE4_OPS_SECURITY_PWA_READINESS_REPORT.md)

> **Mục tiêu:** Đưa hệ thống từ trạng thái *"đạt kiểm thử kỹ thuật 100%"* sang *"vận hành thật có kiểm soát với 4–6 nhân sự trong 3–5 ngày"* nhằm thu thập phản hồi thực tế, loại bỏ lỗi phát sinh trên hiện trường, và chỉ chốt Go-Live rộng sau khi đạt đủ tiêu chí nghiệm thu.

---

## 1. Hiện trạng Day-0 của Organization `the-18th-place` (Kiểm tra ngày 2026-12-06)

Trước khi bắt đầu ca làm việc thật, dữ liệu thực tế trên `the-18th-place` đang ở trạng thái khởi tạo sạch:

| Hạng mục | Số liệu hiện tại | Ghi chú chuẩn bị Day-0 |
|---|---|---|
| Cơ sở (`locations`) | `1` (`public_bookable = false`) | Kiểm tra lại múi giờ (`Asia/Ho_Chi_Minh`), giờ nhận/trả chuẩn (`14:00`/`12:00`), `weekend_days` |
| Phòng / Không gian (`spaces`) | `0` | Cần tạo phòng, sức chứa, `included_guests`, giá đêm/cuối tuần, phí vệ sinh |
| Nhân sự đang hoạt động | `2` (`owner`, `admin`, `location_manager`) | Chưa có tài khoản `reception`, `housekeeping`, `maintenance`, `accountant`, `security` |
| Đặt phòng / Quy tắc giá / Voucher | `0` / `0` / `0` | Nạp đặt phòng đang có hoặc tạo quy tắc giá/voucher pilot |
| Kho vật tư / Điểm kho / Tài sản | `0` / `0` / `0` | Tạo mặt hàng tiêu hao cơ bản, điểm kho của cơ sở, tài sản trọng yếu |

---

## 2. Cổng Mở Màn Tiền Pilot (Bắt buộc PASS 100% trước khi phát tài khoản nhân sự)

Không triển khai nhân sự trên bản frontend cũ hoặc thiếu backup. Chủ sở hữu hoàn tất **4 bước hạ tầng P1**:

1. **Redeploy `chuotbeo8x/lom-the18thplace` nhánh `main` lên Vercel** (`VITE_SUPABASE_URL` & `VITE_SUPABASE_PUBLISHABLE_KEY` trỏ đúng `nuqvsubteppsopuubgza`).
2. **Sửa env/secrets và redeploy `chuotbeo8x/cms-the18thplace`** (chỉ bắt buộc nếu Pilot bao gồm nhận đơn từ website CMS; với Pilot nội bộ LOM có thể chạy với `LOM_SKIP_CMS_CHECK=true`).
3. **Cấu hình Supabase Edge Function Secrets trên `nuqvsubteppsopuubgza`**:
   - `STAFF_ACCOUNTS_ALLOWED_ORIGINS="https://lom-the18thplace.vercel.app"` (kèm domain riêng nếu có).
   - `PUBLIC_BOOKING_ALLOWED_ORIGINS="https://cms-the18thplace.vercel.app"` (và `TURNSTILE_SECRET_KEY` nếu mở public CMS).
4. **Cấu hình GitHub Actions Backup** trên repo `chuotbeo8x/lom-the18thplace`:
   - Tạo cặp khóa `age` offline (`age-keygen -o lom-backup-key.txt`), lưu private key ngoại tuyến an toàn.
   - Thêm GitHub Variable `BACKUP_AGE_RECIPIENT` (`age1...`) và Secret `SUPABASE_DB_URL` (chuỗi Session Pooler port `5432`).
   - Chạy thử workflow `Database backup` một lần và xác nhận artifact `.dump.age` được tải lên.

### Lệnh xác nhận tự động trước giờ G:
```bash
# Kiểm tra đủ LOM + CMS + Edge CORS + PWA:
node scripts/pilot-launch-gate.mjs

# Hoặc nếu Pilot nội bộ chỉ LOM (chưa bật CMS):
LOM_SKIP_CMS_CHECK=true node scripts/pilot-launch-gate.mjs

# Tùy chọn kiểm tra đăng nhập Owner chỉ-đọc:
VITE_SUPABASE_PUBLISHABLE_KEY="<publishable_key>" \
LOM_PILOT_OWNER_EMAIL="<owner_email>" \
LOM_PILOT_OWNER_PASSWORD="<owner_password>" \
node scripts/pilot-launch-gate.mjs
```
Chỉ chuyển sang **Day-0** khi kết quả in `verdict: "GO_FOR_PILOT"` (mọi gate P0/P1 đều `PASS`).

---

## 3. Checklist Day-0 — Thiết lập Dữ liệu & Cấp Tài khoản

### 3.1. Chuẩn bị dữ liệu cơ sở & vận hành (Owner / Location Manager)
- [ ] **Cơ sở**: Rà soát tên, địa chỉ, múi giờ (`Asia/Ho_Chi_Minh`), giờ check-in/check-out mặc định, và `weekend_days` (ví dụ Thứ 6–Thứ 7 `[5, 6]`). Giữ `public_bookable = false` nếu chỉ Pilot nội bộ LOM.
- [ ] **Không gian & Phòng**: Tạo toàn bộ phòng dùng cho Pilot, cấu hình `type`, `capacity`, `included_guests`, `nightly_rate`, `weekend_rate`, `cleaning_fee`, `extra_guest_fee`, `currency = 'VND'`.
- [ ] **Vật tư & Kho**: Tạo tối thiểu 1 điểm kho tại cơ sở và các mặt hàng tiêu hao hay dùng (khăn, nước suối, bộ bàn chải…), nhập tồn đầu kỳ bằng `stock_in`.
- [ ] **Tài sản**: Ghi nhận các tài sản giá trị cao theo từng phòng (TV, điều hòa, máy nước nóng…) để kiểm chứng luồng gán sự cố bảo trì.
- [ ] **Lịch sử đối chiếu song song (Free Plan Guardrail)**: Trong suốt 3–5 ngày Pilot trên gói Supabase Free, **vẫn duy trì bản ghi song song** (sổ/sheet đặt phòng & thu chi) để đối chiếu cuối ngày và đảm bảo có thể phục hồi nhanh nhất nếu có sự cố.

### 3.2. Đội hình & Cấp tài khoản (4–6 nhân sự thật)
| Vai trò | Số lượng | Phạm vi cơ sở | Nhiệm vụ chính trong Pilot |
|---|---:|---|---|
| `location_manager` | 1 | Cơ sở Pilot | Điều phối ca sáng, phân công Task/Bảo trì, duyệt giá/voucher, xử lý ngoại lệ |
| `reception` | 1–2 | Cơ sở Pilot | Tạo booking, kiểm tra sẵn sàng, check-in/checkout, ghi nhận thu tiền `booking_payments` |
| `housekeeping` | 1–2 | Cơ sở Pilot | Nhận việc dọn phòng, làm checklist pre-arrival & post-checkout turnover, xuất tiêu hao vật tư |
| `maintenance` | 1 | Cơ sở Pilot | Tiếp nhận & xử lý sự cố `low`/`critical`, đánh dấu `in_progress` → `resolved` |
| `accountant` *(tùy chọn)* | 1 | Toàn tổ chức | Kiểm tra tab `Tài chính & Báo cáo`, đối soát thu/hoàn tiền, nhập chi phí bảo trì, xuất CSV |
| `security` *(tùy chọn)* | 1 | Cơ sở Pilot | Theo dõi hiện diện phòng `occupied`, báo cáo sự cố khẩn mà không thấy PII nhạy cảm |

**Quy trình phát tài khoản an toàn:**
- [ ] Owner/Admin tạo từng tài khoản riêng lẻ tại tab `Nhân sự & Phân công` (tuyệt đối **không** dùng chung tài khoản).
- [ ] Mật khẩu tạm thời được tạo mạnh, dài ≥ 12 ký tự, gửi riêng từng người (không gửi mật khẩu chung lên nhóm chat).
- [ ] Yêu cầu nhân sự mở `https://lom-the18thplace.vercel.app`, đăng nhập lần đầu → bắt buộc đổi mật khẩu tại màn hình gate (`must_change_password`), sau đó mới thấy dữ liệu cơ sở.
- [ ] Hướng dẫn nhân sự cài PWA ra màn hình chính (Chrome Android `Cài đặt ứng dụng` / Safari iOS `Thêm vào MH chính`).

---

## 4. Lịch trình Pilot 5 Ngày

| Ngày | Trọng tâm kiểm thử thực tế | Tiêu chí kiểm tra cuối ngày |
|---|---|---|
| **Day 1 — Khởi động & Luồng cốt lõi** | Nhận phòng khách mới/đã đặt: Lễ tân tạo booking → chuẩn bị pre-arrival → check-in → ghi nhận thanh toán cọc (`booking_payments`) → Buồng phòng cập nhật trạng thái dọn phòng | Không tắc ở bước check-in readiness; Realtime cập nhật giữa Lễ tân ↔ Buồng phòng không cần F5 cứng |
| **Day 2 — Trả phòng & Tiêu hao kho** | Checkout → hệ thống tự mở task turnover sau trả phòng → Buồng phòng tick checklist & hoàn thành để phòng về `sạch` → ghi nhận `consumption` vật tư minibar/buồng | Phòng `occupied` trả về `vacant + clean` đúng sau checklist; tồn kho trừ khớp thực tế, không âm kho |
| **Day 3 — Ngoại lệ, Bảo trì & Offline PWA** | Báo sự cố `low` và `critical` (trên phòng trống & phòng có khách); Lễ tân bấm `Tính theo bảng giá` + mã voucher; nhân sự thử tắt mạng trên điện thoại để kiểm tra `offline.html` rồi bật mạng lại | Phòng bảo trì `critical` khóa đặt phòng chồng lấn; bật mạng lại đồng bộ sạch dữ liệu Supabase |
| **Day 4 — Kế toán, Điều chuyển quyền & Reset mật khẩu** | Kế toán rà soát 4 tab `Tài chính & Báo cáo`, nhập chi phí sự cố đã `closed`, xuất CSV kiểm tra tiếng Việt có dấu trên Excel; Owner thử đổi phạm vi/reset mật khẩu 1 tài khoản test | File CSV không lỗi font/lệch cột; tài khoản bị thu hồi/reset mật khẩu rớt phiên cũ ngay |
| **Day 5 — Tổng kết & Phân loại Nghiệm thu** | Đối chiếu 100% booking + thu chi trên LOM với sổ song song; họp nhanh 20 phút với 4–6 nhân sự để ghi nhận nguyên văn điểm vướng; chấm bảng Go/No-Go bên dưới | Hoàn tất phân loại toàn bộ ghi nhận vào đúng 1 trong 5 nhãn; chốt `Go-Live` hay `Fix trước Go-Live` |

---

## 5. Phiếu Quan sát Theo Vai trò *(Không cầm tay chỉ việc)*

> **Nguyên tắc quan sát:** Để nhân sự tự thao tác ca làm việc thật. Chỉ giải thích khi họ bị chặn hoàn toàn, và ghi lại **chính xác câu họ thốt ra** kèm màn hình/nút vừa bấm.

### Lễ tân (`reception`)
- Tìm được ngay khách sắp đến (`check-in`) và khách sắp trả (`checkout`) hôm nay chưa?
- Khi bị chặn check-in (do phòng bẩn hoặc thiếu task chuẩn bị), thông báo lý do trên màn hình có đủ rõ để biết phải gọi ai không?
- Khi báo giá phòng tự động + mã giảm giá, có biết tổng tiền đã bao gồm phí vệ sinh/phụ thu thêm khách hay chưa?

### Buồng phòng (`housekeeping`)
- Mở app đầu ca có thấy ngay danh sách phòng cần dọn và checklist bắt buộc không?
- Có phân biệt rõ phòng đang chờ dọn hậu trả phòng vs phòng chỉ dọn lẻ không?
- Thao tác tick checklist & xuất vật tư tiêu hao trên màn hình điện thoại có vừa ngón tay, không bị che nút khi cuộn không?

### Bảo trì (`maintenance`)
- Khi nhận báo hỏng, có dễ phân biệt sự cố `critical` (đang khóa phòng) với sự cố thường không?
- Đường dẫn từ `assigned` → `in_progress` → `resolved` có tự nhiên, có biết khi nào phòng hết bị khóa không?

### Quản lý cơ sở (`location_manager`)
- Đầu buổi sáng nhìn vào tổng quan cơ sở có nắm được ngay điểm nóng (phòng chưa sẵn sàng, sự cố khẩn, kho chạm ngưỡng tối thiểu)?
- Thao tác điều chuyển/phân công người xử lý task hay chỉnh quy tắc giá lễ/cuối tuần có trơn tru không?

### Kế toán (`accountant`) & Bảo vệ (`security`)
- **Kế toán:** Sổ `booking_payments` (thu/hoàn tiền) và tab `Bảo trì & Tài sản` có khớp số học với chứng từ chuyển khoản thực tế? File xuất CSV mở trên Excel/Google Sheets có sạch công thức và đúng tiếng Việt?
- **Bảo vệ:** Có xem được đúng danh sách khách/hiện diện trong ngày tại cơ sở được giao mà không bị rối bởi nút nghiệp vụ thừa không?

---

## 6. Biểu mẫu Nhật ký Sự cố & Tiêu chí Chốt Go/No-Go

Mọi ghi nhận trong 5 ngày **chỉ được gắn đúng 1 trong 5 nhãn chuẩn**:
- `Product defect` — Hành vi sai quy tắc nghiệp vụ/RLS/tài chính/tồn kho/đồng bộ. *(Bắt buộc sửa ngay + viết regression test trước Go-Live rộng)*
- `UX friction` — Hệ thống chạy đúng nhưng thao tác khó tìm, nhiều bước, chữ nhỏ hoặc gây hiểu nhầm. *(Xếp hạng theo tần suất gặp)*
- `Training/wording` — Hệ thống hợp lý nhưng nhân sự chưa quen thuật ngữ/quy ước. *(Chỉnh tài liệu hướng dẫn hoặc nhãn tiếng Việt nếu phổ biến)*
- `Missing capability` — Quy trình thực tế tại cơ sở đòi hỏi nghiệp vụ hệ thống chưa hỗ trợ. *(Đưa vào backlog sau khi đánh giá tác động)*
- `Operational policy gap` — Quy trình nội bộ của cơ sở chưa thống nhất (không phải lỗi phần mềm). *(Thống nhất quy định vận hành nội bộ)*

| STT | Ngày | Vai trò & Màn hình | Mô tả ngắn + Nguyên văn phản hồi | Nhãn phân loại | Mức độ (P0–P3) | Trạng thái xử lý |
|---|---|---|---|---|---|---|
| 1 | `YYYY-MM-DD` | `...` | `...` | `Product defect` / `UX friction` / ... | `P0` / `P1` / `P2` / `P3` | `Mở` / `Đã vá + test` |

### Bảng Chấm điểm Nghiệm thu Cuối Giai đoạn 5 (Exit Criteria)
Hệ thống chỉ được tuyên bố **GO-LIVE RỘNG (PRODUCTION READY)** khi toàn bộ các dòng dưới đây đạt **PASS**:

1. [ ] `node scripts/pilot-launch-gate.mjs` đạt **PASS 100%** (LOM Vercel đúng build `main`, CMS live nếu mở bán online, Edge CORS chuẩn, `Database backup` nightly chạy xanh).
2. [ ] Không còn tồn dư tài khoản/dữ liệu thử nghiệm; mọi nhân sự dùng tài khoản cá nhân đã đổi mật khẩu tạm.
3. [ ] Đối chiếu 3–5 ngày Pilot: **0 sai lệch** số lượng booking, lịch trống, tiền thu/hoàn (`booking_payments`), tồn kho (`stock_balances`), hoặc phạm vi phân quyền giữa các cơ sở.
4. [ ] **0 lỗi P0** và **0 lỗi P1** (`Product defect`) còn mở (mọi lỗi P0/P1 phát sinh đã sửa kèm test tự động vượt CI).
5. [ ] Toàn bộ `UX friction` / `Missing capability` mức P2 còn lại đã có quyết định xử lý rõ ràng bằng văn bản hoặc backlog ưu tiên.

---

## 7. Quy trình Ứng phó Khẩn cấp & Thu hồi Trong Pilot
- **Phát hiện lộ tài khoản / nhân sự nghỉ đột xuất:** Owner/Admin vào `Nhân sự & Phân công` → đặt trạng thái **Ngừng hoạt động (Deactivate)** hoặc gọi action `reset` qua `staff-accounts`. Hệ thống sẽ ban Auth account và xóa sạch `auth.sessions` ngay lập tức (không đợi hết hạn JWT ở phiên làm việc nhạy cảm qua Edge).
- **Nghi ngờ lỗi P0 (rò quyền, trùng phòng, lệch tiền/tồn kho):** Dừng ngay thao tác trên màn hình liên quan, chụp màn hình + ghi lại giờ/mã đơn ngắn (`#XXXXXX`), chuyển tạm quy trình sang sổ dự phòng Day-0 và thông báo nhóm kỹ thuật kiểm tra `activity_logs` & database ngay trong giờ.
- **Tạm đóng bán trực tuyến trên CMS khẩn cấp:** Owner vào `Cơ sở` hoặc `Không gian & Phòng` tắt công tắc `Mở đặt trực tuyến (public_bookable)` → CMS lập tức ẩn phòng & trả `404` cho trang chi tiết phòng mà không mất dữ liệu bài viết.
