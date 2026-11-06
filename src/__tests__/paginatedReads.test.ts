import { beforeEach, describe, expect, it, vi } from 'vitest';

// Fake PostgREST: honours select count, eq, order and range, and truncates every
// response at `maxRows` exactly like a Supabase project's `max_rows` setting.
const server = { maxRows: 1000, tables: {} as Record<string, Record<string, any>[]>, requests: 0, orFilters: [] as string[], rpc: vi.fn() };

function query(table: string) {
  const state: { count: boolean; orders: Array<[string, boolean]>; from: number; to: number } = {
    count: false, orders: [], from: 0, to: Number.MAX_SAFE_INTEGER,
  };
  const builder: any = {
    select(_columns: string, options?: { count?: string }) { state.count = options?.count === 'exact'; return builder; },
    eq() { return builder; },
    or(expression: string) { server.orFilters.push(expression); return builder; },
    order(column: string, options?: { ascending?: boolean }) { state.orders.push([column, options?.ascending !== false]); return builder; },
    range(from: number, to: number) { state.from = from; state.to = to; return builder; },
    then(resolve: (value: unknown) => unknown, reject: (reason: unknown) => unknown) {
      server.requests++;
      const all = [...(server.tables[table] ?? [])].sort((a, b) => {
        for (const [column, ascending] of state.orders) {
          if (a[column] < b[column]) return ascending ? -1 : 1;
          if (a[column] > b[column]) return ascending ? 1 : -1;
        }
        return 0;
      });
      const wanted = all.slice(state.from, state.to + 1);
      return Promise.resolve({
        data: wanted.slice(0, server.maxRows), error: null, count: state.count ? all.length : null,
      }).then(resolve, reject);
    },
  };
  return builder;
}

vi.mock('../lib/supabase', () => ({ requireSupabase: () => ({ from: (table: string) => query(table), rpc: (...args: any[]) => server.rpc(...args) }) }));

const { fetchAllRows } = await import('../repositories/supabase/fetchAllRows');
const { SupabaseOperationalReader } = await import('../repositories/supabase/SupabaseOperationalReader');
const { SupabaseSpaceReader } = await import('../repositories/supabase/SupabaseSpaceReader');
const { SupabaseBookingRepository } = await import('../repositories/supabase/SupabaseBookingRepository');
const { resolveReadOptions, extendBookingRange, defaultReadExtent } = await import('../services/dataSlices');

const pad = (n: number) => String(n).padStart(5, '0');
const task = (n: number) => ({
  id: `task-${pad(n)}`, location_id: 'loc', title: `Task ${n}`, type: 'housekeeping', priority: 'normal',
  status: n < 2000 ? 'done' : 'todo', due_at: `2026-01-01T00:00:00.000Z+${pad(n)}`,
  created_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-01T00:00:00Z',
  locations: { organization_id: 'org' }, task_checklist_items: [],
});

beforeEach(() => {
  server.maxRows = 1000;
  server.requests = 0;
  server.tables = {};
  server.orFilters = [];
  server.rpc = vi.fn();
});

describe('paginated list reads (PostgREST max_rows)', () => {
  it('returns every task beyond the 1000-row cap, including the latest-due upcoming work', async () => {
    server.tables.tasks = Array.from({ length: 2500 }, (_, i) => task(i));
    const tasks = await SupabaseOperationalReader.tasks('org');
    expect(tasks).toHaveLength(2500);
    expect(tasks.at(-1)?.id).toBe('task-02499');
    expect(tasks.filter((t) => t.status === 'todo')).toHaveLength(500);
    expect(server.requests).toBe(3);
  });

  it('still reads everything when the server cap is lower than the page size', async () => {
    server.maxRows = 400;
    server.tables.tasks = Array.from({ length: 1500 }, (_, i) => task(i));
    expect(await SupabaseOperationalReader.tasks('org')).toHaveLength(1500);
  });

  it('reads stock balances keyed by their composite primary key', async () => {
    server.tables.stock_balances = Array.from({ length: 1200 }, (_, i) => ({
      inventory_item_id: `item-${pad(i)}`, stock_location_id: 'store', quantity: i, updated_at: '2026-01-01T00:00:00Z',
      stock_locations: { location_id: 'loc', locations: { organization_id: 'org' } },
    }));
    const balances = await SupabaseOperationalReader.stockBalances('org');
    expect(balances).toHaveLength(1200);
    expect(new Set(balances.map((b) => b.id)).size).toBe(1200);
  });

  it('reads all spaces of a large organization', async () => {
    server.tables.spaces = Array.from({ length: 1100 }, (_, i) => ({
      id: `space-${pad(i)}`, location_id: 'loc', name: `Room ${pad(i)}`, locations: { organization_id: 'org' },
    }));
    expect(await new SupabaseSpaceReader().getAll('org')).toHaveLength(1100);
  });

  it('uses a single request for small lists', async () => {
    server.tables.tasks = Array.from({ length: 3 }, (_, i) => task(i));
    expect(await SupabaseOperationalReader.tasks('org')).toHaveLength(3);
    expect(server.requests).toBe(1);
  });

  it('de-duplicates a row that shifts across a page boundary and surfaces errors', async () => {
    const pages = [
      { data: [{ id: 'a' }, { id: 'b' }], error: null, count: 3 },
      { data: [{ id: 'b' }, { id: 'c' }], error: null, count: null },
    ];
    let call = 0;
    const rows = await fetchAllRows(() => Promise.resolve(pages[call++]), (row) => row.id);
    expect(rows.map((row) => row.id)).toEqual(['a', 'b', 'c']);

    const failure = new Error('network');
    await expect(fetchAllRows(() => Promise.resolve({ data: null, error: failure }), (row) => row.id)).rejects.toBe(failure);
  });
});

