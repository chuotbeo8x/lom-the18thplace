/**
 * Wave 1 of the LOM test matrix: entity state transitions.
 *
 * For Bookings, Maintenance issues and Tasks, every status is reached through the normal
 * path, then every other status is attempted as the owner. The answer is compared with the
 * transitions the app offers on screen (the oracle tables below, read from BookingsView,
 * MaintenanceView/permissionService and TasksView). Known differences are listed with a
 * reason; the test fails when a new one appears or a listed one disappears.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { MatrixDb, id, q } from './matrix/pgliteHarness';
import { LOC_A, MatrixFixture, OWNER_USER, SUBJECTS, seedMatrixFixture } from './matrix/matrixFixture';

const BOOKING_STATUSES = ['draft', 'inquiry', 'pending', 'confirmed', 'checked_in', 'checked_out', 'cancelled', 'no_show'] as const;
const ISSUE_STATUSES = ['reported', 'triaged', 'assigned', 'in_progress', 'resolved', 'closed'] as const;
const TASK_STATUSES = ['todo', 'in_progress', 'blocked', 'completed', 'cancelled'] as const;
type BookingStatus = (typeof BOOKING_STATUSES)[number];
type IssueStatus = (typeof ISSUE_STATUSES)[number];
type TaskStatus = (typeof TASK_STATUSES)[number];

/** Buttons in BookingsView.bookingActions / TodayView. */
const BOOKING_UI: Record<BookingStatus, BookingStatus[]> = {
  draft: ['confirmed', 'cancelled'],
  inquiry: ['confirmed', 'cancelled'],
  pending: ['confirmed', 'cancelled'],
  confirmed: ['checked_in', 'no_show', 'cancelled'],
  checked_in: ['checked_out'],
  checked_out: [],
  cancelled: [],
  no_show: [],
};

/** The edit form never changes status; status moves only through the buttons above. */
const BOOKING_EDIT_FORM_UI: Record<BookingStatus, BookingStatus[]> = {
  draft: [], inquiry: [], pending: [], confirmed: [], checked_in: [], checked_out: [], cancelled: [], no_show: [],
};

/** canTriageMaintenance / canStartMaintenance / canResolveMaintenance / canCloseMaintenance for a manager. */
const ISSUE_UI: Record<IssueStatus, IssueStatus[]> = {
  reported: ['triaged', 'in_progress', 'closed'],
  triaged: ['in_progress', 'closed'],
  assigned: ['in_progress'],
  in_progress: ['resolved'],
  resolved: ['closed'],
  closed: [],
};

/** Buttons in TasksView; completion goes through complete_task_with_operations, never a status edit. */
const TASK_UI: Record<TaskStatus, TaskStatus[]> = {
  todo: ['in_progress', 'blocked', 'cancelled'],
  in_progress: ['blocked', 'cancelled'],
  blocked: ['in_progress', 'cancelled'],
  completed: [],
  cancelled: [],
};

/**
 * Differences found on the first run (Dec 18). Format: entity path | from → to | ui→db.
 */
const KNOWN_DIFFERENCES: Record<string, string> = {
  'booking status button | draft → confirmed | ui allow → db deny':
    'Finding: BookingsView shows Confirm on a draft, set_booking_status only lets a draft move to inquiry, pending or cancelled. Low impact while the app creates no drafts.',
  'booking status button | draft → inquiry | ui deny → db allow': 'Database is looser than the screen; no screen offers it.',
  'booking status button | draft → pending | ui deny → db allow': 'Database is looser than the screen; no screen offers it.',
  'booking status button | inquiry → pending | ui deny → db allow': 'Database is looser than the screen; no screen offers it.',
  'booking status button | pending → no_show | ui deny → db allow':
    'Database allows no-show straight from pending; the screen offers it only after confirmation.',
  'task status edit | in_progress → todo | ui deny → db allow': 'Database allows moving a Task back to todo; no screen offers it.',
  'task status edit | blocked → todo | ui deny → db allow': 'Database allows moving a Task back to todo; no screen offers it.',
};

const MAINTENANCE_PERSON = id(SUBJECTS.find((s) => s.key === 'maintenance')!.person);

let m: MatrixDb;
let f: MatrixFixture;
const differences: string[] = [];
const observed: Record<string, 'allow' | 'deny' | 'unreachable'> = {};

const one = async (sql: string) => (await m.rows<{ v: string }>(sql))[0].v;

async function reachBooking(status: BookingStatus): Promise<string> {
  const space = f.at[LOC_A].spareSpace;
  const booking = await one(`select public.create_booking_with_spaces(${q(LOC_A)},array['${space}'::uuid],
    'Transition guest','2030-05-01T14:00:00Z','2030-05-03T05:00:00Z') v`);
  const set = (s: string) => m.exec(`select public.set_booking_status('${booking}','${s}')`);
  if (status === 'draft' || status === 'inquiry') {
    await m.asSuperuser();
    await m.exec(`update public.bookings set booking_status='${status}' where id='${booking}'`);
    await m.asUser(OWNER_USER);
  }
  if (['confirmed', 'checked_in', 'checked_out', 'no_show'].includes(status)) {
    // A confirmed Booking is reached ready for arrival, so check-in tests the transition, not readiness.
    await set('confirmed');
    const prep = await one(`select id::text v from public.tasks where booking_id='${booking}' and system_key='booking_pre_arrival'`);
    await m.exec(`select public.complete_task_with_operations('${prep}')`);
  }
  if (status === 'checked_in' || status === 'checked_out') await set('checked_in');
  if (status === 'checked_out') await set('checked_out');
  if (status === 'cancelled') await set('cancelled');
  if (status === 'no_show') await set('no_show');
  const actual = await one(`select booking_status v from public.bookings where id='${booking}'`);
  if (actual !== status) throw new Error(`reached ${actual} instead of ${status}`);
  return booking;
}

