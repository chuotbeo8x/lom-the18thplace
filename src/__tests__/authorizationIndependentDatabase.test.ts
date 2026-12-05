import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { PGlite } from '@electric-sql/pglite';
import { btree_gist } from '@electric-sql/pglite/contrib/btree_gist';
import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

let db: PGlite;
const id = (n: number) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`;
const q = (n: number) => `'${id(n)}'`;
const rows = async (sql: string) => (await db.query<any>(sql)).rows;
const asUser = async (n: number) => db.exec(`reset role; set request.jwt.claim.sub=${q(n)}; set role authenticated;`);
const migrationDir = resolve('supabase/migrations');
const fixSql = readFileSync(resolve(migrationDir, '20260912104132_authorization_independent_final_review.sql'), 'utf8');
const guest = 'PRIVATE_GUEST_IDENTITY';
const createBooking = async (location = 21, space = 31) => (await rows(`
  select public.create_booking_with_spaces(${q(location)},array[${q(space)}::uuid],
    '${guest}','2030-01-01','2030-01-02') id
`))[0].id as string;

beforeAll(async () => {
  db = new PGlite({ extensions: { btree_gist } });
  await db.exec(`
    create schema extensions; create schema auth; create role anon; create role authenticated;
    create table auth.users(id uuid primary key,email text);
    create function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid
    $$;
    grant usage on schema auth to authenticated,anon; create publication supabase_realtime;
  `);
  for (const file of readdirSync(migrationDir).filter((name) => name.endsWith('.sql')).sort()) {
    await db.exec(readFileSync(resolve(migrationDir, file), 'utf8'));
  }
  await db.exec(`
    insert into auth.users values (${q(1)},'owner@review.test'),(${q(2)},'worker@review.test');
    insert into public.organizations(id,name,code) values (${q(11)},'Review','review');
    insert into public.locations(id,organization_id,name,code) values
      (${q(21)},${q(11)},'Assigned','assigned'),(${q(22)},${q(11)},'Sibling','sibling');
    insert into public.people(id,organization_id,name,email) values
      (${q(61)},${q(11)},'Owner','owner@review.test'),(${q(62)},${q(11)},'Worker','worker@review.test');
    insert into public.organization_memberships(id,organization_id,user_id,person_id,roles) values
      (${q(71)},${q(11)},${q(1)},${q(61)},array['owner']),
      (${q(72)},${q(11)},${q(2)},${q(62)},array['housekeeping']);
    insert into public.membership_locations(membership_id,location_id) values (${q(72)},${q(21)});
    insert into public.spaces(id,location_id,name,code,type) values
      (${q(31)},${q(21)},'Local room','local','bedroom'),(${q(32)},${q(22)},'Sibling room','sibling','bedroom');
  `);
}, 30000);
afterAll(async () => { await db?.close(); });
beforeEach(async () => { await db.exec('begin'); await asUser(1); });
afterEach(async () => { await db.exec('rollback; reset role'); });

describe('Independent authorization review: Booking identity through generated Tasks', () => {
  it.each([
    { roles: ['housekeeping'] }, { roles: ['maintenance'] }, { roles: ['security'] },
    { roles: ['accountant'] }, { roles: ['collaborator'] }, { roles: ['maintenance', 'accountant'] },
  ])('keeps generated Task payloads free of guest identity for $roles without widening scope', async ({ roles }) => {
    const booking = await createBooking();
    await createBooking(22, 32);
    await db.exec(`reset role; update public.organization_memberships set roles=array[${roles.map((role) => `'${role}'`).join(',')}] where id=${q(72)}`);
    await asUser(2);
    expect(await rows('select id from public.bookings')).toEqual([]);
    const tasks = await rows('select * from public.tasks order by system_key');
    expect(tasks).toHaveLength(2);
    expect(tasks.every((task) => task.location_id === id(21) && task.booking_id === booking)).toBe(true);
    expect(JSON.stringify(tasks)).not.toContain(guest);
    expect(tasks.map((task) => task.title)).toEqual([
      'Post-checkout housekeeping & space reset', 'Pre-arrival inspection & turnover',
    ]);
    expect(tasks.every((task) => task.description.includes('Local room'))).toBe(true);
    if (roles.length === 1 && roles[0] === 'collaborator') {
      expect((await rows(`select public.read_bookings_for_app(${q(11)}) data`))[0].data).toEqual([]);
    }
    if (roles.length === 1 && roles[0] === 'accountant') {
      const data = (await rows(`select public.read_bookings_for_app(${q(11)}) data`))[0].data;
      expect(data.every((row: any) => row.read_scope === 'finance' && row.customer_email === null && row.customer_phone === null && row.customer_identification === null)).toBe(true);
    }
  });

  it('preserves full authorized Booking identity and keeps regenerated Task titles safe after an edit', async () => {
    const booking = await createBooking();
    await db.exec(`select public.update_booking_with_spaces('${booking}',array[${q(31)}::uuid],
      '${guest}_CHANGED','2030-01-01','2030-01-02','overnight',1)`);
    expect((await rows(`select customer_name from public.bookings where id='${booking}'`))[0].customer_name).toBe(`${guest}_CHANGED`);
    expect(JSON.stringify(await rows(`select * from public.tasks where booking_id='${booking}'`))).not.toContain(guest);
  });

  it('scrubs pre-existing open and terminal generated titles without changing lifecycle, checklist or unrelated Tasks', async () => {
    await db.exec('reset role');
    await db.exec(readFileSync(resolve(migrationDir, '20260907105923_fix_booking_task_uuid_aggregation.sql'), 'utf8'));
    await asUser(1);
    const booking = await createBooking();
    const legacy = await rows(`select * from public.tasks where booking_id='${booking}'`);
    expect(legacy).toHaveLength(2);
    expect(legacy.every((task) => task.title.includes(guest))).toBe(true);
    const preparation = legacy.find((task) => task.system_key === 'booking_pre_arrival').id;
    await db.exec(`select public.set_booking_status('${booking}','confirmed');
      select public.complete_task_with_operations('${preparation}','Prepared before migration');
      select public.set_booking_status('${booking}','checked_in');
      select public.set_booking_status('${booking}','checked_out');`);
    const completed = legacy.find((task) => task.system_key === 'booking_post_checkout').id;
    await db.exec(`select public.complete_task_with_operations('${completed}','Completed before migration')`);
    await db.exec(`reset role;
      update public.tasks set assigned_to_person_id=${q(62)} where booking_id='${booking}';
      insert into public.task_checklist_items(task_id,text,completed,sort_order) values ('${completed}','Historical checklist',true,0);
      insert into public.tasks(location_id,title,type,status) values (${q(21)},'Keep manual title','other','todo');`);
    const snapshot = async () => rows(`select to_jsonb(t) - 'title' - 'updated_at' as state from public.tasks t order by id`);
    const before = await snapshot();
    const checklist = await rows('select * from public.task_checklist_items order by id');
    const audit = await rows('select * from public.activity_logs order by id');
    await db.exec(fixSql);
    expect(await snapshot()).toEqual(before);
    expect(await rows('select * from public.task_checklist_items order by id')).toEqual(checklist);
    expect(await rows('select * from public.activity_logs order by id')).toEqual(audit);
    expect(JSON.stringify(await rows('select * from public.tasks'))).not.toContain(guest);
    expect(await rows("select title from public.tasks where system_key is null")).toEqual([{ title: 'Keep manual title' }]);
    await db.exec(fixSql);
    expect(await snapshot()).toEqual(before);
    await asUser(2);
    expect(JSON.stringify(await rows('select * from public.tasks'))).not.toContain(guest);
  });

  it('denies Task reads and completion immediately when the last Location assignment is removed', async () => {
    await createBooking();
    await db.exec(`reset role; update public.tasks set assigned_to_person_id=${q(62)};`);
    await asUser(2);
    const task = (await rows("select id from public.tasks where system_key='booking_pre_arrival'"))[0].id;
    await db.exec(`reset role; delete from public.membership_locations where membership_id=${q(72)}`);
    await asUser(2);
    expect(await rows('select id from public.tasks')).toEqual([]);
    await expect(db.exec(`select public.complete_task_with_operations('${task}')`)).rejects.toThrow(/not authorized/);
  });
});