describe('bounded history reads', () => {
  it('reads all open tasks and only recently closed ones', async () => {
    server.tables.tasks = [task(1)];
    await SupabaseOperationalReader.tasks('org', '2026-10-07T00:00:00.000Z');
    expect(server.orFilters).toEqual(['status.in.(todo,in_progress,blocked),updated_at.gte.2026-10-07T00:00:00.000Z']);
  });

  it('reads the newest N activity entries, past the server cap when N is larger', async () => {
    server.tables.activity_logs = Array.from({ length: 1500 }, (_, i) => ({ id: `log-${pad(i)}`, created_at: `2026-01-01T${pad(i)}` }));
    const newest = await SupabaseOperationalReader.activity('org', 150);
    expect(newest).toHaveLength(150);
    expect(newest[0].id).toBe('log-01499');
    expect(await SupabaseOperationalReader.activity('org', 1200)).toHaveLength(1200);
  });

  it('falls back to the full booking reader while the windowed RPC is not deployed', async () => {
    server.rpc.mockImplementation(async (name: string) => name === 'read_bookings_window_for_app'
      ? { data: null, error: { code: 'PGRST202', message: 'Could not find the function' } }
      : { data: [{ id: 'b1', location_id: 'loc', start_at: '2026-01-01', end_at: '2026-01-02', space_reservations: [] }], error: null });
    const bookings = await new SupabaseBookingRepository().getWindow('org', '2026-01-01', '2026-02-01');
    expect(server.rpc.mock.calls.map((call: any[]) => call[0])).toEqual(['read_bookings_window_for_app', 'read_bookings_for_app']);
    expect(bookings.map((b) => b.id)).toEqual(['b1']);
  });

  it('does not hide other RPC errors behind the fallback', async () => {
    server.rpc.mockResolvedValue({ data: null, error: { code: '42501', message: 'permission denied' } });
    await expect(new SupabaseBookingRepository().getWindow('org', '2026-01-01', '2026-02-01')).rejects.toMatchObject({ code: '42501' });
  });

  it('falls back to the full movement reader and keeps the newest N', async () => {
    server.rpc.mockImplementation(async (name: string) => name === 'read_stock_movements_recent_for_app'
      ? { data: null, error: { code: 'PGRST202' } }
      : { data: Array.from({ length: 5 }, (_, i) => ({ id: `m${i}`, quantity: 1, type: 'stock_in' })), error: null });
    expect((await SupabaseOperationalReader.recentStockMovements('org', 2)).map((m) => m.id)).toEqual(['m0', 'm1']);
  });

  it('computes day-aligned default windows and only ever widens them', () => {
    const now = new Date('2026-11-06T13:45:00Z');
    const options = resolveReadOptions(defaultReadExtent(), now);
    expect(options.bookingFrom).toBe('2026-10-07T00:00:00.000Z');
    expect(options.bookingTo).toBe('2027-05-05T23:59:59.999Z');
    expect(options.closedTasksSince).toBe('2026-10-07T00:00:00.000Z');
    expect(extendBookingRange(defaultReadExtent(), options, '2026-11-01', '2026-12-01')).toBeNull();
    const wider = extendBookingRange(defaultReadExtent(), options, '2026-06-15T10:00:00Z', '2026-06-20')!;
    expect(wider.bookingFrom).toBe('2026-06-15T00:00:00.000Z');
    expect(wider.bookingTo).toBe(options.bookingTo);
    expect(resolveReadOptions(wider, now).bookingFrom).toBe('2026-06-15T00:00:00.000Z');
  });
});
