import { describe, expect, it } from 'vitest';
import { getPendingBookingTurnoverForSpace } from '../services/bookingTurnoverPresentation';
import { canCompleteTask, canWorkTaskChecklist } from '../services/supabaseTaskService';
import type { Booking, Task } from '../types';

const booking = (status: Booking['bookingStatus'] = 'checked_out'): Booking => ({
  id: 'booking-1',
  organizationId: 'org-1',
  locationId: 'location-1',
  spaceIds: ['space-1'],
  customer: { name: 'Guest', email: '', phone: '' },
  guestCount: 1,
  startDateTime: '2030-05-01T00:00:00.000Z',
  endDateTime: '2030-05-02T00:00:00.000Z',
  type: 'overnight',
  source: '',
  bookingStatus: status,
  paymentStatus: 'unpaid',
  pricing: { baseAmount: 0, totalAmount: 0, currency: 'VND' },
  createdBy: 'person-1',
  createdAt: '',
  updatedAt: '',
});

const task = (status: Task['status'] = 'todo', completed = true): Task => ({
  id: 'task-1',
  systemKey: 'booking_post_checkout',
  organizationId: 'org-1',
  locationId: 'location-1',
  spaceId: 'space-1',
  bookingId: 'booking-1',
  title: 'Post-checkout housekeeping & space reset',
  description: '',
  type: 'housekeeping',
  priority: 'normal',
  dueAt: '',
  status,
  checklist: [{ id: 'item-1', text: 'Reset room', completed }],
  createdAt: '',
  updatedAt: '',
});

describe('Operational Integrity Phase 2 UI projections', () => {
  it('projects checked-out incomplete turnover as a housekeeping clean blocker, including a missing Task', () => {
    expect(getPendingBookingTurnoverForSpace('space-1', [booking()], [])).toEqual({ bookingId: 'booking-1', task: undefined });
    expect(getPendingBookingTurnoverForSpace('space-1', [booking()], [task('todo')])?.task?.id).toBe('task-1');

    // Bounded history: a booking older than the closed-task horizon whose task is not
    // loaded is unknown (its completed task was simply not loaded), never pending...
    expect(getPendingBookingTurnoverForSpace('space-1', [booking()], [], '2030-06-01T00:00:00.000Z')).toBeNull();
    // ...but an open task is always loaded, so genuinely pending work is still reported,
    expect(getPendingBookingTurnoverForSpace('space-1', [booking()], [task('todo')], '2030-06-01T00:00:00.000Z')?.task?.id).toBe('task-1');
    // and a missing task for a booking inside the horizon still counts as pending.
    expect(getPendingBookingTurnoverForSpace('space-1', [booking()], [], '2030-04-01T00:00:00.000Z')).toEqual({ bookingId: 'booking-1', task: undefined });
    expect(getPendingBookingTurnoverForSpace('space-1', [booking()], [task('completed')])).toBeNull();
  });

  it('keeps standalone and non-checked-out Spaces outside the Booking turnover projection', () => {
    expect(getPendingBookingTurnoverForSpace('space-2', [booking()], [task('todo')])).toBeNull();
    expect(getPendingBookingTurnoverForSpace('space-1', [booking('checked_in')], [task('blocked')])).toBeNull();
  });

  it('matches authoritative turnover checklist/completion prerequisites without becoming authority', () => {
    expect(canWorkTaskChecklist(task('blocked'), [booking()])).toBe(false);
    expect(canWorkTaskChecklist(task('todo'), [booking('checked_in')])).toBe(false);
    expect(canWorkTaskChecklist(task('todo'), [booking()])).toBe(true);
    expect(canCompleteTask(task('todo', false), [booking()])).toBe(false);
    expect(canCompleteTask(task('todo', true), [booking()])).toBe(true);
  });
});
