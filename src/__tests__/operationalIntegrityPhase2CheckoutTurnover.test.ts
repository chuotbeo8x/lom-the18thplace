import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { PGlite } from '@electric-sql/pglite';
import { btree_gist } from '@electric-sql/pglite/contrib/btree_gist';
import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

let db: PGlite;
let savepointCounter = 0;
const id = (n: number) => `20000000-0000-0000-0000-${String(n).padStart(12, '0')}`;
const q = (n: number) => `'${id(n)}'`;
const rows = async (sql: string) => (await db.query<any>(sql)).rows;
const asUser = async (n: number) => db.exec(`reset role; set request.jwt.claim.sub=${q(n)}; set role authenticated;`);
const setStatus = (bookingId: string, status: string) => db.exec(`select public.set_booking_status('${bookingId}','${status}')`);

async function expectSqlReject(sql: string, matcher?: RegExp) {
  const savepoint = `expected_reject_${++savepointCounter}`;
  await db.exec(`savepoint ${savepoint}`);
  try {
    if (matcher) await expect(db.exec(sql)).rejects.toThrow(matcher);
    else await expect(db.exec(sql)).rejects.toThrow();
  } finally {
    await db.exec(`rollback to savepoint ${savepoint}`);
    await db.exec(`release savepoint ${savepoint}`);
  }
}

const createBooking = async (spaceIds = [31]) => (await rows(`
  select public.create_booking_with_spaces(
    ${q(21)},array[${spaceIds.map((spaceId) => `${q(spaceId)}::uuid`).join(',')}],
    'Guest','2030-05-01','2030-05-02'
  ) id
`))[0].id as string;

const taskFor = async (bookingId: string, systemKey: string) => (await rows(`
  select id,status from public.tasks
  where booking_id='${bookingId}' and system_key='${systemKey}'
`))[0] as { id: string; status: string };

const prepareCheckIn = async (bookingId: string) => {
  await setStatus(bookingId, 'confirmed');
  const preparation = await taskFor(bookingId, 'booking_pre_arrival');
  await db.exec(`select public.complete_task_with_operations('${preparation.id}','Prepared')`);
  await setStatus(bookingId, 'checked_in');
};

beforeAll(async () => {
  db = new PGlite({ extensions: { btree_gist } });
  await db.exec(`
    create schema extensions; create schema auth; create role anon; create role authenticated;
    create table auth.users(id uuid primary key,email text);
    create function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid
    $$;
    grant usage on schema auth to authenticated,anon;
    create publication supabase_realtime;
  `);

  const migrationDir = resolve('supabase/migrations');
  for (const file of readdirSync(migrationDir).filter((name) => name.endsWith('.sql')).sort()) {
    await db.exec(readFileSync(resolve(migrationDir, file), 'utf8'));
  }

  await db.exec(`
    insert into auth.users values
      (${q(1)},'owner@turnover.test'),
      (${q(2)},'housekeeping@turnover.test'),
      (${q(3)},'security@turnover.test');
    insert into public.organizations(id,name,code) values (${q(11)},'Turnover','turnover');
    insert into public.locations(id,organization_id,name,code) values (${q(21)},${q(11)},'L1','l1');
    insert into public.people(id,organization_id,name,email) values
      (${q(61)},${q(11)},'Owner','owner@turnover.test'),
      (${q(62)},${q(11)},'Housekeeping','housekeeping@turnover.test'),
      (${q(63)},${q(11)},'Security','security@turnover.test');
    insert into public.organization_memberships(id,organization_id,user_id,person_id,roles) values
      (${q(71)},${q(11)},${q(1)},${q(61)},array['owner']),
      (${q(72)},${q(11)},${q(2)},${q(62)},array['housekeeping']),
      (${q(73)},${q(11)},${q(3)},${q(63)},array['security']);
    insert into public.membership_locations(membership_id,location_id) values
      (${q(72)},${q(21)}),(${q(73)},${q(21)});
    insert into public.spaces(id,location_id,name,code,type) values
      (${q(31)},${q(21)},'Room 1','room-1','bedroom'),
      (${q(32)},${q(21)},'Room 2','room-2','bedroom'),
      (${q(33)},${q(21)},'Standalone','standalone','bedroom');
  `);
}, 30000);

