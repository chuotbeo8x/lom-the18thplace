import { beforeEach, describe, expect, it, vi } from 'vitest';
import { requireSupabase } from '../lib/supabase';
import { SupabaseBookingRepository } from '../repositories/supabase/SupabaseBookingRepository';
import { logActivity } from '../services/supabaseOperationalActions';

vi.mock('../lib/supabase', () => ({ requireSupabase: vi.fn() }));
const mocked = <T,>(value: T) => value as T & ReturnType<typeof vi.fn>;

const bookingInput = {
  organizationId: 'org-1',
  locationId: 'loc-a',
  spaceIds: ['space-a'],
  customer: { name: 'Guest', email: '', phone: '', identification: '' },
  guestCount: 2,
  startDateTime: '2026-09-10T07:00:00.000Z',
  endDateTime: '2026-09-11T05:00:00.000Z',
  type: 'overnight',
  source: 'direct',
  bookingStatus: 'pending',
  paymentStatus: 'unpaid',
  pricing: { baseAmount: 1000, cleaningFee: 100, totalAmount: 1100, currency: 'VND' },
  depositAmount: 0,
  notes: '',
  specialRequests: '',
  createdBy: 'person-owner',
} as any;

describe('Phase 5 mutation convergence', () => {
  beforeEach(() => {
    mocked(requireSupabase).mockReset();
    vi.restoreAllMocks();
  });

  it('keeps a trusted Booking create committed when the immediate read-after-write reload fails', async () => {
    const maybeSingle = vi.fn().mockResolvedValue({
      data: null,
      error: { message: 'read-after-write unavailable' },
    });
    const eq = vi.fn(() => ({ maybeSingle }));
    const select = vi.fn(() => ({ eq }));
    const from = vi.fn(() => ({ select }));
    const rpc = vi.fn().mockResolvedValue({ data: 'booking-committed', error: null });
    mocked(requireSupabase).mockReturnValue({ rpc, from } as any);
    vi.spyOn(console, 'warn').mockImplementation(() => {});

    const result = await new SupabaseBookingRepository().createWithConcurrencyCheck(bookingInput);

    expect(result).toEqual({ success: true });
    expect(rpc).toHaveBeenCalledWith('create_booking_with_spaces', expect.any(Object));
    expect(from).toHaveBeenCalledWith('bookings');
    expect(maybeSingle).toHaveBeenCalledOnce();
  });

  it('does not convert a committed direct-table mutation into failure when its auxiliary activity append fails', async () => {
    const rpc = vi.fn().mockResolvedValue({
      data: null,
      error: { message: 'activity append unavailable' },
    });
    mocked(requireSupabase).mockReturnValue({ rpc } as any);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});

    await expect(logActivity({
      organizationId: 'org-1',
      locationId: 'loc-a',
      entityType: 'asset',
      entityId: 'asset-1',
      action: 'ASSET_UPDATED',
      description: 'Updated asset',
    })).resolves.toBe('');

    expect(rpc).toHaveBeenCalledWith('log_activity', expect.objectContaining({
      p_organization_id: 'org-1',
      p_location_id: 'loc-a',
      p_entity_id: 'asset-1',
    }));
    expect(warn).toHaveBeenCalledOnce();
  });
});
