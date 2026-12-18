/**
 * Shared PGlite harness for the matrix tests (wave 1 of the LOM test matrix plan).
 * Loads every migration once into an in-memory Postgres, exposes helpers to act as
 * a given auth user, and runs an attempt inside a savepoint so each cell starts clean.
 */
import { PGlite } from '@electric-sql/pglite';
import { btree_gist } from '@electric-sql/pglite/contrib/btree_gist';
import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

export const id = (n: number) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`;
export const q = (n: number) => `'${id(n)}'`;
export const sqlText = (value: string) => `'${value.replace(/'/g, "''")}'`;

export interface Attempt {
  ok: boolean;
  error?: string;
  rows?: any[];
}

export class MatrixDb {
  private savepointSeq = 0;
  constructor(readonly db: PGlite) {}

  static async create(): Promise<MatrixDb> {
    const db = new PGlite({ extensions: { btree_gist } });
    await db.exec(`
      create schema extensions; create schema auth; create role anon; create role authenticated;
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
    return new MatrixDb(db);
  }

  async rows<T = any>(sql: string): Promise<T[]> {
    return (await this.db.query<T>(sql)).rows;
  }

  async exec(sql: string): Promise<void> {
    await this.db.exec(sql);
  }

  async asUser(userNumber: number): Promise<void> {
    await this.db.exec(`reset role; set request.jwt.claim.sub=${q(userNumber)}; set role authenticated;`);
  }

  async asSuperuser(): Promise<void> {
    await this.db.exec('reset role');
  }

  /** Runs sql and reports whether it succeeded. Never leaves the transaction aborted. */
  async attempt(sql: string): Promise<Attempt> {
    const savepoint = `matrix_attempt_${++this.savepointSeq}`;
    await this.db.exec(`savepoint ${savepoint}`);
    try {
      const result = await this.db.query<any>(sql);
      await this.db.exec(`release savepoint ${savepoint}`);
      return { ok: true, rows: result.rows };
    } catch (error) {
      await this.db.exec(`rollback to savepoint ${savepoint}`);
      await this.db.exec(`release savepoint ${savepoint}`);
      return { ok: false, error: error instanceof Error ? error.message : String(error) };
    }
  }

  /** Runs body inside a savepoint that is always rolled back, so a cell never leaks state. */
  async isolated<T>(body: () => Promise<T>): Promise<T> {
    const savepoint = `matrix_cell_${++this.savepointSeq}`;
    await this.db.exec(`reset role; savepoint ${savepoint}`);
    try {
      return await body();
    } finally {
      await this.db.exec(`rollback to savepoint ${savepoint}; release savepoint ${savepoint}; reset role`);
    }
  }

  async close(): Promise<void> {
    await this.db.close();
  }
}
