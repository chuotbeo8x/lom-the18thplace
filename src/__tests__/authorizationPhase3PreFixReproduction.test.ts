import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PGlite } from '@electric-sql/pglite';
import { btree_gist } from '@electric-sql/pglite/contrib/btree_gist';
import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

let db: PGlite;
let rejectionSavepoint = 0;
const PHASE3_MIGRATION = '20260911060000_authorization_phase3_inventory_role_boundaries.sql';
const id = (n: number) => `10000000-0000-0000-0000-${String(n).padStart(12, '0')}`;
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
  for (const file of readdirSync(dir).filter((file) => file.endsWith('.sql') && file < PHASE3_MIGRATION).sort()) {
    await db.exec(readFileSync(resolve(dir, file), 'utf8'));
  }

  await db.exec(`
    insert into auth.users values
      (${q(1)},'manager@example.test'),(${q(2)},'reception@example.test');
    insert into public.organizations(id,name,code) values(${q(201)},'Phase 3 Org','phase3-org');
    insert into public.locations(id,organization_id,name,code,type) values
      (${q(21)},${q(201)},'Location A','loc-a','Villa / Homestay'),
      (${q(22)},${q(201)},'Location B','loc-b','Villa / Homestay');
    insert into public.people(id,organization_id,name,email) values
      (${q(61)},${q(201)},'Manager','manager@example.test'),
      (${q(62)},${q(201)},'Reception','reception@example.test');
    insert into public.organization_memberships(id,organization_id,user_id,person_id,roles,status) values
      (${q(101)},${q(201)},${q(1)},${q(61)},array['location_manager'],'active'),
      (${q(102)},${q(201)},${q(2)},${q(62)},array['reception'],'active');
    insert into public.membership_locations(membership_id,location_id) values
      (${q(101)},${q(21)}),(${q(101)},${q(22)}),(${q(102)},${q(21)});
    insert into public.inventory_categories(id,organization_id,name) values(${q(41)},${q(201)},'Consumables');
    insert into public.inventory_items(id,organization_id,category_id,name,code,base_unit) values
      (${q(51)},${q(201)},${q(41)},'Water','water','unit');
    insert into public.stock_locations(id,location_id,name,code) values
      (${q(81)},${q(21)},'A Main','a-main'),(${q(82)},${q(21)},'A Secondary','a-secondary');
    insert into public.stock_balances(inventory_item_id,stock_location_id,quantity) values
      (${q(51)},${q(81)},20),(${q(51)},${q(82)},0);
  `);
}, 30000);

afterAll(async () => db?.close());

describe('Authorization Phase 3 — reproduced pre-fix authority defects', () => {
  it('reproduces only real pre-fix defects and preserves an already-existing invariant', async () => {
    await db.exec('begin');

    // PRE-FIX #1: Location Manager can administer the Organization-level item catalog.
    await asUser(1);
    await db.exec(`insert into public.inventory_items(organization_id,category_id,name,code,base_unit)
      values(${q(201)},${q(41)},'LM catalog escape','lm-catalog-escape','unit')`);
    expect((await rows(`select count(*)::int as count from public.inventory_items where code='lm-catalog-escape'`))[0].count).toBe(1);

    // PRE-FIX #2: the broad stock movement gate admits Reception to privileged stock_in.
    await asUser(2);
    await db.exec(`select public.record_stock_movement(
      ${q(21)},${q(51)},'stock_in',1,'unit',null,${q(82)},'pre-fix reception restock'
    )`);
    expect(Number((await rows(`select quantity from public.stock_balances where inventory_item_id=${q(51)} and stock_location_id=${q(82)}`))[0].quantity)).toBe(1);

    // PRE-FIX #3: broad direct Location UPDATE lets Location Manager rewrite an
    // unrelated audit column even though the product editor only needs operational fields.
    await asUser(1);
    const beforeCreatedAt = (await rows(`select created_at from public.locations where id=${q(21)}`))[0].created_at;
    await db.exec(`update public.locations set created_at='2000-01-01T00:00:00Z' where id=${q(21)}`);
    const afterCreatedAt = (await rows(`select created_at from public.locations where id=${q(21)}`))[0].created_at;
    expect(String(afterCreatedAt)).not.toBe(String(beforeCreatedAt));

    // EXISTING GUARD, NOT A PHASE 3 FIX: canonical integrity already rejects
    // stock-location re-parenting even when the manager is assigned both Locations.
    await expectSqlReject(
      `update public.stock_locations set location_id=${q(22)} where id=${q(81)}`,
      /canonical scope cannot be reassigned/i
    );

    // Apply exactly the Phase 3 migration under the migration owner role.
    await db.exec('reset role');
    await db.exec(readFileSync(resolve('supabase/migrations', PHASE3_MIGRATION), 'utf8'));

    await asUser(1);
    await expectSqlReject(`insert into public.inventory_items(organization_id,category_id,name,code,base_unit)
      values(${q(201)},${q(41)},'Blocked catalog escape','blocked-catalog-escape','unit')`, /row-level security|policy/i);
    const hardenedCreatedAt = (await rows(`select created_at from public.locations where id=${q(21)}`))[0].created_at;
    expect(await rows(`update public.locations set created_at='2001-01-01T00:00:00Z' where id=${q(21)} returning id`)).toHaveLength(0);
    expect(String((await rows(`select created_at from public.locations where id=${q(21)}`))[0].created_at)).toBe(String(hardenedCreatedAt));
    await expectSqlReject(
      `update public.stock_locations set location_id=${q(22)} where id=${q(81)}`,
      /canonical scope cannot be reassigned/i
    );

    await asUser(2);
    await expectSqlReject(`select public.record_stock_movement(
      ${q(21)},${q(51)},'stock_in',1,'unit',null,${q(82)},'blocked reception restock'
    )`, /not authorized/i);

    await db.exec('rollback');
  });
});
