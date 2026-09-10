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
const projection = async (fn: string, org = 11) => {
  const value = (await rows(`select public.${fn}(${q(org)}) as data`))[0].data;
  return typeof value === 'string' ? JSON.parse(value) : value;
};

beforeAll(async () => {
  db = new PGlite({ extensions: { btree_gist } });
  await db.exec(`
    create schema extensions;
    create schema auth;
    create role anon;
    create role authenticated;
    create table auth.users(id uuid primary key,email text);
    create function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid
    $$;
    grant usage on schema auth to authenticated,anon;
    create publication supabase_realtime;
  `);

  const dir = resolve('supabase/migrations');
  for (const file of readdirSync(dir).filter((name) => name.endsWith('.sql')).sort()) {
    await db.exec(readFileSync(resolve(dir, file), 'utf8'));
  }

  await db.exec(`
    insert into auth.users(id,email) values
      (${q(1)},'owner@a.test'),(${q(2)},'manager@a.test'),(${q(3)},'reception@a.test'),
      (${q(4)},'housekeeping@a.test'),(${q(5)},'maintenance@a.test'),(${q(6)},'security@a.test'),
      (${q(7)},'accountant@a.test'),(${q(8)},'collaborator@a.test'),(${q(9)},'multi@a.test'),
      (${q(10)},'reception-a2@a.test'),(${q(11)},'owner@b.test'),(${q(12)},'admin@a.test');

    insert into public.organizations(id,name,code) values
      (${q(11)},'Organization A','org-a'),(${q(12)},'Organization B','org-b');

    insert into public.locations(id,organization_id,name,code) values
      (${q(21)},${q(11)},'A1','a1'),(${q(22)},${q(11)},'A2','a2'),(${q(23)},${q(12)},'B1','b1');

    insert into public.people(id,organization_id,name,email,phone,availability_note) values
      (${q(61)},${q(11)},'Owner A','owner@a.test','0900000061','owner-private'),
      (${q(62)},${q(11)},'Manager A1','manager@a.test','0900000062','manager-private'),
      (${q(63)},${q(11)},'Reception A1','reception@a.test','0900000063','reception-private'),
      (${q(64)},${q(11)},'Housekeeping A1','housekeeping@a.test','0900000064','housekeeping-private'),
      (${q(65)},${q(11)},'Maintenance A1','maintenance@a.test','0900000065','maintenance-private'),
      (${q(66)},${q(11)},'Security A1','security@a.test','0900000066','security-private'),
      (${q(67)},${q(11)},'Accountant A1','accountant@a.test','0900000067','accountant-private'),
      (${q(68)},${q(11)},'Collaborator A1','collaborator@a.test','0900000068','collaborator-private'),
      (${q(69)},${q(11)},'Reception Accountant A1','multi@a.test','0900000069','multi-private'),
      (${q(70)},${q(11)},'Reception A2','reception-a2@a.test','0900000070','a2-private'),
      (${q(71)},${q(12)},'Owner B','owner@b.test','0900000071','b-private'),
      (${q(72)},${q(11)},'Admin A','admin@a.test','0900000072','admin-private');

    insert into public.organization_memberships(id,organization_id,user_id,person_id,roles,status) values
      (${q(101)},${q(11)},${q(1)},${q(61)},array['owner'],'active'),
      (${q(102)},${q(11)},${q(2)},${q(62)},array['location_manager'],'active'),
      (${q(103)},${q(11)},${q(3)},${q(63)},array['reception'],'active'),
      (${q(104)},${q(11)},${q(4)},${q(64)},array['housekeeping'],'active'),
      (${q(105)},${q(11)},${q(5)},${q(65)},array['maintenance'],'active'),
      (${q(106)},${q(11)},${q(6)},${q(66)},array['security'],'active'),
      (${q(107)},${q(11)},${q(7)},${q(67)},array['accountant'],'active'),
      (${q(108)},${q(11)},${q(8)},${q(68)},array['collaborator'],'active'),
      (${q(109)},${q(11)},${q(9)},${q(69)},array['reception','accountant'],'active'),
      (${q(110)},${q(11)},${q(10)},${q(70)},array['reception'],'active'),
      (${q(111)},${q(12)},${q(11)},${q(71)},array['owner'],'active'),
      (${q(112)},${q(11)},${q(12)},${q(72)},array['admin'],'active');

    insert into public.membership_locations(membership_id,location_id) values
      (${q(102)},${q(21)}),(${q(103)},${q(21)}),(${q(104)},${q(21)}),(${q(105)},${q(21)}),
      (${q(106)},${q(21)}),(${q(107)},${q(21)}),(${q(108)},${q(21)}),(${q(109)},${q(21)}),
      (${q(110)},${q(22)});

    insert into public.spaces(id,location_id,name,code,type) values
      (${q(31)},${q(21)},'A1 Room','a1-room','bedroom'),
      (${q(32)},${q(22)},'A2 Room','a2-room','bedroom'),
      (${q(33)},${q(23)},'B1 Room','b1-room','bedroom');

    insert into public.bookings(
      id,location_id,customer_name,customer_email,customer_phone,customer_identification,guest_count,
      start_at,end_at,type,source,booking_status,payment_status,base_amount,cleaning_fee,tax_amount,
      discount_amount,total_amount,currency,deposit_amount,notes,special_requests,created_by_person_id
    ) values
      (${q(201)},${q(21)},'Sensitive Guest A1','guest-a1@private.test','0911111111','ID-A1',3,
       '2030-01-01','2030-01-03','overnight','PRIVATE-SOURCE','confirmed','partial',1000,100,50,0,1150,'VND',500,
       'PRIVATE BOOKING NOTE','PRIVATE SPECIAL REQUEST',${q(63)}),
      (${q(202)},${q(22)},'Sensitive Guest A2','guest-a2@private.test','0922222222','ID-A2',2,
       '2030-01-04','2030-01-05','overnight','PRIVATE-SOURCE-A2','confirmed','paid',2000,0,0,0,2000,'VND',2000,
       'PRIVATE A2 NOTE','PRIVATE A2 REQUEST',${q(70)}),
      (${q(203)},${q(23)},'Sensitive Guest B1','guest-b1@private.test','0933333333','ID-B1',1,
       '2030-01-06','2030-01-07','overnight','PRIVATE-SOURCE-B1','confirmed','paid',3000,0,0,0,3000,'VND',3000,
       'PRIVATE B1 NOTE','PRIVATE B1 REQUEST',${q(71)});

    insert into public.space_reservations(id,location_id,space_id,booking_id,reservation_kind,during,active) values
      (${q(211)},${q(21)},${q(31)},${q(201)},'booking',tstzrange('2030-01-01','2030-01-03','[)'),true),
      (${q(212)},${q(22)},${q(32)},${q(202)},'booking',tstzrange('2030-01-04','2030-01-05','[)'),true),
      (${q(213)},${q(23)},${q(33)},${q(203)},'booking',tstzrange('2030-01-06','2030-01-07','[)'),true);

    insert into public.assets(id,location_id,code,name,category,description,condition,purchase_price,supplier,notes) values
      (${q(221)},${q(21)},'AS-A1','Aircon A1','equipment','Operational asset','good',999999,'PRIVATE SUPPLIER','PRIVATE ASSET NOTE'),
      (${q(222)},${q(22)},'AS-A2','Aircon A2','equipment','Sibling asset','good',888888,'PRIVATE A2 SUPPLIER','PRIVATE A2 ASSET NOTE');

    insert into public.maintenance_issues(
      id,location_id,asset_id,reported_by_person_id,assigned_to_person_id,severity,description,status,cost
    ) values
      (${q(231)},${q(21)},${q(221)},${q(63)},${q(65)},'normal','Repair A1','reported',777777),
      (${q(232)},${q(22)},${q(222)},${q(70)},null,'normal','Repair A2','reported',666666);

    insert into public.inventory_categories(id,organization_id,name) values(${q(241)},${q(11)},'Consumables');
    insert into public.inventory_items(id,organization_id,category_id,name,code,base_unit) values
      (${q(242)},${q(11)},${q(241)},'Water','water','bottle');
    insert into public.stock_locations(id,location_id,name,code) values
      (${q(243)},${q(21)},'A1 Store','a1-store'),(${q(244)},${q(22)},'A2 Store','a2-store');
    insert into public.stock_movements(
      id,location_id,inventory_item_id,type,to_stock_location_id,quantity,unit,reason,note,booking_id,performed_by_person_id
    ) values
      (${q(245)},${q(21)},${q(242)},'stock_in',${q(243)},10,'bottle','Restock','PRIVATE STOCK NOTE',${q(201)},${q(63)}),
      (${q(246)},${q(22)},${q(242)},'stock_in',${q(244)},20,'bottle','Restock A2','PRIVATE A2 STOCK NOTE',${q(202)},${q(70)});

    insert into public.activity_logs(
      id,organization_id,location_id,actor_user_id,actor_person_id,actor_name,entity_type,entity_id,action,description,previous_data,new_data
    ) values
      (${q(251)},${q(11)},${q(21)},${q(3)},${q(63)},'Reception A1','booking',${q(201)},'UPDATED','Sensitive audit',
       '{"customer_email":"guest-a1@private.test","total_amount":1150}',
       '{"customer_phone":"0911111111","notes":"PRIVATE BOOKING NOTE"}'),
      (${q(252)},${q(11)},null,${q(1)},${q(61)},'Owner A','person',${q(61)},'ADMIN','Organization admin event',
       '{"roles":["owner"]}','{"roles":["owner"]}');
  `);
}, 30000);

