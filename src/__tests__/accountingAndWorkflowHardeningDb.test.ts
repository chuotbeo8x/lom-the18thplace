import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { PGlite } from '@electric-sql/pglite';
import { btree_gist } from '@electric-sql/pglite/contrib/btree_gist';
import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

let db: PGlite;
const id = (n: number) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`;
const q = (n: number) => `'${id(n)}'`;
const rows = async (sql: string) => (await db.query<any>(sql)).rows;

const asUser = async (n: number) => {
  await db.exec(`reset role; set request.jwt.claim.sub=${q(n)}; set request.jwt.claims='{}'; set role authenticated;`);
};

let spCounter = 0;
async function expectSqlReject(sql: string, matcher: RegExp) {
  const sp = `sp_${++spCounter}`;
  await db.exec(`savepoint ${sp}`);
  try {
    await expect(db.exec(sql)).rejects.toThrow(matcher);
  } finally {
    await db.exec(`rollback to savepoint ${sp}; release savepoint ${sp}`);
  }
}

beforeAll(async () => {
  db = new PGlite({ extensions: { btree_gist } });
  await db.exec(`
    create schema extensions;
    create schema auth;
    create role anon;
    create role authenticated;
    create table auth.users(id uuid primary key, email text, email_confirmed_at timestamptz default now());
    create function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
    $$;
    grant usage on schema auth to authenticated, anon;
    create publication supabase_realtime;
  `);

  const dir = resolve('supabase/migrations');
  for (const file of readdirSync(dir).filter((name) => name.endsWith('.sql')).sort()) {
    await db.exec(readFileSync(resolve(dir, file), 'utf8'));
  }

  await db.exec(`
    insert into auth.users(id, email) values
      (${q(1)}, 'owner@a.test'),
      (${q(2)}, 'manager@a.test'),
      (${q(3)}, 'reception@a.test'),
      (${q(4)}, 'housekeeping@a.test'),
      (${q(5)}, 'maintenance@a.test'),
      (${q(6)}, 'accountant@a.test');

    insert into public.organizations(id, name, code) values (${q(11)}, 'Org A', 'org-a');

    insert into public.locations(id, organization_id, name, code, timezone, status) values
      (${q(21)}, ${q(11)}, 'Loc Active', 'la', 'Asia/Ho_Chi_Minh', 'active'),
      (${q(22)}, ${q(11)}, 'Loc Inactive', 'li', 'Asia/Ho_Chi_Minh', 'inactive');

    insert into public.people(id, organization_id, name, email) values
      (${q(61)}, ${q(11)}, 'Owner', 'owner@a.test'),
      (${q(62)}, ${q(11)}, 'Manager', 'manager@a.test'),
      (${q(63)}, ${q(11)}, 'Reception', 'reception@a.test'),
      (${q(64)}, ${q(11)}, 'Housekeeping', 'housekeeping@a.test'),
      (${q(65)}, ${q(11)}, 'Maintenance', 'maintenance@a.test'),
      (${q(66)}, ${q(11)}, 'Accountant', 'accountant@a.test'),
      (${q(67)}, ${q(11)}, 'Invite Target', 'old-invite@a.test');

    insert into public.organization_memberships(id, organization_id, user_id, person_id, roles, status) values
      (${q(101)}, ${q(11)}, ${q(1)}, ${q(61)}, array['owner'], 'active'),
      (${q(102)}, ${q(11)}, ${q(2)}, ${q(62)}, array['location_manager'], 'active'),
      (${q(103)}, ${q(11)}, ${q(3)}, ${q(63)}, array['reception'], 'active'),
      (${q(104)}, ${q(11)}, ${q(4)}, ${q(64)}, array['housekeeping'], 'active'),
      (${q(105)}, ${q(11)}, ${q(5)}, ${q(65)}, array['maintenance'], 'active'),
      (${q(106)}, ${q(11)}, ${q(6)}, ${q(66)}, array['accountant'], 'active');

    insert into public.membership_locations(membership_id, location_id) values
      (${q(102)}, ${q(21)}), (${q(102)}, ${q(22)}),
      (${q(103)}, ${q(21)}),
      (${q(104)}, ${q(21)}),
      (${q(105)}, ${q(21)}),
      (${q(106)}, ${q(21)});

    insert into public.spaces(id, location_id, name, code, type, operational_status, occupancy_status, housekeeping_status) values
      (${q(31)}, ${q(21)}, 'Room 101', 'R101', 'bedroom', 'active', 'vacant', 'clean'),
      (${q(32)}, ${q(21)}, 'Room 102 Unavailable', 'R102', 'bedroom', 'unavailable', 'vacant', 'clean'),
      (${q(33)}, ${q(22)}, 'Room Inactive Loc', 'R201', 'bedroom', 'active', 'vacant', 'clean');

    insert into public.inventory_categories(id, organization_id, name) values (${q(401)}, ${q(11)}, 'Amenity');
    insert into public.inventory_items(id, organization_id, category_id, name, code, base_unit) values
      (${q(402)}, ${q(11)}, ${q(401)}, 'Water', 'WTR', 'bottle');
    insert into public.stock_locations(id, location_id, name, code, active) values
      (${q(403)}, ${q(21)}, 'Main Store', 'MS', true);
  `);
}, 30000);

afterAll(async () => {
  await db?.close();
});

beforeEach(async () => {
  await db.exec('begin');
});

afterEach(async () => {
  await db.exec('rollback; reset role;');
});

describe('Waves 1-3 database security, accounting ledger, and operational workflow guarantees', () => {
  it('enforces server-side booking pricing formula, terminal locks, and checked-in space locks', async () => {
    await asUser(3); // Reception at loc 21

    // Even if client passes mismatched total_amount=1, server computes 2000 + 300 + 200 - 100 = 2400.
    const [{ id: bookingId }] = await rows(`
      select public.create_booking_with_spaces(
        ${q(21)}, array[${q(31)}]::uuid[], 'Pricing Guest',
        '2027-01-10T14:00:00Z'::timestamptz, '2027-01-12T12:00:00Z'::timestamptz,
        'overnight', 2, 'guest@a.test', '0901112223', 'Direct', null, null,
        2000, 300, 200, 100, 1, 'VND', 500
      ) as id
    `);
    const [created] = await rows(`select total_amount from public.bookings where id = '${bookingId}'`);
    expect(Number(created.total_amount)).toBe(2400);

    // Rejects discount > subtotal and unsupported currency
    await expectSqlReject(`
      select public.create_booking_with_spaces(
        ${q(21)}, array[${q(31)}]::uuid[], 'Bad Discount',
        '2027-02-10T14:00:00Z'::timestamptz, '2027-02-11T12:00:00Z'::timestamptz,
        'overnight', 1, null, null, null, null, null,
        1000, 0, 0, 1500, 0, 'VND', 0
      )
    `, /discount cannot exceed subtotal/i);

    await expectSqlReject(`
      select public.create_booking_with_spaces(
        ${q(21)}, array[${q(31)}]::uuid[], 'Bad Currency',
        '2027-02-10T14:00:00Z'::timestamptz, '2027-02-11T12:00:00Z'::timestamptz,
        'overnight', 1, null, null, null, null, null,
        1000, 0, 0, 0, 1000, 'XXX', 0
      )
    `, /unsupported currency/i);

    // Confirm and complete pre-arrival task cleanly via RPC as manager, then check in as reception
    await db.exec(`select public.set_booking_status('${bookingId}', 'confirmed')`);
    const tasks = await rows(`select id from public.tasks where booking_id = '${bookingId}' and system_key = 'booking_pre_arrival'`);
    await asUser(2);
    for (const t of tasks) {
      const items = await rows(`select id from public.task_checklist_items where task_id = '${t.id}'`);
      for (const item of items) {
        await db.exec(`select public.set_task_checklist_item_completed('${item.id}', true)`);
      }
      await db.exec(`select public.complete_task_with_operations('${t.id}', 'done')`);
    }
    await asUser(3);
    await db.exec(`select public.set_booking_status('${bookingId}', 'checked_in')`);

    // Checked-in booking cannot reassign spaces or reduce price via discount as Reception
    await expectSqlReject(`
      select public.update_booking_with_spaces(
        '${bookingId}', array[${q(31)}, ${q(32)}]::uuid[], 'Pricing Guest',
        '2027-01-10T14:00:00Z'::timestamptz, '2027-01-12T12:00:00Z'::timestamptz,
        'overnight', 2, 'guest@a.test', '0901112223', null, 'Direct', 'checked_in', 'unpaid',
        2000, 300, 200, 100, 2400, 'VND', 500, null, null
      )
    `, /cannot reassign spaces/i);

    await expectSqlReject(`
      select public.update_booking_with_spaces(
        '${bookingId}', array[${q(31)}]::uuid[], 'Pricing Guest',
        '2027-01-10T14:00:00Z'::timestamptz, '2027-01-12T12:00:00Z'::timestamptz,
        'overnight', 2, 'guest@a.test', '0901112223', null, 'Direct', 'checked_in', 'unpaid',
        1000, 0, 0, 0, 1000, 'VND', 0, null, null
      )
    `, /not authorized to discount or reduce price after check-in/i);

    // Check out locks dates and financial fields completely
    await db.exec(`select public.set_booking_status('${bookingId}', 'checked_out')`);
    await expectSqlReject(`
      select public.update_booking_with_spaces(
        '${bookingId}', array[${q(31)}]::uuid[], 'Pricing Guest',
        '2027-01-10T14:00:00Z'::timestamptz, '2027-01-13T12:00:00Z'::timestamptz,
        'overnight', 2, 'guest@a.test', '0901112223', null, 'Direct', 'checked_out', 'unpaid',
        2000, 300, 200, 100, 2400, 'VND', 500, null, null
      )
    `, /cannot modify stay dates or type on a closed booking/i);
  });

  it('maintains append-only booking_payments ledger, updates payment_status, and exposes Accountant reads', async () => {
    await asUser(3); // Reception creates confirmed booking
    const [{ id: bookingId }] = await rows(`
      select public.create_booking_with_spaces(
        ${q(21)}, array[${q(31)}]::uuid[], 'Ledger Guest',
        '2027-03-01T14:00:00Z'::timestamptz, '2027-03-02T12:00:00Z'::timestamptz,
        'overnight', 1, 'ledger@a.test', '0909888777', 'Direct', null, null,
        1000, 0, 0, 0, 1000, 'VND', 0
      ) as id
    `);

    // Deposit 400 -> partial
    const [{ id: p1 }] = await rows(`
      select public.record_booking_payment('${bookingId}', 'deposit', 400, 'bank_transfer', 'REF-1', 'coc') as id
    `);
    let [bk] = await rows(`select payment_status from public.bookings where id = '${bookingId}'`);
    expect(bk.payment_status).toBe('partial');

    // Reception cannot issue refund
    await expectSqlReject(`
      select public.record_booking_payment('${bookingId}', 'refund', 200, 'cash', null, 'unauthorized')
    `, /not authorized to record refund or adjustment/i);

    // Remaining payment 600 -> paid
    await db.exec(`select public.record_booking_payment('${bookingId}', 'payment', 600, 'cash', 'REF-2', 'full')`);
    [bk] = await rows(`select payment_status from public.bookings where id = '${bookingId}'`);
    expect(bk.payment_status).toBe('paid');

    // Accountant can read booking payments, full refund 1000 -> refunded, and read assets/activity/movements
    await asUser(6);
    const [ledgerRes] = await rows(`select public.read_booking_payments_for_app(${q(11)}) as data`);
    expect(ledgerRes.data.length).toBeGreaterThanOrEqual(2);

    await db.exec(`select public.record_booking_payment('${bookingId}', 'refund', 1000, 'bank_transfer', 'REF-3', 'cancel refund')`);
    const [bkReadAcc] = await rows(`select public.read_bookings_for_app(${q(11)}) as data`);
    const bkAcc = (bkReadAcc.data as any[]).find((b) => b.id === bookingId);
    expect(bkAcc.payment_status).toBe('refunded');
    expect(bkAcc.customer_email).toBeNull();

    // Ledger rows are append-only even for Owner
    await asUser(1);
    await expectSqlReject(`update public.booking_payments set amount = 1 where id = '${p1}'`, /permission|denied|not allowed|append/i);
    await expectSqlReject(`delete from public.booking_payments where id = '${p1}'`, /permission|denied|not allowed|append/i);

    // Accountant sees operational datasets
    await asUser(6);
    const [bkReadRes] = await rows(`select public.read_bookings_for_app(${q(11)}) as data`);
    const foundBk = (bkReadRes.data as any[]).find((b) => b.id === bookingId);
    expect(foundBk).toBeDefined();
  });

  it('guards unavailable spaces, inactive locations, internal/maintenance_block task skipping, and open-task clean blocks', async () => {
    await asUser(3);

    // Unavailable space rejects regular bookings
    await expectSqlReject(`
      select public.create_booking_with_spaces(
        ${q(21)}, array[${q(32)}]::uuid[], 'Blocked Space',
        '2027-04-01T14:00:00Z'::timestamptz, '2027-04-02T12:00:00Z'::timestamptz
      )
    `, /space is unavailable for booking/i);

    // Inactive location rejects regular bookings
    await asUser(2); // Manager of loc 22
    await expectSqlReject(`
      select public.create_booking_with_spaces(
        ${q(22)}, array[${q(33)}]::uuid[], 'Inactive Loc',
        '2027-04-01T14:00:00Z'::timestamptz, '2027-04-02T12:00:00Z'::timestamptz
      )
    `, /location is not active for bookings/i);

    // maintenance_block skips guest tasks
    await asUser(2);
    const [{ id: mbId }] = await rows(`
      select public.create_booking_with_spaces(
        ${q(21)}, array[${q(31)}]::uuid[], 'Block Team',
        '2027-05-01T14:00:00Z'::timestamptz, '2027-05-02T12:00:00Z'::timestamptz,
        'maintenance_block'
      ) as id
    `);
    await db.exec(`select public.set_booking_status('${mbId}', 'confirmed')`);
    expect(await rows(`select id from public.tasks where booking_id = '${mbId}'`)).toHaveLength(0);

    // Checked-out booking turnover task blocks direct 'clean' toggle, and completing it leaves space dirty if another open housekeeping task remains
    await asUser(2);
    const [{ id: stayId }] = await rows(`
      select public.create_booking_with_spaces(
        ${q(21)}, array[${q(31)}]::uuid[], 'Stay Guest',
        '2027-06-01T14:00:00Z'::timestamptz, '2027-06-02T12:00:00Z'::timestamptz
      ) as id
    `);
    await db.exec(`select public.set_booking_status('${stayId}', 'confirmed')`);
    const preTasks = await rows(`select id from public.tasks where booking_id = '${stayId}' and system_key = 'booking_pre_arrival'`);
    for (const t of preTasks) {
      const items = await rows(`select id from public.task_checklist_items where task_id = '${t.id}'`);
      for (const item of items) {
        await db.exec(`select public.set_task_checklist_item_completed('${item.id}', true)`);
      }
      await db.exec(`select public.complete_task_with_operations('${t.id}', 'done')`);
    }
    await db.exec(`select public.set_booking_status('${stayId}', 'checked_in')`);
    await db.exec(`select public.set_booking_status('${stayId}', 'checked_out')`);

    const [{ id: extraHkId }] = await rows(`
      select public.create_task_with_checklist(
        ${q(21)}, ${q(31)}, null, null, null,
        'Deep clean window', null, 'housekeeping', 'normal', ${q(64)},
        '2027-06-03T10:00:00Z'::timestamptz, 'todo', '[]'::jsonb
      ) as id
    `);

    await asUser(4);
    await expectSqlReject(
      `select public.set_space_housekeeping_status(${q(31)}, 'clean')`,
      /incomplete booking turnover task/i,
    );
    await asUser(2);
    const [turnover] = await rows(`select id from public.tasks where booking_id = '${stayId}' and system_key = 'booking_post_checkout'`);
    const turnItems = await rows(`select id from public.task_checklist_items where task_id = '${turnover.id}'`);
    for (const item of turnItems) {
      await db.exec(`select public.set_task_checklist_item_completed('${item.id}', true)`);
    }
    await db.exec(`select public.complete_task_with_operations('${turnover.id}', 'turnover done')`);
    // Second open housekeeping task keeps space dirty instead of flipping clean prematurely
    const [spWhileOpen] = await rows(`select housekeeping_status from public.spaces where id = ${q(31)}`);
    expect(spWhileOpen.housekeeping_status).toBe('dirty');

    await asUser(4);
    await db.exec(`select public.complete_task_with_operations('${extraHkId}', 'extra cleaned')`);
    await db.exec(`select public.set_space_housekeeping_status(${q(31)}, 'clean')`);
    const [sp] = await rows(`select housekeeping_status from public.spaces where id = ${q(31)}`);
    expect(sp.housekeeping_status).toBe('clean');
  });

  it('enforces asset financial gates, stock location non-empty deactivation block, mandatory movement reason, location IANA/URL validation, and self-deactivation block', async () => {
    // Asset financial control: maintenance can report/create non-price edits, cannot alter purchase_price or mark disposed
    await asUser(1);
    const [{ id: assetId }] = await rows(`
      insert into public.assets(location_id, code, name, category, condition, purchase_price)
      values (${q(21)}, 'TV-01', 'TV', 'Electronics', 'good', 10000)
      returning id
    `);

    await asUser(5); // Maintenance
    await expectSqlReject(
      `update public.assets set purchase_price = 99999 where id = '${assetId}'`,
      /not authorized|financial/i,
    );
    await expectSqlReject(
      `update public.assets set condition = 'disposed' where id = '${assetId}'`,
      /not authorized|dispos/i,
    );

    // Maintenance cost gate + closing reported issue cancels linked maintenance task
    const [{ id: issueId }] = await rows(`
      select public.create_maintenance_issue(${q(21)}, ${q(31)}, '${assetId}', 'Staff', null, 'normal', 'Broken hinge') as id
    `);
    await asUser(2); // Manager creates maintenance task and closes directly from reported -> closed with cost 250000
    const [{ id: mTaskId }] = await rows(`
      select public.create_task_with_checklist(${q(21)}, ${q(31)}, null, '${assetId}', '${issueId}', 'Fix hinge', null, 'maintenance', 'normal', ${q(65)}, null, 'todo', '[]'::jsonb) as id
    `);
    await db.exec(`select public.set_maintenance_issue_status('${issueId}', 'closed', 'Replaced on warranty', 250000)`);
    const [closedIssue] = await rows(`select status, cost from public.maintenance_issues where id = '${issueId}'`);
    expect(closedIssue.status).toBe('closed');
    expect(Number(closedIssue.cost)).toBe(250000);
    const [syncedTask] = await rows(`select status from public.tasks where id = '${mTaskId}'`);
    expect(syncedTask.status).toBe('cancelled');

    // Stock location cannot deactivate when balance > 0; adjustment_in requires reason
    await asUser(2);
    await expectSqlReject(
      `select public.record_stock_movement(${q(21)}, ${q(402)}, 'adjustment_in', 5, 'bottle', null, ${q(403)}, '', null, null, null, null, null)`,
      /reason is required/i,
    );
    await db.exec(`select public.record_stock_movement(${q(21)}, ${q(402)}, 'stock_in', 5, 'bottle', null, ${q(403)}, 'Restock', null, null, null, null, null)`);
    await expectSqlReject(
      `update public.stock_locations set active = false where id = ${q(403)}`,
      /remaining balance/i,
    );

    // Location IANA timezone & cover URL checks
    await asUser(1);
    await expectSqlReject(
      `insert into public.locations(organization_id, name, code, timezone) values (${q(11)}, 'Bad TZ', 'btz', 'Mars/Olympus')`,
      /invalid IANA timezone/i,
    );
    await expectSqlReject(
      `insert into public.locations(organization_id, name, code, cover_image_url) values (${q(11)}, 'Bad URL', 'burl', 'javascript:alert(1)')`,
      /invalid cover image url/i,
    );

    // Last-owner & self-deactivation blocked + email change revokes pending invites
    await expectSqlReject(
      `select public.save_person_profile(${q(11)}, ${q(61)}, 'Owner', 'owner@a.test', null, null, 'inactive', null, array['owner']::text[], '{}'::uuid[])`,
      /last active owner/i,
    );
    await db.exec(`select public.save_person_profile(${q(11)}, ${q(67)}, 'Owner 2', 'owner2@a.test', null, null, 'active', null, array['owner']::text[], '{}'::uuid[])`);
    await db.exec(`
      reset role;
      insert into auth.users(id, email) values (${q(99)}, 'owner2@a.test');
      insert into public.organization_memberships(id, organization_id, user_id, person_id, roles, status)
      values (${q(199)}, ${q(11)}, ${q(99)}, ${q(67)}, array['owner'], 'active');
    `);
    await asUser(1);
    await expectSqlReject(
      `select public.save_person_profile(${q(11)}, ${q(61)}, 'Owner', 'owner@a.test', null, null, 'inactive', null, array['owner']::text[], '{}'::uuid[])`,
      /cannot deactivate your own account/i,
    );
    const [{ id: invPersonId }] = await rows(`
      select public.save_person_profile(
        ${q(11)}, null, 'Invite Target', 'old-invite@a.test', null, null, 'active', null,
        array['reception']::text[], array[${q(21)}]::uuid[]
      ) as id
    `);
    const [invPending] = await rows(`select id, status from public.membership_invitations where person_id = '${invPersonId}'`);
    expect(invPending.status).toBe('pending');
    await db.exec(`select public.save_person_profile(${q(11)}, '${invPersonId}', 'Invite Target', 'new-email@a.test', null, null, 'active', null, '{}'::text[], '{}'::uuid[])`);
    const [invAfter] = await rows(`select status from public.membership_invitations where id = '${invPending.id}'`);
    expect(invAfter.status).toBe('revoked');
  });
});
