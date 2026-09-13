import { beforeAll, afterAll, beforeEach, afterEach, describe, it, expect } from 'vitest';
import { PGlite } from '@electric-sql/pglite';
import { btree_gist } from '@electric-sql/pglite/contrib/btree_gist';
import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

// Real PostgreSQL (WASM), isolated from the live project. Supabase platform scaffolding
// only: auth.uid/users, API roles and publication. The legacy hosted RLS helper
// is supplied only when reproducing the pre-fix history.
let db: PGlite;
const id = (n: number) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`;
const q = (n: number) => `'${id(n)}'`;
const rows = async (sql: string) => (await db.query<any>(sql)).rows;
const asUser = async (n: number) => db.exec(`reset role; set request.jwt.claim.sub=${q(n)}; set role authenticated;`);
const booking = async (space = 31, start = '2030-01-01', end = '2030-01-02') =>
  (await rows(`select public.create_booking_with_spaces(${q(21)},array[${q(space)}::uuid],'Guest','${start}','${end}') as id`))[0].id;
const status = (b: string, s: string) => db.exec(`select public.set_booking_status('${b}','${s}')`);
const prepareCheckIn = async (b: string) => {
  await status(b, 'confirmed');
  const task = (await rows(`select id from public.tasks where booking_id='${b}' and system_key='booking_pre_arrival'`))[0].id;
  await db.exec(`select public.complete_task_with_operations('${task}')`);
};
const issue = async () => (await rows(`select public.create_maintenance_issue(${q(21)},${q(31)},null,'Reporter',null,'critical','Broken',array[]::text[]) as id`))[0].id;
const resolveIssue = async (issueId: string) => {
  await db.exec(`select public.set_maintenance_issue_status('${issueId}','triaged')`);
  await db.exec(`select public.assign_maintenance_issue('${issueId}',${q(63)})`);
  await db.exec(`select public.set_maintenance_issue_status('${issueId}','in_progress')`);
  await db.exec(`select public.set_maintenance_issue_status('${issueId}','resolved')`);
};
const move = (type: string, from: number | null, to: number | null, qty = 5) =>
  db.exec(`select public.record_stock_movement(${q(21)},${q(51)},'${type}',${qty},'unit',${from ? q(from) : 'null'},${to ? q(to) : 'null'})`);

beforeAll(async () => {
  db = new PGlite({ extensions: { btree_gist } });
  await db.exec(`create schema extensions; create schema auth; create role anon; create role authenticated;
    create table auth.users(id uuid primary key,email text);
    create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
    grant usage on schema auth to authenticated,anon; create publication supabase_realtime;