afterAll(async () => { await db?.close(); });
beforeEach(async () => { await db.exec('begin'); });
afterEach(async () => { await db.exec('reset role; rollback'); });

describe('Authorization Phase 1 read visibility', () => {
  it('limits low-privilege People/access reads while preserving own hydration and local directory needs', async () => {
    await asUser(4);
    const directPeople = await rows(`select id,email,phone from public.people order by id`);
    expect(directPeople.map((row) => row.id)).toEqual([id(64)]);
    expect(directPeople[0].email).toBe('housekeeping@a.test');

    const memberships = await rows(`select id,user_id,roles from public.organization_memberships order by id`);
    expect(memberships).toHaveLength(1);
    expect(memberships[0].id).toBe(id(104));
    const assignments = await rows(`select membership_id,location_id from public.membership_locations`);
    expect(assignments).toEqual([{ membership_id: id(104), location_id: id(21) }]);

    const people = await projection('read_people_for_app');
    expect(people.some((person: any) => person.id === id(70))).toBe(false);
    const self = people.find((person: any) => person.id === id(64));
    expect(self.email).toBe('housekeeping@a.test');
    expect(self.roles).toEqual(['housekeeping']);
    expect(self.assigned_location_ids).toEqual([id(21)]);

    const reception = people.find((person: any) => person.id === id(63));
    expect(reception.email).toBeNull();
    expect(reception.phone).toBeNull();
    expect(reception.availability_note).toBeNull();
    expect(reception.roles).toEqual([]);
    expect(reception).not.toHaveProperty('user_id');
    expect(reception).not.toHaveProperty('membership_id');

    const manager = people.find((person: any) => person.id === id(62));
    expect(manager.name).toBe('Manager A1');
    expect(manager.roles).toEqual(['location_manager']);
    expect(manager.assigned_location_ids).toEqual([id(21)]);
  });

  it('keeps owner/admin Organization-wide administration reads and gives Location Manager local operational People only', async () => {
    await asUser(1);
    expect((await rows(`select id from public.organization_memberships where organization_id=${q(11)}`))).toHaveLength(11);
    expect((await projection('read_people_for_app')).some((person: any) => person.id === id(70))).toBe(true);

    await asUser(12);
    expect((await rows(`select id from public.organization_memberships where organization_id=${q(11)}`))).toHaveLength(11);

    await asUser(2);
    const people = await projection('read_people_for_app');
    expect(people.some((person: any) => person.id === id(70))).toBe(false);
    const reception = people.find((person: any) => person.id === id(63));
    expect(reception.email).toBe('reception@a.test');
    expect(reception.roles).toEqual(['reception']);
  });

  it('redacts Booking PII/private/financial fields for housekeeping and denies raw recovery', async () => {
    await asUser(4);
    expect(await rows('select * from public.bookings')).toEqual([]);
    const bookings = await projection('read_bookings_for_app');
    expect(bookings).toHaveLength(1);
    const booking = bookings[0];
    expect(booking.id).toBe(id(201));
    expect(booking.customer_name).toBeNull();
    expect(booking.customer_email).toBeNull();
    expect(booking.customer_phone).toBeNull();
    expect(booking.customer_identification).toBeNull();
    expect(booking.source).toBeNull();
    expect(booking.payment_status).toBeNull();
    expect(booking.total_amount).toBeNull();
    expect(booking.deposit_amount).toBeNull();
    expect(booking.notes).toBeNull();
    expect(booking.special_requests).toBeNull();
    expect(booking.guest_count).toBe(3);
    expect(booking.space_reservations[0].space_id).toBe(id(31));
  });

  it('keeps Reception/Location Manager full Booking needs but enforces sibling/cross-Organization Location scope', async () => {
    await asUser(3);
    const direct = await rows('select id,customer_email,total_amount from public.bookings order by id');
    expect(direct).toEqual([{ id: id(201), customer_email: 'guest-a1@private.test', total_amount: '1150' }]);
    const receptionProjection = await projection('read_bookings_for_app');
    expect(receptionProjection).toHaveLength(1);
    expect(receptionProjection[0].customer_identification).toBe('ID-A1');

    await asUser(2);
    expect((await projection('read_bookings_for_app')).map((row: any) => row.id)).toEqual([id(201)]);

    await asUser(10);
    expect((await rows('select id from public.bookings')).map((row) => row.id)).toEqual([id(202)]);

    await asUser(11);
    expect((await rows('select id from public.bookings')).map((row) => row.id)).toEqual([id(203)]);
  });

  it('lets Security identify reservation presence without contact, identity, private notes or finance', async () => {
    await asUser(6);
    expect(await rows('select * from public.bookings')).toEqual([]);
    const bookings = await projection('read_bookings_for_app');
    expect(bookings).toHaveLength(1);
    expect(bookings[0].customer_name).toBe('Sensitive Guest A1');
    expect(bookings[0].customer_email).toBeNull();
    expect(bookings[0].customer_phone).toBeNull();
    expect(bookings[0].customer_identification).toBeNull();
    expect(bookings[0].total_amount).toBeNull();
    expect(bookings[0].notes).toBeNull();
  });

  it('does not grant unsupported Booking reads to Accountant or Collaborator', async () => {
    for (const user of [7, 8]) {
      await asUser(user);
      expect(await rows('select * from public.bookings')).toEqual([]);
      expect(await projection('read_bookings_for_app')).toEqual([]);
    }
  });

  it('preserves additive multi-role semantics without expanding Location scope', async () => {
    await asUser(9);
    const bookings = await projection('read_bookings_for_app');
    expect(bookings).toHaveLength(1);
    expect(bookings[0].id).toBe(id(201));
    expect(bookings[0].customer_email).toBe('guest-a1@private.test');
    expect(bookings[0].total_amount).toBe(1150);
    expect(bookings.some((row: any) => row.id === id(202))).toBe(false);
  });

  it('redacts Asset procurement and Maintenance cost for restricted operational roles', async () => {
    await asUser(4);
    expect(await rows('select * from public.assets')).toEqual([]);
    const assets = await projection('read_assets_for_app');
    expect(assets).toHaveLength(1);
    expect(assets[0].id).toBe(id(221));
    expect(assets[0].purchase_price).toBeNull();
    expect(assets[0].supplier).toBeNull();
    expect(assets[0].notes).toBeNull();

    expect(await rows('select * from public.maintenance_issues')).toEqual([]);
    const issues = await projection('read_maintenance_for_app');
    expect(issues).toHaveLength(1);
    expect(issues[0].description).toBe('Repair A1');
    expect(issues[0].cost).toBeNull();

    await asUser(5);
    expect((await rows('select purchase_price from public.assets')).[0]?.purchase_price).toBe('999999');
    expect((await rows('select cost from public.maintenance_issues')).[0]?.cost).toBe('777777');
  });

  it('keeps stock history useful without internal references, private note or canonical actor Person ID', async () => {
    await asUser(8);
    expect(await rows('select * from public.stock_movements')).toEqual([]);
    const movements = await projection('read_stock_movements_for_app');
    expect(movements).toHaveLength(1);
    expect(movements[0].id).toBe(id(245));
    expect(movements[0].note).toBeNull();
    expect(movements[0].booking_id).toBeNull();
    expect(movements[0].task_id).toBeNull();
    expect(movements[0].performed_by_person_id).toBeNull();
    expect(movements[0].performed_by_label).toBe('Reception A1');
  });

  it('restricts Activity to Owner/Admin and assigned Location Manager', async () => {
    await asUser(4);
    expect(await rows('select * from public.activity_logs')).toEqual([]);

    await asUser(2);
    const managerActivity = await rows('select id,location_id from public.activity_logs order by id');
    expect(managerActivity).toEqual([{ id: id(251), location_id: id(21) }]);

    await asUser(1);
    expect((await rows(`select id from public.activity_logs where organization_id=${q(11)} order by id`)).map((row) => row.id))
      .toEqual([id(251), id(252)]);
  });

  it('removes Location/Booking access immediately on membership revocation while keeping own inactive membership readable', async () => {
    await asUser(3);
    expect((await rows('select id from public.bookings'))).toHaveLength(1);

    await db.exec(`reset role; update public.organization_memberships set status='inactive',updated_at=now() where id=${q(103)}`);
    await asUser(3);
    const ownMembership = await rows(`select id,status from public.organization_memberships where id=${q(103)}`);
    expect(ownMembership).toEqual([{ id: id(103), status: 'inactive' }]);
    expect(await rows('select id from public.locations')).toEqual([]);
    expect(await rows('select id from public.bookings')).toEqual([]);
    expect(await projection('read_bookings_for_app')).toEqual([]);
  });

  it('does not publish unfilterable DELETE/TRUNCATE Realtime payloads', async () => {
    await db.exec('reset role');
    const publication = (await rows("select pubinsert,pubupdate,pubdelete,pubtruncate from pg_catalog.pg_publication where pubname='supabase_realtime'"))[0];
    expect(publication).toEqual({ pubinsert: true, pubupdate: true, pubdelete: false, pubtruncate: false });
  });
});
