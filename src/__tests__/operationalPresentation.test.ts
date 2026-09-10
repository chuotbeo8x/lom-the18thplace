import { describe, expect, it } from 'vitest';
import type { Booking, MaintenanceIssue, Task } from '../types';
import { mapTaskRow } from '../repositories/supabase/operationalMappers';
import {
  bookingCoversCalendarDate,
  dateTimeLocalToISOString,
  formatOperationalDate,
  getCalendarBookingsForSpaceDate,
  isBookingArrivalForOperationalDay,
  isBookingDepartureForOperationalDay,
  isOpenMaintenanceIssue,
  isTaskDueByOperationalDay,
  isTaskOverdue,
  toDateTimeLocalValue,
} from '../services/operationalPresentation';

const booking = (overrides: Partial<Booking> = {}): Booking => ({
  id: 'booking-1',
  organizationId: 'org-1',
  locationId: 'loc-1',
  spaceIds: ['space-1'],
  customer: { name: 'Guest', email: '', phone: '' },
  guestCount: 2,
  startDateTime: '2026-09-10T07:00:00.000Z',
  endDateTime: '2026-09-10T17:00:00.000Z',
  type: 'overnight',
  source: 'direct',
  bookingStatus: 'confirmed',
  paymentStatus: 'unpaid',
  pricing: { baseAmount: 100, totalAmount: 100, currency: 'USD' },
  createdBy: 'person-1',
  createdAt: '2026-09-01T00:00:00.000Z',
  updatedAt: '2026-09-01T00:00:00.000Z',
  ...overrides,
});

const task = (overrides: Partial<Task> = {}): Task => ({
  id: 'task-1', organizationId: 'org-1', locationId: 'loc-1', title: 'Task', description: '',
  type: 'inspection', priority: 'normal', dueAt: '2026-09-10T08:00:00.000Z', status: 'todo',
  checklist: [], createdAt: '2026-09-01T00:00:00.000Z', updatedAt: '2026-09-01T00:00:00.000Z',
  ...overrides,
});

const issue = (overrides: Partial<MaintenanceIssue> = {}): MaintenanceIssue => ({
  id: 'issue-1', organizationId: 'org-1', locationId: 'loc-1', reportedBy: 'person-1',
  severity: 'high', description: 'Issue', status: 'reported', reportedAt: '2026-09-10T00:00:00.000Z',
  ...overrides,
});

const zone = 'Asia/Ho_Chi_Minh';
const today = new Date('2026-09-10T05:00:00.000Z');

