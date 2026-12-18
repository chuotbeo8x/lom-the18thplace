// Round 4 of the matrix test plan, app side: reports load the whole period they show,
// and a Location cannot be saved with a check-out later than its check-in.
import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../lib/supabase', () => ({ requireSupabase: vi.fn() }));
const { requireSupabase } = await import('../lib/supabase');
const rpc = vi.fn();

import { AppContext, type AppContextType } from '../context/AppContext';
import { FinanceReportsView } from '../components/views/FinanceReportsView';
import { LocationsView } from '../components/views/LocationsView';
import { SupabaseOperationalReader } from '../repositories/supabase/SupabaseOperationalReader';
import { loadDataSlices } from '../services/dataSliceLoader';
import {
  BOOKING_RANGE_SLICES,
  defaultReadExtent,
  extendStockMovementsSince,
  resolveReadOptions,
} from '../services/dataSlices';
import { REPORT_HISTORY_START, presetLoadRange } from '../services/financeReportRange';
import { stayTimesInOrder } from '../services/bookingDefaults';
import { localizeAppError } from '../services/errorLocalization';
import { vi as locale } from '../locales/vi';

const originalWindow = (globalThis as any).window;
const originalDocument = (globalThis as any).document;
const originalAct = (globalThis as any).IS_REACT_ACT_ENVIRONMENT;

