import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { PGlite } from '@electric-sql/pglite';
import { btree_gist } from '@electric-sql/pglite/contrib/btree_gist';
import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

let db: PGlite;
let savepointCounter = 0;
const id = (n: number) => `50000000-0000-0000-0000-${String(n).padStart(12, '0')}`;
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

const createCriticalIssue = async (space = 31) => (await rows(`
  select public.create_maintenance_issue(
    ${q(21)},${q(space)},null,'Phase 4',${q(64)},'critical','Critical issue'
  ) id
`))[0].id as string;

const resolveAssignedIssue = async (issueId: string) => {
  await db.exec(`select public.set_maintenance_issue_status('${issueId}','in_progress')`);
  await db.exec(`select public.set_maintenance_issue_status('${issueId}','resolved','Fixed')`);
};

const createBooking = async (spaceIds = [31]) => (await rows(`
  select public.create_booking_with_spaces(
    ${q(21)},array[${spaceIds.map((spaceId) => `${q(spaceId)}::uuid`).join(',')}],
    'Guest',now()-interval '1 hour',now()+interval '2 days'
  ) id
`))[0].id as string;

const taskFor = async (bookingId: string, systemKey: string) => (await rows(`
  select id,status from public.tasks
  where booking_id='${bookingId}' and system_key='${systemKey}'
`))[0] as { id: string; status: string };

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
      (${q(1)},'owner@cross-domain.test'),
      (${q(2)},'manager@cross-domain.test'),
      (${q(3)},'housekeeping@cross-domain.test'),
      (${q(4)},'maintenance@cross-domain.test'),(${q(5)},'reception@acceptance.test'),(${q(6)},'security@acceptance.test');
    insert into public.organizations(id,name,code) values (${q(11)},'Cross Domain','cross-domain');
    insert into public.locations(id,organization_id,name,code) values (${q(21)},${q(11)},'L1','l1');
    insert into public.people(id,organization_id,name,email) values
      (${q(61)},${q(11)},'Owner','owner@cross-domain.test'),
      (${q(62)},${q(11)},'Manager','manager@cross-domain.test'),
      (${q(63)},${q(11)},'Housekeeping','housekeeping@cross-domain.test'),
      (${q(64)},${q(11)},'Maintenance','maintenance@cross-domain.test'),(${q(65)},${q(11)},'Reception','reception@acceptance.test'),(${q(66)},${q(11)},'Security','security@acceptance.test');
    insert into public.organization_memberships(id,organization_id,user_id,person_id,roles) values
      (${q(71)},${q(11)},${q(1)},${q(61)},array['owner']),
      (${q(72)},${q(11)},${q(2)},${q(62)},array['location_manager']),
      (${q(73)},${q(11)},${q(3)},${q(63)},array['housekeeping']),
      (${q(74)},${q(11)},${q(4)},${q(64)},array['maintenance']),(${q(75)},${q(11)},${q(5)},${q(65)},array['reception']),(${q(76)},${q(11)},${q(6)},${q(66)},array['security']);
    insert into public.membership_locations(membership_id,location_id) values
      (${q(72)},${q(21)}),(${q(73)},${q(21)}),(${q(74)},${q(21)}),(${q(75)},${q(21)}),(${q(76)},${q(21)});
    insert into public.spaces(id,location_id,name,code,type) values
      (${q(31)},${q(21)},'Room 1','room-1','bedroom'),
      (${q(32)},${q(21)},'Room 2','room-2','bedroom'),
      (${q(33)},${q(21)},'Standalone','standalone','bedroom');
  `);
}, 30000);

afterAll(async () => { await db?.close(); });
beforeEach(async () => { await db.exec('begin'); await asUser(1); });
afterEach(async () => { await db.exec('rollback; reset role'); });


const assignTask = async (taskId: string, person = 63) => db.exec(`
  select public.update_task_core(id,space_id,booking_id,asset_id,maintenance_issue_id,
    title,description,type,priority,${q(person)},due_at,status)
  from public.tasks where id='${taskId}'
