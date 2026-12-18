import { PGlite } from '@electric-sql/pglite';
import { btree_gist } from '@electric-sql/pglite/contrib/btree_gist';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';

const MIGRATION_DIR = join(__dirname, '../../supabase/migrations');

const id = (n: number) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`;
const q = (n: number) => `'${id(n)}'`;

let db: PGlite;
let savepointCounter = 0;

async function rows<T extends Record<string, any> = Record<string, any>>(sql: string): Promise<T[]> {
  return (await db.query<T>(sql)).rows;
}

async function expectSqlReject(sql: string, matcher?: RegExp) {
  const sp = `sp_${++savepointCounter}`;
  await db.exec(`savepoint ${sp}`);
  let rejected = false;
  let errorText = '';
  try {
    await db.exec(sql);
  } catch (err) {
    rejected = true;
    errorText = String((err as Error)?.message ?? err);
  }
  await db.exec(rejected ? `rollback to savepoint ${sp}; release savepoint ${sp}` : `release savepoint ${sp}`);
  expect(rejected).toBe(true);
  if (matcher) expect(errorText).toMatch(matcher);
}

async function asAuthUser(userIdNum: number) {
  await db.exec(`reset role; set local request.jwt.claim.sub = ${q(userIdNum)}; set local role authenticated;`);
}

async function asAdmin() {
  await db.exec('reset role;');
}

describe('Phase 51 — Notification tables, RLS lockdown, triggers & SKIP LOCKED outbox (DB)', () => {
  beforeAll(async () => {
    db = new PGlite({ extensions: { btree_gist } });
    await db.exec(`
      create schema extensions;
      create schema auth;
      create role anon;
      create role authenticated;
      create table auth.users (
        id uuid primary key,
        email text,
        email_confirmed_at timestamptz
      );
      create function auth.uid() returns uuid language sql stable as $$
        select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
      $$;
      grant usage on schema auth to anon, authenticated;
      create publication supabase_realtime;
    `);
    const files = readdirSync(MIGRATION_DIR).filter((f) => f.endsWith('.sql')).sort();
    expect(files.length).toBe(53);
    for (const file of files) {
      await db.exec(readFileSync(join(MIGRATION_DIR, file), 'utf8'));
    }

    await db.exec(`
      insert into auth.users (id, email, email_confirmed_at) values
        (${q(1)}, 'owner@a.test', now()),
        (${q(2)}, 'staff@a.test', now()),
        (${q(3)}, 'tech@a.test', now());
      insert into public.organizations (id, name, code) values (${q(11)}, 'The 18th Place', '18th');
      insert into public.locations (id, organization_id, name, code, timezone) values
        (${q(21)}, ${q(11)}, 'Villa Tay Ho', 'TH', 'Asia/Ho_Chi_Minh');
      insert into public.people (id, organization_id, name, email) values
        (${q(61)}, ${q(11)}, 'Owner', 'owner@a.test'),
        (${q(62)}, ${q(11)}, 'Housekeeper', 'staff@a.test'),
        (${q(63)}, ${q(11)}, 'Technician', 'tech@a.test');
      insert into public.organization_memberships (id, organization_id, user_id, person_id, roles, status) values
        (${q(71)}, ${q(11)}, ${q(1)}, ${q(61)}, array['owner'], 'active'),
        (${q(72)}, ${q(11)}, ${q(2)}, ${q(62)}, array['housekeeping'], 'active'),
        (${q(73)}, ${q(11)}, ${q(3)}, ${q(63)}, array['maintenance'], 'active');
      insert into public.membership_locations (membership_id, location_id) values
        (${q(72)}, ${q(21)}),
        (${q(73)}, ${q(21)});
      insert into public.spaces (id, location_id, name, code, type) values
        (${q(31)}, ${q(21)}, 'Room 101', 'R101', 'bedroom');
    `);
  });

  afterAll(async () => {
    await db.close();
  });

  beforeEach(async () => {
    await db.exec('begin; reset role;');
  });

  afterEach(async () => {
    await db.exec('rollback;');
  });

  it('denies anon and authenticated direct access to private.notification_* tables and enqueue function', async () => {
    await db.exec('reset role; set local role anon;');
    await expectSqlReject('select * from private.notification_channels', /permission denied/i);
    await expectSqlReject('select * from private.push_subscriptions', /permission denied/i);
    await expectSqlReject('select * from private.notification_events', /permission denied/i);
    await expectSqlReject(
      `select private.enqueue_notification_event(${q(11)}, ${q(21)}, 'task_assigned', 'task', ${q(901)}, ${q(62)}, '{}', 'T', 'B', '/', 'normal')`,
      /permission denied/i,
    );

    await asAuthUser(1);
    await expectSqlReject('select * from private.notification_channels', /permission denied/i);
    await expectSqlReject('select * from private.push_subscriptions', /permission denied/i);
    await expectSqlReject('select * from private.notification_events', /permission denied/i);
    await expectSqlReject(
      `insert into private.notification_channels (organization_id, telegram_enabled) values (${q(11)}, true)`,
      /permission denied/i,
    );
    await expectSqlReject(
      `select private.enqueue_notification_event(${q(11)}, ${q(21)}, 'task_assigned', 'task', ${q(901)}, ${q(62)}, '{}', 'T', 'B', '/', 'normal')`,
      /permission denied/i,
    );
    await asAdmin();
  });

  it('enqueues public_booking_created only for website/public/cms sources and enqueues booking_checkout_turnover on checked_out', async () => {
    // Direct booking should NOT fire public_booking_created
    await db.exec(`
      insert into public.bookings (id, location_id, customer_name, guest_count, start_at, end_at, type, source, booking_status)
      values (${q(401)}, ${q(21)}, 'Khach Truc Tiep', 2, '2030-06-01T14:00:00Z', '2030-06-02T12:00:00Z', 'overnight', 'direct', 'confirmed')
    `);
    expect(await rows(`select * from private.notification_events where event_type = 'public_booking_created'`)).toHaveLength(0);

    // Website booking MUST fire public_booking_created
    await db.exec(`
      insert into public.bookings (id, location_id, customer_name, guest_count, start_at, end_at, type, source, booking_status)
      values (${q(402)}, ${q(21)}, 'Nguyen Van Web', 3, '2030-06-05T14:00:00Z', '2030-06-07T12:00:00Z', 'overnight', 'website', 'pending')
    `);
    const pubEvents = await rows(`select * from private.notification_events where entity_id = ${q(402)}`);
    expect(pubEvents).toHaveLength(1);
    expect(pubEvents[0].event_type).toBe('public_booking_created');
    expect(pubEvents[0].priority).toBe('high');
    expect(pubEvents[0].url_path).toBe('/?tab=bookings');
    expect(pubEvents[0].target_roles).toEqual(['owner', 'admin', 'location_manager', 'reception']);
    expect(pubEvents[0].body).toContain('Nguyen Van Web');

    // Full real RPC flow to checked_out triggers booking_checkout_turnover
    await asAuthUser(1);
    const rpcBookingId = (
      await rows<{ id: string }>(
        `select public.create_booking_with_spaces(${q(21)}, array[${q(31)}::uuid], 'Khach Checkout', '2030-07-01T14:00:00Z', '2030-07-02T12:00:00Z') as id`,
      )
    )[0].id;
    await db.exec(`select public.set_booking_status('${rpcBookingId}', 'confirmed')`);
    const preArrival = (
      await rows<{ id: string }>(
        `select id from public.tasks where booking_id = '${rpcBookingId}' and system_key = 'booking_pre_arrival'`,
      )
    )[0].id;
    await db.exec(`select public.complete_task_with_operations('${preArrival}')`);
    await db.exec(`select public.set_booking_status('${rpcBookingId}', 'checked_in')`);
    await db.exec(`select public.set_booking_status('${rpcBookingId}', 'checked_out')`);
    await asAdmin();

    const checkoutEvents = await rows(
      `select * from private.notification_events where entity_id = '${rpcBookingId}' and event_type = 'booking_checkout_turnover'`,
    );
    expect(checkoutEvents).toHaveLength(1);
    expect(checkoutEvents[0].priority).toBe('high');
    expect(checkoutEvents[0].url_path).toBe('/?tab=tasks');
    expect(checkoutEvents[0].target_roles).toEqual(['housekeeping', 'location_manager', 'owner', 'admin']);
    expect(checkoutEvents[0].body).toContain('Khach Checkout');
  });

  it('enqueues task_assigned on assigned insert and reassignment only (no duplicate on unchanged assignee)', async () => {
    await asAuthUser(1);
    const taskId = (
      await rows<{ id: string }>(
        `select public.create_task_with_checklist(${q(21)}, ${q(31)}, null, null, null, 'Don phong 101', 'Kiem tra minibar', 'housekeeping', 'urgent', ${q(62)}, now() + interval '2 hours', 'todo', '[]'::jsonb) as id`,
      )
    )[0].id;

    // Update keeping the exact same assigned_to_person_id must NOT enqueue duplicate
    await db.exec(
      `select public.update_task_core('${taskId}', ${q(31)}, null, null, null, 'Don phong 101 gap', 'Da cap nhat mo ta', 'housekeeping', 'urgent', ${q(62)}, now() + interval '2 hours', 'in_progress')`,
    );
    // Reassign to technician MUST enqueue second event targeting p63
    await db.exec(
      `select public.update_task_core('${taskId}', ${q(31)}, null, null, null, 'Don phong 101 gap', 'Chuyen nguoi', 'housekeeping', 'urgent', ${q(63)}, now() + interval '2 hours', 'in_progress')`,
    );
    await asAdmin();

    const taskEvents = await rows(
      `select * from private.notification_events where entity_id = '${taskId}' order by created_at asc`,
    );
    expect(taskEvents).toHaveLength(2);
    expect(taskEvents[0].event_type).toBe('task_assigned');
    expect(taskEvents[0].target_person_id).toBe(id(62));
    expect(taskEvents[0].priority).toBe('high');
    expect(taskEvents[0].url_path).toBe('/?tab=tasks');
    expect(taskEvents[1].target_person_id).toBe(id(63));
  });

  it('enqueues maintenance_reported on insert and maintenance_assigned on technician assignment', async () => {
    await asAuthUser(2); // housekeeping reports a critical issue
    const issueId = (
      await rows<{ id: string }>(
        `select public.create_maintenance_issue(${q(21)}, ${q(31)}, null, 'Housekeeper', null, 'critical', 'Vo ong nuoc tang 1') as id`,
      )
    )[0].id;

    await asAuthUser(1); // owner triages and assigns technician
    await db.exec(`select public.set_maintenance_issue_status('${issueId}', 'triaged')`);
    await db.exec(`select public.assign_maintenance_issue('${issueId}', ${q(63)})`);
    await asAdmin();

    const events = await rows(
      `select * from private.notification_events where entity_id = '${issueId}' order by created_at asc`,
    );
    expect(events).toHaveLength(2);
    expect(events[0].event_type).toBe('maintenance_reported');
    expect(events[0].priority).toBe('high');
    expect(events[0].url_path).toBe('/?tab=maintenance');
    expect(events[0].target_roles).toEqual(['owner', 'admin', 'location_manager', 'maintenance']);

    expect(events[1].event_type).toBe('maintenance_assigned');
    expect(events[1].target_person_id).toBe(id(63));
    expect(events[1].url_path).toBe('/?tab=maintenance');
    expect(events[1].body).toContain('Technician');
  });

  it('supports ON CONFLICT partial indexes for notification_channels and SKIP LOCKED event claiming', async () => {
    // Org default upsert (where location_id is null)
    await db.exec(`
      insert into private.notification_channels (organization_id, location_id, telegram_enabled, telegram_chat_id)
      values (${q(11)}, null, true, '-100111222333')
      on conflict (organization_id) where location_id is null do update
      set telegram_chat_id = excluded.telegram_chat_id;

      insert into private.notification_channels (organization_id, location_id, telegram_enabled, telegram_chat_id)
      values (${q(11)}, null, true, '-100999888777')
      on conflict (organization_id) where location_id is null do update
      set telegram_chat_id = excluded.telegram_chat_id;
    `);
    // Location-specific upsert (where location_id is not null)
    await db.exec(`
      insert into private.notification_channels (organization_id, location_id, telegram_enabled, telegram_chat_id)
      values (${q(11)}, ${q(21)}, true, '-100444555666')
      on conflict (organization_id, location_id) where location_id is not null do update
      set telegram_chat_id = excluded.telegram_chat_id;
    `);
    const channels = await rows('select location_id, telegram_chat_id from private.notification_channels order by location_id nulls first');
    expect(channels).toHaveLength(2);
    expect(channels[0].telegram_chat_id).toBe('-100999888777');
    expect(channels[1].telegram_chat_id).toBe('-100444555666');

    // Enqueue 2 events and claim with SKIP LOCKED CTE
    await db.exec(`
      select private.enqueue_notification_event(${q(11)}, ${q(21)}, 'public_booking_created', 'booking', ${q(501)}, null, array['owner'], 'T1', 'B1', '/?tab=bookings', 'high');
      select private.enqueue_notification_event(${q(11)}, ${q(21)}, 'task_assigned', 'task', ${q(502)}, ${q(62)}, '{}', 'T2', 'B2', '/?tab=tasks', 'normal');
    `);
    const claimed = await rows(`
      with next_batch as (
        select id
        from private.notification_events
        where organization_id = ${q(11)}
          and status = 'pending'
        order by created_at asc
        limit 1
        for update skip locked
      )
      update private.notification_events e
      set status = 'processing', attempts = e.attempts + 1
      from next_batch
      where e.id = next_batch.id
      returning e.id, e.status, e.attempts, e.event_type
    `);
    expect(claimed).toHaveLength(1);
    expect(claimed[0].status).toBe('processing');
    expect(claimed[0].attempts).toBe(1);
    expect(claimed[0].event_type).toBe('public_booking_created');

    const remainingPending = await rows(`select count(*)::int as cnt from private.notification_events where status = 'pending'`);
    expect(remainingPending[0].cnt).toBe(1);
  });
});
