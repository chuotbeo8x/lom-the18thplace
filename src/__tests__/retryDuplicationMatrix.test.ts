/**
 * Wave 2 of the LOM test matrix: what happens when a save is sent twice.
 *
 * The network can drop after the database has saved but before the app hears back. The
 * person sees an error and presses Save again. Each row below sends the same request twice,
 * exactly as the app would send it, and records what the second request did:
 * - 'duplicate': it was saved a second time (two records, or the effect counted twice)
 * - 'refused': the database rejected it
 * - 'no change': it was accepted but changed nothing
 * The expected table records what was seen on Dec 18; a change in any row fails the test.
 *
 * The second test sends the same requests with the duplicate key the app now adds to
 * every payment, stock movement, Task and issue report (migration 20261218100000).
 */
import { afterAll, beforeAll, expect, it } from 'vitest';
import { MatrixDb } from './matrix/pgliteHarness';
import { LOC_A, LocationObjects, MatrixFixture, OWNER_USER, SUBJECTS, seedMatrixFixture } from './matrix/matrixFixture';

type Outcome = 'duplicate' | 'refused' | 'no change';

interface RetryCase {
  key: string;
  /** The request the app sends, built the same way every time. */
  sql: (f: MatrixFixture, at: LocationObjects) => string;
  /** A number that grows when the request takes effect, read as superuser. */
  measure: (f: MatrixFixture, at: LocationObjects) => string;
  setup?: (m: MatrixDb, f: MatrixFixture, at: LocationObjects) => Promise<void>;
}

const CASES: RetryCase[] = [
  {
    key: 'record a cash deposit',
    sql: (_f, at) => `select public.record_booking_payment('${at.booking}','deposit',100000,'cash',null,null,'2030-01-05T10:00:00Z')`,
    measure: (_f, at) => `select count(*)::text v from public.booking_payments where booking_id = '${at.booking}'`,
  },
  {
    key: 'record a bank transfer with the same reference number',
    sql: (_f, at) => `select public.record_booking_payment('${at.booking}','payment',300000,'bank_transfer','FT2412180001',null,'2030-01-05T10:00:00Z')`,
    measure: (_f, at) => `select count(*)::text v from public.booking_payments where booking_id = '${at.booking}'`,
  },
  {
    key: 'record a refund',
    setup: async (m, _f, at) => { await m.exec(`select public.record_booking_payment('${at.booking}','payment',500000,'cash')`); },
    sql: (_f, at) => `select public.record_booking_payment('${at.booking}','refund',100000,'cash',null,null,'2030-01-05T10:00:00Z')`,
    measure: (_f, at) => `select count(*)::text v from public.booking_payments where booking_id = '${at.booking}' and type = 'refund'`,
  },
  {
    key: 'record stock in',
    sql: (f, at) => `select public.record_stock_movement('${at.location}','${f.item}','stock_in',10,'pcs',null,'${at.stockLocation}')`,
    measure: (f, at) => `select quantity::text v from public.stock_balances where inventory_item_id = '${f.item}' and stock_location_id = '${at.stockLocation}'`,
  },
  {
    key: 'record stock consumption',
    sql: (f, at) => `select public.record_stock_movement('${at.location}','${f.item}','consumption',3,'pcs','${at.stockLocation}')`,
    measure: (f, at) => `select (1000 - quantity)::text v from public.stock_balances where inventory_item_id = '${f.item}' and stock_location_id = '${at.stockLocation}'`,
  },
  {
    key: 'create a Task',
    sql: (_f, at) => `select public.create_task_with_checklist('${at.location}',p_title=>'Restock minibar',p_type=>'housekeeping',p_checklist=>'[{"text":"Water","completed":false}]'::jsonb)`,
    measure: (_f, at) => `select count(*)::text v from public.tasks where location_id = '${at.location}' and title = 'Restock minibar'`,
  },
  {
    key: 'report a Maintenance issue',
    sql: (_f, at) => `select public.create_maintenance_issue('${at.location}','${at.space}',null,'Reception',null,'normal','Shower leaking')`,
    measure: (_f, at) => `select count(*)::text v from public.maintenance_issues where location_id = '${at.location}' and description = 'Shower leaking'`,
  },
  {
    key: 'create an Asset with the same code',
    sql: (_f, at) => `insert into public.assets(location_id,code,name,category) values ('${at.location}','TV-101','TV room 101','electronics') returning id`,
    measure: (_f, at) => `select count(*)::text v from public.assets where location_id = '${at.location}' and code = 'TV-101'`,
  },
  {
    key: 'create a Booking for the same room and dates',
    sql: (_f, at) => `select public.create_booking_with_spaces('${at.location}',array['${at.spareSpace}'::uuid],'Repeat guest','2030-03-01T14:00:00Z','2030-03-02T05:00:00Z')`,
    measure: (_f, at) => `select count(*)::text v from public.bookings where location_id = '${at.location}' and customer_name = 'Repeat guest'`,
  },
  {
    key: 'confirm a Booking',
    sql: (_f, at) => `select public.set_booking_status('${at.booking}','confirmed')`,
    measure: (_f, at) => `select (count(*) + (select count(*) from public.activity_logs where entity_id = '${at.booking}'))::text v from public.tasks where booking_id = '${at.booking}'`,
  },
  {
    key: 'complete a Task',
    sql: (_f, at) => `select public.complete_task_with_operations('${at.task}')`,
    measure: (_f, at) => `select count(*)::text v from public.activity_logs where entity_id = '${at.task}'`,
  },
  {
    key: 'move a Maintenance issue to triaged',
    sql: (_f, at) => `select public.set_maintenance_issue_status('${at.issue}','triaged')`,
    measure: (_f, at) => `select count(*)::text v from public.activity_logs where entity_id = '${at.issue}'`,
  },
];

