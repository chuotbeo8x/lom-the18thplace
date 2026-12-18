/**
 * Wave 2 of the LOM test matrix: how the app behaves around network drops.
 *
 * These tests drive the real SupabaseAppProvider with the network calls replaced, then record
 * what the app does when live updates reconnect, when the browser comes back online, when the
 * read that follows a save fails, and which saves ask the server to send notifications now.
 * Rows marked "Finding" record behaviour seen on Dec 18 that looks like a gap; a change in any
 * row fails the test so it gets a second look. The reconnect and read-after-save gaps were
 * fixed on Dec 18 and their rows now state the fixed behaviour.
 */
import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SupabaseAppProvider } from '../context/SupabaseAppProvider';
import { loadSupabaseBootstrap } from '../services/supabaseBootstrapService';
import { isTransientAuthNetworkError, subscribeSupabaseAuth } from '../services/supabaseAuthService';
import { loadDataSlices } from '../services/dataSliceLoader';
import { requireSupabase } from '../lib/supabase';
import { useApp } from '../context/AppContext';

vi.mock('../services/supabaseBootstrapService', () => ({ loadSupabaseBootstrap: vi.fn(), bootstrapFirstOrganization: vi.fn() }));
vi.mock('../services/supabaseAuthService', () => ({ subscribeSupabaseAuth: vi.fn(), signInWithPassword: vi.fn(), signOutSupabase: vi.fn(), isTransientAuthNetworkError: vi.fn(() => false) }));
vi.mock('../lib/supabase', () => ({ requireSupabase: vi.fn() }));
vi.mock('../services/dataSliceLoader', () => ({ loadDataSlices: vi.fn() }));

const mocked = <T,>(value: T) => value as T & ReturnType<typeof vi.fn>;
const originalWindow = globalThis.window;
const originalDocument = globalThis.document;
const originalAct = (globalThis as any).IS_REACT_ACT_ENVIRONMENT;
let tree: ReactTestRenderer | undefined;
let auth: Parameters<typeof subscribeSupabaseAuth>[0];
let channelStatus: (status: string) => void;
let rpcCalls: string[];
let drainCalls: number;
let rpcError: Record<string, { message: string } | undefined>;

const booking = {
  id: 'b1', locationId: 'loc1', organizationId: 'org-one', bookingStatus: 'confirmed', spaceIds: ['s1'],
  customer: { name: 'Guest' }, guestCount: 1, startDateTime: '2030-01-10T14:00:00Z', endDateTime: '2030-01-12T05:00:00Z',
  pricing: { totalAmount: 0 }, paymentStatus: 'unpaid',
};
const task = { id: 't1', title: 'Clean', status: 'todo', locationId: 'loc1', type: 'housekeeping', priority: 'normal', checklist: [] };
const ready = () => ({ state: 'ready' as const, data: {
  userId: 'one',
  organization: { id: 'org-one', name: 'Org one' },
  membership: { id: 'one', roles: ['owner'], assignedLocationIds: ['loc1'], personId: 'one' },
  person: { id: 'one', name: 'Owner', roles: ['owner'], assignedLocationIds: ['loc1'] },
  people: [], locations: [{ id: 'loc1', name: 'A' }], spaces: [], bookings: [booking], tasks: [task], assets: [],
  maintenanceIssues: [], activityLogs: [], inventoryCategories: [], inventoryItems: [], stockLocations: [],
  stockBalances: [], stockMovements: [], locationInventorySettings: [],
} } as any);

let app: ReturnType<typeof useApp>;
function Consumer() {
  app = useApp();
  return <span>{`ready|bookings:${app.bookings.length}`}</span>;
}
const text = () => JSON.stringify(tree!.toJSON());
async function tick(ms: number) { await act(async () => { vi.advanceTimersByTime(ms); }); }
const reads = () => mocked(loadSupabaseBootstrap).mock.calls.length + mocked(loadDataSlices).mock.calls.length;

async function mountReady() {
  await act(async () => { tree = create(<SupabaseAppProvider><Consumer /></SupabaseAppProvider>); });
  await act(async () => { auth('SIGNED_IN', { user: { id: 'one' } as any, session: null }); });
  await tick(0);
  await act(async () => { channelStatus('SUBSCRIBED'); });
}

