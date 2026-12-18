/**
 * Wave 2 of the LOM test matrix: which actions put a notification in the send queue.
 *
 * Each action runs as the owner in its own rolled-back step, then the test reads the
 * notification queue. Together with networkRecoveryProvider (which saves ask the server to
 * send the queue straight away) this shows where a notification can sit unsent until some
 * other action happens. The expected table records what was seen on Dec 18.
 */
import { afterAll, beforeAll, expect, it } from 'vitest';
import { MatrixDb, id } from './matrix/pgliteHarness';
import { LOC_A, LocationObjects, MatrixFixture, OWNER_USER, SUBJECTS, seedMatrixFixture } from './matrix/matrixFixture';

const HOUSEKEEPER = id(SUBJECTS.find((s) => s.key === 'housekeeping')!.person);
const TECHNICIAN = id(SUBJECTS.find((s) => s.key === 'maintenance')!.person);

type Step = (m: MatrixDb, at: LocationObjects) => Promise<void>;
const sql = (text: (at: LocationObjects) => string): Step => async (m, at) => { await m.exec(text(at)); };
const status = (to: string): Step => sql((at) => `select public.set_booking_status('${at.booking}','${to}')`);
const finishPreArrival: Step = async (m, at) => {
  const rows = await m.rows<{ id: string }>(`select id from public.tasks where booking_id = '${at.booking}' and system_key = 'booking_pre_arrival'`);
  await m.exec(`select public.complete_task_with_operations('${rows[0].id}')`);
};

/** Steps that bring the record to the starting point; their notifications are not counted. */
const SETUP: Record<string, Step[]> = {
  'check in a Booking': [status('confirmed'), finishPreArrival],
  'check out a Booking': [status('confirmed'), finishPreArrival, status('checked_in')],
  'cancel a Booking': [status('confirmed')],
  'move a Maintenance issue to in progress': [sql((at) => `select public.assign_maintenance_issue('${at.issue}','${TECHNICIAN}')`)],
  'resolve a Maintenance issue': [
    sql((at) => `select public.assign_maintenance_issue('${at.issue}','${TECHNICIAN}')`),
    sql((at) => `select public.set_maintenance_issue_status('${at.issue}','in_progress')`),
  ],
};

const ACTIONS: Record<string, Step> = {
  'staff create a Booking': sql((at) => `select public.create_booking_with_spaces('${at.location}',array['${at.spareSpace}'::uuid],'Walk-in','2030-04-01T14:00:00Z','2030-04-02T05:00:00Z')`),
  'web booking arrives (source website)': sql((at) => `select public.create_booking_with_spaces('${at.location}',array['${at.spareSpace}'::uuid],'Web guest','2030-04-01T14:00:00Z','2030-04-02T05:00:00Z',p_source=>'website')`),
  'confirm a Booking': status('confirmed'),
  'check in a Booking': status('checked_in'),
  'check out a Booking': status('checked_out'),
  'cancel a Booking': status('cancelled'),
  'create a Task assigned to a housekeeper': sql((at) => `select public.create_task_with_checklist('${at.location}',p_title=>'Turn down',p_type=>'housekeeping',p_assigned_to_person_id=>'${HOUSEKEEPER}')`),
  'create an unassigned Task': sql((at) => `select public.create_task_with_checklist('${at.location}',p_title=>'Turn down',p_type=>'housekeeping')`),
  'reassign a Task to a housekeeper': sql((at) => `select public.update_task_core('${at.task}',p_title=>'Manual task',p_assigned_to_person_id=>'${HOUSEKEEPER}')`),
  'complete a Task': sql((at) => `select public.complete_task_with_operations('${at.task}')`),
  'report a Maintenance issue': sql((at) => `select public.create_maintenance_issue('${at.location}',null,null,'Reception',null,'normal','Lamp broken')`),
  'assign a Maintenance issue': sql((at) => `select public.assign_maintenance_issue('${at.issue}','${TECHNICIAN}')`),
  'move a Maintenance issue to in progress': sql((at) => `select public.set_maintenance_issue_status('${at.issue}','in_progress')`),
  'resolve a Maintenance issue': sql((at) => `select public.set_maintenance_issue_status('${at.issue}','resolved')`),
};

const EXPECTED: Record<string, string[]> = {
  'staff create a Booking': [],
  'web booking arrives (source website)': ['public_booking_created'],
  'confirm a Booking': [],
  'check in a Booking': [],
  'check out a Booking': ['booking_checkout_turnover'],
  'cancel a Booking': [],
  'create a Task assigned to a housekeeper': ['task_assigned'],
  'create an unassigned Task': [],
  'reassign a Task to a housekeeper': ['task_assigned'],
  'complete a Task': [],
  'report a Maintenance issue': ['maintenance_reported'],
  // Finding: assigning an issue also creates its work Task, so the technician gets two notifications.
  'assign a Maintenance issue': ['maintenance_assigned', 'task_assigned'],
  // Product gap: nobody is told when work on an issue starts or when it is fixed.
  'move a Maintenance issue to in progress': [],
  'resolve a Maintenance issue': [],
};

let m: MatrixDb;
let f: MatrixFixture;

beforeAll(async () => {
  m = await MatrixDb.create();
  f = await seedMatrixFixture(m);
}, 120_000);

afterAll(async () => m?.close());

async function queueIds() {
  await m.asSuperuser();
  const rows = await m.rows<{ id: string; event_type: string }>(`select id::text, event_type from private.notification_events`);
  await m.asUser(OWNER_USER);
  return rows;
}

it('each action queues the notifications recorded', async () => {
  const at = f.at[LOC_A];
  const seen: Record<string, string[]> = {};
  await m.exec('begin');
  try {
    for (const [key, action] of Object.entries(ACTIONS)) {
      await m.isolated(async () => {
        await m.asUser(OWNER_USER);
        for (const step of SETUP[key] ?? []) await step(m, at);
        const before = new Set((await queueIds()).map((row) => row.id));
        await action(m, at);
        seen[key] = (await queueIds()).filter((row) => !before.has(row.id)).map((row) => row.event_type).sort();
      });
    }
  } finally {
    await m.exec('rollback');
  }
  expect(seen).toEqual(EXPECTED);
}, 120_000);
