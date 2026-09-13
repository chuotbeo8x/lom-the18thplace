import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { PGlite } from '@electric-sql/pglite';
import { btree_gist } from '@electric-sql/pglite/contrib/btree_gist';
import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

let db: PGlite;
let savepointCounter = 0;
const id = (n: number) => `40000000-0000-0000-0000-${String(n).padStart(12, '0')}`;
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
    'Guest','2030-07-01','2030-07-02'
  ) id
`))[0].id as string;

const taskFor = async (bookingId: string, systemKey: string) => (await rows(`
  select id,status from public.tasks
  where booking_id='${bookingId}' and system_key='${systemKey}'
`))[0] as { id: string; status: string };

const prepareCheckout = async (bookingId: string) => {
  await setStatus(bookingId, 'confirmed');
  const preparation = await taskFor(bookingId, 'booking_pre_arrival');
  await db.exec(`select public.complete_task_with_operations('${preparation.id}','Prepared')`);
  await setStatus(bookingId, 'checked_in');
  await setStatus(bookingId, 'checked_out');
};

const createHousekeepingTask = async (space: number) => (await rows(`
  select public.create_task_with_checklist(
    ${q(21)},p_space_id=>${q(space)},p_title=>'Standalone housekeeping',
    p_type=>'housekeeping',p_assigned_to_person_id=>${q(63)},p_status=>'todo'
  ) id
`))[0].id as string;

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
      (${q(4)},'maintenance@cross-domain.test');
    insert into public.organizations(id,name,code) values (${q(11)},'Cross Domain','cross-domain');
    insert into public.locations(id,organization_id,name,code) values (${q(21)},${q(11)},'L1','l1');
    insert into public.people(id,organization_id,name,email) values
      (${q(61)},${q(11)},'Owner','owner@cross-domain.test'),
      (${q(62)},${q(11)},'Manager','manager@cross-domain.test'),
      (${q(63)},${q(11)},'Housekeeping','housekeeping@cross-domain.test'),
      (${q(64)},${q(11)},'Maintenance','maintenance@cross-domain.test');
    insert into public.organization_memberships(id,organization_id,user_id,person_id,roles) values
      (${q(71)},${q(11)},${q(1)},${q(61)},array['owner']),
      (${q(72)},${q(11)},${q(2)},${q(62)},array['location_manager']),
      (${q(73)},${q(11)},${q(3)},${q(63)},array['housekeeping']),
      (${q(74)},${q(11)},${q(4)},${q(64)},array['maintenance']);
    insert into public.membership_locations(membership_id,location_id) values
      (${q(72)},${q(21)}),(${q(73)},${q(21)}),(${q(74)},${q(21)});
    insert into public.spaces(id,location_id,name,code,type) values
      (${q(31)},${q(21)},'Room 1','room-1','bedroom'),
      (${q(32)},${q(21)},'Room 2','room-2','bedroom'),
      (${q(33)},${q(21)},'Standalone','standalone','bedroom');
  `);
}, 30000);

afterAll(async () => { await db?.close(); });
beforeEach(async () => { await db.exec('begin'); await asUser(1); });
afterEach(async () => { await db.exec('rollback; reset role'); });

