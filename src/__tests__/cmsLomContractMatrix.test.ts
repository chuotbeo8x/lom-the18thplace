/**
 * Wave 3 of the LOM test matrix: the contract between the website (CMS) and LOM's public
 * booking gateway.
 *
 * The website waits 10 seconds for LOM, then shows an error. LOM may still save the booking.
 * The guest presses Send again with the same Idempotency-Key, but the Turnstile token in the
 * form was already spent on the first send. Before Dec 18 the gateway checked that token
 * first, refused the resend, and the website started over with a new key, so the guest got
 * two bookings. The gateway now looks the key up first (migration 20261218130000).
 *
 * The last block records the product decision of Dec 18: draft and quote bookings do not hold
 * the room. Whoever confirms first gets it.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import {
  handler,
  PublicBookingError,
  type PublicBookingDependencies,
} from '../../supabase/functions/public-booking/handler';
import { MatrixDb, q } from './matrix/pgliteHarness';
import { LOC_A, OWNER_USER, seedMatrixFixture } from './matrix/matrixFixture';

const LOCATION = '11111111-1111-1111-1111-111111111111';
const SPACE = '22222222-2222-2222-2222-222222222222';
const BODY = {
  locationId: LOCATION,
  spaceIds: [SPACE],
  checkIn: '2028-05-10',
  checkOut: '2028-05-12',
  guestCount: 2,
  customerName: 'Nguyễn Văn A',
  customerPhone: '0901234567',
};

/**
 * A stand-in for the database that keeps bookings by Idempotency-Key the way
 * private.public_create_booking and private.public_booking_replay do, and a Turnstile
 * that accepts each token once, as Cloudflare does.
 */
function gatewayWithStore() {
  const saved = new Map<string, { hash: string; booking: { bookingId: string } }>();
  const spentTokens = new Set<string>();
  let next = 0;
  const writeLimit = vi.fn();
  const deps: PublicBookingDependencies = {
    listLocations: async () => [],
    searchAvailability: async () => ({ spaces: [] }),
    quoteBooking: async () => ({}),
    consumeRateLimit: async (_key, bucket) => {
      if (bucket === 'public_write_booking') writeLimit();
      return true;
    },
    verifyTurnstile: vi.fn(async (token: string) => {
      if (spentTokens.has(token)) return false;
      spentTokens.add(token);
      return true;
    }),
    findBookingReplay: async (key, hash) => {
      const row = saved.get(key);
      if (!row) return null;
      if (row.hash !== hash) throw new PublicBookingError('idempotency_conflict', 409);
      return row.booking;
    },
    createBooking: vi.fn(async (input) => {
      const existing = saved.get(input.idempotencyKey);
      if (existing) return existing.booking;
      const booking = { bookingId: `booking-${++next}` };
      saved.set(input.idempotencyKey, { hash: input.requestHash, booking });
      return booking;
    }),
  };
  const send = handler(deps, { requireTurnstile: true });
  const post = (key: string, body: Record<string, unknown>) =>
    send(
      new Request('https://edge.test/public-booking/bookings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Idempotency-Key': key },
        body: JSON.stringify(body),
      }),
    );
  return { deps, post, writeLimit, saved };
}

describe('Website resend after a timeout', () => {
  it('a resend with the same key and a spent Turnstile token gets the same booking back', async () => {
    const g = gatewayWithStore();
    const first = await g.post('cms-key-00000001', { ...BODY, turnstileToken: 'token-1' });
    expect(first.status).toBe(201);
    const firstBooking = (await first.json()).booking;

    // The website timed out, so the guest sends again. The form still holds token-1.
    const resend = await g.post('cms-key-00000001', { ...BODY, turnstileToken: 'token-1' });
    expect(resend.status).toBe(201);
    expect((await resend.json()).booking).toEqual(firstBooking);

    expect(g.deps.createBooking).toHaveBeenCalledTimes(1);
    expect(g.deps.verifyTurnstile).toHaveBeenCalledTimes(1);
    // The resend does not use up one of the guest's few bookings per hour.
    expect(g.writeLimit).toHaveBeenCalledTimes(1);
    expect(g.saved.size).toBe(1);
  });

  it('the same key with different details is refused before the Turnstile check', async () => {
    const g = gatewayWithStore();
    await g.post('cms-key-00000002', { ...BODY, turnstileToken: 'token-2' });
    const changed = await g.post('cms-key-00000002', { ...BODY, guestCount: 3, turnstileToken: 'token-3' });
    expect(changed.status).toBe(409);
    expect(await changed.json()).toMatchObject({ error: 'idempotency_conflict' });
    expect(g.deps.verifyTurnstile).toHaveBeenCalledTimes(1);
    expect(g.deps.createBooking).toHaveBeenCalledTimes(1);
  });

  it('a new key still needs a fresh Turnstile token and makes a new booking', async () => {
    const g = gatewayWithStore();
    await g.post('cms-key-00000003', { ...BODY, turnstileToken: 'token-4' });
    const reused = await g.post('cms-key-00000004', { ...BODY, turnstileToken: 'token-4' });
    expect(reused.status).toBe(403);
    expect(await reused.json()).toMatchObject({ error: 'turnstile_verification_failed' });

    const fresh = await g.post('cms-key-00000004', { ...BODY, turnstileToken: 'token-5' });
    expect(fresh.status).toBe(201);
    expect(g.saved.size).toBe(2);
  });
});

