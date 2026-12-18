export class PublicBookingError extends Error {
  constructor(
    public code: string,
    public status = 400,
    public customMessage?: string,
  ) {
    super(code);
  }
}

export interface CreatePublicBookingInput {
  idempotencyKey: string;
  requestHash: string;
  locationId: string;
  spaceIds: string[];
  checkIn: string;
  checkOut: string;
  guestCount: number;
  customerName: string;
  customerPhone: string;
  customerEmail: string | null;
  specialRequests: string | null;
  voucherCode: string | null;
}

export interface QuotePublicBookingInput {
  locationId: string;
  spaceIds: string[];
  checkIn: string;
  checkOut: string;
  guestCount: number;
  voucherCode: string | null;
}

export interface PublicBookingDependencies {
  listLocations(): Promise<unknown[]>;
  getCatalog?(params: {
    locationCode: string | null;
    locationId: string | null;
    spaceId: string | null;
  }): Promise<unknown>;
  getSpaceCalendar?(params: {
    locationId: string;
    spaceId: string;
    from: string;
    to: string;
  }): Promise<unknown>;
  searchAvailability(params: {
    locationId: string;
    checkIn: string;
    checkOut: string;
    guestCount: number;
    voucherCode: string | null;
  }): Promise<unknown>;
  quoteBooking(input: QuotePublicBookingInput): Promise<unknown>;
  createBooking(input: CreatePublicBookingInput): Promise<unknown>;
  /** A booking already saved under this Idempotency-Key and request, or null. */
  findBookingReplay?(idempotencyKey: string, requestHash: string): Promise<unknown | null>;
  consumeRateLimit(key: string, bucket: string, limit: number, windowSeconds: number): Promise<boolean>;
  verifyTurnstile?(token: string, remoteIp: string | null): Promise<boolean>;
}

