import { describe, expect, it } from 'vitest';
import {
  bookingCoversCalendarDate,
  isBookingArrivalForOperationalDay,
  isBookingDepartureForOperationalDay,
  isTaskDueByOperationalDay,
  isTaskOverdue,
} from '../services/operationalPresentation';
import type { Booking, Task } from '../types';

const booking = (bookingStatus: Booking['bookingStatus']): Booking => ({
  id: `booking-${bookingStatus}`,
  organizationId: 'org-1',
  locationId: 'location-1',
  spaceIds: ['space-1'],
  customer: { name: 'Guest', email: '', phone: '' },
  guestCount: 1,
  startDateTime: '2030-06-01T08:00:00.000Z',
  endDateTime: '2030-06-02T08:00:00.000Z',
  type: 'overnight',
  source: '',
  bookingStatus,
  paymentStatus: 'unpaid',
  pricing: { baseAmount: 0, taxAmount: 0, totalAmount: 0, currency: 'VND' },
  createdBy: 'person-1',
  createdAt: '2030-05-01T00:00:00.000Z',
  updatedAt: '2030-05-01T00:00:00.000Z',
});

const task = (status: Task['status']): Task => ({
  id: `task-${status}`,
  organizationId: 'org-1',
  locationId: 'location-1',
  bookingId: 'booking-terminal',
  systemKey: 'booking_pre_arrival',
  title: 'Pre-arrival inspection & turnover',
  description: '',
  type: 'inspection',
  priority: 'high',
  dueAt: '2030-06-01T06:00:00.000Z',
  status,
  checklist: [],
  createdAt: '2030-05-01T00:00:00.000Z',
  updatedAt: '2030-05-01T00:00:00.000Z',
});

describe('Operational Integrity Phase 3 - terminal UI projections', () => {
  it('does not project cancelled or no-show Bookings as active Calendar occupancy', () => {
    expect(bookingCoversCalendarDate(booking('cancelled'), '2030-06-01', 'UTC')).toBe(false);
    expect(bookingCoversCalendarDate(booking('no_show'), '2030-06-01', 'UTC')).toBe(false);
    expect(bookingCoversCalendarDate(booking('confirmed'), '2030-06-01', 'UTC')).toBe(true);
  });

  it('keeps terminal Booking work out of Today/open operational projections', () => {
    const reference = '2030-06-02T12:00:00.000Z';
    expect(isTaskDueByOperationalDay(task('cancelled'), reference, 'UTC')).toBe(false);
    expect(isTaskOverdue(task('cancelled'), reference)).toBe(false);
    expect(isBookingArrivalForOperationalDay(booking('no_show'), '2030-06-01T12:00:00.000Z', 'UTC')).toBe(false);
    expect(isBookingDepartureForOperationalDay(booking('cancelled'), '2030-06-02T12:00:00.000Z', 'UTC')).toBe(false);
  });
});