`);
  if (process.env.LOM_AUDIT_BASELINE) await db.exec('create function public.rls_auto_enable() returns event_trigger language plpgsql as $$begin end$$');
  const dir = resolve('supabase/migrations');
  for (const file of readdirSync(dir).filter(f => f.endsWith('.sql')).sort()) {
    if (process.env.LOM_AUDIT_BASELINE && file > '20260907182637_zz') continue;
    await db.exec(readFileSync(resolve(dir, file), 'utf8'));
  }
  await db.exec(`insert into auth.users values(${q(1)},'owner@example.test'),(${q(2)},'staff@example.test'),(${q(3)},'outsider@example.test'),(${q(5)},'maintenance@example.test');
    insert into public.organizations(id,name,code) values(${q(11)},'A','a'),(${q(12)},'B','b');
    insert into public.people(id,organization_id,name,email) values(${q(61)},${q(11)},'Owner','owner@example.test'),(${q(62)},${q(12)},'Other','other@example.test'),(${q(63)},${q(11)},'Maintenance','maintenance@example.test');
    insert into public.organization_memberships(id,organization_id,user_id,person_id,roles) values(${q(71)},${q(11)},${q(1)},${q(61)},array['owner']),(${q(72)},${q(11)},${q(2)},null,array['reception']),(${q(73)},${q(11)},${q(5)},${q(63)},array['maintenance']);
    insert into public.locations(id,organization_id,name,code) values(${q(21)},${q(11)},'L1','l1'),(${q(22)},${q(11)},'L2','l2'),(${q(23)},${q(12)},'L3','l3');
    insert into public.membership_locations values(${q(72)},${q(21)},now()),(${q(73)},${q(21)},now());
    insert into public.spaces(id,location_id,name,code,type) values(${q(31)},${q(21)},'S1','s1','bedroom'),(${q(32)},${q(21)},'S2','s2','bedroom'),(${q(33)},${q(22)},'S3','s3','bedroom');
    insert into public.inventory_categories(id,organization_id,name) values(${q(41)},${q(11)},'Category'),(${q(42)},${q(12)},'Other');
    insert into public.inventory_items(id,organization_id,category_id,name,code,base_unit) values(${q(51)},${q(11)},${q(41)},'Item','item','unit');
    insert into public.stock_locations(id,location_id,name,code) values(${q(81)},${q(21)},'From','from'),(${q(82)},${q(21)},'To','to'),(${q(83)},${q(22)},'Other','other');`);
}, 30000);
afterAll(async () => { await db?.close(); });
beforeEach(async () => { await db.exec('begin'); await asUser(1); });
afterEach(async () => { await db.exec('rollback'); });

describe('Post-merge database integrity', () => {
  it('returns a newly inserted location to its authorized owner', async () => {
    const created = await rows(`insert into public.locations(organization_id,name,code) values(${q(11)},'New location','new-location') returning id,organization_id`);
    expect(created).toHaveLength(1);
    expect(created[0].organization_id).toBe(id(11));
  });
  it('does not let staff create locations or read unassigned locations', async () => {
    await asUser(2);
    expect((await rows(`select id from public.locations where id=${q(22)}`))).toHaveLength(0);
    await expect(db.exec(`insert into public.locations(organization_id,name,code) values(${q(11)},'Forbidden','forbidden') returning id`)).rejects.toThrow();
  });
  it('rejects NaN stock quantities without poisoning balances or history', async () => {
    await move('stock_in', null, 81, 10);
    await db.exec('savepoint invalid_quantity');
    await expect(db.exec(`select public.record_stock_movement(${q(21)},${q(51)},'stock_in','NaN'::numeric,'unit',null,${q(81)})`)).rejects.toThrow();
    await db.exec('rollback to invalid_quantity');
    expect(Number((await rows('select quantity from public.stock_balances'))[0].quantity)).toBe(10);
    expect((await rows('select * from public.stock_movements')).length).toBe(1);
  });
  it.each(['base_amount', 'cleaning_fee', 'tax_amount', 'discount_amount', 'total_amount', 'deposit_amount'])('rejects NaN booking %s through the trusted create RPC', async (field) => {
    await db.exec('savepoint invalid_price');
    await expect(db.exec(`select public.create_booking_with_spaces(${q(21)},array[${q(31)}::uuid],'Guest','2030-01-01','2030-01-02',p_${field}=>'NaN'::numeric)`)).rejects.toThrow();
    await db.exec('rollback to invalid_price');
    expect((await rows('select * from public.bookings')).length).toBe(0);
    expect((await rows('select * from public.space_reservations')).length).toBe(0);
  });
  it('rejects NaN minimum stock through authorized catalog CRUD', async () => {
    await expect(db.exec(`update public.inventory_items set minimum_stock='NaN' where id=${q(51)}`)).rejects.toThrow(/inventory_items_finite_minimum/);
  });
  it('rejects NaN location stock thresholds through authorized CRUD', async () => {
    await expect(db.exec(`insert into public.location_inventory_settings(location_id,inventory_item_id,minimum_stock) values(${q(21)},${q(51)},'NaN')`)).rejects.toThrow(/location_inventory_settings_finite_minimum/);
  });
  it('rejects NaN asset value through authorized CRUD', async () => {
    await expect(db.exec(`insert into public.assets(location_id,code,name,category,purchase_price) values(${q(21)},'asset','Asset','Other','NaN')`)).rejects.toThrow(/assets_finite_purchase_price/);
  });
  it('keeps overlap protection on booking updates and rolls back failed replacements', async () => {
    await booking(); const b=await booking(32);
    await db.exec('savepoint conflict');
    await expect(db.exec(`select public.update_booking_with_spaces('${b}',array[${q(31)}::uuid],'Guest','2030-01-01','2030-01-02','overnight',1)`)).rejects.toThrow(/exclusion/);
    await db.exec('rollback to conflict');
    expect((await rows(`select space_id from public.space_reservations where booking_id='${b}'`)).map(r=>r.space_id)).toEqual([id(32)]);
  });
  it('releases no-show reservations and creates booking tasks once', async () => {
    const b=await booking(); await status(b,'confirmed'); await status(b,'confirmed');
    const before=(await rows(`select id from public.tasks where booking_id='${b}' order by id`)).map(r=>r.id);
    await status(b,'no_show'); await booking();
    expect((await rows(`select id from public.tasks where booking_id='${b}' order by id`)).map(r=>r.id)).toEqual(before);
    expect(before.length).toBe(2);
  });
  it('denies direct maintenance and system task mutations', async () => {
    const i=await issue();
    await db.exec('savepoint direct');
    await expect(db.exec(`update public.maintenance_issues set status='resolved' where id='${i}'`)).rejects.toThrow(/permission/);
    await db.exec('rollback to direct');
    await expect(db.exec(`update public.tasks set system_key='booking_post_checkout'`)).rejects.toThrow(/permission/);
  });
  it('bootstraps an empty project atomically', async () => {
    await db.exec('reset role; delete from public.organizations cascade');
    await asUser(3);
    await db.exec("select public.bootstrap_first_organization('First','first','Owner')");
    expect((await rows('select * from public.organizations')).length).toBe(1);
  });
  it('rejects outsider membership insertion', async () => {
    await asUser(3);
    await expect(db.exec(`insert into public.organization_memberships(organization_id,user_id,roles) values(${q(11)},${q(3)},array['owner'])`)).rejects.toThrow();
  });
  it('isolates organizations and assigned locations', async () => {
    await asUser(2);
    expect((await rows('select id from public.locations')).map(r => r.id)).toEqual([id(21)]);
    await expect(db.exec(`insert into public.spaces(location_id,name,code,type) values(${q(22)},'X','x','bedroom')`)).rejects.toThrow();
  });
  it('blocks overlaps', async () => { await booking(); await expect(booking()).rejects.toThrow(/exclusion/); });
  it('allows adjacent reservations and overlapping different spaces', async () => {
    await booking(); await booking(31,'2030-01-02','2030-01-03'); await booking(32);
    expect((await rows('select * from public.bookings')).length).toBe(3);
  });
  it('releases cancelled reservations and prevents direct canonical writes', async () => {
    const b=await booking(); await status(b,'cancelled'); await booking();
    await expect(db.exec(`update public.space_reservations set active=false`)).rejects.toThrow();
  });
  it('keeps checkout idempotent after housekeeping', async () => {
    const b=await booking(); await prepareCheckIn(b); await status(b,'checked_in'); await status(b,'checked_out');
    const t=(await rows(`select id from public.tasks where booking_id='${b}' and system_key='booking_post_checkout'`))[0].id;
    await db.exec(`select public.complete_task_with_operations('${t}')`);
    await status(b,'checked_out');
    expect((await rows(`select housekeeping_status from public.spaces where id=${q(31)}`))[0].housekeeping_status).toBe('clean');
    expect((await rows(`select status from public.tasks where id='${t}'`))[0].status).toBe('completed');
  });
  it('cleans all spaces of a multi-space checkout task', async () => {
    const b=(await rows(`select public.create_booking_with_spaces(${q(21)},array[${q(31)}::uuid,${q(32)}::uuid],'Guest','2030-01-01','2030-01-02') id`))[0].id;
    await prepareCheckIn(b); await status(b,'checked_in'); await status(b,'checked_out');
    const t=(await rows(`select id from public.tasks where booking_id='${b}' and system_key='booking_post_checkout'`))[0].id;
    await db.exec(`select public.complete_task_with_operations('${t}')`);
    expect((await rows(`select count(*)::int n from public.spaces where location_id=${q(21)} and housekeeping_status='dirty'`))[0].n).toBe(0);
  });
  it('does not repeat completed task effects or audit entries', async () => {
    const t=(await rows(`select public.create_task_with_checklist(${q(21)},p_space_id=>${q(31)},p_title=>'Clean',p_type=>'housekeeping') id`))[0].id;
    await db.exec(`select public.complete_task_with_operations('${t}'); select public.set_space_housekeeping_status(${q(31)},'dirty'); select public.complete_task_with_operations('${t}');`);
    expect((await rows(`select housekeeping_status from public.spaces where id=${q(31)}`))[0].housekeeping_status).toBe('dirty');
    expect((await rows(`select count(*)::int n from public.activity_logs where entity_id='${t}' and action='TASK_COMPLETED'`))[0].n).toBe(1);
  });
  it('protects generated task linkage from generic edits', async () => {
    const b=await booking();const t=(await rows(`select id from public.tasks where booking_id='${b}' limit 1`))[0].id;
    await expect(db.exec(`select public.update_task_core('${t}',p_space_id=>${q(32)},p_title=>'Spoof')`)).rejects.toThrow();
  });
  it('blocks bookings during critical maintenance and releases on resolution', async () => {
    const i=await issue(); await db.exec('savepoint overlap');
    await expect(booking()).rejects.toThrow(/exclusion/);await db.exec('rollback to overlap');
    await resolveIssue(i);await booking();
  });
  it('rejects reopening a closed critical issue without its block', async () => {
    const i=await issue(); await resolveIssue(i); await db.exec(`select public.set_maintenance_issue_status('${i}','closed')`);
    await expect(db.exec(`select public.set_maintenance_issue_status('${i}','in_progress')`)).rejects.toThrow();
  });
  it('logs trusted maintenance status changes server-side', async () => {
    const i=await issue();await db.exec(`select public.set_maintenance_issue_status('${i}','triaged')`);
    expect((await rows(`select count(*)::int n from public.activity_logs where entity_id='${i}' and action='ISSUE_STATUS_CHANGED' and actor_user_id=${q(1)}`))[0].n).toBe(1);
  });
  it('rejects cross-organization maintenance assignees', async () => {
    await expect(db.exec(`select public.create_maintenance_issue(${q(21)},null,null,'Name',${q(62)},'normal','Broken')`)).rejects.toThrow();
  });
  it('transfers atomically without negative balances', async () => {
    await move('stock_in',null,81,10);await move('transfer',81,82,4);
    expect((await rows('select quantity from public.stock_balances order by stock_location_id')).map(r=>Number(r.quantity))).toEqual([6,4]);
    await db.exec('savepoint insufficient');await expect(move('stock_out',81,null,7)).rejects.toThrow(/insufficient/);await db.exec('rollback to insufficient');
    expect((await rows('select quantity from public.stock_balances order by stock_location_id')).map(r=>Number(r.quantity))).toEqual([6,4]);
  });
  it('rejects contradictory movement endpoints', async () => {
    await move('stock_in',null,81,10);
    await expect(move('stock_out',81,82)).rejects.toThrow();
  });
  it('rejects cross-location stock endpoints and direct balance updates', async () => {
    await db.exec('savepoint bad');await expect(move('stock_in',null,83)).rejects.toThrow();await db.exec('rollback to bad');
    await expect(db.exec('update public.stock_balances set quantity=100')).rejects.toThrow();
  });
  it('rejects cross-location asset references', async () => {
    await expect(db.exec(`insert into public.assets(location_id,space_id,code,name,category) values(${q(21)},${q(33)},'x','X','X')`)).rejects.toThrow();
  });
  it('rolls back task creation if a checklist item is invalid', async () => {
    await db.exec('savepoint invalid');
    await expect(db.exec(`select public.create_task_with_checklist(${q(21)},p_title=>'X',p_checklist=>'[{"text":"valid"},{"text":""}]')`)).rejects.toThrow();
    await db.exec('rollback to invalid');expect((await rows('select * from public.tasks')).length).toBe(0);
  });
  it('rejects a second bootstrap even when the organization is invisible to the caller', async () => {
    await asUser(3);await expect(db.exec("select public.bootstrap_first_organization('Other','other','User')")).rejects.toThrow(/already completed/);
  });
  it('claims invitations only for the authenticated email, once', async () => {
    const p=(await rows(`select public.save_person_profile(${q(11)},null,'New','outsider@example.test','',null,'active',null,array['reception'],array[${q(21)}::uuid]) id`))[0].id;
    await asUser(2);expect((await rows('select public.claim_membership_invitation() v'))[0].v).toBe(null);
    await asUser(3);expect((await rows('select public.claim_membership_invitation() v'))[0].v.person_id).toBe(p);
    expect((await rows('select public.claim_membership_invitation() v'))[0].v).toBe(null);
    expect((await rows('select id from public.locations')).map(r=>r.id)).toEqual([id(21)]);
  });
  it('rolls back a person profile when access validation fails', async () => {
    await db.exec('savepoint person');await expect(db.exec(`select public.save_person_profile(${q(11)},null,'New','new@example.test','',null,'active',null,array['reception'],array[${q(23)}::uuid])`)).rejects.toThrow(/location/);
    await db.exec('rollback to person');expect((await rows("select id from public.people where email='new@example.test'")).length).toBe(0);
  });
  it('does not let an admin demote an owner via the access RPC', async () => {
    await db.exec(`reset role;update public.organization_memberships set roles=array['admin'] where id=${q(72)}`);await asUser(2);
    await expect(db.exec(`select public.set_person_access(${q(61)},'owner@example.test',array['reception'],array[${q(21)}::uuid])`)).rejects.toThrow(/only owner/);
  });
  it('creates a linked maintenance task atomically', async () => {
    const i=await issue();expect((await rows(`select id from public.tasks where maintenance_issue_id='${i}'`)).length).toBe(1);
  });
  it('does not permit generic edits to completed tasks', async () => {
    const t=(await rows(`select public.create_task_with_checklist(${q(21)},p_title=>'Task') id`))[0].id;
    await db.exec(`select public.complete_task_with_operations('${t}')`);
    await expect(db.exec(`select public.update_task_core('${t}',p_title=>'Reopened')`)).rejects.toThrow(/terminal/);
  });
  it('enforces check-in readiness in the database', async () => {
    const b=await booking();await prepareCheckIn(b);await db.exec(`select public.set_space_operational_status(${q(31)},'unavailable')`);
    await expect(status(b,'checked_in')).rejects.toThrow(/not operationally active/);
  });
  it('prevents space reassignment after check-in', async () => {
    const b=await booking();await prepareCheckIn(b);await status(b,'checked_in');
    await expect(db.exec(`select public.update_booking_with_spaces('${b}',array[${q(32)}::uuid],'Guest','2030-01-01','2030-01-02','overnight',1,p_booking_status=>'checked_in')`)).rejects.toThrow(/reassign/);
  });
  it('rejects pre-checkout housekeeping completion', async () => {
    const b=await booking();const t=(await rows(`select id from public.tasks where booking_id='${b}' and system_key='booking_post_checkout'`))[0].id;
    await expect(db.exec(`select public.complete_task_with_operations('${t}')`)).rejects.toThrow(/checked out/);
  });
  it('restricts adjustments to inventory managers', async () => {
    await asUser(2);await expect(move('adjustment_in',null,81)).rejects.toThrow(/adjust/);
  });
  it('rejects cross-organization inventory category and setting references', async () => {
    await db.exec('savepoint category');await expect(db.exec(`update public.inventory_items set category_id=${q(42)} where id=${q(51)}`)).rejects.toThrow(/category/);await db.exec('rollback to category');
    await db.exec(`reset role;insert into public.inventory_items(id,organization_id,category_id,name,code,base_unit) values(${q(52)},${q(12)},${q(42)},'Other','other','unit')`);await asUser(1);
    await expect(db.exec(`insert into public.location_inventory_settings(location_id,inventory_item_id) values(${q(21)},${q(52)})`)).rejects.toThrow(/organization/);
  });
  it('preserves entered guest identification on create', async () => {
    const b=(await rows(`select public.create_booking_with_spaces(${q(21)},array[${q(31)}::uuid],'Guest','2030-01-01','2030-01-02',p_customer_identification=>'TEST-ID') id`))[0].id;
    expect((await rows(`select customer_identification from public.bookings where id='${b}'`))[0].customer_identification).toBe('TEST-ID');
  });
  it('does not move a stock location underneath its canonical balances', async () => {
    await move('stock_in',null,81);
    await expect(db.exec(`update public.stock_locations set location_id=${q(22)} where id=${q(81)}`)).rejects.toThrow(/scope/);
  });
  it('derives activity actor identity from the authenticated membership', async () => {
    await db.exec(`select public.log_activity(${q(11)},${q(21)},'location',${q(21)},'TEST','test')`);
    const log=(await rows("select actor_user_id,actor_person_id,actor_name from public.activity_logs where action='TEST'"))[0];
    expect(log).toEqual({actor_user_id:id(1),actor_person_id:id(61),actor_name:'Owner'});
  });
  it('revocation removes RLS-visible data and capability overrides cannot restore access', async () => {
    await db.exec(`reset role;update public.organization_memberships set status='inactive',capability_overrides=array['manageBookings'] where id=${q(72)}`);await asUser(2);
    expect((await rows('select id from public.locations')).length).toBe(0);
    await expect(booking()).rejects.toThrow(/authorized/);
  });
  it('rejects anonymous reads and canonical mutations', async () => {
    await db.exec("reset role;set role anon;savepoint anonymous");
    await expect(db.exec('select * from public.bookings')).rejects.toThrow(/permission/);await db.exec('rollback to anonymous');
    await expect(db.exec(`select public.complete_task_with_operations(${q(99)})`)).rejects.toThrow(/permission/);
  });
  it('locks checklist edits against terminal task completion', async () => {
    const t=(await rows(`select public.create_task_with_checklist(${q(21)},p_title=>'Checklist',p_checklist=>'[{"text":"Check"}]') id`))[0].id;
    const item=(await rows(`select id from public.task_checklist_items where task_id='${t}'`))[0].id;
    await db.exec(`select public.set_task_checklist_item_completed('${item}',true);select public.complete_task_with_operations('${t}')`);
    await expect(db.exec(`select public.set_task_checklist_item_completed('${item}',false)`)).rejects.toThrow(/terminal/);
  });
});

const staffProfile = async () => (await rows(`select public.save_person_profile(${q(11)},null,'New staff','new@example.test',null,null,'active',null,'{}','{}') id`))[0].id;
const prepareStaff = (p:string|null,roles="array['security']",locations=`array[${q(21)}::uuid]`,reset=false,email='new@example.test') => rows(`select private.prepare_staff_account(${q(11)},${p?`'${p}'`:'null'},'${email}',${roles},${locations},${reset}) v`);
const finishStaff = (p:string|null) => rows(`select private.finish_staff_account(${q(11)},${p?`'${p}'`:'null'},${q(4)},'new@example.test',array['security'],array[${q(21)}::uuid],'{"name":"New staff"}') id`);
describe('staff provisioning database authorization and exact relationships',()=>{
  it('creates one new profile and membership with exact roles and location; staff RLS is scoped',async()=>{
    await db.exec('reset role'); await prepareStaff(null);
    await db.exec(`insert into auth.users values(${q(4)},'new@example.test')`); // Auth boundary simulated, not an Auth login test.
    const p=(await finishStaff(null))[0].id;
    const m=(await rows(`select * from public.organization_memberships where user_id=${q(4)}`))[0];
    expect(m.person_id).toBe(p);expect(m.roles).toEqual(['security']);expect(m.status).toBe('active');
    expect((await rows(`select location_id from public.membership_locations where membership_id='${m.id}'`)).map(r=>r.location_id)).toEqual([id(21)]);
    await asUser(4);expect((await rows('select id from public.locations')).map(r=>r.id)).toEqual([id(21)]);
    expect((await rows(`select id from public.spaces where location_id=${q(22)}`))).toHaveLength(0);
  });
  it('links the exact existing Person without duplicating it and revokes its pending invitation',async()=>{
    const p=await staffProfile();await db.exec(`select public.set_person_access('${p}','new@example.test',array['security'],array[${q(21)}::uuid])`);
    await db.exec('reset role');await prepareStaff(p);await db.exec(`insert into auth.users values(${q(4)},'new@example.test')`);
    expect((await finishStaff(p))[0].id).toBe(p);
    expect((await rows("select * from public.people where email='new@example.test'"))).toHaveLength(1);
    expect((await rows(`select status from public.membership_invitations where person_id='${p}'`))[0].status).toBe('revoked');
    await asUser(4);expect((await rows('select public.claim_membership_invitation() v'))[0].v).toBe(null);
  });
  it('rejects authenticated access to the private privileged entrypoints even for Owner',async()=>{
    await expect(prepareStaff(null)).rejects.toThrow(/permission denied/);
  });
  it('rechecks database actor privilege even through the server connection',async()=>{
    await asUser(2);await db.exec('reset role');await expect(prepareStaff(null)).rejects.toThrow('staff_not_authorized');
  });
  it('Admin cannot grant Owner/Admin',async()=>{
    await db.exec(`reset role;update public.organization_memberships set roles=array['admin'] where id=${q(72)}`);await asUser(2);await db.exec('reset role');
    await expect(prepareStaff(null,"array['admin']")).rejects.toThrow('staff_owner_required');
  });
  it('rejects cross-organization locations',async()=>{
    await db.exec('reset role');await expect(prepareStaff(null,"array['security']",`array[${q(23)}::uuid]`)).rejects.toThrow('staff_invalid_locations');
  });
  it('rejects an existing Auth email without taking over that account',async()=>{
    await db.exec(`reset role;insert into auth.users values(${q(4)},'new@example.test')`);
    await expect(prepareStaff(null)).rejects.toThrow('staff_email_exists');
  });
  it('rejects an email belonging to another Person',async()=>{
    await staffProfile();await db.exec('reset role');await expect(prepareStaff(null)).rejects.toThrow('staff_email_other_person');
  });
  it('active membership must use reset; reset preserves exact membership and Person',async()=>{
    const p=await staffProfile();await db.exec(`reset role;insert into auth.users values(${q(4)},'new@example.test')`);await finishStaff(p);
    const before=await rows(`select * from public.organization_memberships where person_id='${p}'`);
    const reset=(await prepareStaff(p,"'{}'","'{}'",true))[0].v;expect(reset.user_id).toBe(id(4));expect(reset.person_id).toBe(p);
    expect(await rows(`select * from public.organization_memberships where person_id='${p}'`)).toEqual(before);
    await expect(prepareStaff(p)).rejects.toThrow('staff_already_active');
  });
  it('reactivates an inactive membership without changing its identity',async()=>{
    const p=await staffProfile();await db.exec(`reset role;insert into auth.users values(${q(4)},'new@example.test')`);await finishStaff(p);
    const m=(await rows(`update public.organization_memberships set status='inactive' where person_id='${p}' returning id`))[0].id;
    expect((await prepareStaff(p))[0].v.user_id).toBe(id(4));await finishStaff(p);
    expect((await rows(`select id,status from public.organization_memberships where person_id='${p}'`))).toEqual([{id:m,status:'active'}]);
  });
  it('denies reset of global credentials linked to another organization',async()=>{
    const p=await staffProfile();await db.exec(`reset role;insert into auth.users values(${q(4)},'new@example.test')`);await finishStaff(p);
    await db.exec(`insert into public.organization_memberships(organization_id,user_id,roles) values(${q(12)},${q(4)},array['owner'])`);
    await expect(prepareStaff(p,"'{}'","'{}'",true)).rejects.toThrow('staff_shared_account');
  });
  it('prevents a later invitation from rebinding a provisioned identity',async()=>{
    const p=await staffProfile();await db.exec(`reset role;insert into auth.users values(${q(4)},'new@example.test')`);await finishStaff(p);
    await expect(db.exec(`update public.organization_memberships set person_id=${q(61)} where user_id=${q(4)}`)).rejects.toThrow('staff_email_other_person');
  });
  it('has no application password columns or password arguments in provisioning SQL',async()=>{
    await db.exec('reset role');
    expect(await rows("select column_name from information_schema.columns where table_schema in ('public','private') and column_name ~* 'password|passwd' ")).toHaveLength(0);
    const sql=readFileSync(resolve('supabase/migrations/20260909141924_admin_provision_staff_accounts.sql'),'utf8');
    expect(sql).not.toMatch(/p_password|encrypted_password|crypt\(/i);
  });
});