export interface PublicBookingHandlerOptions {
  allowedOrigins?: string[];
  requireAllowedOrigins?: boolean;
  requireTurnstile?: boolean;
  trustedProxySecret?: string;
  readRateLimit?: { requests: number; windowSeconds: number };
  writeRateLimit?: { requests: number; windowSeconds: number };
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const LOCATION_CODE_RE = /^[A-Za-z0-9_-]{1,32}$/;
const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const ERROR_CATALOG: Record<string, { status: number; message: string }> = {
  origin_not_allowed: { status: 403, message: 'Tên miền gửi yêu cầu không được phép truy cập.' },
  method_not_allowed: { status: 405, message: 'Phương thức HTTP không được hỗ trợ.' },
  not_found: { status: 404, message: 'Không tìm thấy đường dẫn API.' },
  rate_limited: { status: 429, message: 'Bạn thao tác quá nhanh. Vui lòng thử lại sau ít phút.' },
  turnstile_required: { status: 400, message: 'Vui lòng hoàn thành xác minh bảo mật trước khi gửi đơn.' },
  turnstile_verification_failed: { status: 403, message: 'Xác minh bảo mật không hợp lệ hoặc đã hết hạn. Vui lòng thử lại.' },
  invalid_idempotency_key: { status: 400, message: 'Thiếu hoặc sai định dạng mã Idempotency-Key.' },
  idempotency_conflict: { status: 409, message: 'Mã Idempotency-Key đã được dùng cho nội dung đặt phòng khác.' },
  invalid_booking_request: { status: 400, message: 'Dữ liệu đặt phòng chưa hợp lệ.' },
  invalid_location_id: { status: 400, message: 'Mã cơ sở không hợp lệ.' },
  invalid_location_code: { status: 400, message: 'Mã cơ sở (code) không hợp lệ.' },
  invalid_space_id: { status: 400, message: 'Mã phòng không hợp lệ.' },
  invalid_dates: { status: 400, message: 'Ngày nhận phòng và trả phòng không hợp lệ.' },
  calendar_range_too_long: { status: 400, message: 'Khoảng xem lịch trống tối đa 90 ngày.' },
  'invalid booking interval': { status: 400, message: 'Ngày trả phòng phải sau ngày nhận phòng.' },
  check_in_in_past: { status: 400, message: 'Ngày nhận phòng không thể ở quá khứ.' },
  stay_too_long: { status: 400, message: 'Đặt phòng trực tuyến hỗ trợ tối đa 30 đêm mỗi đơn.' },
  invalid_stay_nights: { status: 400, message: 'Số đêm lưu trú không hợp lệ.' },
  booking_too_far_ahead: { status: 400, message: 'Chỉ hỗ trợ đặt trước tối đa 180 ngày.' },
  invalid_guest_count: { status: 400, message: 'Số lượng khách phải từ 1 trở lên.' },
  guest_count_exceeds_capacity: { status: 400, message: 'Số lượng khách vượt quá sức chứa tối đa của phòng đã chọn.' },
  invalid_customer_name: { status: 400, message: 'Vui lòng nhập họ tên người đặt hợp lệ.' },
  invalid_customer_phone: { status: 400, message: 'Vui lòng nhập số điện thoại hợp lệ (8–15 chữ số).' },
  invalid_customer_email: { status: 400, message: 'Địa chỉ email không hợp lệ.' },
  'booking requires at least one space': { status: 400, message: 'Vui lòng chọn ít nhất một phòng.' },
  'space does not belong to location': { status: 400, message: 'Phòng không thuộc cơ sở đã chọn.' },
  location_not_available: { status: 404, message: 'Cơ sở hiện không tồn tại hoặc chưa mở đặt trực tuyến.' },
  space_not_bookable: { status: 400, message: 'Phòng hiện chưa sẵn sàng hoặc chưa có giá để đặt trực tuyến.' },
  mixed_currency_spaces: { status: 400, message: 'Không thể gộp nhiều phòng khác đơn vị tiền tệ trong cùng đơn.' },
  space_not_available: { status: 409, message: 'Rất tiếc, phòng vừa chọn đã có người đặt hoặc đang bảo trì trong khoảng ngày này.' },
  phone_pending_limit_reached: { status: 429, message: 'Số điện thoại này đang có quá nhiều đơn chờ xác nhận. Vui lòng liên hệ lễ tân để được hỗ trợ.' },
  voucher_invalid: { status: 400, message: 'Mã ưu đãi không tồn tại hoặc đã ngừng áp dụng.' },
  voucher_space_mismatch: { status: 400, message: 'Mã ưu đãi không áp dụng cho phòng bạn đang chọn.' },
  voucher_expired: { status: 400, message: 'Mã ưu đãi đã hết hạn hoặc chưa tới thời gian áp dụng.' },
  voucher_exhausted: { status: 400, message: 'Mã ưu đãi đã hết lượt sử dụng.' },
  voucher_min_nights: { status: 400, message: 'Đơn đặt chưa đạt số đêm tối thiểu để áp dụng mã ưu đãi.' },
  voucher_min_subtotal: { status: 400, message: 'Giá trị đơn chưa đạt mức tối thiểu để áp dụng mã ưu đãi.' },
  voucher_not_allowed_on_holiday: { status: 400, message: 'Mã ưu đãi không áp dụng cho giai đoạn ngày lễ.' },
  voucher_not_stackable: { status: 400, message: 'Mã ưu đãi không dùng kèm chương trình khuyến mãi đang áp dụng.' },
  public_booking_operation_failed: { status: 503, message: 'Hệ thống đặt phòng tạm thời bận. Vui lòng thử lại sau.' },
};

export const PUBLIC_BOOKING_ALLOWED_ERROR_CODES = new Set(Object.keys(ERROR_CATALOG));

function isValidIsoDate(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  const match = DATE_RE.exec(value.trim());
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

function normalizeVoucherCode(value: unknown): string | null {
  if (value === undefined || value === null || value === '') return null;
  if (typeof value !== 'string') throw new PublicBookingError('voucher_invalid', 400);
  const clean = value.trim().toUpperCase();
  if (!clean) return null;
  if (clean.length > 40 || /\s/.test(clean)) throw new PublicBookingError('voucher_invalid', 400);
  return clean;
}

function normalizeRoute(pathname: string): string {
  const trimmed = pathname.replace(/\/+$/, '') || '/';
  const withoutPrefix = trimmed
    .replace(/^\/functions\/v1/, '')
    .replace(/^\/public-booking/, '')
    .replace(/^\/v1/, '');
  return withoutPrefix || '/';
}

const IPV4_PART_RE = /^(0|[1-9]\d{0,2})$/;

function isValidIpAddress(raw: unknown): raw is string {
  if (typeof raw !== 'string') return false;
  const value = raw.trim();
  if (!value || value.length > 45 || /[^0-9a-fA-F:.]/.test(value)) {
    return false;
  }

  if (!value.includes(':')) {
    const parts = value.split('.');
    if (parts.length !== 4) return false;
    return parts.every((part) => IPV4_PART_RE.test(part) && Number(part) <= 255);
  }

  const doubleColonParts = value.split('::');
  if (doubleColonParts.length > 2) return false;

  const hasCompression = doubleColonParts.length === 2;
  const leftSegments = doubleColonParts[0] ? doubleColonParts[0].split(':') : [];
  const rightSegments = hasCompression && doubleColonParts[1] ? doubleColonParts[1].split(':') : [];

  let ipv4Hextets = 0;
  const tailSegments = hasCompression ? rightSegments : leftSegments;
  if (tailSegments.length > 0 && tailSegments[tailSegments.length - 1].includes('.')) {
    const maybeIpv4 = tailSegments.pop()!;
    const v4Parts = maybeIpv4.split('.');
    if (v4Parts.length !== 4 || !v4Parts.every((p) => IPV4_PART_RE.test(p) && Number(p) <= 255)) {
      return false;
    }
    ipv4Hextets = 2;
  }

  const allHex = [...leftSegments, ...(hasCompression ? rightSegments : [])];
  if (!allHex.every((seg) => /^[0-9a-fA-F]{1,4}$/.test(seg))) {
    return false;
  }

  const totalHextets = allHex.length + ipv4Hextets;
  return hasCompression ? totalHextets < 8 : totalHextets === 8;
}

function constantTimeEqual(a: string, b: string): boolean {
  const aBytes = new TextEncoder().encode(a);
  const bBytes = new TextEncoder().encode(b);
  const maxLen = Math.max(aBytes.length, bBytes.length);
  let diff = aBytes.length ^ bBytes.length;
  for (let i = 0; i < maxLen; i++) {
    diff |= (aBytes[i] ?? 0) ^ (bBytes[i] ?? 0);
  }
  return diff === 0;
}

function extractClientIp(req: Request, trustedProxySecret?: string): string | null {
  const secret = trustedProxySecret?.trim();
  if (secret) {
    const providedSecret = req.headers.get('x-lom-proxy-secret')?.trim() ?? '';
    const forwardedVisitorIp = req.headers.get('x-lom-client-ip')?.trim() ?? '';
    if (
      providedSecret &&
      constantTimeEqual(providedSecret, secret) &&
      isValidIpAddress(forwardedVisitorIp)
    ) {
      return forwardedVisitorIp;
    }
  }

  const cfIp = req.headers.get('cf-connecting-ip')?.trim();
  if (cfIp) return cfIp;
  const xff = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim();
  if (xff) return xff;
  const realIp = req.headers.get('x-real-ip')?.trim();
  return realIp || null;
}

async function sha256Hex(value: string): Promise<string> {
  const bytes = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function parseSpaceIds(raw: unknown): string[] {
  if (!Array.isArray(raw) || raw.length === 0 || raw.length > 20) {
    throw new PublicBookingError('booking requires at least one space', 400);
  }
  const unique = new Set<string>();
  for (const item of raw) {
    if (typeof item !== 'string' || !UUID_RE.test(item.trim())) {
      throw new PublicBookingError('invalid_booking_request', 400);
    }
    unique.add(item.trim().toLowerCase());
  }
  return [...unique].sort();
}

function parseQuoteBody(body: Record<string, unknown>): QuotePublicBookingInput {
  const locationId = typeof body.locationId === 'string' ? body.locationId.trim() : '';
  if (!UUID_RE.test(locationId)) throw new PublicBookingError('invalid_location_id', 400);

  const checkIn = typeof body.checkIn === 'string' ? body.checkIn.trim() : '';
  const checkOut = typeof body.checkOut === 'string' ? body.checkOut.trim() : '';
  if (!isValidIsoDate(checkIn) || !isValidIsoDate(checkOut) || checkIn >= checkOut) {
    throw new PublicBookingError('invalid_dates', 400);
  }

  const rawGuests = body.guestCount ?? 1;
  const guestCount = typeof rawGuests === 'number' ? rawGuests : Number(rawGuests);
  if (!Number.isInteger(guestCount) || guestCount < 1 || guestCount > 100) {
    throw new PublicBookingError('invalid_guest_count', 400);
  }

  return {
    locationId,
    spaceIds: parseSpaceIds(body.spaceIds),
    checkIn,
    checkOut,
    guestCount,
    voucherCode: normalizeVoucherCode(body.voucherCode),
  };
}

function parseCreateBookingBody(body: Record<string, unknown>, idempotencyKey: string): Omit<CreatePublicBookingInput, 'requestHash'> {
  if (typeof body.website === 'string' && body.website.trim().length > 0) {
    throw new PublicBookingError('invalid_booking_request', 400);
  }
  const base = parseQuoteBody(body);

  const customerName = typeof body.customerName === 'string' ? body.customerName.trim() : '';
  if (!customerName || customerName.length > 200) {
    throw new PublicBookingError('invalid_customer_name', 400);
  }

  const customerPhone = typeof body.customerPhone === 'string' ? body.customerPhone.trim() : '';
  const phoneDigits = customerPhone.replace(/\D/g, '');
  if (phoneDigits.length < 8 || phoneDigits.length > 15) {
    throw new PublicBookingError('invalid_customer_phone', 400);
  }

  let customerEmail: string | null = null;
  if (body.customerEmail !== undefined && body.customerEmail !== null && body.customerEmail !== '') {
    if (typeof body.customerEmail !== 'string') {
      throw new PublicBookingError('invalid_customer_email', 400);
    }
    const cleanEmail = body.customerEmail.trim().toLowerCase();
    if (cleanEmail.length > 254 || !EMAIL_RE.test(cleanEmail)) {
      throw new PublicBookingError('invalid_customer_email', 400);
    }
    customerEmail = cleanEmail;
  }

  let specialRequests: string | null = null;
  if (body.specialRequests !== undefined && body.specialRequests !== null && body.specialRequests !== '') {
    if (typeof body.specialRequests !== 'string' || body.specialRequests.length > 1000) {
      throw new PublicBookingError('invalid_booking_request', 400);
    }
    specialRequests = body.specialRequests.trim() || null;
  }

  // Note: client-supplied pricing/discount/total/status fields are intentionally ignored.
  return {
    idempotencyKey,
    ...base,
    customerName,
    customerPhone,
    customerEmail,
    specialRequests,
  };
}

function errorResponse(code: string, status: number, headers: Record<string, string>, customMessage?: string) {
  const meta = ERROR_CATALOG[code];
  return new Response(
    JSON.stringify({
      error: code,
      message: customMessage ?? meta?.message ?? ERROR_CATALOG.public_booking_operation_failed.message,
    }),
    { status: meta?.status ?? status, headers },
  );
}

export function handler(deps: PublicBookingDependencies, options: PublicBookingHandlerOptions = {}) {
  const allowed = (options.allowedOrigins ?? [])
    .map((origin) => origin.trim().replace(/\/$/, ''))
    .filter(Boolean);
  const failClosedCors = options.requireAllowedOrigins === true && allowed.length === 0;
  const readLimit = options.readRateLimit ?? { requests: 60, windowSeconds: 60 };
  const writeLimit = options.writeRateLimit ?? { requests: 5, windowSeconds: 3600 };

  const baseHeaders: Record<string, string> = {
    'Access-Control-Allow-Headers': 'content-type, idempotency-key, apikey, authorization, x-client-info',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    Vary: 'Origin',
  };

  return async (req: Request): Promise<Response> => {
    const origin = req.headers.get('origin');
    const normalizedOrigin = origin ? origin.trim().replace(/\/$/, '') : null;
    const originAllowed =
      !failClosedCors &&
      (allowed.length === 0 || (normalizedOrigin !== null && allowed.includes(normalizedOrigin)));

    const headers: Record<string, string> = { ...baseHeaders };
    if (!failClosedCors && allowed.length === 0) {
      headers['Access-Control-Allow-Origin'] = '*';
    } else if (normalizedOrigin && originAllowed) {
      headers['Access-Control-Allow-Origin'] = normalizedOrigin;
    }

    if (origin !== null && !originAllowed) {
      return errorResponse('origin_not_allowed', 403, headers);
    }
    if (req.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers });
    }

    try {
      const url = new URL(req.url);
      const route = normalizeRoute(url.pathname);
      const clientIp = extractClientIp(req, options.trustedProxySecret);
      const rateKey = await sha256Hex(clientIp ?? normalizedOrigin ?? 'anonymous');

      if (req.method === 'GET' && route === '/locations') {
        if (!(await deps.consumeRateLimit(rateKey, 'public_read', readLimit.requests, readLimit.windowSeconds))) {
          throw new PublicBookingError('rate_limited', 429);
        }
        const locations = await deps.listLocations();
        return new Response(JSON.stringify({ locations }), { status: 200, headers });
      }

      if (req.method === 'GET' && route === '/catalog') {
        if (!(await deps.consumeRateLimit(rateKey, 'public_read', readLimit.requests, readLimit.windowSeconds))) {
          throw new PublicBookingError('rate_limited', 429);
        }
        let locationCode: string | null = null;
        if (url.searchParams.has('locationCode')) {
          const rawCode = url.searchParams.get('locationCode')?.trim() ?? '';
          if (!LOCATION_CODE_RE.test(rawCode)) throw new PublicBookingError('invalid_location_code', 400);
          locationCode = rawCode.toUpperCase();
        }
        let locationId: string | null = null;
        if (url.searchParams.has('locationId')) {
          const rawLocationId = url.searchParams.get('locationId')?.trim() ?? '';
          if (!UUID_RE.test(rawLocationId)) throw new PublicBookingError('invalid_location_id', 400);
          locationId = rawLocationId;
        }
        let spaceId: string | null = null;
        if (url.searchParams.has('spaceId')) {
          const rawSpaceId = url.searchParams.get('spaceId')?.trim() ?? '';
          if (!UUID_RE.test(rawSpaceId)) throw new PublicBookingError('invalid_space_id', 400);
          spaceId = rawSpaceId;
        }
        if (!deps.getCatalog) throw new PublicBookingError('public_booking_operation_failed', 503);
        const catalog = await deps.getCatalog({ locationCode, locationId, spaceId });
        return new Response(JSON.stringify(catalog), { status: 200, headers });
      }

      if (req.method === 'GET' && route === '/calendar') {
        if (!(await deps.consumeRateLimit(rateKey, 'public_read', readLimit.requests, readLimit.windowSeconds))) {
          throw new PublicBookingError('rate_limited', 429);
        }
        const locationId = url.searchParams.get('locationId')?.trim() ?? '';
        if (!UUID_RE.test(locationId)) throw new PublicBookingError('invalid_location_id', 400);
        const spaceId = url.searchParams.get('spaceId')?.trim() ?? '';
        if (!UUID_RE.test(spaceId)) throw new PublicBookingError('invalid_space_id', 400);
        const from = url.searchParams.get('from')?.trim() ?? '';
        const to = url.searchParams.get('to')?.trim() ?? '';
        if (!isValidIsoDate(from) || !isValidIsoDate(to) || from >= to) {
          throw new PublicBookingError('invalid_dates', 400);
        }
        if (!deps.getSpaceCalendar) throw new PublicBookingError('public_booking_operation_failed', 503);
        const calendar = await deps.getSpaceCalendar({ locationId, spaceId, from, to });
        return new Response(JSON.stringify(calendar), { status: 200, headers });
      }

      if (req.method === 'GET' && route === '/availability') {
        if (!(await deps.consumeRateLimit(rateKey, 'public_read', readLimit.requests, readLimit.windowSeconds))) {
          throw new PublicBookingError('rate_limited', 429);
        }
        const locationId = url.searchParams.get('locationId')?.trim() ?? '';
        if (!UUID_RE.test(locationId)) throw new PublicBookingError('invalid_location_id', 400);

        const checkIn = url.searchParams.get('checkIn')?.trim() ?? '';
        const checkOut = url.searchParams.get('checkOut')?.trim() ?? '';
        if (!isValidIsoDate(checkIn) || !isValidIsoDate(checkOut) || checkIn >= checkOut) {
          throw new PublicBookingError('invalid_dates', 400);
        }

        const rawGuests = url.searchParams.get('guests') ?? '1';
        const guestCount = Number(rawGuests);
        if (!Number.isInteger(guestCount) || guestCount < 1 || guestCount > 100) {
          throw new PublicBookingError('invalid_guest_count', 400);
        }

        const voucherCode = normalizeVoucherCode(url.searchParams.get('voucherCode'));
        const availability = await deps.searchAvailability({
          locationId,
          checkIn,
          checkOut,
          guestCount,
          voucherCode,
        });
        return new Response(JSON.stringify(availability), { status: 200, headers });
      }

      if (req.method === 'POST' && route === '/quote') {
        if (!(await deps.consumeRateLimit(rateKey, 'public_read', readLimit.requests, readLimit.windowSeconds))) {
          throw new PublicBookingError('rate_limited', 429);
        }
        const rawBody = await req.text();
        if (rawBody.length > 16000) throw new PublicBookingError('invalid_booking_request', 400);
        let parsed: unknown;
        try {
          parsed = JSON.parse(rawBody);
        } catch {
          throw new PublicBookingError('invalid_booking_request', 400);
        }
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
          throw new PublicBookingError('invalid_booking_request', 400);
        }
        const input = parseQuoteBody(parsed as Record<string, unknown>);
        const quote = await deps.quoteBooking(input);
        return new Response(JSON.stringify({ quote }), { status: 200, headers });
      }

      if (req.method === 'POST' && route === '/bookings') {
        const idempotencyKey = req.headers.get('idempotency-key')?.trim() ?? '';
        if (idempotencyKey.length < 8 || idempotencyKey.length > 128 || /\s/.test(idempotencyKey)) {
          throw new PublicBookingError('invalid_idempotency_key', 400);
        }
        const rawBody = await req.text();
        if (rawBody.length > 16000) throw new PublicBookingError('invalid_booking_request', 400);
        let parsed: unknown;
        try {
          parsed = JSON.parse(rawBody);
        } catch {
          throw new PublicBookingError('invalid_booking_request', 400);
        }
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
          throw new PublicBookingError('invalid_booking_request', 400);
        }
        const bodyObj = parsed as Record<string, unknown>;
        const bookingInput = parseCreateBookingBody(bodyObj, idempotencyKey);
        const requestHash = await sha256Hex(
          JSON.stringify({
            locationId: bookingInput.locationId,
            spaceIds: bookingInput.spaceIds,
            checkIn: bookingInput.checkIn,
            checkOut: bookingInput.checkOut,
            guestCount: bookingInput.guestCount,
            customerName: bookingInput.customerName,
            customerPhone: bookingInput.customerPhone.replace(/\D/g, ''),
            customerEmail: bookingInput.customerEmail,
            specialRequests: bookingInput.specialRequests,
            voucherCode: bookingInput.voucherCode,
          }),
        );

        // A resend of a booking that was already saved comes back as it was. It is looked up
        // before the hourly limit and the Turnstile check, because the resend may carry a token
        // already spent on the first send.
        if (deps.findBookingReplay) {
          if (!(await deps.consumeRateLimit(rateKey, 'public_read', readLimit.requests, readLimit.windowSeconds))) {
            throw new PublicBookingError('rate_limited', 429);
          }
          const replay = await deps.findBookingReplay(idempotencyKey, requestHash);
          if (replay) {
            return new Response(JSON.stringify({ booking: replay }), { status: 201, headers });
          }
        }

        if (!(await deps.consumeRateLimit(rateKey, 'public_write_booking', writeLimit.requests, writeLimit.windowSeconds))) {
          throw new PublicBookingError('rate_limited', 429);
        }

        if (options.requireTurnstile) {
          const turnstileToken = typeof bodyObj.turnstileToken === 'string' ? bodyObj.turnstileToken.trim() : '';
          if (!turnstileToken || turnstileToken.length > 4096) {
            throw new PublicBookingError('turnstile_required', 400);
          }
          if (!deps.verifyTurnstile) {
            throw new PublicBookingError('public_booking_operation_failed', 503);
          }
          const ok = await deps.verifyTurnstile(turnstileToken, clientIp);
          if (!ok) {
            throw new PublicBookingError('turnstile_verification_failed', 403);
          }
        }


        const booking = await deps.createBooking({
          ...bookingInput,
          requestHash,
        });
        return new Response(JSON.stringify({ booking }), { status: 201, headers });
      }

      if (
        route === '/locations' ||
        route === '/catalog' ||
        route === '/calendar' ||
        route === '/availability' ||
        route === '/quote' ||
        route === '/bookings'
      ) {
        return errorResponse('method_not_allowed', 405, headers);
      }
      return errorResponse('not_found', 404, headers);
    } catch (err) {
      if (err instanceof PublicBookingError) {
        return errorResponse(err.code, err.status, headers, err.customMessage);
      }
      return errorResponse('public_booking_operation_failed', 503, headers);
    }
  };
}
