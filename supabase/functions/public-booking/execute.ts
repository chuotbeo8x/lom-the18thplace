import {
  PUBLIC_BOOKING_ALLOWED_ERROR_CODES,
  PublicBookingError,
  type CreatePublicBookingInput,
  type QuotePublicBookingInput,
} from './handler.ts';

function mapSqlError(err: any): never {
  if (err instanceof PublicBookingError) throw err;
  if (err?.code === '23P01') {
    throw new PublicBookingError('space_not_available', 409);
  }
  const msg = typeof err?.message === 'string' ? err.message : '';
  if (PUBLIC_BOOKING_ALLOWED_ERROR_CODES.has(msg)) {
    const status =
      msg === 'location_not_available'
        ? 404
        : msg === 'space_not_available' || msg === 'idempotency_conflict'
          ? 409
          : msg === 'phone_pending_limit_reached'
            ? 429
            : 400;
    throw new PublicBookingError(msg, status);
  }
  throw new PublicBookingError('public_booking_operation_failed', 503);
}

export async function consumePublicRateLimit(
  sql: any,
  key: string,
  bucket: string,
  limit: number,
  windowSeconds: number,
): Promise<boolean> {
  try {
    const [row] = await sql`
      select private.consume_public_rate_limit(${key}, ${bucket}, ${limit}, ${windowSeconds}) as allowed
    `;
    return row?.allowed === true;
  } catch {
    throw new PublicBookingError('public_booking_operation_failed', 503);
  }
}

export async function listPublicLocations(sql: any): Promise<unknown[]> {
  try {
    const [row] = await sql`select private.public_list_locations() as locations`;
    return Array.isArray(row?.locations) ? row.locations : [];
  } catch (err) {
    mapSqlError(err);
  }
}

export async function getPublicCatalog(
  sql: any,
  params: {
    locationCode: string | null;
    locationId: string | null;
    spaceId: string | null;
  },
): Promise<unknown> {
  try {
    const [row] = await sql`
      select private.public_get_catalog(
        ${params.locationCode},
        nullif(${params.locationId ?? ''}, '')::uuid,
        nullif(${params.spaceId ?? ''}, '')::uuid
      ) as catalog
    `;
    return row?.catalog ?? null;
  } catch (err) {
    mapSqlError(err);
  }
}

export async function getPublicSpaceCalendar(
  sql: any,
  params: {
    locationId: string;
    spaceId: string;
    from: string;
    to: string;
  },
): Promise<unknown> {
  try {
    const [row] = await sql`
      select private.public_space_calendar(
        ${params.locationId}::uuid,
        ${params.spaceId}::uuid,
        ${params.from}::date,
        ${params.to}::date
      ) as calendar
    `;
    return row?.calendar ?? null;
  } catch (err) {
    mapSqlError(err);
  }
}

export async function searchPublicAvailability(
  sql: any,
  params: {
    locationId: string;
    checkIn: string;
    checkOut: string;
    guestCount: number;
    voucherCode: string | null;
  },
): Promise<unknown> {
  try {
    const [row] = await sql`
      select private.public_search_availability(
        ${params.locationId}::uuid,
        ${params.checkIn}::date,
        ${params.checkOut}::date,
        ${params.guestCount}::integer,
        ${params.voucherCode}
      ) as data
    `;
    return row?.data ?? null;
  } catch (err) {
    mapSqlError(err);
  }
}

export async function quotePublicBooking(sql: any, input: QuotePublicBookingInput): Promise<unknown> {
  try {
    const [row] = await sql`
      select private.public_quote_booking(
        ${input.locationId}::uuid,
        ${input.spaceIds}::uuid[],
        ${input.checkIn}::date,
        ${input.checkOut}::date,
        ${input.guestCount}::integer,
        ${input.voucherCode}
      ) as quote
    `;
    return row?.quote ?? null;
  } catch (err) {
    mapSqlError(err);
  }
}

export async function findPublicBookingReplay(
  sql: any,
  idempotencyKey: string,
  requestHash: string,
): Promise<unknown | null> {
  try {
    const [row] = await sql`
      select private.public_booking_replay(${idempotencyKey}, ${requestHash}) as booking
    `;
    return row?.booking ?? null;
  } catch (err) {
    mapSqlError(err);
  }
}

export async function createPublicBooking(
  sql: any,
  input: CreatePublicBookingInput,
  maxPendingPerPhone = 3,
): Promise<unknown> {
  try {
    return await sql.begin(async (tx: any) => {
      await tx`set local lock_timeout = '5s'`;
      await tx`set local statement_timeout = '15s'`;
      const [row] = await tx`
        select private.public_create_booking(
          ${input.idempotencyKey},
          ${input.requestHash},
          ${input.locationId}::uuid,
          ${input.spaceIds}::uuid[],
          ${input.checkIn}::date,
          ${input.checkOut}::date,
          ${input.guestCount}::integer,
          ${input.customerName},
          ${input.customerPhone},
          ${input.customerEmail},
          ${input.specialRequests},
          ${input.voucherCode},
          ${maxPendingPerPhone}::integer
        ) as booking
      `;
      return row?.booking;
    });
  } catch (err) {
    mapSqlError(err);
  }
}