async function reachIssue(status: IssueStatus): Promise<string> {
  const issue = await one(`select public.create_maintenance_issue(${q(LOC_A)},null,null,'Owner',null,'normal','Transition issue') v`);
  const set = (s: string, extra = '') => m.exec(`select public.set_maintenance_issue_status('${issue}','${s}'${extra})`);
  if (status === 'triaged') await set('triaged');
  if (['assigned', 'in_progress', 'resolved', 'closed'].includes(status)) {
    await m.exec(`select public.assign_maintenance_issue('${issue}','${MAINTENANCE_PERSON}')`);
  }
  if (['in_progress', 'resolved', 'closed'].includes(status)) await set('in_progress');
  if (['resolved', 'closed'].includes(status)) await set('resolved', `,'Fixed'`);
  if (status === 'closed') await set('closed', `,'Checked'`);
  const actual = await one(`select status v from public.maintenance_issues where id='${issue}'`);
  if (actual !== status) throw new Error(`reached ${actual} instead of ${status}`);
  return issue;
}

const taskCore = (task: string, status: string) => `select public.update_task_core('${task}',p_title=>'Transition task',
  p_type=>'other',p_priority=>'normal',p_status=>'${status}')`;

async function reachTask(status: TaskStatus): Promise<string> {
  const task = await one(`select public.create_task_with_checklist(${q(LOC_A)},p_title=>'Transition task') v`);
  if (status === 'in_progress' || status === 'blocked' || status === 'cancelled') await m.exec(taskCore(task, status));
  if (status === 'completed') await m.exec(`select public.complete_task_with_operations('${task}')`);
  const actual = await one(`select status v from public.tasks where id='${task}'`);
  if (actual !== status) throw new Error(`reached ${actual} instead of ${status}`);
  return task;
}

async function sweep<S extends string>(
  name: string,
  statuses: readonly S[],
  ui: Record<S, S[]>,
  reach: (s: S) => Promise<string>,
  attempt: (entity: string, to: S) => string,
) {
  for (const from of statuses) {
    for (const to of statuses) {
      if (from === to) continue;
      const key = `${name} | ${from} → ${to}`;
      const answer = await m.isolated(async () => {
        await m.asUser(OWNER_USER);
        let entity: string;
        try {
          entity = await reach(from);
        } catch {
          return 'unreachable' as const;
        }
        const result = await m.attempt(attempt(entity, to));
        return result.ok ? ('allow' as const) : ('deny' as const);
      });
      observed[key] = answer;
      if (answer === 'unreachable') continue;
      const expected = ui[from].includes(to);
      if (expected !== (answer === 'allow')) differences.push(`${key} | ui ${expected ? 'allow' : 'deny'} → db ${answer}`);
    }
  }
}

beforeAll(async () => {
  m = await MatrixDb.create();
  f = await seedMatrixFixture(m);
  await m.exec('begin');
  await sweep('booking status button', BOOKING_STATUSES, BOOKING_UI, reachBooking,
    (b, to) => `select public.set_booking_status('${b}','${to}')`);
  await sweep('booking edit form', BOOKING_STATUSES, BOOKING_EDIT_FORM_UI, reachBooking,
    (b, to) => `select public.update_booking_with_spaces('${b}',array['${f.at[LOC_A].spareSpace}'::uuid],'Transition guest',
      '2030-05-01T14:00:00Z','2030-05-03T05:00:00Z','overnight',1,p_booking_status=>'${to}')`);
  await sweep('maintenance issue', ISSUE_STATUSES, ISSUE_UI, reachIssue,
    (i, to) => `select public.set_maintenance_issue_status('${i}','${to}','Done')`);
  await sweep('task status edit', TASK_STATUSES, TASK_UI, reachTask, (t, to) => taskCore(t, to));
  await m.exec('rollback');
  if (process.env.MATRIX_REPORT) {
    console.log(Object.entries(observed).map(([k, v]) => `${k}: ${v}`).join('\n'));
    console.log('DIFFERENCES\n' + differences.join('\n'));
  }
}, 600_000);

afterAll(async () => m?.close());

describe('State transition matrix', () => {
  it('reaches every starting status through the normal path', () => {
    const unreachable = Object.entries(observed).filter(([, v]) => v === 'unreachable').map(([k]) => k);
    expect(unreachable).toEqual([]);
  });

  it('the edit form still saves when the status is left unchanged', async () => {
    await m.exec('begin');
    try {
      for (const status of ['pending', 'confirmed'] as const) {
        const result = await m.isolated(async () => {
          await m.asUser(OWNER_USER);
          const booking = await reachBooking(status);
          return m.attempt(`select public.update_booking_with_spaces('${booking}',array['${f.at[LOC_A].spareSpace}'::uuid],'Renamed guest',
            '2030-05-01T14:00:00Z','2030-05-03T05:00:00Z','overnight',1,p_booking_status=>'${status}')`);
        });
        expect(result.error, status).toBeUndefined();
      }
    } finally {
      await m.exec('rollback');
    }
  });

  it('database and screens agree on every transition, apart from the known list', () => {
    expect([...differences].sort()).toEqual(Object.keys(KNOWN_DIFFERENCES).sort());
  });
});
