import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { PGlite } from '@electric-sql/pglite';
import { btree_gist } from '@electric-sql/pglite/contrib/btree_gist';
import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

let db: PGlite;
const id = (n: number) => `10000000-0000-0000-0000-${String(n).padStart(12, '0')}`;
const q = (n: number) => `'${id(n)}'`;
const rows = async (sql: string) => (await db.query<any>(sql)).rows;
const asUser = async (n: number) => db.exec(`reset role; set request.jwt.claim.sub=${q(n)}; set role authenticated;`);
const setStatus = (bookingId: string, status: string) => db.exec(`select public.set_booking_status('${bookingId}','${status}')`);
const expectSqlRejection = async (savepoint: string, operation: () => Promise<unknown>, pattern: RegExp) => {
  await db.exec(`savepoint ${savepoint}`);
  try {
    await expect(operation()).rejects.toThrow(pattern);
  } finally {
    await db.exec(`rollback to savepoint ${savepoint}; release savepoint ${savepoint}`);
  }
};

const createBooking = async (spaceIds = [31]) => (await rows(`
  select public.create_booking_with_spaces(
    ${q(21)},array[${spaceIds.map((spaceId) => `${q(spaceId)}::uuid`).join(',')}],
    'Guest','2030-04-01','2030-04-02'
  ) id
`))[0].id as string;

const preparationTask = async (bookingId: string) => (await rows(`
  select id from public.tasks
  where booking_id='${bookingId}' and system_key='booking_pre_arrival'
`))[0].id as string;

