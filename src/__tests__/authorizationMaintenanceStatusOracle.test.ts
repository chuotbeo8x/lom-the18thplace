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

async function createResolvedSiblingIssue() {
  await asUser(1);
  const issueId = (await rows(`select public.create_maintenance_issue(
    ${q(22)},null,null,'Owner',${q(71)},'normal','Sibling issue'
  ) id`))[0].id as string;
  await db.exec(`select public.set_maintenance_issue_status('${issueId}','in_progress')`);
  await db.exec(`select public.set_maintenance_issue_status('${issueId}','resolved','Fixed')`);
  return issueId;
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
      (${q(1)},'owner@example.test'),
      (${q(8)},'accountant@example.test'),
      (${q(11)},'maintenance-a2@example.test');

    insert into public.organizations(id,name,code)
    values(${q(201)},'Org A','org-a');

    insert into public.locations(id,organization_id,name,code) values
      (${q(21)},${q(201)},'A1','a1'),
      (${q(22)},${q(201)},'A2','a2');

    insert into public.people(id,organization_id,name,email) values
      (${q(61)},${q(201)},'Owner','owner@example.test'),
      (${q(68)},${q(201)},'Accountant','accountant@example.test'),
      (${q(71)},${q(201)},'Maintenance A2','maintenance-a2@example.test');

    insert into public.organization_memberships(id,organization_id,user_id,person_id,roles,status) values
      (${q(101)},${q(201)},${q(1)},${q(61)},array['owner'],'active'),
      (${q(108)},${q(201)},${q(8)},${q(68)},array['accountant'],'active'),
      (${q(111)},${q(201)},${q(11)},${q(71)},array['maintenance'],'active');

    insert into public.membership_locations(membership_id,location_id) values
      (${q(108)},${q(21)}),
      (${q(111)},${q(22)});
  `);
}, 30000);

afterAll(async () => db?.close());
beforeEach(async () => { await db.exec('begin'); await asUser(1); });
afterEach(async () => { await db.exec('rollback'); await db.exec('reset role'); });

describe('Maintenance same-status authorization oracle hardening', () => {
  it('rejects same-status calls from a caller outside the issue Location scope', async () => {
    const issueId = await createResolvedSiblingIssue();

    await asUser(8);
    await expectSqlReject(
      `select public.set_maintenance_issue_status('${issueId}','resolved')`,
      /not authorized|transition/
    );

    await asUser(1);
    expect((await rows(`select status from public.maintenance_issues where id='${issueId}'`))[0].status).toBe('resolved');
  });

  it('preserves idempotent same-status calls for an authorized manager without duplicate activity', async () => {
    const issueId = await createResolvedSiblingIssue();
    const before = Number((await rows(`select count(*) c from public.activity_logs where entity_id='${issueId}' and action='ISSUE_STATUS_CHANGED'`))[0].c);

    await db.exec(`select public.set_maintenance_issue_status('${issueId}','resolved')`);

    const after = Number((await rows(`select count(*) c from public.activity_logs where entity_id='${issueId}' and action='ISSUE_STATUS_CHANGED'`))[0].c);
    expect(after).toBe(before);
    expect((await rows(`select status from public.maintenance_issues where id='${issueId}'`))[0].status).toBe('resolved');
  });
});
