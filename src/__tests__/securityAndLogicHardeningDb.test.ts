import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { PGlite } from '@electric-sql/pglite';
import { btree_gist } from '@electric-sql/pglite/contrib/btree_gist';
import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

let db: PGlite;
const id = (n: number) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`;
const q = (n: number) => `'${id(n)}'`;
const rows = async (sql: string) => (await db.query<any>(sql)).rows;

const asUser = async (n: number, claimsJson = '') => {
  const escaped = claimsJson.replace(/'/g, "''");
  await db.exec(`reset role; set request.jwt.claim.sub=${q(n)}; set request.jwt.claims='${escaped}'; set role authenticated;`);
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
    insert into auth.users(id, email, email_confirmed_at) values
      (${q(1)}, 'owner@a.test', now()),
      (${q(2)}, 'admin@a.test', now()),
      (${q(3)}, 'manager@a.test', now()),
      (${q(4)}, 'reception@a.test', now()),
      (${q(5)}, 'accountant@a.test', now()),
      (${q(6)}, 'collab@a.test', now()),
      (${q(7)}, 'unconfirmed@a.test', null),
      (${q(8)}, 'typo@a.test', now()),
      (${q(9)}, 'real@a.test', now()),
      (${q(10)}, 'other-org@b.test', now());

    insert into public.organizations(id, name, code) values
      (${q(11)}, 'Org A', 'org-a'),
      (${q(12)}, 'Org B', 'org-b');

    insert into public.locations(id, organization_id, name, code) values
      (${q(21)}, ${q(11)}, 'Loc A1', 'a1'),
      (${q(22)}, ${q(11)}, 'Loc A2', 'a2'),
      (${q(23)}, ${q(12)}, 'Loc B1', 'b1');

    insert into public.people(id, organization_id, name, email) values
      (${q(61)}, ${q(11)}, 'Owner A', 'owner@a.test'),
      (${q(62)}, ${q(11)}, 'Admin A', 'admin@a.test'),
      (${q(63)}, ${q(11)}, 'Manager A1', 'manager@a.test'),
      (${q(64)}, ${q(11)}, 'Reception A1', 'reception@a.test'),
      (${q(65)}, ${q(11)}, 'Accountant A1', 'accountant@a.test'),
      (${q(66)}, ${q(11)}, 'Collab A1', 'collab@a.test'),
      (${q(67)}, ${q(11)}, 'New Hire', null),
      (${q(70)}, ${q(12)}, 'Owner B', 'other-org@b.test');

    insert into public.organization_memberships(id, organization_id, user_id, person_id, roles, status) values
      (${q(101)}, ${q(11)}, ${q(1)}, ${q(61)}, array['owner'], 'active'),
      (${q(102)}, ${q(11)}, ${q(2)}, ${q(62)}, array['admin'], 'active'),
      (${q(103)}, ${q(11)}, ${q(3)}, ${q(63)}, array['location_manager'], 'active'),
      (${q(104)}, ${q(11)}, ${q(4)}, ${q(64)}, array['reception'], 'active'),
      (${q(105)}, ${q(11)}, ${q(5)}, ${q(65)}, array['accountant'], 'active'),
      (${q(106)}, ${q(11)}, ${q(6)}, ${q(66)}, array['collaborator'], 'active'),
      (${q(110)}, ${q(12)}, ${q(10)}, ${q(70)}, array['owner'], 'active');

    insert into public.membership_locations(membership_id, location_id) values
      (${q(103)}, ${q(21)}), (${q(103)}, ${q(22)}),
      (${q(104)}, ${q(21)}),
      (${q(105)}, ${q(21)}),
      (${q(106)}, ${q(21)});

    insert into public.spaces(id, location_id, name, code, type) values
      (${q(31)}, ${q(21)}, 'Room 101', 'r101', 'bedroom'),
      (${q(32)}, ${q(21)}, 'Room 102', 'r102', 'bedroom');

    insert into public.inventory_categories(id, organization_id, name) values
      (${q(41)}, ${q(11)}, 'Drinks');
    insert into public.inventory_items(id, organization_id, category_id, name, code, base_unit) values
      (${q(51)}, ${q(11)}, ${q(41)}, 'Water', 'WTR', 'bottle');
    insert into public.stock_locations(id, location_id, name, code) values
      (${q(81)}, ${q(21)}, 'Main Store', 'main'),
      (${q(82)}, ${q(21)}, 'Front Desk', 'front');
    insert into public.location_inventory_settings(location_id, inventory_item_id, minimum_stock) values
      (${q(21)}, ${q(51)}, 5);
  `);
}, 30000);

