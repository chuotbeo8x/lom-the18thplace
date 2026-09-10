import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { PGlite } from '@electric-sql/pglite';
import { btree_gist } from '@electric-sql/pglite/contrib/btree_gist';
import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

let db: PGlite;
let rejectionSavepoint = 0;
const id = (n: number) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`;
const q = (n: number) => `'${id(n)}'`;
const rows = async (sql: string) => (await db.query<any>(sql)).rows;
const asUser = async (n: number) => db.exec(`reset role; set request.jwt.claim.sub=${q(n)}; set role authenticated;`);

async function expectSqlReject(sql: string, matcher?: RegExp) {
  const savepoint = `expected_reject_${++rejectionSavepoint}`;
  await db.exec(`savepoint ${savepoint}`);
  try {
    if (matcher) await expect(db.exec(sql)).rejects.toThrow(matcher);
    else await expect(db.exec(sql)).rejects.toThrow();
  } finally {
    await db.exec(`rollback to savepoint ${savepoint}`);
    await db.exec(`release savepoint ${savepoint}`);
  }
}

async function createTaskFor(person: number, location = 21, type = 'housekeeping', title = 'Assigned task') {
  const result = await rows(`select public.create_task_with_checklist(
    ${q(location)},p_title=>'${title}',p_type=>'${type}',p_assigned_to_person_id=>${q(person)},
    p_status=>'todo',p_checklist=>'[{"text":"Step one","completed":false}]'::jsonb
  ) id`);
  return result[0].id as string;
}

beforeAll(async () => {
  db = new PGlite({ extensions: { btree_gist } });
  await db.exec(`
    create schema extensions; create schema auth; create role anon; create role authenticated;
    create table auth.users(id uuid primary key,email text);
    create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
    grant usage on schema auth to authenticated,anon;
    create publication supabase_realtime;
  `);
  const dir = resolve('supabase/migrations');
  for (const file of readdirSync(dir).filter((file) => file.endsWith('.sql')).sort()) {
    await db.exec(readFileSync(resolve(dir, file), 'utf8'));
  }

  await db.exec(`
    insert into auth.users values
      (${q(1)},'owner-a@example.test'),(${q(2)},'admin-a@example.test'),(${q(3)},'manager-a1@example.test'),
      (${q(4)},'reception-a1@example.test'),(${q(5)},'housekeeping-a1@example.test'),(${q(6)},'maintenance-a1@example.test'),
      (${q(7)},'security-a1@example.test'),(${q(8)},'accountant-a1@example.test'),(${q(9)},'collaborator-a1@example.test'),
      (${q(10)},'multi-a1@example.test'),(${q(11)},'maintenance-a2@example.test'),(${q(12)},'owner-b@example.test');

    insert into public.organizations(id,name,code) values(${q(201)},'Org A','org-a'),(${q(202)},'Org B','org-b');
    insert into public.locations(id,organization_id,name,code) values
      (${q(21)},${q(201)},'A1','a1'),(${q(22)},${q(201)},'A2','a2'),(${q(23)},${q(202)},'B1','b1');

    insert into public.people(id,organization_id,name,email) values
      (${q(61)},${q(201)},'Owner A','owner-a@example.test'),
      (${q(62)},${q(201)},'Admin A','admin-a@example.test'),
      (${q(63)},${q(201)},'Manager A1','manager-a1@example.test'),
      (${q(64)},${q(201)},'Reception A1','reception-a1@example.test'),
      (${q(65)},${q(201)},'Housekeeping A1','housekeeping-a1@example.test'),
      (${q(66)},${q(201)},'Maintenance A1','maintenance-a1@example.test'),
      (${q(67)},${q(201)},'Security A1','security-a1@example.test'),
      (${q(68)},${q(201)},'Accountant A1','accountant-a1@example.test'),
      (${q(69)},${q(201)},'Collaborator A1','collaborator-a1@example.test'),
      (${q(70)},${q(201)},'Multi A1','multi-a1@example.test'),
      (${q(71)},${q(201)},'Maintenance A2','maintenance-a2@example.test'),
      (${q(72)},${q(202)},'Owner B','owner-b@example.test');

    insert into public.organization_memberships(id,organization_id,user_id,person_id,roles,status) values
      (${q(101)},${q(201)},${q(1)},${q(61)},array['owner'],'active'),
      (${q(102)},${q(201)},${q(2)},${q(62)},array['admin'],'active'),
      (${q(103)},${q(201)},${q(3)},${q(63)},array['location_manager'],'active'),
      (${q(104)},${q(201)},${q(4)},${q(64)},array['reception'],'active'),
      (${q(105)},${q(201)},${q(5)},${q(65)},array['housekeeping'],'active'),
      (${q(106)},${q(201)},${q(6)},${q(66)},array['maintenance'],'active'),
      (${q(107)},${q(201)},${q(7)},${q(67)},array['security'],'active'),
      (${q(108)},${q(201)},${q(8)},${q(68)},array['accountant'],'active'),
      (${q(109)},${q(201)},${q(9)},${q(69)},array['collaborator'],'active'),
      (${q(110)},${q(201)},${q(10)},${q(70)},array['reception','maintenance'],'active'),
      (${q(111)},${q(201)},${q(11)},${q(71)},array['maintenance'],'active'),
      (${q(112)},${q(202)},${q(12)},${q(72)},array['owner'],'active');

    insert into public.membership_locations(membership_id,location_id) values
      (${q(103)},${q(21)}),(${q(104)},${q(21)}),(${q(105)},${q(21)}),(${q(106)},${q(21)}),
      (${q(107)},${q(21)}),(${q(108)},${q(21)}),(${q(109)},${q(21)}),(${q(110)},${q(21)}),
      (${q(111)},${q(22)});

    insert into public.spaces(id,location_id,name,code,type) values
      (${q(31)},${q(21)},'A1 Room','a1-room','bedroom'),
      (${q(32)},${q(22)},'A2 Room','a2-room','bedroom'),
      (${q(33)},${q(23)},'B1 Room','b1-room','bedroom');
  `);
}, 30000);

afterAll(async () => db?.close());
beforeEach(async () => { await db.exec('begin'); await asUser(1); });
afterEach(async () => { await db.exec('rollback'); await db.exec('reset role'); });

describe('Authorization Phase 2 — Space authoritative boundary', () => {
  it.each([1, 2, 3])('allows managerial role user %s to create structural Space definitions', async (user) => {
    await asUser(user);
    const created = await rows(`select public.create_space(${q(21)},'New Space ${user}','new-${user}','bedroom') id`);
    expect(created[0].id).toBeTruthy();
  });

  it.each([4, 5, 6, 7, 8, 9])('denies structural Space creation to operational user %s', async (user) => {
    await asUser(user);
    await expectSqlReject(`select public.create_space(${q(21)},'Forbidden ${user}','forbidden-${user}','bedroom')`, /not authorized/);
  });

  it('lets Housekeeping change housekeeping state but not definition or operational state', async () => {
    await asUser(5);
    await db.exec(`select public.set_space_housekeeping_status(${q(31)},'dirty')`);
    await expectSqlReject(`select public.update_space_definition(${q(31)},'Renamed','a1-room','bedroom')`, /not authorized/);
    await expectSqlReject(`select public.set_space_operational_status(${q(31)},'unavailable')`, /not authorized/);
    await expectSqlReject(`update public.spaces set name='Direct bypass' where id=${q(31)}`, /permission/);
  });

  it('keeps maintenance-related Space state server-owned by the Maintenance lifecycle', async () => {
    await asUser(6);
    await expectSqlReject(`select public.set_space_operational_status(${q(31)},'maintenance')`, /not authorized/);
  });

  it('denies a Location Manager structural writes outside the assigned Location', async () => {
    await asUser(3);
    await expectSqlReject(`select public.update_space_definition(${q(32)},'Cross location','a2-room','bedroom')`, /not authorized/);
  });
});

describe('Authorization Phase 2 — Task authoritative boundary', () => {
  it('allows Collaborator checklist work and completion only on its assigned Task', async () => {
    const mine = await createTaskFor(69);
    const other = await createTaskFor(65, 21, 'housekeeping', 'Other worker task');
    const item = (await rows(`select id from public.task_checklist_items where task_id='${mine}'`))[0].id;

    await asUser(9);
    await db.exec(`select public.set_task_checklist_item_completed('${item}',true)`);
    await db.exec(`select public.complete_task_with_operations('${mine}','done')`);
    await expectSqlReject(`select public.complete_task_with_operations('${other}')`, /not authorized/);
  });

  it('denies Collaborator arbitrary create, reassignment and definition changes', async () => {
    const mine = await createTaskFor(69);
    await asUser(9);
    await expectSqlReject(`select public.create_task_with_checklist(${q(21)},p_title=>'Arbitrary',p_type=>'other',p_assigned_to_person_id=>${q(69)})`, /not authorized/);
    await expectSqlReject(`select public.update_task_core('${mine}',p_title=>'Changed',p_type=>'housekeeping',p_priority=>'normal',p_assigned_to_person_id=>${q(69)},p_status=>'todo')`, /work state only/);
    await expectSqlReject(`select public.update_task_core('${mine}',p_title=>'Assigned task',p_type=>'housekeeping',p_priority=>'normal',p_assigned_to_person_id=>${q(65)},p_status=>'todo')`, /work state only/);
  });

  it('allows Reception to create only a self-assigned guest-service Task', async () => {
    await asUser(4);
    const created = await rows(`select public.create_task_with_checklist(${q(21)},p_title=>'Guest request',p_type=>'guest_service',p_assigned_to_person_id=>${q(64)},p_status=>'todo') id`);
    expect(created[0].id).toBeTruthy();
    await expectSqlReject(`select public.create_task_with_checklist(${q(21)},p_title=>'Housekeeping admin',p_type=>'housekeeping',p_assigned_to_person_id=>${q(64)},p_status=>'todo')`, /guest-service/);
    await expectSqlReject(`select public.create_task_with_checklist(${q(21)},p_title=>'Assign someone',p_type=>'guest_service',p_assigned_to_person_id=>${q(65)},p_status=>'todo')`, /assigned to caller/);
  });

  it.each([5, 6, 7, 9])('denies arbitrary Task creation to worker user %s', async (user) => {
    await asUser(user);
    await expectSqlReject(`select public.create_task_with_checklist(${q(21)},p_title=>'Forbidden',p_type=>'other')`, /not authorized/);
  });

  it('lets Location Manager administer the Location Task board and validates assignee Location', async () => {
    await asUser(3);
    const task = (await rows(`select public.create_task_with_checklist(${q(21)},p_title=>'Managed',p_type=>'other',p_assigned_to_person_id=>${q(65)}) id`))[0].id;
    await db.exec(`select public.update_task_core('${task}',p_title=>'Managed updated',p_type=>'other',p_priority=>'high',p_assigned_to_person_id=>${q(66)},p_status=>'in_progress')`);
    await expectSqlReject(`select public.update_task_core('${task}',p_title=>'Cross assignee',p_type=>'other',p_priority=>'high',p_assigned_to_person_id=>${q(71)},p_status=>'in_progress')`, /assignee is not active/);
  });

  it('denies cross-Location Task mutation even when the role can work Tasks elsewhere', async () => {
    await asUser(1);
    const otherLocationTask = await createTaskFor(71, 22, 'maintenance', 'A2 task');
    await asUser(6);
    await expectSqlReject(`select public.complete_task_with_operations('${otherLocationTask}')`, /not authorized/);
  });
});

describe('Authorization Phase 2 — Maintenance authoritative boundary', () => {
  it.each([4, 5, 7])('lets report-only user %s report but denies resolve/close', async (user) => {
    await asUser(user);
    const issueId = (await rows(`select public.create_maintenance_issue(${q(21)},${q(31)},null,'Reporter',null,'normal','Reported issue') id`))[0].id;
    await expectSqlReject(`select public.set_maintenance_issue_status('${issueId}','resolved','not allowed')`, /not authorized|transition/);
    await expectSqlReject(`select public.set_maintenance_issue_status('${issueId}','closed')`, /not authorized|transition/);
  });

  it('lets an assigned Maintenance technician start and resolve, but not close', async () => {
    await asUser(6);
    const issueId = (await rows(`select public.create_maintenance_issue(${q(21)},${q(31)},null,'Tech',${q(66)},'normal','Self assigned issue') id`))[0].id;
    await db.exec(`select public.set_maintenance_issue_status('${issueId}','in_progress')`);
    await db.exec(`select public.set_maintenance_issue_status('${issueId}','resolved','Fixed')`);
    await expectSqlReject(`select public.set_maintenance_issue_status('${issueId}','closed')`, /transition/);
  });

  it('lets managers triage, assign a local technician, run lifecycle and close', async () => {
    const issueId = (await rows(`select public.create_maintenance_issue(${q(21)},${q(31)},null,'Manager',null,'normal','Lifecycle issue') id`))[0].id;
    await db.exec(`select public.set_maintenance_issue_status('${issueId}','triaged')`);
    await db.exec(`select public.assign_maintenance_issue('${issueId}',${q(66)})`);
    await db.exec(`select public.set_maintenance_issue_status('${issueId}','in_progress')`);
    await db.exec(`select public.set_maintenance_issue_status('${issueId}','resolved','Fixed')`);
    await db.exec(`select public.set_maintenance_issue_status('${issueId}','closed')`);
    expect((await rows(`select status from public.maintenance_issues where id='${issueId}'`))[0].status).toBe('closed');
  });

  it('denies report-only assignment and cross-Location technician assignment', async () => {
    await asUser(4);
    await expectSqlReject(`select public.create_maintenance_issue(${q(21)},null,null,'Reception',${q(66)},'normal','Assign bypass')`, /may not assign/);
    await asUser(1);
    const issueId = (await rows(`select public.create_maintenance_issue(${q(21)},null,null,'Owner',null,'normal','Assign check') id`))[0].id;
    await expectSqlReject(`select public.assign_maintenance_issue('${issueId}',${q(71)})`, /not active at location/);
  });

  it('denies cross-Location transitions', async () => {
    await asUser(1);
    const issueId = (await rows(`select public.create_maintenance_issue(${q(22)},${q(32)},null,'Owner',${q(71)},'normal','A2 issue') id`))[0].id;
    await asUser(6);
    await expectSqlReject(`select public.set_maintenance_issue_status('${issueId}','in_progress')`, /transition/);
  });

  it('preserves critical Space blocking until technician resolution', async () => {
    await asUser(6);
    const issueId = (await rows(`select public.create_maintenance_issue(${q(21)},${q(31)},null,'Tech',${q(66)},'critical','Critical issue') id`))[0].id;
    await asUser(1);
    await expectSqlReject(`select public.create_booking_with_spaces(${q(21)},array[${q(31)}::uuid],'Guest','2035-01-01','2035-01-02')`);
    await asUser(6);
    await db.exec(`select public.set_maintenance_issue_status('${issueId}','in_progress')`);
    await db.exec(`select public.set_maintenance_issue_status('${issueId}','resolved','Safe again')`);
    await asUser(1);
    const booking = await rows(`select public.create_booking_with_spaces(${q(21)},array[${q(31)}::uuid],'Guest','2035-01-01','2035-01-02') id`);
    expect(booking[0].id).toBeTruthy();
  });

  it('keeps direct Maintenance table mutation closed', async () => {
    const issueId = (await rows(`select public.create_maintenance_issue(${q(21)},null,null,'Owner',null,'normal','Direct DML check') id`))[0].id;
    await expectSqlReject(`update public.maintenance_issues set status='closed' where id='${issueId}'`, /permission/);
  });
});

describe('Authorization Phase 2 — additive multi-role and Phase 1 preservation', () => {
  it('unions Reception + Maintenance actions without escaping assignment or Location scope', async () => {
    await asUser(10);
    const task = (await rows(`select public.create_task_with_checklist(${q(21)},p_title=>'Guest task',p_type=>'guest_service',p_assigned_to_person_id=>${q(70)},p_status=>'todo') id`))[0].id;
    await db.exec(`select public.complete_task_with_operations('${task}')`);
    const issueId = (await rows(`select public.create_maintenance_issue(${q(21)},null,null,'Multi',${q(70)},'normal','Repair') id`))[0].id;
    await db.exec(`select public.set_maintenance_issue_status('${issueId}','in_progress')`);
    await expectSqlReject(`select public.create_space(${q(21)},'Nope','nope','bedroom')`, /not authorized/);
    await expectSqlReject(`select public.create_task_with_checklist(${q(22)},p_title=>'Escape',p_type=>'guest_service',p_assigned_to_person_id=>${q(70)},p_status=>'todo')`, /not authorized/);
  });

  it('does not reopen Phase 1 Maintenance reads for report-only roles', async () => {
    await asUser(4);
    await rows(`select public.create_maintenance_issue(${q(21)},null,null,'Reception',null,'normal','Hidden after report') id`);
    expect(await rows(`select id from public.maintenance_issues where location_id=${q(21)}`)).toHaveLength(0);
  });
});