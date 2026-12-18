import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SupabaseAppProvider } from '../context/SupabaseAppProvider';
import { loadSupabaseBootstrap } from '../services/supabaseBootstrapService';
import { subscribeSupabaseAuth } from '../services/supabaseAuthService';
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
let handlers: Record<string, () => void>;

const task = (id: string) => ({ id, title: id });
const ready = (userId = 'one', tasks = [task('t-initial')], bookings: any[] = []) => ({ state: 'ready' as const, data: {
  userId,
  organization: { id: `org-${userId}`, name: `Org ${userId}` },
  membership: { id: userId, roles: ['owner'], assignedLocationIds: [], personId: userId },
  person: { id: userId, name: userId, roles: ['owner'], assignedLocationIds: [] },
  people: [], locations: [], spaces: [], bookings, tasks, assets: [], maintenanceIssues: [], activityLogs: [],
  inventoryCategories: [], inventoryItems: [], stockLocations: [], stockBalances: [], stockMovements: [], locationInventorySettings: [],
} } as any);

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}

let app: ReturnType<typeof useApp>;
function Consumer() {
  app = useApp();
  return <span>{`${app.organization.name}|tasks:${app.tasks.map((t) => t.id).join(',')}|bookings:${app.bookings.length}`}</span>;
}
const text = () => JSON.stringify(tree!.toJSON());
async function tick(ms: number) { await act(async () => { vi.advanceTimersByTime(ms); }); }
async function flush() { await act(async () => { await Promise.resolve(); }); }
async function change(...tables: string[]) { await act(async () => { for (const table of tables) handlers[table](); }); await tick(80); }

async function mountReady(userId = 'one') {
  await act(async () => { tree = create(<SupabaseAppProvider><Consumer /></SupabaseAppProvider>); });
  await act(async () => { auth('SIGNED_IN', { user: { id: userId } as any, session: null }); });
  await tick(0);
}