afterAll(async () => { await db?.close(); });
beforeEach(async () => { await db.exec('begin'); await asUser(1); });
afterEach(async () => { await db.exec('rollback; reset role'); });

describe('Operational Integrity Phase 2 - checkout and turnover integrity', () => {
  it('1. checkout releases reservation and produces vacant + dirty Spaces', async () => {
    const bookingId = await createBooking();
    await prepareCheckIn(bookingId);
    await setStatus(bookingId, 'checked_out');

    const space = (await rows(`select occupancy_status,housekeeping_status from public.spaces where id=${q(31)}`))[0];
    const reservation = (await rows(`select active from public.space_reservations where booking_id='${bookingId}' and reservation_kind='booking'`))[0];
    expect(space).toMatchObject({ occupancy_status: 'vacant', housekeeping_status: 'dirty' });
    expect(reservation.active).toBe(false);
  });

  it('2. post-checkout Task stays blocked before departure and activates exactly once at checkout', async () => {
    const bookingId = await createBooking();
    const before = await taskFor(bookingId, 'booking_post_checkout');
    expect(before.status).toBe('blocked');

    await prepareCheckIn(bookingId);
    await setStatus(bookingId, 'checked_out');

    const after = await taskFor(bookingId, 'booking_post_checkout');
    expect(after.id).toBe(before.id);
    expect(after.status).toBe('todo');
    expect((await rows(`select count(*)::int n from public.tasks where booking_id='${bookingId}' and system_key='booking_post_checkout'`))[0].n).toBe(1);
  });

  it('3. premature turnover work and completion are denied before checkout', async () => {
    const bookingId = await createBooking();
    const turnover = await taskFor(bookingId, 'booking_post_checkout');
    await db.exec(`reset role;
      insert into public.task_checklist_items(task_id,text,completed,sort_order)
      values('${turnover.id}','Reset room',false,0);`);
    await asUser(1);
    const itemId = (await rows(`select id from public.task_checklist_items where task_id='${turnover.id}'`))[0].id;

    await expectSqlReject(`select public.set_task_checklist_item_completed('${itemId}',true)`, /checked out/i);
    await expectSqlReject(`select public.complete_task_with_operations('${turnover.id}')`, /checked out/i);
    await expectSqlReject(`
      select public.update_task_core(
        t.id,
        p_space_id=>t.space_id,
        p_booking_id=>t.booking_id,
        p_asset_id=>t.asset_id,
        p_maintenance_issue_id=>t.maintenance_issue_id,
        p_title=>t.title,
        p_description=>t.description,
        p_type=>t.type,
        p_priority=>t.priority,
        p_assigned_to_person_id=>t.assigned_to_person_id,
        p_due_at=>t.due_at,
        p_status=>'todo'
      )
      from public.tasks t where t.id='${turnover.id}'
    `, /blocked until checkout/i);
  });

  it('4. valid checklist-backed turnover completion changes Space to clean', async () => {
    const bookingId = await createBooking();
    const turnover = await taskFor(bookingId, 'booking_post_checkout');
    await db.exec(`reset role;
      insert into public.task_checklist_items(task_id,text,completed,sort_order)
      values('${turnover.id}','Reset room',false,0);`);
    await asUser(1);
    await prepareCheckIn(bookingId);
    await setStatus(bookingId, 'checked_out');

    await expectSqlReject(`select public.complete_task_with_operations('${turnover.id}')`, /checklist is incomplete/i);
    const itemId = (await rows(`select id from public.task_checklist_items where task_id='${turnover.id}'`))[0].id;
    await db.exec(`select public.set_task_checklist_item_completed('${itemId}',true)`);
    await db.exec(`select public.complete_task_with_operations('${turnover.id}','Turnover complete')`);

    expect((await rows(`select housekeeping_status from public.spaces where id=${q(31)}`))[0].housekeeping_status).toBe('clean');
    expect((await rows(`select status from public.tasks where id='${turnover.id}'`))[0].status).toBe('completed');
  });

  it('5. multi-Space turnover cleans every Space only when the shared turnover completes', async () => {
    const bookingId = await createBooking([31, 32]);
    await prepareCheckIn(bookingId);
    await setStatus(bookingId, 'checked_out');
    const turnover = await taskFor(bookingId, 'booking_post_checkout');

    expect((await rows(`select count(*)::int n from public.spaces where id in (${q(31)},${q(32)}) and housekeeping_status='dirty'`))[0].n).toBe(2);
    await db.exec(`select public.complete_task_with_operations('${turnover.id}')`);
    expect((await rows(`select count(*)::int n from public.spaces where id in (${q(31)},${q(32)}) and housekeeping_status='clean'`))[0].n).toBe(2);
  });

  it('6. generic housekeeping mutation cannot bypass required Booking turnover', async () => {
    const bookingId = await createBooking();
    await prepareCheckIn(bookingId);
    await setStatus(bookingId, 'checked_out');
    await asUser(2);

    await expectSqlReject(`select public.set_space_housekeeping_status(${q(31)},'clean')`, /incomplete booking turnover/i);
    await expectSqlReject(`update public.spaces set housekeeping_status='clean' where id=${q(31)}`, /permission/i);
    expect((await rows(`select housekeeping_status from public.spaces where id=${q(31)}`))[0].housekeeping_status).toBe('dirty');
  });

  it('7. retry checkout remains idempotent and cannot reopen completed turnover', async () => {
    const bookingId = await createBooking();
    await prepareCheckIn(bookingId);
    await setStatus(bookingId, 'checked_out');
    const turnover = await taskFor(bookingId, 'booking_post_checkout');
    await db.exec(`select public.complete_task_with_operations('${turnover.id}')`);
    const beforeActivity = (await rows(`select count(*)::int n from public.activity_logs where entity_id='${bookingId}' and action='BOOKING_STATUS_CHANGED' and new_data->>'booking_status'='checked_out'`))[0].n;

    await setStatus(bookingId, 'checked_out');

    expect((await rows(`select housekeeping_status from public.spaces where id=${q(31)}`))[0].housekeeping_status).toBe('clean');
    expect((await rows(`select status from public.tasks where id='${turnover.id}'`))[0].status).toBe('completed');
    expect((await rows(`select count(*)::int n from public.activity_logs where entity_id='${bookingId}' and action='BOOKING_STATUS_CHANGED' and new_data->>'booking_status'='checked_out'`))[0].n).toBe(beforeActivity);
  });

  it('8. unrelated standalone housekeeping remains functional', async () => {
    await asUser(2);
    await db.exec(`select public.set_space_housekeeping_status(${q(33)},'dirty')`);
    await db.exec(`select public.set_space_housekeeping_status(${q(33)},'inspecting')`);
    await db.exec(`select public.set_space_housekeeping_status(${q(33)},'clean')`);
    expect((await rows(`select housekeeping_status from public.spaces where id=${q(33)}`))[0].housekeeping_status).toBe('clean');
  });

  it('9. unauthorized role cannot complete the turnover Task', async () => {
    const bookingId = await createBooking();
    await prepareCheckIn(bookingId);
    await setStatus(bookingId, 'checked_out');
    const turnover = await taskFor(bookingId, 'booking_post_checkout');
    await asUser(3);

    await expectSqlReject(`select public.complete_task_with_operations('${turnover.id}')`, /not authorized/i);
    expect((await rows(`select status from public.tasks where id='${turnover.id}'`))[0].status).toBe('todo');
  });

  it('10. checkout and turnover retries do not duplicate Activity logs', async () => {
    const bookingId = await createBooking();
    await prepareCheckIn(bookingId);
    await setStatus(bookingId, 'checked_out');
    const turnover = await taskFor(bookingId, 'booking_post_checkout');
    await db.exec(`select public.complete_task_with_operations('${turnover.id}')`);
    await db.exec(`select public.complete_task_with_operations('${turnover.id}')`);
    await setStatus(bookingId, 'checked_out');

    expect((await rows(`select count(*)::int n from public.activity_logs where entity_id='${turnover.id}' and action='TASK_COMPLETED'`))[0].n).toBe(1);
    expect((await rows(`select count(*)::int n from public.activity_logs where entity_id='${bookingId}' and action='BOOKING_STATUS_CHANGED' and new_data->>'booking_status'='checked_out'`))[0].n).toBe(1);
  });
});