afterAll(async () => { await db?.close(); });
beforeEach(async () => { await db.exec('begin'); });
afterEach(async () => { await db.exec('reset role; rollback'); });

describe('Phase 1 (P0) — private.* grant lockdown and DB must_change_password enforcement', () => {
  it('revokes direct authenticated EXECUTE on internal private.* helpers and dangling table privileges', async () => {
    await asUser(1);
    await expectSqlReject(`select private.ensure_booking_operational_tasks(${q(999)})`, /permission denied/i);
    await expectSqlReject(`select private.set_booking_status(${q(999)}, 'confirmed')`, /permission denied/i);
    await expectSqlReject(`select private.person_is_assignable_at_location(${q(21)}, ${q(61)}, array['owner'])`, /permission denied/i);
    await expectSqlReject(`select private.validate_task_refs(${q(21)}, ${q(31)}, null, null, null, null)`, /permission denied/i);
    await expectSqlReject(`select private.deactivate_staff_account(${q(11)}, ${q(64)})`, /permission denied/i);
    await expectSqlReject(`update public.organization_memberships set status = 'inactive' where id = ${q(104)}`, /permission denied/i);

    await asUser(3);
    await expectSqlReject(
      `update public.location_inventory_settings set location_id = ${q(22)} where location_id = ${q(21)} and inventory_item_id = ${q(51)}`,
      /canonical scope cannot be reassigned/i
    );
  });

  it('blocks all DB reads and mutations when JWT app_metadata.must_change_password is true', async () => {
    const flagged = JSON.stringify({ app_metadata: { must_change_password: true } });
    await asUser(1, flagged);

    expect(await rows('select id from public.locations')).toEqual([]);
    expect(await rows('select id from public.people')).toEqual([]);
    expect(await rows('select id from public.organization_memberships')).toEqual([]);
    expect((await rows(`select public.read_people_for_app(${q(11)}) as d`))[0].d).toEqual([]);
    expect((await rows(`select public.read_bookings_window_for_app(${q(11)}, null, null) as d`))[0].d).toEqual([]);
    expect((await rows(`select public.read_stock_movements_recent_for_app(${q(11)}, 50) as d`))[0].d).toEqual([]);

    await expectSqlReject(
      `select public.create_booking_with_spaces(${q(21)}, array[${q(31)}::uuid], 'Guest', '2030-01-01', '2030-01-02')`,
      /not authorized/i
    );
    await expectSqlReject(
      `select public.log_activity(${q(11)}, ${q(21)}, 'location', ${q(21)}, 'LOCATION_UPDATED', 'Attempt')`,
      /password change required/i
    );
    await expectSqlReject(`select public.claim_membership_invitation()`, /password change required/i);
  });
});