beforeEach(() => {
  vi.useFakeTimers(); vi.clearAllMocks(); handlers = {};
  (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
  (globalThis as any).window = new EventTarget();
  (globalThis as any).document = Object.assign(new EventTarget(), { visibilityState: 'visible' });
  mocked(subscribeSupabaseAuth).mockImplementation((callback) => { auth = callback; return () => {}; });
  mocked(loadSupabaseBootstrap).mockResolvedValue(ready());
  const client = {
    channel: vi.fn(() => {
      const channel: any = {
        on: vi.fn((_type: string, filter: { table: string }, handler: () => void) => { handlers[filter.table] = handler; return channel; }),
        subscribe: vi.fn(),
      };
      return channel;
    }),
    removeChannel: vi.fn(),
    from: vi.fn(() => {
      const query: any = { select: () => query, eq: () => query, maybeSingle: async () => ({ data: null, error: null }) };
      return query;
    }),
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

describe('Realtime slice refresh', () => {
  it('re-reads only the affected dataset instead of the whole bootstrap', async () => {
    await mountReady();
    mocked(loadDataSlices).mockResolvedValue({ tasks: [task('t-initial'), task('t-new')] });
    await change('task_checklist_items');
    await flush();
    expect(loadDataSlices).toHaveBeenCalledWith('org-one', ['tasks'], expect.objectContaining({
      activityLimit: 100, stockMovementLimit: 200, bookingFrom: expect.any(String), closedTasksSince: expect.any(String),
    }));
    expect(loadSupabaseBootstrap).toHaveBeenCalledTimes(1);
    expect(text()).toContain('tasks:t-initial,t-new');
  });

  it('coalesces a burst into one read of the union of affected datasets', async () => {
    await mountReady();
    mocked(loadDataSlices).mockResolvedValue({ tasks: [], bookings: [{ id: 'b' }], spaces: [] });
    await change('bookings', 'space_reservations', 'spaces', 'tasks');
    await flush();
    expect(loadDataSlices).toHaveBeenCalledTimes(1);
    expect(mocked(loadDataSlices).mock.calls[0][1]).toEqual(['bookings', 'spaces', 'tasks']);
    expect(text()).toContain('bookings:1');
  });

  it('re-reads everything when identity or authority tables change', async () => {
    await mountReady();
    for (const table of ['organizations', 'organization_memberships', 'membership_locations', 'locations', 'people']) {
      const before = mocked(loadSupabaseBootstrap).mock.calls.length;
      await change(table, 'tasks');
      await flush();
      expect(mocked(loadSupabaseBootstrap).mock.calls.length).toBe(before + 1);
    }
    expect(loadDataSlices).not.toHaveBeenCalled();
  });

  it('never lets an older full read overwrite a newer slice that finished first', async () => {
    await mountReady();
    const full = deferred<any>();
    mocked(loadSupabaseBootstrap).mockImplementationOnce(() => full.promise);
    await change('organizations');            // full read starts first (older)
    const slice = deferred<any>();
    mocked(loadDataSlices).mockImplementationOnce(() => slice.promise);
    await change('tasks');                    // slice read starts later (newer)

    await act(async () => { slice.resolve({ tasks: [task('t-newer')] }); });
    expect(text()).toContain('tasks:t-newer');
    await act(async () => { full.resolve(ready('one', [task('t-older')], [{ id: 'b' }])); });
    expect(text()).toContain('tasks:t-newer');   // newer slice kept
    expect(text()).toContain('bookings:1');      // other datasets from the full read applied
  });

  it('never lets an older slice overwrite a newer full read', async () => {
    await mountReady();
    const slice = deferred<any>();
    mocked(loadDataSlices).mockImplementationOnce(() => slice.promise);
    await change('tasks');                    // slice read starts first (older)
    mocked(loadSupabaseBootstrap).mockResolvedValueOnce(ready('one', [task('t-full-newer')]));
    await change('organizations');            // full read starts later (newer)
    await flush();
    expect(text()).toContain('tasks:t-full-newer');
    await act(async () => { slice.resolve({ tasks: [task('t-slice-older')] }); });
    expect(text()).toContain('tasks:t-full-newer');
  });

  it('discards a slice loaded for a previous account', async () => {
    await mountReady('one');
    const slice = deferred<any>();
    mocked(loadDataSlices).mockImplementationOnce(() => slice.promise);
    await change('tasks');
    mocked(loadSupabaseBootstrap).mockResolvedValue(ready('two', [task('t-two')]));
    await act(async () => { auth('SIGNED_IN', { user: { id: 'two' } as any, session: null }); });
    await tick(0);
    expect(text()).toContain('Org two');
    await act(async () => { slice.resolve({ tasks: [task('t-from-account-one')] }); });
    expect(text()).toContain('tasks:t-two');
    expect(text()).not.toContain('t-from-account-one');
  });

  it('falls back to a full read when a partial read fails', async () => {
    await mountReady();
    mocked(loadDataSlices).mockRejectedValueOnce(new Error('network'));
    mocked(loadSupabaseBootstrap).mockResolvedValueOnce(ready('one', [task('t-recovered')]));
    await change('tasks');
    await flush(); await flush();
    expect(loadSupabaseBootstrap).toHaveBeenCalledTimes(2);
    expect(text()).toContain('tasks:t-recovered');
  });
});

describe('Bounded history', () => {
  const day = (offset: number) => new Date(Date.now() + offset * 86400000).toISOString();

  it('loads bookings 30 days back to 180 days ahead by default and widens on request', async () => {
    await mountReady();
    const range = app.bookingRange!;
    expect(new Date(range.from).getTime()).toBeLessThanOrEqual(Date.now() - 30 * 86400000);
    expect(new Date(range.to).getTime()).toBeGreaterThanOrEqual(Date.now() + 180 * 86400000);

    await act(async () => { await app.ensureBookingRange!(day(-5), day(5)); });
    expect(loadDataSlices).not.toHaveBeenCalled();           // already covered

    mocked(loadDataSlices).mockResolvedValue({ bookings: [{ id: 'old' }] });
    await act(async () => { await app.ensureBookingRange!(day(-120), day(-90)); });
    expect(mocked(loadDataSlices).mock.calls[0][1]).toEqual(['bookings', 'bookingPayments']);
    const options = mocked(loadDataSlices).mock.calls[0][2];
    expect(new Date(options.bookingFrom).getTime()).toBeLessThanOrEqual(new Date(day(-120)).getTime());
    expect(options.bookingTo).toBe(range.to);                 // the window only grows
    expect(app.bookingRange!.from).toBe(options.bookingFrom);
    expect(text()).toContain('bookings:1');
  });

  it('pages activity and stock movements with load more', async () => {
    const logs = Array.from({ length: 100 }, (_, i) => ({ id: `a${i}` }));
    mocked(loadSupabaseBootstrap).mockResolvedValue({ ...ready(), data: { ...ready().data, activityLogs: logs } });
    await mountReady();
    expect(app.hasMoreActivity).toBe(true);
    expect(app.hasMoreStockMovements).toBe(false);

    mocked(loadDataSlices).mockResolvedValue({ activityLogs: logs.slice(0, 150) });
    await act(async () => { await app.loadMoreActivity!(); });
    expect(mocked(loadDataSlices).mock.calls[0][1]).toEqual(['activityLogs']);
    expect(mocked(loadDataSlices).mock.calls[0][2].activityLimit).toBe(200);
    expect(app.hasMoreActivity).toBe(false);

    mocked(loadDataSlices).mockResolvedValue({ stockMovements: [] });
    await act(async () => { await app.loadMoreStockMovements!(); });
    expect(mocked(loadDataSlices).mock.calls[1][2].stockMovementLimit).toBe(400);
  });

  it('starts a different account from the default bounds', async () => {
    await mountReady('one');
    mocked(loadDataSlices).mockResolvedValue({ activityLogs: [] });
    await act(async () => { await app.loadMoreActivity!(); });
    mocked(loadSupabaseBootstrap).mockResolvedValue(ready('two'));
    await act(async () => { auth('SIGNED_IN', { user: { id: 'two' } as any, session: null }); });
    await tick(0);
    expect(mocked(loadSupabaseBootstrap).mock.calls.at(-1)![0].activityLimit).toBe(100);
  });
});