describe('Database side of the website contract', () => {
  let m: MatrixDb;
  const WEB_ROOM = 51;
  const checkIn = new Date(Date.now() + 10 * 86_400_000).toISOString().slice(0, 10);
  const checkOut = new Date(Date.now() + 12 * 86_400_000).toISOString().slice(0, 10);
  const create = (key: string, hash: string) => `select private.public_create_booking(
    '${key}','${hash}',${q(LOC_A)},array[${q(WEB_ROOM)}]::uuid[],'${checkIn}','${checkOut}',2,
    'Khách web','0901234567',null,null,null,2) v`;
  const staffBooking = (name: string) => `select public.create_booking_with_spaces(${q(LOC_A)},array[${q(WEB_ROOM)}::uuid],
    '${name}','${checkIn}T07:00:00Z','${checkOut}T05:00:00Z') v`;

  beforeAll(async () => {
    m = await MatrixDb.create();
    await seedMatrixFixture(m);
    await m.asSuperuser();
    await m.exec(`
      update public.locations set status='active', public_bookable=true where id=${q(LOC_A)};
      insert into public.spaces(id,location_id,name,code,type,capacity,nightly_rate,currency,public_bookable,operational_status)
        values (${q(WEB_ROOM)},${q(LOC_A)},'Web room','WEB1','bedroom',4,1000000,'VND',true,'active');
    `);
    await m.exec('begin');
  }, 60_000);

  afterAll(async () => {
    await m?.close();
  });

  it('the replay lookup finds a saved booking, refuses changed details and knows nothing of other keys', async () => {
    await m.isolated(async () => {
      const [created] = await m.rows<{ v: { bookingId: string } }>(create('web-key-00000001', 'hash-a'));
      expect(created.v.bookingId).toBeTruthy();

      const [same] = await m.rows<{ v: { bookingId: string } | null }>(
        `select private.public_booking_replay('web-key-00000001','hash-a') v`,
      );
      expect(same.v?.bookingId).toBe(created.v.bookingId);

      const changed = await m.attempt(`select private.public_booking_replay('web-key-00000001','hash-b')`);
      expect(changed.ok).toBe(false);
      expect(changed.error).toMatch(/idempotency_conflict/);

      const [unknown] = await m.rows<{ v: unknown }>(`select private.public_booking_replay('web-key-99999999','hash-a') v`);
      expect(unknown.v).toBeNull();
      const [short] = await m.rows<{ v: unknown }>(`select private.public_booking_replay('short','hash-a') v`);
      expect(short.v).toBeNull();
    });
  });

  it('only the gateway can use the replay lookup', async () => {
    await m.isolated(async () => {
      await m.asUser(OWNER_USER);
      const asStaff = await m.attempt(`select private.public_booking_replay('web-key-00000001','hash-a')`);
      expect(asStaff.ok).toBe(false);
      expect(asStaff.error).toMatch(/permission denied/);
    });
  });

  it.each(['draft', 'inquiry'] as const)(
    'a %s booking does not hold the room; whoever confirms first gets it',
    async (status) => {
      await m.isolated(async () => {
        await m.asUser(OWNER_USER);
        const [early] = await m.rows<{ v: string }>(staffBooking('Early guest'));
        await m.asSuperuser();
        // Stored the way the app stores a draft or a quote: the booking row and a room line that is not active.
        await m.exec(`update public.bookings set booking_status='${status}' where id='${early.v}';
          update public.space_reservations set active=false where booking_id='${early.v}'`);

        // The room stays free, so a second guest can book the same nights.
        await m.asUser(OWNER_USER);
        const second = await m.attempt(staffBooking('Second guest'));
        expect(second.ok, second.error).toBe(true);

        // The early booking can no longer be confirmed onto the taken nights.
        if (status === 'draft') {
          const toQuote = await m.attempt(`select public.set_booking_status('${early.v}','inquiry')`);
          expect(toQuote.ok, toQuote.error).toBe(true);
        }
        const confirm = await m.attempt(`select public.set_booking_status('${early.v}','confirmed')`);
        expect(confirm.ok).toBe(false);
      });
    },
  );
});