describe('Operational Integrity Phase 4 - cross-domain lifecycle authority', () => {
  it('1. generic Space operation cannot clear an active critical Maintenance block', async () => {
    const issueId = await createCriticalIssue(31);
    expect((await rows(`select operational_status from public.spaces where id=${q(31)}`))[0].operational_status).toBe('maintenance');
    expect((await rows(`select active from public.space_reservations where maintenance_issue_id='${issueId}'`))[0].active).toBe(true);

    await asUser(2);
    await expectSqlReject(`select public.set_space_operational_status(${q(31)},'active')`, /active maintenance block/i);

    expect((await rows(`select operational_status from public.spaces where id=${q(31)}`))[0].operational_status).toBe('maintenance');
    expect((await rows(`select active from public.space_reservations where maintenance_issue_id='${issueId}'`))[0].active).toBe(true);
  });

  it('2. critical Maintenance preserves a standalone unavailable Space through resolution', async () => {
    await db.exec(`select public.set_space_operational_status(${q(32)},'unavailable')`);
    const issueId = await createCriticalIssue(32);

    expect((await rows(`select space_block_restore_active from public.maintenance_issues where id='${issueId}'`))[0].space_block_restore_active).toBe(false);
    expect((await rows(`select operational_status from public.spaces where id=${q(32)}`))[0].operational_status).toBe('unavailable');
    await resolveAssignedIssue(issueId);

    expect((await rows(`select active from public.space_reservations where maintenance_issue_id='${issueId}'`))[0].active).toBe(false);
    expect((await rows(`select operational_status from public.spaces where id=${q(32)}`))[0].operational_status).toBe('unavailable');
  });

  it('3. critical Maintenance preserves a standalone maintenance Space through resolution', async () => {
    await db.exec(`select public.set_space_operational_status(${q(32)},'maintenance')`);
    const issueId = await createCriticalIssue(32);

    expect((await rows(`select space_block_restore_active from public.maintenance_issues where id='${issueId}'`))[0].space_block_restore_active).toBe(false);
    await resolveAssignedIssue(issueId);

    expect((await rows(`select operational_status from public.spaces where id=${q(32)}`))[0].operational_status).toBe('maintenance');
  });

  it('4. active Space restored to active only when critical Maintenance applied the maintenance projection', async () => {
    const issueId = await createCriticalIssue(31);
    expect((await rows(`select space_block_restore_active from public.maintenance_issues where id='${issueId}'`))[0].space_block_restore_active).toBe(true);
    expect((await rows(`select operational_status from public.spaces where id=${q(31)}`))[0].operational_status).toBe('maintenance');

    await resolveAssignedIssue(issueId);

    expect((await rows(`select active from public.space_reservations where maintenance_issue_id='${issueId}'`))[0].active).toBe(false);
    expect((await rows(`select operational_status from public.spaces where id=${q(31)}`))[0].operational_status).toBe('active');
  });

  it('5. standalone housekeeping Task may complete but cannot clean a Booking-governed turnover Space', async () => {
    const bookingId = await createBooking();
    await prepareCheckout(bookingId);
    const standaloneTask = await createHousekeepingTask(31);
    const turnover = await taskFor(bookingId, 'booking_post_checkout');

    await asUser(3);
    await db.exec(`select public.complete_task_with_operations('${standaloneTask}','Standalone work done')`);

    expect((await rows(`select status from public.tasks where id='${standaloneTask}'`))[0].status).toBe('completed');
    expect((await rows(`select housekeeping_status from public.spaces where id=${q(31)}`))[0].housekeeping_status).toBe('dirty');
    expect((await rows(`select status from public.tasks where id='${turnover.id}'`))[0].status).toBe('todo');
  });

  it('6. unrelated standalone housekeeping Task still cleans an ungoverned Space', async () => {
    await asUser(3);
    await db.exec(`select public.set_space_housekeeping_status(${q(33)},'dirty')`);
    await asUser(1);
    const taskId = await createHousekeepingTask(33);

    await asUser(3);
    await db.exec(`select public.complete_task_with_operations('${taskId}','Cleaned')`);

    expect((await rows(`select status from public.tasks where id='${taskId}'`))[0].status).toBe('completed');
    expect((await rows(`select housekeeping_status from public.spaces where id=${q(33)}`))[0].housekeeping_status).toBe('clean');
  });

  it('7. canonical Booking turnover Task still cleans every governed Space', async () => {
    const bookingId = await createBooking([31, 32]);
    await prepareCheckout(bookingId);
    const turnover = await taskFor(bookingId, 'booking_post_checkout');

    await db.exec(`select public.complete_task_with_operations('${turnover.id}','Canonical turnover complete')`);

    expect((await rows(`select count(*)::int n from public.spaces where id in (${q(31)},${q(32)}) and housekeeping_status='clean'`))[0].n).toBe(2);
    expect((await rows(`select status from public.tasks where id='${turnover.id}'`))[0].status).toBe('completed');
  });

  it('8. Maintenance role cannot manufacture Booking occupancy or lifecycle state', async () => {
    const bookingId = await createBooking();
    await setStatus(bookingId, 'confirmed');
    const preparation = await taskFor(bookingId, 'booking_pre_arrival');
    await db.exec(`select public.complete_task_with_operations('${preparation.id}','Prepared')`);
    await setStatus(bookingId, 'checked_in');

    await asUser(4);
    await expectSqlReject(`update public.spaces set occupancy_status='vacant' where id=${q(31)}`, /permission/i);
    await expectSqlReject(`select public.set_booking_status('${bookingId}','checked_out')`, /not authorized/i);
  });

  it('9. standalone manager Space operations remain available without a Maintenance block', async () => {
    await asUser(2);
    await db.exec(`select public.set_space_operational_status(${q(33)},'unavailable')`);
    await db.exec(`select public.set_space_operational_status(${q(33)},'maintenance')`);
    await db.exec(`select public.set_space_operational_status(${q(33)},'active')`);
    expect((await rows(`select operational_status from public.spaces where id=${q(33)}`))[0].operational_status).toBe('active');
  });
});
