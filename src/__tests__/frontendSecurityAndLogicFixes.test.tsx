import { describe, expect, it, vi } from 'vitest';
import { validateBookingConflict } from '../services/bookingService';
import { getPendingBookingTurnoverForSpace } from '../services/bookingTurnoverPresentation';
import { InventoryService } from '../services/inventoryService';
import { sanitizeImageUrl } from '../services/imageUrl';
import { scrubBreadcrumb, scrubEvent, scrubText } from '../services/errorReporting';
import { hasPermission } from '../lib/domainLogic';
import { mapActivityRow } from '../repositories/supabase/operationalMappers';
import { SupabaseSpaceActions } from '../repositories/supabase/SupabaseSpaceActions';
import type { Booking, InventoryItem, LocationInventorySetting, MaintenanceIssue, StockBalance, StockLocation } from '../types';

vi.mock('../lib/supabase', () => ({ requireSupabase: vi.fn() }));
const { requireSupabase } = await import('../lib/supabase');
const { isTransientAuthNetworkError, signOutSupabase } = await import('../services/supabaseAuthService');
const { loadSupabaseBootstrap } = await import('../services/supabaseBootstrapService');
import { buildProductionCsp } from '../../vite.config';

describe('Frontend security & logic hardening regressions', () => {
  it('allows metadata-only booking edits during critical maintenance and edits on closed bookings', () => {
    const existing: Booking = {
      id: 'b-1',
      organizationId: 'org-1',
      locationId: 'loc-1',
      spaceIds: ['sp-1'],
      customer: { name: 'Guest', email: 'g@test.com', phone: '0901234567' },
      guestCount: 2,
      startDateTime: '2030-01-01T14:00:00Z',
      endDateTime: '2030-01-03T12:00:00Z',
      type: 'overnight',
      source: 'direct',
      bookingStatus: 'checked_in',
      paymentStatus: 'partial',
      pricing: { baseAmount: 1000, totalAmount: 1000, currency: 'VND' },
      createdBy: 'p-1',
      createdAt: '2030-01-01T00:00:00Z',
      updatedAt: '2030-01-01T00:00:00Z',
    };
    const criticalIssue: MaintenanceIssue = {
      id: 'm-1',
      organizationId: 'org-1',
      locationId: 'loc-1',
      spaceId: 'sp-1',
      reportedBy: 'Staff',
      severity: 'critical',
      description: 'AC leak',
      status: 'in_progress',
      reportedAt: '2030-01-02T00:00:00Z',
    };

    // Metadata-only update (paymentStatus + notes) passes even with open critical issue.
    const metaResult = validateBookingConflict(
      { ...existing, paymentStatus: 'paid', notes: 'Paid at front desk' },
      [existing],
      [criticalIssue],
      existing
    );
    expect(metaResult.hasConflict).toBe(false);

    // Changing dates during critical maintenance is still rejected.
    const dateChange = validateBookingConflict(
      { ...existing, endDateTime: '2030-01-04T12:00:00Z' },
      [existing],
      [criticalIssue],
      existing
    );
    expect(dateChange.hasConflict).toBe(true);

    // Editing a cancelled booking is not blocked by a newer booking on the same dates.
    const replacement: Booking = { ...existing, id: 'b-2', bookingStatus: 'confirmed' };
    const cancelledEdit = validateBookingConflict(
      { ...existing, bookingStatus: 'cancelled', paymentStatus: 'refunded' },
      [replacement],
      [criticalIssue],
      { ...existing, bookingStatus: 'cancelled' }
    );
    expect(cancelledEdit.hasConflict).toBe(false);
  });

  it('uses endDateTime (not startDateTime) when deciding if a checked-out turnover task is older than closedTasksSince', () => {
    const longStay: Booking = {
      id: 'b-long',
      organizationId: 'org-1',
      locationId: 'loc-1',
      spaceIds: ['sp-1'],
      customer: { name: 'Long Guest', email: '', phone: '' },
      guestCount: 1,
      startDateTime: '2026-01-01T14:00:00Z', // > 30 days before closedTasksSince
      endDateTime: '2026-03-10T12:00:00Z',   // AFTER closedTasksSince
      type: 'overnight',
      source: 'direct',
      bookingStatus: 'checked_out',
      paymentStatus: 'paid',
      pricing: { baseAmount: 1000, totalAmount: 1000, currency: 'VND' },
      createdBy: 'p-1',
      createdAt: '2026-01-01T00:00:00Z',
      updatedAt: '2026-03-10T12:00:00Z',
    };

    const pending = getPendingBookingTurnoverForSpace('sp-1', [longStay], [], '2026-02-15T00:00:00Z');
    expect(pending).toEqual({ bookingId: 'b-long', task: undefined });
  });

  it('surfaces worst per-Location stock status in All-Locations view instead of masking stockouts', () => {
    const items: InventoryItem[] = [{
      id: 'item-1', organizationId: 'org-1', categoryId: 'cat-1', name: 'Water', code: 'W1',
      baseUnit: 'chai', minimumStock: 10, active: true, createdAt: '', updatedAt: '',
    }];
    const stockLocs: StockLocation[] = [
      { id: 'sl-a', organizationId: 'org-1', locationId: 'loc-a', name: 'A', code: 'A', active: true, createdAt: '', updatedAt: '' },
      { id: 'sl-b', organizationId: 'org-1', locationId: 'loc-b', name: 'B', code: 'B', active: true, createdAt: '', updatedAt: '' },
    ];
    const balances: StockBalance[] = [
      { id: 'b-a', organizationId: 'org-1', locationId: 'loc-a', inventoryItemId: 'item-1', stockLocationId: 'sl-a', quantity: 500, updatedAt: '' },
      { id: 'b-b', organizationId: 'org-1', locationId: 'loc-b', inventoryItemId: 'item-1', stockLocationId: 'sl-b', quantity: 0, updatedAt: '' },
    ];
    const settings: LocationInventorySetting[] = [
      { id: 's-b', organizationId: 'org-1', locationId: 'loc-b', inventoryItemId: 'item-1', minimumStock: 20, active: true, updatedAt: '' },
    ];

    const summary = InventoryService.calculateItemStockSummary('item-1', undefined, items, balances, stockLocs, settings);
    expect(summary.totalQuantity).toBe(500);
    expect(summary.minimumStock).toBe(30); // 10 (loc-a default) + 20 (loc-b override)
    expect(summary.status).toBe('out_of_stock');
  });

  it('SupabaseSpaceActions.updateStatuses calls only requested status RPC without diffing definition', async () => {
    const rpc = vi.fn(async () => ({ error: null }));
    const single = vi.fn(async () => ({
      data: {
        id: 'sp-1', location_id: 'loc-1', locations: { organization_id: 'org-1' },
        name: 'Room 1', code: 'R1', type: 'bedroom', capacity: 2, images: [], amenities: [],
        operational_status: 'active', occupancy_status: 'vacant', housekeeping_status: 'clean',
        created_at: '', updated_at: '',
      },
      error: null,
    }));
    const from = vi.fn(() => ({ select: () => ({ eq: () => ({ single }) }) }));
    (requireSupabase as any).mockReturnValue({ rpc, from });

    const actions = new SupabaseSpaceActions();
    await actions.updateStatuses('sp-1', undefined, undefined, 'clean');

    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenCalledWith('set_space_housekeeping_status', { p_space_id: 'sp-1', p_status: 'clean' });
    await expect(actions.updateStatuses('sp-1', undefined, 'occupied', undefined)).rejects.toThrow(/Booking lifecycle/);
  });

  it('normalizes null activity description to empty string so ActivityView search never throws', () => {
    const log = mapActivityRow({
      id: 'act-1', organization_id: 'org-1', entity_type: 'asset', entity_id: 'a-1',
      action: 'ASSET_UPDATED', description: null, created_at: '2030-01-01T00:00:00Z',
    });
    expect(log.description).toBe('');
    expect(() => log.description.toLowerCase()).not.toThrow();
  });

  it('falls back to local signOut when offline or global revocation fails', async () => {
    const signOut = vi.fn()
      .mockRejectedValueOnce(new Error('network offline'))
      .mockResolvedValueOnce({ error: null });
    (requireSupabase as any).mockReturnValue({ auth: { signOut } });

    await signOutSupabase();
    expect(signOut).toHaveBeenNthCalledWith(1);
    expect(signOut).toHaveBeenNthCalledWith(2, { scope: 'local' });
  });

  it('verifies session via auth.getUser on bootstrap and clears revoked sessions locally', async () => {
    const signOut = vi.fn(async () => ({ error: null }));
    (requireSupabase as any).mockReturnValue({
      auth: {
        getSession: vi.fn(async () => ({ data: { session: { user: { id: 'u1' } } }, error: null })),
        getUser: vi.fn(async () => ({ data: { user: null }, error: new Error('session revoked') })),
        signOut,
      },
    });

    expect(await loadSupabaseBootstrap()).toEqual({ state: 'signed_out' });
    expect(signOut).toHaveBeenCalledWith({ scope: 'local' });
  });

  it('sanitizes image URLs, scrubs international phones & extra/contexts, and fails closed on empty locations', () => {
    expect(sanitizeImageUrl('https://cdn.example.com/photo.jpg')).toBe('https://cdn.example.com/photo.jpg');
    expect(sanitizeImageUrl('/logo.svg')).toBe('/logo.svg');
    expect(sanitizeImageUrl('javascript:alert(1)')).toBeUndefined();
    expect(sanitizeImageUrl('http://insecure.example.com/x.png')).toBeUndefined();
    expect(sanitizeImageUrl('//evil.example.com/x.png')).toBeUndefined();

    expect(scrubText('Call +1-415-555-2671 or a@b.com')).toBe('Call [phone] or [email]');
    const scrubbed = scrubEvent({
      extra: { contact: 'guest@test.com +44 7700 900077' },
      contexts: { detail: { url: 'https://api.test/bookings?phone=0901234567' } },
      breadcrumbs: [{ category: 'ui.click', message: 'Guest Name' }, { category: 'http', message: 'a@b.com' }],
    });
    expect(scrubbed.extra).toEqual({ contact: '[email] [phone]' });
    expect(scrubbed.contexts).toEqual({ detail: { url: 'https://api.test/bookings' } });
    expect(scrubbed.breadcrumbs).toEqual([{ category: 'http', message: '[email]' }]);
    expect(scrubBreadcrumb({ category: 'navigation', data: { from: '/secret?q=1', to: '/home?x=2', note: 'a@b.com' } })).toEqual({
      category: 'navigation',
      data: { from: undefined, to: '/home', note: '[email]' },
    });

    // Legacy domainLogic.hasPermission must fail closed when assigned locations list is empty.
    expect(hasPermission('reception', 'manage_bookings', [], 'loc-1')).toBe(false);
    expect(hasPermission('reception', 'manage_bookings', ['loc-1'], 'loc-1')).toBe(true);
  });

  it('distinguishes transient network errors from revoked auth sessions on getUser()', async () => {
    expect(isTransientAuthNetworkError({ name: 'AuthRetryableFetchError', message: 'fetch failed' })).toBe(true);
    expect(isTransientAuthNetworkError({ status: 503, message: 'Service Unavailable' })).toBe(true);
    expect(isTransientAuthNetworkError(new TypeError('Failed to fetch'))).toBe(true);
    expect(isTransientAuthNetworkError({ status: 401, code: 'session_not_found', message: 'Invalid JWT' })).toBe(false);
    expect(isTransientAuthNetworkError({ name: 'AuthSessionMissingError', message: 'Auth session missing' })).toBe(false);

    // Transient offline/5xx error throws for Retry WITHOUT wiping local credentials.
    const signOut = vi.fn(async () => ({ error: null }));
    const networkErr = Object.assign(new Error('Failed to fetch'), { name: 'AuthRetryableFetchError', status: 0 });
    (requireSupabase as any).mockReturnValue({
      auth: {
        getSession: vi.fn(async () => ({ data: { session: { user: { id: 'u1' } } }, error: null })),
        getUser: vi.fn(async () => ({ data: { user: null }, error: networkErr })),
        signOut,
      },
    });
    await expect(loadSupabaseBootstrap()).rejects.toThrow('Failed to fetch');
    expect(signOut).not.toHaveBeenCalled();
  });

  it('builds dynamic production CSP including custom Supabase and Sentry origins safely', () => {
    const csp = buildProductionCsp({
      VITE_SUPABASE_URL: 'https://api.custom-lom.vn',
      VITE_SENTRY_DSN: 'https://abc123@sentry.custom-lom.vn/42',
    });
    expect(csp).toContain('https://api.custom-lom.vn');
    expect(csp).toContain('wss://api.custom-lom.vn');
    expect(csp).toContain('https://sentry.custom-lom.vn');

    const localCsp = buildProductionCsp({
      VITE_SUPABASE_URL: 'http://127.0.0.1:54321',
      VITE_SENTRY_DSN: 'javascript:alert(1)',
    });
    expect(localCsp).toContain('http://127.0.0.1:54321');
    expect(localCsp).toContain('ws://127.0.0.1:54321');
    expect(localCsp).not.toContain('javascript:');
  });
});
