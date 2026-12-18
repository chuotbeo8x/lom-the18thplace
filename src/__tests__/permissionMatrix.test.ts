/**
 * Wave 1 of the LOM test matrix: role × action × Location scope.
 *
 * Every write in PERMISSION_ACTIONS runs against the real migrations (PGlite) as each role,
 * in the Location the user is assigned to and in one they are not. The database answer is
 * compared with the frontend predicate that shows or hides the button.
 *
 * A mismatch means one of two things: the app shows a button that the database refuses
 * (the user hits an error), or the database allows something the app never offers.
 * Known mismatches are listed in KNOWN_MISMATCHES with a reason. The test fails when a
 * new mismatch appears and also when a listed one disappears, so the list stays true.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { MatrixDb } from './matrix/pgliteHarness';
import { LOC_A, LOC_B, MatrixFixture, OWNER_USER, SUBJECTS, personFor, seedMatrixFixture, RoleSubject } from './matrix/matrixFixture';
import { PERMISSION_ACTIONS, PermissionAction, ActionContext } from './matrix/permissionActions';

type DbAnswer = 'allow' | 'deny' | 'n/a';

interface Cell {
  action: string;
  subject: string;
  scope: 'assigned' | 'unassigned' | 'organization';
  ui: boolean | null;
  db: DbAnswer;
  error?: string;
}

/**
 * Mismatches found when this matrix was first run (Dec 18), each with the reason it is
 * accepted for now or the finding it points to. Format: action | roles | scope | ui→db.
 */
const KNOWN_MISMATCHES: Record<string, string> = {};

let m: MatrixDb;
let fixture: MatrixFixture;
const cells: Cell[] = [];

async function runCell(action: PermissionAction, subject: RoleSubject, loc: number): Promise<Cell> {
  const scope = action.level === 'organization' ? 'organization' : loc === LOC_A ? 'assigned' : 'unassigned';
  return m.isolated(async () => {
    const ctx: ActionContext = { m, f: fixture, subject, loc, setup: {} };
    if (action.setup) {
      await m.asUser(OWNER_USER);
      try {
        ctx.setup = await action.setup(ctx);
      } catch (error) {
        return { action: action.key, subject: subject.key, scope, ui: null, db: 'n/a' as const, error: String(error) };
      }
    }
    await m.asUser(subject.user);
    const result = await m.attempt(action.sql(ctx));
    const allowed = result.ok && (result.rows?.length ?? 0) > 0;
    const comparable = subject.active && !subject.foreign;
    return {
      action: action.key,
      subject: subject.key,
      scope,
      ui: comparable ? action.ui(personFor(subject), ctx) : null,
      db: allowed ? 'allow' : 'deny',
      error: result.ok ? undefined : result.error,
    };
  });
}

const cellKey = (c: Cell) => `${c.action} | ${c.subject} | ${c.scope} | ui ${c.ui ? 'allow' : 'deny'} → db ${c.db}`;

beforeAll(async () => {
  m = await MatrixDb.create();
  fixture = await seedMatrixFixture(m);
  await m.exec('begin');
  for (const subject of SUBJECTS) {
    for (const action of PERMISSION_ACTIONS) {
      const locations = action.level === 'organization' ? [LOC_A] : [LOC_A, LOC_B];
      for (const loc of locations) cells.push(await runCell(action, subject, loc));
    }
  }
  await m.exec('rollback');
  if (process.env.MATRIX_REPORT) {
    const header = ['action', ...SUBJECTS.map((s) => s.key)].join('\t');
    const lines = [header];
    for (const action of PERMISSION_ACTIONS) {
      for (const scope of ['assigned', 'unassigned', 'organization'] as const) {
        const row = cells.filter((c) => c.action === action.key && c.scope === scope);
        if (!row.length) continue;
        lines.push([`${action.key} (${scope})`, ...SUBJECTS.map((s) => {
          const c = row.find((x) => x.subject === s.key)!;
          const mark = c.db === 'allow' ? 'Y' : c.db === 'deny' ? '.' : '?';
          return c.ui === null ? mark : c.ui === (c.db === 'allow') ? mark : `${mark}!`;
        })].join('\t'));
      }
    }
    console.log(lines.join('\n'));
    console.log(cells.filter((c) => c.ui !== null && c.db !== 'n/a' && c.ui !== (c.db === 'allow'))
      .map((c) => `${cellKey(c)} :: ${c.error ?? ''}`).join('\n'));
    console.log(cells.filter((c) => c.db === 'n/a').map((c) => `N/A ${c.action} | ${c.subject} | ${c.scope} :: ${c.error}`).join('\n'));
  }
}, 600_000);

afterAll(async () => m?.close());

describe('Permission matrix: role × action × Location', () => {
  it('ran every cell', () => {
    const perSubject = PERMISSION_ACTIONS.reduce((n, a) => n + (a.level === 'organization' ? 1 : 2), 0);
    expect(cells).toHaveLength(perSubject * SUBJECTS.length);
  });

  it('owner can perform every action in its own organization (fixture sanity)', () => {
    const refused = cells.filter((c) => c.subject === 'owner' && c.db !== 'allow');
    expect(refused.map((c) => `${c.action} (${c.scope}): ${c.error}`)).toEqual([]);
  });

  it('an inactive member and an owner of another organization are refused everything', () => {
    const leaked = cells.filter((c) => (c.subject === 'inactive reception' || c.subject === 'owner of another org') && c.db === 'allow');
    expect(leaked.map((c) => `${c.subject}: ${c.action} (${c.scope})`)).toEqual([]);
  });

  it('roles below admin are refused everything in a Location they are not assigned to', () => {
    const leaked = cells.filter((c) => c.scope === 'unassigned' && c.db === 'allow'
      && !['owner', 'admin'].includes(c.subject));
    expect(leaked.map((c) => `${c.subject}: ${c.action}`)).toEqual([]);
  });

  it('frontend and database agree on every cell, apart from the known list', () => {
    const mismatches = cells
      .filter((c) => c.ui !== null && c.db !== 'n/a' && c.ui !== (c.db === 'allow'))
      .map(cellKey)
      .sort();
    expect(mismatches).toEqual(Object.keys(KNOWN_MISMATCHES).sort());
  });
});

describe('Who can be given a Task', () => {
  // The Tasks screen offers active people with any role other than accountant
  // (TasksView isOperationalAssignee). The database must refuse the rest.
  it('the database accepts exactly the people the Tasks screen offers', async () => {
    const staff = SUBJECTS.filter((s) => !s.foreign);
    const seen: Record<string, boolean> = {};
    const offered: Record<string, boolean> = {};
    await m.exec('begin');
    try {
      for (const subject of staff) {
        await m.isolated(async () => {
          await m.asUser(OWNER_USER);
          const result = await m.attempt(`select public.create_task_with_checklist('${fixture.at[LOC_A].location}',
            p_title=>'Assignee check',p_assigned_to_person_id=>'${personFor(subject).id}')`);
          seen[subject.key] = result.ok;
        });
        offered[subject.key] = subject.active && subject.roles.some((role) => role !== 'accountant');
      }
    } finally {
      await m.exec('rollback');
    }
    expect(seen).toEqual(offered);
    expect(seen.accountant).toBe(false);
    expect(seen['maintenance+accountant']).toBe(true);
  }, 120_000);
});