`);

const arrive = async (spaces = [31]) => {
  const bookingId = await createBooking(spaces);
  await setStatus(bookingId,'confirmed');
  const prep = await taskFor(bookingId,'booking_pre_arrival');
  await assignTask(prep.id);
  await asUser(3);
  await db.exec(`select public.complete_task_with_operations('${prep.id}','Prepared by assigned housekeeping')`);
  await asUser(5);
  await setStatus(bookingId,'checked_in');
  return bookingId;
};

describe('Operational Integrity final acceptance: joined guest lifecycle', () => {
  it('records a critical incident during a real occupied multi-Space stay, then completes departure and authorized turnover', async () => {
    await asUser(5);
    const bookingId = await createBooking([31,32]);
    await setStatus(bookingId,'confirmed');
    const prep=await taskFor(bookingId,'booking_pre_arrival');
    const turnover=await taskFor(bookingId,'booking_post_checkout');
    await expectSqlReject(`select public.set_booking_status('${bookingId}','checked_in')`,/pre-arrival/i);
    await asUser(3);
    await expectSqlReject(`select public.complete_task_with_operations('${prep.id}')`,/not authorized/i);
    await asUser(2); await assignTask(prep.id); await assignTask(turnover.id);
    await asUser(3); await db.exec(`select public.complete_task_with_operations('${prep.id}','Prepared')`);
    await expectSqlReject(`select public.set_booking_status('${bookingId}','checked_in')`,/not authorized/i);
    await asUser(5); await setStatus(bookingId,'checked_in');
    await asUser(1);
    const issueId=await createCriticalIssue(31);
    expect((await rows(`select booking_status from bookings where id='${bookingId}'`))[0].booking_status).toBe('checked_in');
    expect((await rows(`select count(*)::int n from space_reservations where booking_id='${bookingId}' and active`))[0].n).toBe(2);
    expect((await rows(`select occupancy_status,operational_status from spaces where id=${q(31)}`))[0]).toEqual({occupancy_status:'occupied',operational_status:'maintenance'});
    await asUser(4); await resolveAssignedIssue(issueId);
    await expectSqlReject(`select public.set_maintenance_issue_status('${issueId}','closed')`,/not authorized/i);
    await asUser(2); await db.exec(`select public.set_maintenance_issue_status('${issueId}','closed')`);
    expect((await rows(`select occupancy_status,operational_status from spaces where id=${q(31)}`))[0]).toEqual({occupancy_status:'occupied',operational_status:'active'});
    expect((await rows(`select status from tasks where maintenance_issue_id='${issueId}'`))[0].status).toBe('todo');
    await asUser(5); await setStatus(bookingId,'checked_out');
    expect((await rows(`select count(*)::int n from space_reservations where booking_id='${bookingId}' and active`))[0].n).toBe(0);
    expect((await rows(`select count(*)::int n from spaces where id in (${q(31)},${q(32)}) and occupancy_status='vacant' and housekeeping_status='dirty'`))[0].n).toBe(2);
    await asUser(3);
    await expectSqlReject(`select public.set_space_housekeeping_status(${q(31)},'clean')`,/turnover/i);
    await db.exec(`select public.complete_task_with_operations('${turnover.id}','Turnover completed by assigned housekeeping')`);
    await db.exec(`select public.complete_task_with_operations('${turnover.id}','Retry')`);
    expect((await rows(`select count(*)::int n from spaces where id in (${q(31)},${q(32)}) and occupancy_status='vacant' and housekeeping_status='clean'`))[0].n).toBe(2);
    await asUser(1);
    expect((await rows(`select count(*)::int n from activity_logs where entity_id='${turnover.id}' and action='TASK_COMPLETED'`))[0].n).toBe(1);
    expect((await rows(`select count(*)::int n from tasks where booking_id='${bookingId}'`))[0].n).toBe(2);
    expect((await rows(`select count(*)::int n from activity_logs where entity_id='${bookingId}' and action='BOOKING_STATUS_CHANGED'`))[0].n).toBe(3);
  });

  it('allows Security to report a critical occupied-Space issue without acquiring assignment or lifecycle authority', async () => {
    const bookingId=await arrive(); await asUser(6);
    const issueId=(await rows(`select public.create_maintenance_issue(${q(21)},${q(31)},null,'Security',null,'critical','Observed electrical fault') id`))[0].id;
    await expectSqlReject(`select public.set_maintenance_issue_status('${issueId}','in_progress')`,/not authorized/i);
    await asUser(1);
    expect((await rows(`select status,assigned_to_person_id from maintenance_issues where id='${issueId}'`))[0]).toEqual({status:'reported',assigned_to_person_id:null});
    expect((await rows(`select booking_status from bookings where id='${bookingId}'`))[0].booking_status).toBe('checked_in');
  });

  it('keeps critical blocking after checkout releases the occupied reservation and rejects new bookings atomically', async () => {
    const bookingId=await arrive(); await asUser(1); const issueId=await createCriticalIssue();
    await setStatus(bookingId,'checked_out');
    await expectSqlReject(`select public.create_booking_with_spaces(${q(21)},array[${q(31)}::uuid],'Unsafe new guest',now(),now()+interval '1 hour')`,/critical maintenance/i);
    expect((await rows(`select count(*)::int n from bookings`))[0].n).toBe(1);
    expect((await rows(`select count(*)::int n from tasks where booking_id='${bookingId}'`))[0].n).toBe(2);
    await resolveAssignedIssue(issueId);
    expect((await rows(`select operational_status from spaces where id=${q(31)}`))[0].operational_status).toBe('active');
  });

  it('preserves an existing stay reservation when guest details change during critical Maintenance', async () => {
    const bookingId=await arrive(); await asUser(1); await createCriticalIssue();
    const reservations=await rows(`select id,during,active from space_reservations where booking_id='${bookingId}' order by id`);
    await db.exec(`select public.update_booking_with_spaces(id,array[${q(31)}::uuid],customer_name,
      start_at,end_at,type,guest_count,p_booking_status=>booking_status,p_customer_phone=>'Updated guest contact')
      from public.bookings where id='${bookingId}'`);
    expect(await rows(`select id,during,active from space_reservations where booking_id='${bookingId}' order by id`)).toEqual(reservations);
    expect((await rows(`select customer_phone,booking_status from bookings where id='${bookingId}'`))[0]).toEqual({customer_phone:'Updated guest contact',booking_status:'checked_in'});
  });

  it('preserves the original Maintenance time boundary for a Booking wholly before the incident', async () => {
    await createCriticalIssue();
    const bookingId=(await rows(`select public.create_booking_with_spaces(${q(21)},array[${q(31)}::uuid],
      'Historical guest',now()-interval '3 days',now()-interval '2 days') id`))[0].id;
    expect(bookingId).toBeTruthy();
  });

  it('retains blocking and restore provenance until the last of two critical incidents resolves', async () => {
    await arrive(); await asUser(1);
    const first=await createCriticalIssue(), second=await createCriticalIssue();
    await resolveAssignedIssue(first);
    expect((await rows(`select operational_status from spaces where id=${q(31)}`))[0].operational_status).toBe('maintenance');
    await expectSqlReject(`select public.set_space_operational_status(${q(31)},'active')`,/maintenance/i);
    await resolveAssignedIssue(second);
    expect((await rows(`select operational_status from spaces where id=${q(31)}`))[0].operational_status).toBe('active');
    expect((await rows(`select count(*)::int n from space_reservations where reservation_kind='maintenance' and active`))[0].n).toBe(0);
  });

  it.each([['confirmed','cancelled'],['confirmed','no_show'],['pending','no_show']])('converges %s -> %s without checkout and keeps any critical incident blocking the released dates', async (initial, status) => {
    const bookingId=await createBooking(); if(initial==='confirmed')await setStatus(bookingId,'confirmed');
    const issueId=await createCriticalIssue(); await setStatus(bookingId,status);
    expect((await rows(`select count(*)::int n from tasks where booking_id='${bookingId}' and status='cancelled'`))[0].n).toBe(2);
    expect((await rows(`select housekeeping_status,occupancy_status from spaces where id=${q(31)}`))[0]).toEqual({housekeeping_status:'clean',occupancy_status:'vacant'});
    await expectSqlReject(`select public.create_booking_with_spaces(${q(21)},array[${q(31)}::uuid],'New',now(),now()+interval '1 hour')`,/critical maintenance/i);
    await resolveAssignedIssue(issueId);
  });

  it('keeps new maintenance internals uncallable by client roles and preserves exposed-table RLS', async () => {
    for(const role of ['anon','authenticated']) {
      for(const signature of ['private.reserve_critical_maintenance_gaps(uuid,uuid)','private.guard_critical_maintenance_booking_reservation()']) {
        expect((await rows(`select has_function_privilege('${role}','${signature}','EXECUTE') allowed`))[0].allowed).toBe(false);
      }
    }
    expect((await rows(`select count(*)::int n from pg_class c join pg_namespace n on n.oid=c.relnamespace
      where n.nspname='public' and c.relkind='r' and not c.relrowsecurity`))[0].n).toBe(0);
  });

  it.each(['location','role','membership'])('rejects an assigned worker after %s revocation with no partial completion', async (kind) => {
    const bookingId=await createBooking();await setStatus(bookingId,'confirmed');
    const prep=await taskFor(bookingId,'booking_pre_arrival');await assignTask(prep.id);
    await db.exec('reset role');
    if(kind==='location')await db.exec(`delete from membership_locations where membership_id=${q(73)}`);
    if(kind==='role')await db.exec(`update organization_memberships set roles=array['accountant'] where id=${q(73)}`);
    if(kind==='membership')await db.exec(`update organization_memberships set status='inactive' where id=${q(73)}`);
    await asUser(3);
    await expectSqlReject(`select public.complete_task_with_operations('${prep.id}')`,/not authorized/i);
    await asUser(1);
    expect((await rows(`select status from tasks where id='${prep.id}'`))[0].status).toBe('todo');
  });
});
