import { describe, expect, it } from 'vitest';
import { getLocalizedStatus } from '../locales/vi';
import type {
  AssetCondition, BookingStatus, IssueSeverity, IssueStatus, PaymentStatus, PersonRole, PersonStatus,
  SpaceHousekeepingStatus, SpaceOccupancyStatus, SpaceOperationalStatus, StockMovementType, TaskPriority, TaskStatus,
} from '../types';

// Record<Enum, true> fails to compile when a new enum value is added without being listed here,
// and the test fails if a listed value has no Vietnamese label (Badge would show the raw value).
const BOOKING: Record<BookingStatus, true> = { draft: true, inquiry: true, pending: true, confirmed: true, checked_in: true, checked_out: true, cancelled: true, no_show: true };
const PAYMENT: Record<PaymentStatus, true> = { unpaid: true, partial: true, paid: true, refunded: true };
const TASK: Record<TaskStatus, true> = { todo: true, in_progress: true, blocked: true, completed: true, cancelled: true };
const PRIORITY: Record<TaskPriority, true> = { low: true, normal: true, high: true, urgent: true };
const SEVERITY: Record<IssueSeverity, true> = { low: true, normal: true, high: true, critical: true };
const ISSUE: Record<IssueStatus, true> = { reported: true, triaged: true, assigned: true, in_progress: true, resolved: true, closed: true };
const OPERATIONAL: Record<SpaceOperationalStatus, true> = { active: true, maintenance: true, unavailable: true };
const OCCUPANCY: Record<SpaceOccupancyStatus, true> = { vacant: true, reserved: true, occupied: true };
const HOUSEKEEPING: Record<SpaceHousekeepingStatus, true> = { clean: true, dirty: true, inspecting: true };
const ASSET: Record<AssetCondition, true> = { good: true, needs_attention: true, damaged: true, lost: true, disposed: true };
const PERSON: Record<PersonStatus, true> = { active: true, inactive: true, on_leave: true };
const MOVEMENT: Record<StockMovementType, true> = { stock_in: true, stock_out: true, transfer: true, consumption: true, adjustment_in: true, adjustment_out: true, damaged: true, lost: true };
const ROLE: Record<PersonRole, true> = { owner: true, admin: true, location_manager: true, reception: true, housekeeping: true, maintenance: true, security: true, accountant: true, collaborator: true };

describe('status localisation', () => {
  const groups = { BOOKING, PAYMENT, TASK, PRIORITY, SEVERITY, ISSUE, OPERATIONAL, OCCUPANCY, HOUSEKEEPING, ASSET, PERSON, MOVEMENT, ROLE };
  for (const [group, values] of Object.entries(groups)) {
    it(`labels every ${group.toLowerCase()} value in Vietnamese`, () => {
      for (const value of Object.keys(values)) {
        const label = getLocalizedStatus(value);
        // getLocalizedStatus falls back to the raw value with "_" replaced by spaces.
        expect(label, value).not.toBe(value.replace(/_/g, ' '));
        expect(label.trim().length, value).toBeGreaterThan(0);
      }
    });
  }
});