describe('Phase 2 (P1) — People offboarding, Owner protection, invitations & audit hardening', () => {
  it('deactivating a person via save_person_profile revokes membership & blocks access; prevents last-owner lockout', async () => {
    await asUser(1);
    await db.exec(`select public.save_person_profile(${q(11)}, ${q(64)}, 'Reception A1', 'reception@a.test', null, null, 'inactive', null, array['reception'], array[${q(21)}::uuid])`);

    await asUser(4);
    expect(await rows('select id from public.locations')).toEqual([]);
    await expectSqlReject(
      `select public.create_booking_with_spaces(${q(21)}, array[${q(31)}::uuid], 'Guest', '2030-02-01', '2030-02-02')`,
      /not authorized/i
    );

    await asUser(1);
    await expectSqlReject(
      `select public.save_person_profile(${q(11)}, ${q(61)}, 'Owner A', 'owner@a.test', null, null, 'inactive', null, array['owner'], '{}')`,
      /last active owner/i
    );
    await expectSqlReject(
      `select public.set_person_access(${q(61)}, 'owner@a.test', array['admin'], '{}')`,
      /last active owner/i
    );
  });

  it('prevents non-owner admins from editing owner profiles or pending owner/admin invitations', async () => {
    await asUser(1);
    await db.exec(`select public.set_person_access(${q(67)}, 'real@a.test', array['admin'], '{}')`);

    await asUser(2);
    await expectSqlReject(`update public.people set status = 'inactive' where id = ${q(61)}`, /permission denied/i);
    await expectSqlReject(
      `select public.save_person_profile(${q(11)}, ${q(61)}, 'Hacked', '', null, null, 'inactive', null, '{}', '{}')`,
      /only owner/i
    );
    await expectSqlReject(
      `select public.set_person_access(${q(67)}, 'real@a.test', array['reception'], array[${q(21)}::uuid])`,
      /only owner/i
    );
  });

  it('revokes stale mistyped-email invitations and requires confirmed email on claim', async () => {
    await asUser(1);
    await db.exec(`select public.set_person_access(${q(67)}, 'typo@a.test', array['location_manager'], array[${q(21)}::uuid])`);
    await db.exec(`select public.set_person_access(${q(67)}, 'real@a.test', array['reception'], array[${q(21)}::uuid])`);

    // Old mistyped-email invitation must be revoked and unclaimable.
    await asUser(8);
    expect((await rows(`select public.claim_membership_invitation() as res`))[0].res).toBeNull();

    // Unconfirmed email cannot claim a pending invitation.
    await asUser(1);
    await db.exec(`select public.set_person_access(${q(67)}, 'unconfirmed@a.test', array['reception'], array[${q(21)}::uuid])`);
    await asUser(7);
    await expectSqlReject(`select public.claim_membership_invitation()`, /email must be confirmed/i);
  });

  it('restricts task visibility for accountant/collaborator and blocks audit log forgery', async () => {
    await asUser(3);
    await db.exec(`select public.create_maintenance_issue(${q(21)}, ${q(31)}, null, 'Mgr', null, 'normal', 'SECRET_LEAK_DESC')`);
    const collabTask = (await rows(
      `select public.create_task_with_checklist(${q(21)}, null, null, null, null, 'Assigned to collab', 'Safe', 'other', 'normal', ${q(66)}, now() + interval '1 day', 'todo', '[]'::jsonb) as id`
    ))[0].id;

    await asUser(5); // accountant
    const accountantTasks = await rows('select id, type, description from public.tasks');
    expect(accountantTasks.filter((t) => t.type === 'maintenance')).toEqual([]);
    expect(JSON.stringify(accountantTasks)).not.toContain('SECRET_LEAK_DESC');

    await asUser(6); // collaborator
    const collabTasks = await rows('select id, type, description from public.tasks');
    expect(collabTasks.filter((t) => t.type === 'maintenance')).toEqual([]);
    expect(JSON.stringify(collabTasks)).not.toContain('SECRET_LEAK_DESC');
    expect(collabTasks.map((r) => r.id)).toContain(collabTask);

    // Audit log forgery blocked for low-privilege users and reserved actions blocked for all.
    await expectSqlReject(
      `select public.log_activity(${q(11)}, null, 'person', ${q(61)}, 'FAKE_ORG_ACTION', 'Forged')`,
      /not authorized/i
    );
    await expectSqlReject(
      `select public.log_activity(${q(11)}, ${q(21)}, 'location', ${q(21)}, 'LOCATION_UPDATED', 'Forged')`,
      /not authorized/i
    );
    await asUser(1);
    await expectSqlReject(
      `select public.log_activity(${q(11)}, null, 'person', ${q(61)}, 'STAFF_PASSWORD_RESET', 'Forged reset')`,
      /reserved activity action/i
    );
  });
});

