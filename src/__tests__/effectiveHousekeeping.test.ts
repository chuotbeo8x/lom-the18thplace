import { describe, expect, it } from 'vitest';
import { effectiveHousekeepingStatus, type PendingBookingTurnover } from '../services/bookingTurnoverPresentation';

const pending: PendingBookingTurnover = { bookingId: 'b1' };

describe('effective housekeeping status', () => {
  it('shows a room flagged clean as awaiting turnover while its post-checkout cleaning is open', () => {
    expect(effectiveHousekeepingStatus('clean', pending)).toEqual({ status: 'dirty', awaitingTurnover: true });
  });

  it('keeps the stored state otherwise', () => {
    expect(effectiveHousekeepingStatus('clean', null)).toEqual({ status: 'clean', awaitingTurnover: false });
    expect(effectiveHousekeepingStatus('inspecting', pending)).toEqual({ status: 'inspecting', awaitingTurnover: false });
    expect(effectiveHousekeepingStatus('dirty', pending)).toEqual({ status: 'dirty', awaitingTurnover: false });
  });
});
