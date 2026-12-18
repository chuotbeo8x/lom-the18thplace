/**
 * Wave 1 of the LOM test matrix: what each Booking status does to its room and its Tasks.
 *
 * Each status is reached through the normal path on one room, then the test reads the room's
 * state, the booking's system Tasks, whether a second overlapping booking on the same room is
 * accepted, and which manual room status changes are accepted. The expected table records the
 * behaviour seen on Dec 18; a change in any cell fails the test so it gets a second look.
 */
import { afterAll, beforeAll, expect, it } from 'vitest';
import { MatrixDb } from './matrix/pgliteHarness';
import { LOC_A, MatrixFixture, OWNER_USER, seedMatrixFixture } from './matrix/matrixFixture';

type Row = {
  occupancy: string;
  housekeeping: string;
  preArrival: string;
  postCheckout: string;
  holdsRoom: boolean;
  canMarkUnavailable: boolean;
};

const EXPECTED: Record<string, Row> = {
  // Question for the owner: a draft or an inquiry already blocks the room for those dates.
  draft: { occupancy: 'vacant', housekeeping: 'clean', preArrival: 'todo', postCheckout: 'blocked', holdsRoom: true, canMarkUnavailable: true },
  inquiry: { occupancy: 'vacant', housekeeping: 'clean', preArrival: 'todo', postCheckout: 'blocked', holdsRoom: true, canMarkUnavailable: true },
  pending: { occupancy: 'vacant', housekeeping: 'clean', preArrival: 'todo', postCheckout: 'blocked', holdsRoom: true, canMarkUnavailable: true },
  confirmed: { occupancy: 'vacant', housekeeping: 'clean', preArrival: 'completed', postCheckout: 'blocked', holdsRoom: true, canMarkUnavailable: true },
  checked_in: { occupancy: 'occupied', housekeeping: 'clean', preArrival: 'completed', postCheckout: 'blocked', holdsRoom: true, canMarkUnavailable: false },
  checked_out: { occupancy: 'vacant', housekeeping: 'dirty', preArrival: 'completed', postCheckout: 'todo', holdsRoom: false, canMarkUnavailable: true },
  cancelled: { occupancy: 'vacant', housekeeping: 'clean', preArrival: 'cancelled', postCheckout: 'cancelled', holdsRoom: false, canMarkUnavailable: true },
  no_show: { occupancy: 'vacant', housekeeping: 'clean', preArrival: 'completed', postCheckout: 'cancelled', holdsRoom: false, canMarkUnavailable: true },
};

let m: MatrixDb;
let f: MatrixFixture;
const one = async (sql: string) => (await m.rows<{ v: string }>(sql))[0].v;

beforeAll(async () => {
  m = await MatrixDb.create();
  f = await seedMatrixFixture(m);
}, 120_000);

afterAll(async () => m?.close());

async function reach(status: string, location: string, space: string) {
  await m.asUser(OWNER_USER);
  const booking = await one(
    `select public.create_booking_with_spaces('${location}', array['${space}'::uuid], 'Matrix guest', '2030-05-01T14:00:00Z', '2030-05-03T05:00:00Z') v`,
  );
  const set = (to: string) => m.exec(`select public.set_booking_status('${booking}', '${to}')`);
  if (status === 'draft' || status === 'inquiry') {
    await m.asSuperuser();
    await m.exec(`update public.bookings set booking_status = '${status}' where id = '${booking}'`);
    await m.asUser(OWNER_USER);
  }
  if (['confirmed', 'checked_in', 'checked_out', 'no_show'].includes(status)) {
    await set('confirmed');
    const preArrival = await one(`select id v from public.tasks where booking_id = '${booking}' and system_key = 'booking_pre_arrival'`);
    await m.exec(`select public.complete_task_with_operations('${preArrival}')`);
  }
  if (status === 'checked_in' || status === 'checked_out') await set('checked_in');
  if (status === 'checked_out') await set('checked_out');
  if (status === 'cancelled') await set('cancelled');
  if (status === 'no_show') await set('no_show');
  return booking;
}

it('each booking status leaves the room and its tasks as recorded', async () => {
  const location = f.at[LOC_A].location;
  const space = f.at[LOC_A].spareSpace;
  const seen: Record<string, Row> = {};
  await m.exec('begin');
  try {
    for (const status of Object.keys(EXPECTED)) {
      await m.isolated(async () => {
        const booking = await reach(status, location, space);
        const room = (await m.rows<{ occupancy_status: string; housekeeping_status: string }>(
          `select occupancy_status, housekeeping_status from public.spaces where id = '${space}'`,
        ))[0];
        const tasks = await m.rows<{ system_key: string; status: string }>(
          `select system_key, status from public.tasks where booking_id = '${booking}'`,
        );
        const task = (key: string) => tasks.find((t) => t.system_key === key)?.status ?? 'missing';
        await m.asUser(OWNER_USER);
        const overlap = await m.attempt(
          `select public.create_booking_with_spaces('${location}', array['${space}'::uuid], 'Second guest', '2030-05-02T14:00:00Z', '2030-05-04T05:00:00Z')`,
        );
        const unavailable = await m.attempt(`select public.set_space_operational_status('${space}', 'unavailable')`);
        seen[status] = {
          occupancy: room.occupancy_status,
          housekeeping: room.housekeeping_status,
          preArrival: task('booking_pre_arrival'),
          postCheckout: task('booking_post_checkout'),
          holdsRoom: !overlap.ok,
          canMarkUnavailable: unavailable.ok,
        };
      });
    }
  } finally {
    await m.exec('rollback');
  }
  expect(seen).toEqual(EXPECTED);
}, 120_000);