describe('Phase 3 (P1) — Maintenance escape hatch, booking pre-arrival reset & inventory integrity', () => {
  it('allows manager to start/resolve or close critical issues without any maintenance-role staff', async () => {
    await asUser(3); // location_manager (no maintenance-role user exists in fixtures!)
    const i1 = (await rows(
      `select public.create_maintenance_issue(${q(21)}, ${q(31)}, null, 'Mgr', null, 'critical', 'Water leak') as id`
    ))[0].id;
    expect((await rows(`select operational_status from public.spaces where id = ${q(31)}`))[0].operational_status).toBe('maintenance');

    await db.exec(`select public.set_maintenance_issue_status('${i1}', 'in_progress')`);
    await db.exec(`select public.set_maintenance_issue_status('${i1}', 'resolved', 'Fixed by contractor')`);
    expect((await rows(`select operational_status from public.spaces where id = ${q(31)}`))[0].operational_status).toBe('active');

    // Direct close on false-alarm reported critical issue also releases the block.
    const i2 = (await rows(
      `select public.create_maintenance_issue(${q(21)}, ${q(31)}, null, 'Mgr', null, 'critical', 'Duplicate report') as id`
    ))[0].id;
    expect((await rows(`select operational_status from public.spaces where id = ${q(31)}`))[0].operational_status).toBe('maintenance');
    await db.exec(`select public.set_maintenance_issue_status('${i2}', 'closed', 'Duplicate')`);
    expect((await rows(`select operational_status from public.spaces where id = ${q(31)}`))[0].operational_status).toBe('active');
  });

  it('reopens booking_pre_arrival on room reassignment, forbids cancelling it, and freezes closed booking dates', async () => {
    await asUser(3);
    const b = (await rows(
      `select public.create_booking_with_spaces(${q(21)}, array[${q(31)}::uuid, ${q(31)}::uuid], 'Guest', '2030-05-01', '2030-05-03') as id`
    ))[0].id;
    // Duplicate space IDs were deduplicated to 1 reservation.
    expect(await rows(`select space_id from public.space_reservations where booking_id = '${b}'`)).toHaveLength(1);

    await db.exec(`select public.set_booking_status('${b}', 'confirmed')`);
    const preTaskId = (await rows(`select id from public.tasks where booking_id = '${b}' and system_key = 'booking_pre_arrival'`))[0].id;

    // Cannot cancel booking_pre_arrival on an active booking.
    await expectSqlReject(
      `select public.update_task_core('${preTaskId}', ${q(31)}, '${b}', null, null, 'Pre-arrival', null, 'inspection', 'high', null, null, 'cancelled')`,
      /pre-arrival task cannot be cancelled/i
    );

    await db.exec(`select public.complete_task_with_operations('${preTaskId}', 'Inspected 101')`);
    expect((await rows(`select status from public.tasks where id = '${preTaskId}'`))[0].status).toBe('completed');

    // Reassigning booking from Room 101 -> Room 102 must reopen pre-arrival and block immediate check-in.
    await db.exec(
      `select public.update_booking_with_spaces('${b}', array[${q(32)}::uuid], 'Guest', '2030-05-01', '2030-05-03', 'overnight', 1, p_booking_status => 'confirmed')`
    );
    expect((await rows(`select status from public.tasks where id = '${preTaskId}'`))[0].status).toBe('todo');
    await expectSqlReject(`select public.set_booking_status('${b}', 'checked_in')`, /pre-arrival preparation task is incomplete/i);

    // Cancel booking and verify dates cannot be mutated afterwards.
    await db.exec(`select public.set_booking_status('${b}', 'cancelled')`);
    await expectSqlReject(
      `select public.update_booking_with_spaces('${b}', array[${q(32)}::uuid], 'Guest', '2030-05-02', '2030-05-04', 'overnight', 1, p_booking_status => 'cancelled')`,
      /closed booking/i
    );
  });

  it('enforces base_unit and active flags on stock movements and performs ordered-lock transfers cleanly', async () => {
    await asUser(3);
    await expectSqlReject(
      `select public.record_stock_movement(${q(21)}, ${q(51)}, 'stock_in', 10, 'box', null, ${q(81)})`,
      /base unit/i
    );

    await db.exec(`select public.record_stock_movement(${q(21)}, ${q(51)}, 'stock_in', 10, 'bottle', null, ${q(81)})`);
    await db.exec(`select public.record_stock_movement(${q(21)}, ${q(51)}, 'transfer', 4, 'bottle', ${q(81)}, ${q(82)})`);
    const balances = await rows(`select stock_location_id, quantity from public.stock_balances where inventory_item_id = ${q(51)} order by stock_location_id`);
    expect(balances.map((b) => Number(b.quantity))).toEqual([6, 4]);

    // Cannot deactivate a stock location that still holds stock; drain stock first then deactivate.
    await expectSqlReject(
      `update public.stock_locations set active = false where id = ${q(82)}`,
      /remaining balance/i
    );
    await db.exec(`select public.record_stock_movement(${q(21)}, ${q(51)}, 'transfer', 4, 'bottle', ${q(82)}, ${q(81)})`);
    await db.exec(`update public.stock_locations set active = false where id = ${q(82)}`);
    await expectSqlReject(
      `select public.record_stock_movement(${q(21)}, ${q(51)}, 'stock_in', 1, 'bottle', null, ${q(82)})`,
      /invalid destination stock location/i
    );

    await asUser(1);
    await db.exec(`update public.inventory_items set active = false where id = ${q(51)}`);
    await expectSqlReject(
      `select public.record_stock_movement(${q(21)}, ${q(51)}, 'stock_in', 1, 'bottle', null, ${q(81)})`,
      /inactive/i
    );
  });
});
