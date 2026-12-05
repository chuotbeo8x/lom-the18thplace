import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PGlite } from '@electric-sql/pglite';
import { btree_gist } from '@electric-sql/pglite/contrib/btree_gist';
import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

let db: PGlite;
const id = (n: number) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`;
const q = (n: number) => `'${id(n)}'`;
const asUser = async (n: number) => db.exec(`reset role; set request.jwt.claim.sub=${q(n)}; set role authenticated;`);
const json = (value: unknown) => (typeof value === 'string' ? JSON.parse(value) : value) as any[];
const call = async (sql: string) => json((await db.query<any>(`select ${sql} as data`)).rows[0].data);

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
    insert into auth.users(id,email) values (${q(1)},'owner@a.test'),(${q(3)},'reception@a.test');
    insert into public.organizations(id,name,code) values (${q(11)},'Organization A','org-a');
    insert into public.locations(id,organization_id,name,code) values (${q(21)},${q(11)},'A1','a1'),(${q(22)},${q(11)},'A2','a2');
    insert into public.people(id,organization_id,name,email) values
      (${q(61)},${q(11)},'Owner A','owner@a.test'),(${q(63)},${q(11)},'Reception A1','reception@a.test');
    insert into public.organization_memberships(id,organization_id,user_id,person_id,roles,status) values
      (${q(101)},${q(11)},${q(1)},${q(61)},array['owner'],'active'),
      (${q(103)},${q(11)},${q(3)},${q(63)},array['reception'],'active');
    insert into public.membership_locations(membership_id,location_id) values (${q(103)},${q(21)});

    insert into public.bookings(id,location_id,customer_name,start_at,end_at,type,booking_status,notes) values
      (${q(201)},${q(21)},'Old stay',      '2026-01-01','2026-01-03','overnight','checked_out','PRIVATE NOTE'),
      (${q(202)},${q(21)},'Long in-house', '2026-01-10','2026-12-31','overnight','checked_in', 'PRIVATE NOTE'),
      (${q(203)},${q(21)},'In window',     '2026-06-10','2026-06-12','overnight','confirmed',  'PRIVATE NOTE'),
      (${q(204)},${q(21)},'Overlaps start','2026-05-30','2026-06-02','overnight','confirmed',  'PRIVATE NOTE'),
      (${q(205)},${q(21)},'Far future',    '2027-06-01','2027-06-03','overnight','confirmed',  'PRIVATE NOTE'),
      (${q(206)},${q(22)},'Other location','2026-06-10','2026-06-12','overnight','confirmed',  'PRIVATE NOTE'),
      (${q(207)},${q(21)},'Old, open turnover','2026-02-01','2026-02-03','overnight','checked_out','PRIVATE NOTE'),
      (${q(208)},${q(21)},'Old, turnover done','2026-02-05','2026-02-07','overnight','checked_out','PRIVATE NOTE');

    insert into public.tasks(id,location_id,booking_id,title,type,status) values
      (${q(401)},${q(21)},${q(207)},'Turnover still open','housekeeping','todo'),
      (${q(402)},${q(21)},${q(208)},'Turnover completed','housekeeping','completed');

    insert into public.inventory_categories(id,organization_id,name) values(${q(241)},${q(11)},'Consumables');
    insert into public.inventory_items(id,organization_id,category_id,name,code,base_unit) values
      (${q(242)},${q(11)},${q(241)},'Water','water','bottle');
    insert into public.stock_locations(id,location_id,name,code) values (${q(243)},${q(21)},'A1 Store','a1-store');
    insert into public.stock_movements(id,location_id,inventory_item_id,type,to_stock_location_id,quantity,unit,created_at)
      select ('00000000-0000-0000-0000-' || lpad((300 + n)::text, 12, '0'))::uuid, ${q(21)}, ${q(242)}, 'stock_in', ${q(243)},
             n, 'bottle', timestamptz '2026-01-01' + n * interval '1 hour'
      from generate_series(1, 12) as n;
  `);
}, 30000);

afterAll(async () => { await db?.close(); });

const window = (from: string | null, to: string | null) =>
  `public.read_bookings_window_for_app(${q(11)}, ${from ? `'${from}'` : 'null'}, ${to ? `'${to}'` : 'null'})`;

describe('read_bookings_window_for_app', () => {
  it('returns bookings overlapping the window plus every checked-in stay', async () => {
    await asUser(1);
    const names = (await call(window('2026-06-01', '2026-06-30'))).map((b) => b.customer_name).sort();
    expect(names).toEqual(['In window', 'Long in-house', 'Old, open turnover', 'Other location', 'Overlaps start']);
  });

  it('keeps an out-of-window booking while an open task still references it', async () => {
    await asUser(1);
    const names = (await call(window('2026-06-01', '2026-06-30'))).map((b) => b.customer_name);
    expect(names).toContain('Old, open turnover');
    expect(names).not.toContain('Old, turnover done');
  });

  it('is exactly the authorized reader filtered: same rows, same fields, same redaction', async () => {
    for (const user of [1, 3]) {
      await asUser(user);
      const full = await call(`public.read_bookings_for_app(${q(11)})`);
      const windowed = await call(window('2026-06-01', '2026-06-30'));
      const expected = full.filter((b) => ['In window', 'Long in-house', 'Old, open turnover', 'Other location', 'Overlaps start'].includes(b.customer_name));
      expect(windowed).toEqual(expected);
    }
  });

  it('keeps location scoping for restricted staff', async () => {
    await asUser(3);
    const names = (await call(window('2026-06-01', '2026-06-30'))).map((b) => b.customer_name);
    expect(names).not.toContain('Other location');
  });

  it('treats null bounds as open', async () => {
    await asUser(1);
    expect(await call(window(null, null))).toHaveLength(8);
  });

  it('is not callable by anonymous users', async () => {
    await db.exec('reset role; set role anon;');
    await expect(db.query(`select ${window('2026-06-01', '2026-06-30')}`)).rejects.toThrow();
    await db.exec('reset role;');
  });
});

describe('read_stock_movements_recent_for_app', () => {
  it('returns the newest N movements in the authorized reader order', async () => {
    await asUser(1);
    const full = await call(`public.read_stock_movements_for_app(${q(11)})`);
    const recent = await call(`public.read_stock_movements_recent_for_app(${q(11)}, 5)`);
    expect(full).toHaveLength(12);
    expect(recent).toEqual(full.slice(0, 5));
    expect(recent.map((m: any) => Number(m.quantity))).toEqual([12, 11, 10, 9, 8]);
  });

  it('clamps invalid limits instead of failing', async () => {
    await asUser(1);
    expect(await call(`public.read_stock_movements_recent_for_app(${q(11)}, 0)`)).toHaveLength(1);
    expect(await call(`public.read_stock_movements_recent_for_app(${q(11)}, null)`)).toHaveLength(12);
  });
});
