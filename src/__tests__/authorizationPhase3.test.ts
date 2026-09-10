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

function movementSql(
  type: string,
  { location = 21, item = 51, from, to }: { location?: number; item?: number; from?: number; to?: number } = {}
) {
  const fromSql = from ? q(from) : 'null';
  const toSql = to ? q(to) : 'null';
  return `select public.record_stock_movement(
    ${q(location)},${q(item)},'${type}',1,'unit',${fromSql},${toSql},'phase3-test'
  )`;
}

const movementArgs: Record<string, { from?: number; to?: number }> = {
  stock_in: { to: 82 },
  stock_out: { from: 81 },
  transfer: { from: 81, to: 82 },
  consumption: { from: 81 },
  adjustment_in: { to: 82 },
  adjustment_out: { from: 81 },
  damaged: { from: 81 },
  lost: { from: 81 },
};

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
      (${q(10)},'manager-accountant-a1@example.test'),(${q(11)},'reception-accountant-a1@example.test'),
      (${q(12)},'maintenance-accountant-a1@example.test'),(${q(13)},'reception-maintenance-a1@example.test'),
      (${q(14)},'inactive-manager@example.test'),(${q(15)},'unassigned-manager@example.test'),(${q(16)},'owner-b@example.test');

    insert into public.organizations(id,name,code) values
      (${q(201)},'Org A','org-a'),(${q(202)},'Org B','org-b');
    insert into public.locations(id,organization_id,name,code,type) values
      (${q(21)},${q(201)},'A1','a1','Villa / Homestay'),
      (${q(22)},${q(201)},'A2','a2','Villa / Homestay'),
      (${q(23)},${q(202)},'B1','b1','Villa / Homestay');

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
      (${q(70)},${q(201)},'Manager Accountant A1','manager-accountant-a1@example.test'),
      (${q(71)},${q(201)},'Reception Accountant A1','reception-accountant-a1@example.test'),
      (${q(72)},${q(201)},'Maintenance Accountant A1','maintenance-accountant-a1@example.test'),
      (${q(73)},${q(201)},'Reception Maintenance A1','reception-maintenance-a1@example.test'),
      (${q(74)},${q(201)},'Inactive Manager','inactive-manager@example.test'),
      (${q(75)},${q(201)},'Unassigned Manager','unassigned-manager@example.test'),
      (${q(76)},${q(202)},'Owner B','owner-b@example.test');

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
      (${q(110)},${q(201)},${q(10)},${q(70)},array['location_manager','accountant'],'active'),
      (${q(111)},${q(201)},${q(11)},${q(71)},array['reception','accountant'],'active'),
      (${q(112)},${q(201)},${q(12)},${q(72)},array['maintenance','accountant'],'active'),
      (${q(113)},${q(201)},${q(13)},${q(73)},array['reception','maintenance'],'active'),
      (${q(114)},${q(201)},${q(14)},${q(74)},array['location_manager'],'inactive'),
      (${q(115)},${q(201)},${q(15)},${q(75)},array['location_manager'],'active'),
      (${q(116)},${q(202)},${q(16)},${q(76)},array['owner'],'active');

    insert into public.membership_locations(membership_id,location_id) values
      (${q(103)},${q(21)}),(${q(104)},${q(21)}),(${q(105)},${q(21)}),(${q(106)},${q(21)}),
      (${q(107)},${q(21)}),(${q(108)},${q(21)}),(${q(109)},${q(21)}),(${q(110)},${q(21)}),
      (${q(111)},${q(21)}),(${q(112)},${q(21)}),(${q(113)},${q(21)}),(${q(114)},${q(21)});

    insert into public.spaces(id,location_id,name,code,type) values
      (${q(31)},${q(21)},'A1 Room','a1-room','bedroom'),
      (${q(32)},${q(22)},'A2 Room','a2-room','bedroom'),
      (${q(33)},${q(23)},'B1 Room','b1-room','bedroom');

    insert into public.inventory_categories(id,organization_id,name) values
      (${q(41)},${q(201)},'Consumables A'),(${q(42)},${q(202)},'Consumables B');
    insert into public.inventory_items(id,organization_id,category_id,name,code,base_unit) values
      (${q(51)},${q(201)},${q(41)},'Water A','water-a','unit'),
      (${q(52)},${q(202)},${q(42)},'Water B','water-b','unit');
    insert into public.stock_locations(id,location_id,name,code) values
      (${q(81)},${q(21)},'A1 Main','a1-main'),(${q(82)},${q(21)},'A1 Secondary','a1-secondary'),
      (${q(83)},${q(22)},'A2 Main','a2-main'),(${q(84)},${q(23)},'B1 Main','b1-main');
    insert into public.stock_balances(inventory_item_id,stock_location_id,quantity) values
      (${q(51)},${q(81)},100),(${q(51)},${q(82)},20),(${q(51)},${q(83)},30),(${q(52)},${q(84)},50);

    insert into public.bookings(
      id,location_id,customer_name,customer_email,customer_phone,customer_identification,
      guest_count,start_at,end_at,type,booking_status,payment_status,base_amount,total_amount,currency,
      deposit_amount,notes,special_requests
    ) values(
      ${q(91)},${q(21)},'Private Guest','guest@example.test','0900000000','ID-SECRET',1,
      '2026-09-12T07:00:00Z','2026-09-13T05:00:00Z','overnight','pending','partial',1000,1200,'VND',500,
      'private note','private request'
    );
  `);
}, 30000);

afterAll(async () => db?.close());
beforeEach(async () => { await db.exec('begin'); await asUser(1); });
afterEach(async () => { await db.exec('rollback'); await db.exec('reset role'); });

describe('Authorization Phase 3 — Organization inventory catalog', () => {
  it.each([1, 2])('allows Organization admin user %s to create catalog items', async (user) => {
    await asUser(user);
    await db.exec(`insert into public.inventory_items(organization_id,category_id,name,code,base_unit)
      values(${q(201)},${q(41)},'Admin item ${user}','admin-item-${user}','unit')`);
  });

  it('denies Location Manager Organization-wide catalog creation and mutation', async () => {
    await asUser(3);
    await expectSqlReject(`insert into public.inventory_items(organization_id,category_id,name,code,base_unit)
      values(${q(201)},${q(41)},'Manager item','manager-item','unit')`, /row-level security|policy/i);
    const updated = await rows(`update public.inventory_items set name='Manager changed' where id=${q(51)} returning id`);
    expect(updated).toHaveLength(0);
    await expectSqlReject(`insert into public.inventory_categories(organization_id,name) values(${q(201)},'Manager category')`, /row-level security|policy/i);
  });

  it.each([4, 5, 6, 7, 8, 9])('denies operational/non-admin user %s catalog creation', async (user) => {
    await asUser(user);
    await expectSqlReject(`insert into public.inventory_items(organization_id,category_id,name,code,base_unit)
      values(${q(201)},${q(41)},'Forbidden ${user}','forbidden-${user}','unit')`, /row-level security|policy/i);
  });

  it('denies cross-Organization catalog writes even to an Organization admin from another Organization', async () => {
    await asUser(1);
    await expectSqlReject(`insert into public.inventory_items(organization_id,category_id,name,code,base_unit)
      values(${q(202)},${q(42)},'Cross org','cross-org','unit')`, /row-level security|policy/i);
  });
});

describe('Authorization Phase 3 — Location stock structure', () => {
  it('allows Location Manager stock locations and thresholds only in the assigned Location', async () => {
    await asUser(3);
    await db.exec(`insert into public.stock_locations(location_id,name,code) values(${q(21)},'Manager local','manager-local')`);
    await expectSqlReject(`insert into public.stock_locations(location_id,name,code) values(${q(22)},'Manager sibling','manager-sibling')`, /row-level security|policy/i);

    await db.exec(`insert into public.location_inventory_settings(location_id,inventory_item_id,minimum_stock)
      values(${q(21)},${q(51)},5)`);
    await expectSqlReject(`insert into public.location_inventory_settings(location_id,inventory_item_id,minimum_stock)
      values(${q(22)},${q(51)},5)`, /row-level security|policy/i);
  });

  it('denies stock-location administration to non-manager roles', async () => {
    for (const user of [4, 5, 6, 7, 8, 9]) {
      await asUser(user);
      await expectSqlReject(`insert into public.stock_locations(location_id,name,code)
        values(${q(21)},'Forbidden ${user}','forbidden-${user}')`, /row-level security|policy/i);
    }
  });

  it('makes a stock Location parent immutable even for Organization-wide Owner authority', async () => {
    await asUser(1);
    await expectSqlReject(`update public.stock_locations set location_id=${q(22)} where id=${q(81)}`, /cannot be moved/i);
  });

  it('rejects a stock location Space from another Location', async () => {
    await asUser(3);
    await expectSqlReject(`insert into public.stock_locations(location_id,space_id,name,code)
      values(${q(21)},${q(32)},'Wrong space','wrong-space')`, /space reference does not belong/i);
  });
});

describe('Authorization Phase 3 — stock movement authority', () => {
  it.each(Object.entries(movementArgs))('allows Location Manager supported %s inside assigned Location', async (type, args) => {
    await asUser(3);
    await db.exec(movementSql(type, args));
  });

  it.each([4, 5, 6])('allows operational user %s ordinary consumption', async (user) => {
    await asUser(user);
    await db.exec(movementSql('consumption', { from: 81 }));
  });

  it.each([4, 5, 6])('denies privileged stock semantics to operational user %s', async (user) => {
    await asUser(user);
    for (const type of ['stock_in','stock_out','transfer','adjustment_in','adjustment_out','damaged','lost']) {
      await expectSqlReject(movementSql(type, movementArgs[type]), /not authorized/i);
    }
  });

  it.each([7, 8, 9])('denies any stock movement to user %s without stock-write workflow', async (user) => {
    await asUser(user);
    await expectSqlReject(movementSql('consumption', { from: 81 }), /not authorized/i);
  });

  it('validates both transfer endpoints and rejects sibling-Location destination', async () => {
    await asUser(3);
    await expectSqlReject(movementSql('transfer', { from: 81, to: 83 }), /invalid destination stock location/i);
  });

  it('rejects sibling Location and different-Organization stock operations', async () => {
    await asUser(3);
    await expectSqlReject(movementSql('consumption', { location: 22, from: 83 }), /not authorized/i);
    await expectSqlReject(movementSql('consumption', { location: 21, item: 52, from: 81 }), /not available to location organization/i);
    await expectSqlReject(movementSql('consumption', { location: 23, item: 52, from: 84 }), /not authorized/i);
  });

  it('preserves the non-negative balance invariant', async () => {
    await asUser(3);
    await expectSqlReject(`select public.record_stock_movement(${q(21)},${q(51)},'consumption',101,'unit',${q(81)},null)`, /insufficient stock/i);
  });

  it('keeps balances and movement history non-DML for browser-authenticated users', async () => {
    await asUser(1);
    await expectSqlReject(`update public.stock_balances set quantity=999 where inventory_item_id=${q(51)} and stock_location_id=${q(81)}`, /permission/i);
    await expectSqlReject(`insert into public.stock_movements(location_id,inventory_item_id,type,from_stock_location_id,quantity,unit)
      values(${q(21)},${q(51)},'consumption',${q(81)},1,'unit')`, /permission/i);
  });
});

describe('Authorization Phase 3 — Location Manager boundary', () => {
  it('allows assigned Location metadata update only through the trusted RPC', async () => {
    await asUser(3);
    await db.exec(`select public.update_location_operational(
      ${q(21)},'A1 Updated','a1','Villa / Homestay','Managed locally','Local address',null,null,null,
      'Asia/Ho_Chi_Minh','14:00'::time,'12:00'::time,'active'
    )`);
    expect((await rows(`select name from public.locations where id=${q(21)}`))[0].name).toBe('A1 Updated');
    await expectSqlReject(`update public.locations set organization_id=${q(202)} where id=${q(21)}`, /permission/i);
  });

  it('denies sibling Location metadata update and arbitrary Location creation', async () => {
    await asUser(3);
    await expectSqlReject(`select public.update_location_operational(${q(22)},'Sibling','a2','Villa / Homestay')`, /not authorized/i);
    await expectSqlReject(`insert into public.locations(organization_id,name,code,type)
      values(${q(201)},'Manager created','manager-created','Villa / Homestay')`, /row-level security|policy/i);
  });

  it('allows Owner/Admin Location creation while Location deletion remains unavailable to authenticated callers', async () => {
    await asUser(2);
    await db.exec(`insert into public.locations(organization_id,name,code,type)
      values(${q(201)},'Admin created','admin-created','Villa / Homestay')`);
    await asUser(1);
    await expectSqlReject(`delete from public.locations where id=${q(22)}`, /permission/i);
  });

  it('does not let Location Manager mutate Organization settings', async () => {
    await asUser(3);
    const changed = await rows(`update public.organizations set name='Manager changed org' where id=${q(201)} returning id`);
    expect(changed).toHaveLength(0);
  });
});

describe('Authorization Phase 3 — Accountant boundary', () => {
  it('does not expose raw Booking guest identity, private notes or financial fields to Accountant', async () => {
    await asUser(8);
    expect(await rows(`select customer_name,customer_email,notes,total_amount from public.bookings where id=${q(91)}`)).toEqual([]);
    const projected = await rows(`select public.read_bookings_for_app(${q(201)}) payload`);
    expect(projected[0].payload).toEqual([]);
  });

  it('does not grant Accountant Booking lifecycle or operational administration', async () => {
    await asUser(8);
    await expectSqlReject(`select public.set_booking_status(${q(91)},'confirmed')`, /not authorized/i);
    await expectSqlReject(`insert into public.inventory_items(organization_id,category_id,name,code,base_unit)
      values(${q(201)},${q(41)},'Accountant item','accountant-item','unit')`, /row-level security|policy/i);
    await expectSqlReject(movementSql('adjustment_in', { to: 82 }), /not authorized/i);
    await expectSqlReject(`insert into public.locations(organization_id,name,code,type)
      values(${q(201)},'Accountant location','accountant-location','Villa / Homestay')`, /row-level security|policy/i);
    await expectSqlReject(`insert into public.people(organization_id,name) values(${q(201)},'Accountant created person')`, /row-level security|policy/i);
    await expectSqlReject(`select public.create_task_with_checklist(${q(21)},p_title=>'Accountant task',p_type=>'other')`, /not authorized/i);
    await expectSqlReject(`select public.create_maintenance_issue(${q(21)},null,null,'Accountant',null,'normal','Accountant issue')`, /not authorized/i);
  });
});

describe('Authorization Phase 3 — additive multi-role scope', () => {
  it('location_manager + accountant gains manager actions only at assigned Location', async () => {
    await asUser(10);
    await db.exec(movementSql('adjustment_in', { to: 82 }));
    await expectSqlReject(movementSql('adjustment_in', { location: 22, to: 83 }), /not authorized/i);
    await expectSqlReject(`insert into public.inventory_items(organization_id,category_id,name,code,base_unit)
      values(${q(201)},${q(41)},'Multi manager catalog','multi-manager-catalog','unit')`, /row-level security|policy/i);
  });

  it('reception + accountant keeps Reception lifecycle and consumption without privileged stock authority', async () => {
    await asUser(11);
    await db.exec(movementSql('consumption', { from: 81 }));
    await expectSqlReject(movementSql('stock_in', { to: 82 }), /not authorized/i);
    await db.exec(`select public.set_booking_status(${q(91)},'confirmed')`);
  });

  it('maintenance + accountant keeps local consumption but gains no Booking lifecycle authority', async () => {
    await asUser(12);
    await db.exec(movementSql('consumption', { from: 81 }));
    await expectSqlReject(`select public.set_booking_status(${q(91)},'confirmed')`, /not authorized/i);
    await expectSqlReject(movementSql('adjustment_in', { to: 82 }), /not authorized/i);
  });

  it('reception + maintenance unions only legitimate local operations', async () => {
    await asUser(13);
    await db.exec(movementSql('consumption', { from: 81 }));
    await expectSqlReject(movementSql('transfer', { from: 81, to: 82 }), /not authorized/i);
    await expectSqlReject(movementSql('adjustment_out', { from: 81 }), /not authorized/i);
  });
});

describe('Authorization Phase 3 — revocation and stale authorization', () => {
  it('revokes mutation immediately after Location assignment removal', async () => {
    await asUser(3);
    await db.exec(movementSql('consumption', { from: 81 }));
    await db.exec('reset role');
    await db.exec(`delete from public.membership_locations where membership_id=${q(103)} and location_id=${q(21)}`);
    await asUser(3);
    await expectSqlReject(movementSql('consumption', { from: 81 }), /not authorized/i);
  });

  it('revokes mutation immediately after membership deactivation', async () => {
    await db.exec('reset role');
    await db.exec(`update public.organization_memberships set status='inactive' where id=${q(103)}`);
    await asUser(3);
    await expectSqlReject(movementSql('consumption', { from: 81 }), /not authorized/i);
  });

  it('denies inactive and unassigned Location Manager identities', async () => {
    await asUser(14);
    await expectSqlReject(movementSql('consumption', { from: 81 }), /not authorized/i);
    await asUser(15);
    await expectSqlReject(movementSql('consumption', { from: 81 }), /not authorized/i);
  });

  it('revokes manager stock authority immediately after multi-role reduction', async () => {
    await asUser(10);
    await db.exec(movementSql('adjustment_in', { to: 82 }));
    await db.exec('reset role');
    await db.exec(`update public.organization_memberships set roles=array['accountant'] where id=${q(110)}`);
    await asUser(10);
    await expectSqlReject(movementSql('adjustment_in', { to: 82 }), /not authorized/i);
    await expectSqlReject(movementSql('consumption', { from: 81 }), /not authorized/i);
  });
});
