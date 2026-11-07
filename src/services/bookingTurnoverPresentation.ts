import type { Booking, Task } from '../types';

export interface PendingBookingTurnover {
  bookingId: string;
  task?: Task;
}

/**
 * UI-only projection of canonical Booking + Task state.
 * The database remains authoritative for whether housekeeping may mark a Space clean.
 *
 * `closedTasksSince`: completed/cancelled tasks are only loaded when they changed on or
 * after this time (open tasks are always loaded). A post-checkout task is created at
 * checkout, so for a booking that started on/after this time a completed task would
 * have been loaded and its absence is meaningful. For an older booking (e.g. loaded by
 * widening the calendar) an absent task only means "not loaded", never "pending".
 */
export function getPendingBookingTurnoverForSpace(
  spaceId: string,
  bookings: Booking[] = [],
  tasks: Task[] = [],
  closedTasksSince?: string
): PendingBookingTurnover | null {
  for (const booking of bookings) {
    if (booking.bookingStatus !== 'checked_out' || !booking.spaceIds.includes(spaceId)) continue;
    const task = tasks.find(
      (candidate) => candidate.bookingId === booking.id && candidate.systemKey === 'booking_post_checkout'
    );
    if (!task && closedTasksSince && new Date(booking.startDateTime).getTime() < new Date(closedTasksSince).getTime()) continue;
    if (!task || task.status !== 'completed') {
      return { bookingId: booking.id, task };
    }
  }
  return null;
}

/**
 * The housekeeping state staff should see. While a booking's post-checkout cleaning
 * task is still open the room is not ready, even if its stored flag still says clean
 * (UI audit U18): show "awaiting turnover" as a dirty state instead of "Sạch".
 */
export function effectiveHousekeepingStatus<T extends string>(
  stored: T,
  pendingTurnover: PendingBookingTurnover | null | undefined,
): { status: T | 'dirty'; awaitingTurnover: boolean } {
  const awaitingTurnover = Boolean(pendingTurnover) && stored === 'clean';
  return { status: awaitingTurnover ? 'dirty' : stored, awaitingTurnover };
}