beforeEach(() => {
  vi.useFakeTimers(); vi.clearAllMocks();
  rpcCalls = []; drainCalls = 0; rpcError = {};
  (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
  (globalThis as any).window = new EventTarget();
  (globalThis as any).document = Object.assign(new EventTarget(), { visibilityState: 'visible' });
  mocked(subscribeSupabaseAuth).mockImplementation((callback) => { auth = callback; return () => {}; });
  mocked(loadSupabaseBootstrap).mockResolvedValue(ready());
  mocked(isTransientAuthNetworkError).mockReturnValue(false);
  mocked(loadDataSlices).mockResolvedValue({});
  const query: any = {
    select: () => query, eq: () => query, insert: () => query, update: () => query,
    maybeSingle: async () => ({ data: null, error: null }),
    single: async () => ({ data: { id: 'asset-1' }, error: null }),
    then: (resolve: (value: unknown) => void) => resolve({ data: null, error: null }),
  };
  const client = {
    channel: vi.fn(() => {
      const channel: any = {
        on: vi.fn(() => channel),
        subscribe: vi.fn((callback: (status: string) => void) => { channelStatus = callback; return channel; }),
      };
      return channel;
    }),
    removeChannel: vi.fn(),
    from: vi.fn(() => query),
    rpc: vi.fn(async (name: string) => {
      rpcCalls.push(name);
      const error = rpcError[name];
      return error ? { data: null, error } : { data: `${name}-id`, error: null };
    }),
    functions: { invoke: vi.fn(async (_name: string, options: { body: { action: string } }) => {
      if (options.body.action === 'drain') drainCalls++;
      return { data: null, error: null };
    }) },
  };
  mocked(requireSupabase).mockReturnValue(client);
});

afterEach(async () => {
  await act(async () => { tree?.unmount(); }); tree = undefined;
  vi.useRealTimers();
  for (const [key, value] of [['window', originalWindow], ['document', originalDocument], ['IS_REACT_ACT_ENVIRONMENT', originalAct]]) {
    if (value === undefined) delete (globalThis as any)[key]; else (globalThis as any)[key] = value;
  }
});

describe('Live updates and reconnecting', () => {
  it('after live updates drop and reconnect, the app re-reads what changed meanwhile, once', async () => {
    await mountReady();
    const before = mocked(loadSupabaseBootstrap).mock.calls.length;
    await act(async () => { channelStatus('CHANNEL_ERROR'); });
    await act(async () => { channelStatus('SUBSCRIBED'); });
    await act(async () => { window.dispatchEvent(new Event('online')); });
    await tick(5_000);
    expect(mocked(loadSupabaseBootstrap).mock.calls.length).toBe(before + 1);
  });

  it('when the browser comes back online, the app re-reads its data', async () => {
    await mountReady();
    const before = mocked(loadSupabaseBootstrap).mock.calls.length;
    await act(async () => { window.dispatchEvent(new Event('offline')); });
    await act(async () => { window.dispatchEvent(new Event('online')); });
    await tick(5_000);
    expect(mocked(loadSupabaseBootstrap).mock.calls.length).toBe(before + 1);
  });

  it('the first connection does not trigger an extra read', async () => {
    await mountReady();
    const before = reads();
    await tick(5_000);
    expect(reads()).toBe(before);
  });
});

describe('The read that follows a save', () => {
  it('if the read after a saved payment fails, the save reports success and the app keeps the screen with a sync notice', async () => {
    await mountReady();
    expect(text()).toContain('ready|bookings:1');
    mocked(isTransientAuthNetworkError).mockImplementation((error) => error instanceof TypeError);
    mocked(loadSupabaseBootstrap).mockRejectedValueOnce(new TypeError('Failed to fetch'));
    let saved: string | undefined;
    await act(async () => {
      saved = await app.recordBookingPayment!({ bookingId: 'b1', type: 'deposit', amount: 100000, method: 'cash' });
    });
    expect(saved).toBe('record_booking_payment-id');
    expect(rpcCalls).toContain('record_booking_payment');
    expect(text()).toContain('ready|bookings:1');
    expect(app.syncError).toBeTruthy();
  });

  it('a failed activity log after a saved asset does not turn the save into an error', async () => {
    await mountReady();
    rpcError.log_activity = { message: 'network error' };
    let failure: unknown;
    await act(async () => {
      try {
        await app.addAsset({ locationId: 'loc1', code: 'TV-1', name: 'TV', category: 'electronics', condition: 'good' } as any);
      } catch (error) { failure = error; }
    });
    expect(failure).toBeUndefined();
    expect(rpcCalls).toContain('log_activity');
    expect(text()).toContain('ready|bookings:1');
  });
});

describe('Which saves ask the server to send notifications straight away', () => {
  /** The notification queue (see notificationQueueMatrix) is sent only when a save asks for it; there is no timer. */
  const EXPECTED: Record<string, boolean> = {
    'add Task': true,
    'edit Task': true,
    'complete Task': false, // queues nothing
    'report Maintenance issue': true,
    'assign Maintenance issue': true,
    'change Maintenance issue status': false, // queues nothing
    // These queue nothing (see notificationQueueMatrix), so not sending is correct.
    'confirm Booking': false,
    'check out Booking': true,
    'cancel Booking': false,
  };

  it('matches the recorded table', async () => {
    await mountReady();
    const actions: Record<string, () => Promise<unknown>> = {
      'add Task': () => app.addTask({ ...task, id: undefined } as any),
      'edit Task': () => app.updateTask(task as any),
      'complete Task': () => app.completeTask('t1'),
      'report Maintenance issue': () => app.addIssue({ locationId: 'loc1', severity: 'normal', description: 'Leak', status: 'reported' } as any),
      'assign Maintenance issue': () => app.assignIssue!('i1', 'p1'),
      'change Maintenance issue status': () => app.updateIssueStatus('i1', 'triaged'),
      'confirm Booking': () => app.updateBookingStatus('b1', 'confirmed'),
      'check out Booking': () => app.updateBookingStatus('b1', 'checked_out'),
      'cancel Booking': () => app.updateBookingStatus('b1', 'cancelled'),
    };
    const seen: Record<string, boolean> = {};
    for (const [key, run] of Object.entries(actions)) {
      const before = drainCalls;
      await act(async () => { await run(); });
      seen[key] = drainCalls > before;
    }
    expect(seen).toEqual(EXPECTED);
  });
});
