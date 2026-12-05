import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PGlite } from '@electric-sql/pglite';
import { btree_gist } from '@electric-sql/pglite/contrib/btree_gist';
import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { STAFF_RATE_LIMIT } from '../../supabase/functions/staff-accounts/execute';

let db: PGlite;
const actor = '00000000-0000-0000-0000-000000000001';
const other = '00000000-0000-0000-0000-000000000002';
const consume = async (who = actor, bucket = 'staff-accounts', limit = STAFF_RATE_LIMIT.requests, windowSeconds = STAFF_RATE_LIMIT.windowSeconds) =>
  (await db.query<{ allowed: boolean }>(`select private.consume_rate_limit('${who}', '${bucket}', ${limit}, ${windowSeconds}) as allowed`)).rows[0].allowed;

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
}, 30000);

afterAll(async () => { await db?.close(); });

describe('private.consume_rate_limit', () => {
  it('allows the configured number of requests per window, then refuses', async () => {
    const results = [];
    for (let i = 0; i < STAFF_RATE_LIMIT.requests + 2; i++) results.push(await consume());
    expect(results.filter(Boolean)).toHaveLength(STAFF_RATE_LIMIT.requests);
    expect(results.slice(STAFF_RATE_LIMIT.requests)).toEqual([false, false]);
  });

  it('counts each caller and bucket separately', async () => {
    expect(await consume(other)).toBe(true);
    expect(await consume(actor, 'another-function')).toBe(true);
    expect(await consume()).toBe(false);
  });

  it('opens a fresh window once the previous one has elapsed', async () => {
    await db.exec(`update private.edge_rate_limits set window_start = now() - interval '2 minutes' where actor_id = '${actor}' and bucket = 'staff-accounts'`);
    expect(await consume()).toBe(true);
    const row = (await db.query<{ request_count: number }>(`select request_count from private.edge_rate_limits where actor_id = '${actor}' and bucket = 'staff-accounts'`)).rows[0];
    expect(row.request_count).toBe(1);
  });

  it('refuses invalid input instead of allowing', async () => {
    expect(await consume(actor, 'staff-accounts', 0)).toBe(false);
  });

  it('cannot be called or read by browser roles', async () => {
    for (const role of ['authenticated', 'anon']) {
      await db.exec(`set role ${role};`);
      await expect(db.query(`select private.consume_rate_limit('${actor}', 'x', 5, 60)`)).rejects.toThrow();
      await expect(db.query('select * from private.edge_rate_limits')).rejects.toThrow();
      await db.exec('reset role;');
    }
  });
});