const EXPECTED: Record<string, Outcome> = {
  // Without a key the database still saves twice. The app now always sends a key
  // for these seven saves; the next test shows the key stops the repeat.
  // Finding: money is recorded twice; the reference number is not used to spot a repeat.
  'record a cash deposit': 'duplicate',
  'record a bank transfer with the same reference number': 'duplicate',
  'record a refund': 'duplicate',
  // Finding: stock is counted twice.
  'record stock in': 'duplicate',
  'record stock consumption': 'duplicate',
  // Finding: two identical Tasks and two identical issue reports.
  'create a Task': 'duplicate',
  'report a Maintenance issue': 'duplicate',
  // Guarded: the asset code is unique per Location, and a room cannot be booked twice.
  'create an Asset with the same code': 'refused',
  'create a Booking for the same room and dates': 'refused',
  // Status changes are safe to repeat: the second request is accepted and changes nothing.
  'confirm a Booking': 'no change',
  'complete a Task': 'no change',
  'move a Maintenance issue to triaged': 'no change',
};

let m: MatrixDb;
let f: MatrixFixture;

beforeAll(async () => {
  m = await MatrixDb.create();
  f = await seedMatrixFixture(m);
  await m.asUser(OWNER_USER);
  await m.exec(`select public.record_stock_movement('${f.at[LOC_A].location}','${f.item}','stock_in',900,'pcs',null,'${f.at[LOC_A].stockLocation}')`);
}, 120_000);

afterAll(async () => m?.close());

async function measure(sql: string) {
  await m.asSuperuser();
  const value = (await m.rows<{ v: string | null }>(sql))[0]?.v ?? '0';
  await m.asUser(OWNER_USER);
  return Number(value);
}

it('a save sent twice is handled as recorded', async () => {
  const at = f.at[LOC_A];
  const seen: Record<string, Outcome | string> = {};
  await m.exec('begin');
  try {
    for (const c of CASES) {
      await m.isolated(async () => {
        await m.asUser(OWNER_USER);
        await c.setup?.(m, f, at);
        const first = await m.attempt(c.sql(f, at));
        if (!first.ok) {
          seen[c.key] = `first request failed: ${first.error}`;
          return;
        }
        const afterFirst = await measure(c.measure(f, at));
        const second = await m.attempt(c.sql(f, at));
        const afterSecond = await measure(c.measure(f, at));
        seen[c.key] = !second.ok ? 'refused' : afterSecond > afterFirst ? 'duplicate' : 'no change';
      });
    }
  } finally {
    await m.exec('rollback');
  }
  expect(seen).toEqual(EXPECTED);
}, 120_000);

/** The saves that wrote twice without a key. */
const KEYED_CASES = CASES.filter((c) => EXPECTED[c.key] === 'duplicate');

/** Adds the app's duplicate key as the last, named argument of the call. */
function withKey(sql: string, key: string) {
  return `${sql.slice(0, -1)},p_client_request_id=>'${key}')`;
}

it('a save sent twice with the same key is saved once', async () => {
  const at = f.at[LOC_A];
  const seen: Record<string, Outcome | string> = {};
  await m.exec('begin');
  try {
    for (const c of KEYED_CASES) {
      await m.isolated(async () => {
        await m.asUser(OWNER_USER);
        await c.setup?.(m, f, at);
        const first = await m.attempt(withKey(c.sql(f, at), 'form-1.abc'));
        if (!first.ok) {
          seen[c.key] = `first request failed: ${first.error}`;
          return;
        }
        const afterFirst = await measure(c.measure(f, at));
        const second = await m.attempt(withKey(c.sql(f, at), 'form-1.abc'));
        const afterSecond = await measure(c.measure(f, at));
        if (second.ok && JSON.stringify(second.rows) !== JSON.stringify(first.rows)) {
          seen[c.key] = 'second request returned a different record';
          return;
        }
        seen[c.key] = !second.ok ? 'refused' : afterSecond > afterFirst ? 'duplicate' : 'no change';
      });
    }
  } finally {
    await m.exec('rollback');
  }
  expect(seen).toEqual(Object.fromEntries(KEYED_CASES.map((c) => [c.key, 'no change'])));
}, 120_000);

it('a new key saves again, and one person cannot reuse another person\'s key', async () => {
  const at = f.at[LOC_A];
  const manager = SUBJECTS.find((s) => s.key === 'location_manager');
  expect(manager).toBeDefined();
  const payment = (key: string) => withKey(
    `select public.record_booking_payment('${at.booking}','deposit',100000,'cash',null,null,'2030-01-05T10:00:00Z')`,
    key,
  );
  const count = `select count(*)::text v from public.booking_payments where booking_id = '${at.booking}'`;
  await m.exec('begin');
  try {
    await m.isolated(async () => {
      await m.asUser(OWNER_USER);
      const first = await m.attempt(payment('form-1.abc'));
      expect(first.ok).toBe(true);
      // After a successful save the app starts a new key, so a second equal deposit is kept.
      const again = await m.attempt(payment('form-2.abc'));
      expect(again.ok).toBe(true);
      expect(await measure(count)).toBe(2);
      // Keys belong to the person who sent them.
      await m.asUser(manager!.user);
      const other = await m.attempt(payment('form-1.abc'));
      expect(other.ok).toBe(true);
      expect(JSON.stringify(other.rows)).not.toBe(JSON.stringify(first.rows));
      await m.asUser(OWNER_USER);
      expect(await measure(count)).toBe(3);
    });
  } finally {
    await m.exec('rollback');
  }
}, 120_000);