const confirmAndPrepare = async (bookingId: string) => {
  await setStatus(bookingId, 'confirmed');
  const taskId = await preparationTask(bookingId);
  await db.exec(`select public.complete_task_with_operations('${taskId}','Arrival preparation complete')`);
  return taskId;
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
    insert into auth.users values (${q(1)},'owner@readiness.test'),(${q(2)},'reception@readiness.test');
    insert into public.organizations(id,name,code) values (${q(11)},'Readiness','readiness');
    insert into public.locations(id,organization_id,name,code) values (${q(21)},${q(11)},'L1','l1');
    insert into public.people(id,organization_id,name,email) values
      (${q(61)},${q(11)},'Owner','owner@readiness.test'),
      (${q(62)},${q(11)},'Reception','reception@readiness.test');
    insert into public.organization_memberships(id,organization_id,user_id,person_id,roles) values
      (${q(71)},${q(11)},${q(1)},${q(61)},array['owner']),
      (${q(72)},${q(11)},${q(2)},${q(62)},array['reception']);
    insert into public.membership_locations(membership_id,location_id) values (${q(72)},${q(21)});
    insert into public.spaces(id,location_id,name,code,type) values
      (${q(31)},${q(21)},'Room 1','room-1','bedroom'),
      (${q(32)},${q(21)},'Room 2','room-2','bedroom');
  `);
}, 30000);

afterAll(async () => { await db?.close(); });
beforeEach(async () => { await db.exec('begin'); await asUser(1); });
afterEach(async () => { await db.exec('rollback; reset role'); });

describe('Operational Integrity Phase 1 - authoritative check-in readiness', () => {
  it('1. confirmed and fully ready booking checks in successfully', async () => {
    const bookingId = await createBooking();
    await confirmAndPrepare(bookingId);

    await setStatus(bookingId, 'checked_in');

    expect((await rows(`select booking_status from public.bookings where id='${bookingId}'`))[0].booking_status).toBe('checked_in');
    expect((await rows(`select occupancy_status from public.spaces where id=${q(31)}`))[0].occupancy_status).toBe('occupied');
  });

  it('2. dirty Space blocks check-in with an authoritative reason', async () => {
    const bookingId = await createBooking();
    await confirmAndPrepare(bookingId);
    await db.exec(`select public.set_space_housekeeping_status(${q(31)},'dirty')`);

    await expectSqlRejection('dirty_space', () => setStatus(bookingId, 'checked_in'), /housekeeping is dirty/i);
    expect((await rows(`select booking_status from public.bookings where id='${bookingId}'`))[0].booking_status).toBe('confirmed');
  });

  it('3. incomplete required pre-arrival Task blocks check-in', async () => {
    const bookingId = await createBooking();
    await setStatus(bookingId, 'confirmed');

    await expectSqlRejection('incomplete_prearrival', () => setStatus(bookingId, 'checked_in'), /pre-arrival preparation task is incomplete/i);
  });

  it('4. active critical Maintenance state blocks check-in', async () => {
    const bookingId = await createBooking();
    await confirmAndPrepare(bookingId);
    await db.exec(`reset role;
      insert into public.maintenance_issues(location_id,space_id,severity,description,status)
      values(${q(21)},${q(31)},'critical','Unsafe electrical fault','in_progress');`);
    await asUser(1);

    await expectSqlRejection('critical_maintenance', () => setStatus(bookingId, 'checked_in'), /critical maintenance block/i);
  });

  it('5. occupied Space blocks check-in', async () => {
    const bookingId = await createBooking();
    await confirmAndPrepare(bookingId);
    await db.exec(`reset role; update public.spaces set occupancy_status='occupied' where id=${q(31)}`);
    await asUser(1);

    await expectSqlRejection('occupied_space', () => setStatus(bookingId, 'checked_in'), /is occupied/i);
  });

  it('6. one unready Space blocks the whole multi-Space Booking', async () => {
    const bookingId = await createBooking([31, 32]);
    await confirmAndPrepare(bookingId);
    await db.exec(`select public.set_space_housekeeping_status(${q(32)},'dirty')`);

    await expectSqlRejection('multi_space_dirty', () => setStatus(bookingId, 'checked_in'), /Room 2.*housekeeping is dirty/i);
    expect((await rows(`select count(*)::int n from public.spaces where occupancy_status='occupied'`))[0].n).toBe(0);
  });

  it('7. checklist-backed preparation must be completed correctly before check-in', async () => {
    const bookingId = await createBooking();
    await setStatus(bookingId, 'confirmed');
    const taskId = await preparationTask(bookingId);
    await db.exec(`reset role;
      insert into public.task_checklist_items(task_id,text,completed,sort_order)
      values('${taskId}','Verify arrival setup',false,0);`);
    await asUser(1);

    await expectSqlRejection('incomplete_checklist', () => db.exec(`select public.complete_task_with_operations('${taskId}')`), /checklist is incomplete/i);
    const itemId = (await rows(`select id from public.task_checklist_items where task_id='${taskId}'`))[0].id;
    await db.exec(`select public.set_task_checklist_item_completed('${itemId}',true)`);
    await db.exec(`select public.complete_task_with_operations('${taskId}')`);
    await setStatus(bookingId, 'checked_in');

    expect((await rows(`select booking_status from public.bookings where id='${bookingId}'`))[0].booking_status).toBe('checked_in');
  });

  it('8. unauthorized user cannot manufacture readiness', async () => {
    const bookingId = await createBooking();
    await setStatus(bookingId, 'confirmed');
    const taskId = await preparationTask(bookingId);
    await asUser(2);

    await expectSqlRejection('unauthorized_complete', () => db.exec(`select public.complete_task_with_operations('${taskId}')`), /not authorized/i);
    await expectSqlRejection('unauthorized_direct_task', () => db.exec(`update public.tasks set status='completed' where id='${taskId}'`), /permission/i);
    await expectSqlRejection('unauthorized_checkin', () => setStatus(bookingId, 'checked_in'), /pre-arrival preparation task is incomplete/i);
  });

  it('9. direct canonical table mutation remains closed', async () => {
    const bookingId = await createBooking();
    const taskId = await preparationTask(bookingId);
    await asUser(2);

    await expectSqlRejection('direct_reservation', () => db.exec(`update public.space_reservations set active=false where booking_id='${bookingId}'`), /permission/i);
    await expectSqlRejection('direct_task', () => db.exec(`update public.tasks set status='completed' where id='${taskId}'`), /permission/i);
  });

  it('10. existing reservation collision concurrency invariant is unchanged', async () => {
    await createBooking();
    await expectSqlRejection('booking_overlap', () => createBooking(), /exclusion/i);
  });
});