beforeAll(() => {
  (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
  (globalThis as any).window = { addEventListener() {}, removeEventListener() {} };
  (globalThis as any).document = { body: { style: { overflow: '' } } };
});

afterAll(() => {
  for (const [key, value] of [
    ['window', originalWindow],
    ['document', originalDocument],
    ['IS_REACT_ACT_ENVIRONMENT', originalAct],
  ]) {
    if (value === undefined) delete (globalThis as any)[key];
    else (globalThis as any)[key] = value;
  }
});

beforeEach(() => {
  rpc.mockReset();
  (requireSupabase as any).mockReturnValue({ rpc });
});

async function render(node: React.ReactNode, value: AppContextType): Promise<ReactTestRenderer> {
  let tree!: ReactTestRenderer;
  await act(async () => {
    tree = create(<AppContext.Provider value={value}>{node}</AppContext.Provider>);
  });
  return tree;
}

const owner = {
  id: 'own-1', organizationId: 'org-1', name: 'Owner', email: '', phone: '', roles: ['owner'],
  assignedLocationIds: ['loc-1'], status: 'active', createdAt: '', updatedAt: '',
} as any;

describe('Report periods (break point 4)', () => {
  it('"All" loads from the start of history, not just the last year', () => {
    const now = new Date('2026-12-18T08:00:00Z');
    expect(presetLoadRange('all', now)).toEqual({ from: REPORT_HISTORY_START, to: now.toISOString() });
    const month = presetLoadRange('this_month', now);
    expect(new Date(month.from).getDate()).toBe(1);
    expect(month.to > now.toISOString()).toBe(true);
  });

  it('widening the booking window reloads payments too', () => {
    expect(BOOKING_RANGE_SLICES).toEqual(['bookings', 'bookingPayments']);
  });

  it('stock movements can be widened back to a date, once', () => {
    const extent = defaultReadExtent();
    const wider = extendStockMovementsSince(extent, '2026-11-15T10:00:00Z')!;
    expect(wider.stockMovementsSince).toBe('2026-11-15T00:00:00.000Z');
    expect(resolveReadOptions(wider).stockMovementsSince).toBe('2026-11-15T00:00:00.000Z');
    expect(extendStockMovementsSince(wider, '2026-12-01T00:00:00Z')).toBeNull();
    expect(extendStockMovementsSince(wider, '2026-10-01T00:00:00Z')?.stockMovementsSince).toBe('2026-10-01T00:00:00.000Z');
  });

  it('payments and stock movements are read for the window the app holds', async () => {
    rpc.mockResolvedValue({ data: [], error: null });
    const options = { ...resolveReadOptions(defaultReadExtent()), stockMovementsSince: '2026-11-01T00:00:00.000Z' };
    await loadDataSlices('org-1', ['bookingPayments', 'stockMovements'], options);
    expect(rpc).toHaveBeenCalledWith('read_booking_payments_window_for_app', {
      p_organization_id: 'org-1', p_from: options.bookingFrom, p_to: options.bookingTo,
    });
    expect(rpc).toHaveBeenCalledWith('read_stock_movements_since_for_app', {
      p_organization_id: 'org-1', p_limit: options.stockMovementLimit, p_since: '2026-11-01T00:00:00.000Z',
    });
  });

  it('falls back to the older reads while the new database functions are not deployed', async () => {
    const missing = { data: null, error: { code: 'PGRST202', message: 'not found' } };
    rpc.mockImplementation(async (name: string) =>
      name.endsWith('_window_for_app') || name.endsWith('_since_for_app')
        ? missing
        : { data: [{ id: 'p1', booking_id: 'b1', type: 'deposit', amount: 1, received_at: '2026-12-01T00:00:00Z' }], error: null });
    const payments = await SupabaseOperationalReader.bookingPayments('org-1', { from: 'a', to: 'b' });
    expect(payments).toHaveLength(1);
    expect(rpc).toHaveBeenLastCalledWith('read_booking_payments_for_app', { p_organization_id: 'org-1' });
    await SupabaseOperationalReader.recentStockMovements('org-1', 200, '2026-11-01T00:00:00Z');
    expect(rpc).toHaveBeenLastCalledWith('read_stock_movements_recent_for_app', { p_organization_id: 'org-1', p_limit: 200 });
  });

  it('other read errors are not hidden by the fallback', async () => {
    rpc.mockResolvedValue({ data: null, error: { code: '42501', message: 'permission denied' } });
    await expect(SupabaseOperationalReader.bookingPayments('org-1', { from: 'a', to: 'b' })).rejects.toMatchObject({ code: '42501' });
  });

  it('the finance screen loads the chosen period, including the inventory reconciliation', async () => {
    const ensureBookingRange = vi.fn(async () => {});
    const ensureStockMovementsSince = vi.fn(async () => {});
    const ctx = {
      organization: { id: 'org-1', name: 'Org', code: 'org' }, currentUser: owner, locations: [], spaces: [], people: [owner],
      bookings: [], bookingPayments: [], maintenanceIssues: [], assets: [], inventoryItems: [], stockMovements: [],
      tasks: [], activityLogs: [], inventoryCategories: [], stockLocations: [], stockBalances: [], locationInventorySettings: [],
      currentLocationId: null, ensureBookingRange, ensureStockMovementsSince,
      recordBookingPayment: vi.fn(), updateMaintenanceCost: vi.fn(),
    } as unknown as AppContextType;
    const tree = await render(<FinanceReportsView />, ctx);

    // This month: bookings are already in the default window; stock movements are read back to the 1st.
    expect(ensureBookingRange).not.toHaveBeenCalled();
    expect(ensureStockMovementsSince).toHaveBeenCalledWith(presetLoadRange('this_month').from);

    const select = tree.root.findAll((n) => n.props['aria-label'] === locale.screens.finance.khoangThoiGian && typeof n.props.onChange === 'function')[0];
    await act(async () => select.props.onChange('all'));
    expect(ensureBookingRange).toHaveBeenLastCalledWith(REPORT_HISTORY_START, expect.any(String));
    expect(ensureStockMovementsSince).toHaveBeenLastCalledWith(REPORT_HISTORY_START);
    await act(async () => tree.unmount());
  });
});

describe('Check-in and check-out times (break point 8)', () => {
  it('check-out must be no later than check-in, with the same defaults as the database', () => {
    expect(stayTimesInOrder('14:00', '12:00')).toBe(true);
    expect(stayTimesInOrder('12:00', '12:00')).toBe(true);
    expect(stayTimesInOrder('11:00', '14:00')).toBe(false);
    expect(stayTimesInOrder(undefined, undefined)).toBe(true);
    expect(stayTimesInOrder('10:00', undefined)).toBe(false);
  });

  it('the database refusal reads as a plain message', () => {
    expect(localizeAppError(new Error('new row for relation "locations" violates check constraint "locations_check_out_not_after_check_in"')))
      .toBe(locale.messages.stayTimesReversed);
  });

  it('the Location form says why and does not save reversed times', async () => {
    const addLocation = vi.fn(async () => {});
    const ctx = {
      organization: { id: 'org-1', name: 'Org', code: 'org' }, currentUser: owner,
      locations: [], spaces: [], people: [], bookings: [], currentLocationId: null, addLocation,
    } as unknown as AppContextType;
    const tree = await render(<LocationsView onOpenWorkspace={() => {}} />, ctx);
    await act(async () => tree.root.findAllByType('button')[0].props.onClick());
    const inputs = () => tree.root.findAllByType('input');
    await act(async () => inputs()[1].props.onChange({ target: { value: 'Location' } }));
    await act(async () => inputs()[2].props.onChange({ target: { value: 'code' } }));
    const [checkIn, checkOut] = inputs().filter((input) => input.props.type === 'time');
    await act(async () => checkIn.props.onChange({ target: { value: '11:00' } }));
    await act(async () => checkOut.props.onChange({ target: { value: '14:00' } }));
    await act(async () => tree.root.findByType('form').props.onSubmit({ preventDefault() {} }));

    expect(addLocation).not.toHaveBeenCalled();
    expect(tree.root.findAll((n) => n.children.includes(locale.messages.stayTimesReversed)).length).toBeGreaterThan(0);
    await act(async () => tree.unmount());
  });
});