describe('Phase 2 operational presentation integrity', () => {
  it('projects arrivals and departures by canonical operational day and active status', () => {
    expect(isBookingArrivalForOperationalDay(booking(), today, zone)).toBe(true);
    expect(isBookingArrivalForOperationalDay(booking({ bookingStatus: 'pending' }), today, zone)).toBe(true);
    expect(isBookingArrivalForOperationalDay(booking({ bookingStatus: 'inquiry' }), today, zone)).toBe(false);
    expect(isBookingArrivalForOperationalDay(booking({ startDateTime: '2026-09-11T07:00:00.000Z' }), today, zone)).toBe(false);
    expect(isBookingArrivalForOperationalDay(booking({ bookingStatus: 'no_show' }), today, zone)).toBe(false);
    expect(isBookingDepartureForOperationalDay(booking({ bookingStatus: 'checked_in' }), new Date('2026-09-11T05:00:00.000Z'), zone)).toBe(true);
    expect(isBookingDepartureForOperationalDay(booking({ bookingStatus: 'checked_in', endDateTime: '2026-09-12T05:00:00.000Z' }), new Date('2026-09-11T05:00:00.000Z'), zone)).toBe(false);
  });

  it('uses the Location timezone at UTC day boundaries', () => {
    const localAfterMidnight = new Date('2026-09-09T18:30:00.000Z');
    const localArrival = booking({ startDateTime: '2026-09-09T19:00:00.000Z' });
    expect(isBookingArrivalForOperationalDay(localArrival, localAfterMidnight, zone)).toBe(true);
    expect(formatOperationalDate(localArrival.startDateTime, zone)).toBe('10/09/2026');
  });

  it('keeps future open tasks out of Today while retaining due-today and overdue work', () => {
    expect(isTaskDueByOperationalDay(task(), today, zone)).toBe(true);
    expect(isTaskDueByOperationalDay(task({ dueAt: '2026-09-11T08:00:00.000Z' }), today, zone)).toBe(false);
    expect(isTaskDueByOperationalDay(task({ dueAt: '2026-09-09T08:00:00.000Z' }), today, zone)).toBe(true);
    expect(isTaskDueByOperationalDay(task({ status: 'completed' }), today, zone)).toBe(false);
    expect(isTaskDueByOperationalDay(task({ dueAt: null as any }), today, zone)).toBe(false);
    expect(isTaskOverdue(task({ dueAt: '2026-09-10T04:00:00.000Z' }), today)).toBe(true);
    expect(isTaskOverdue(task({ status: 'cancelled', dueAt: '2026-09-01T00:00:00.000Z' }), today)).toBe(false);
    expect(isTaskOverdue(task({ dueAt: null as any }), today)).toBe(false);
  });

  it('preserves canonical checklist sort_order even if relationship rows arrive out of order', () => {
    const mapped = mapTaskRow({
      id: 'task-sort', location_id: 'loc-1', locations: { organization_id: 'org-1' }, title: 'Sorted task',
      description: '', type: 'inspection', priority: 'normal', due_at: '2026-09-10T08:00:00.000Z', status: 'todo',
      task_checklist_items: [
        { id: 'second', text: 'Second', completed: false, sort_order: 1 },
        { id: 'first', text: 'First', completed: false, sort_order: 0 },
      ],
      created_at: '2026-09-01T00:00:00.000Z', updated_at: '2026-09-01T00:00:00.000Z',
    });
    expect(mapped.checklist.map((item) => item.id)).toEqual(['first', 'second']);
  });

  it('excludes resolved and closed maintenance from open operational projections', () => {
    expect(isOpenMaintenanceIssue(issue())).toBe(true);
    expect(isOpenMaintenanceIssue(issue({ status: 'resolved' }))).toBe(false);
    expect(isOpenMaintenanceIssue(issue({ status: 'closed' }))).toBe(false);
  });

  it('matches the database half-open booking interval on Calendar checkout boundaries', () => {
    const overnight = booking();
    expect(bookingCoversCalendarDate(overnight, '2026-09-10', zone)).toBe(true);
    expect(bookingCoversCalendarDate(overnight, '2026-09-11', zone)).toBe(false);
    expect(bookingCoversCalendarDate(booking({ endDateTime: '2026-09-10T18:00:00.000Z' }), '2026-09-11', zone)).toBe(true);
    expect(bookingCoversCalendarDate(booking({ bookingStatus: 'cancelled' }), '2026-09-10', zone)).toBe(false);
  });

  it('keeps both canonical bookings visible for same-day checkout/check-in turnover', () => {
    const departure = booking({ id: 'departure', bookingStatus: 'checked_in', startDateTime: '2026-09-09T07:00:00.000Z', endDateTime: '2026-09-10T05:00:00.000Z' });
    const arrival = booking({ id: 'arrival', startDateTime: '2026-09-10T07:00:00.000Z', endDateTime: '2026-09-11T05:00:00.000Z' });
    expect(getCalendarBookingsForSpaceDate([arrival, departure], 'space-1', '2026-09-10', zone).map((item) => item.id)).toEqual(['departure', 'arrival']);
  });

  it('round-trips datetime-local values in the Location timezone without a browser-UTC double shift', () => {
    expect(toDateTimeLocalValue('2026-09-10T07:30:00.000Z', zone)).toBe('2026-09-10T14:30');
    expect(dateTimeLocalToISOString('2026-09-10T14:30', zone)).toBe('2026-09-10T07:30:00.000Z');
    const browserLocal = new Date(2026, 8, 10, 14, 30, 0);
    expect(toDateTimeLocalValue(browserLocal)).toBe('2026-09-10T14:30');
  });
});
