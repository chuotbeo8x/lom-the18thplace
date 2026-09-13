import type { Booking, Task } from '../types';

export interface PendingBookingTurnover {
  bookingId: string;
  task?: Task;
}

/**
 * UI-only projection of canonical Booking + Task state.
 * The database remains authoritative for whether housekeeping may mark a Space clean.
 */
export function getPendingBookingTurnoverForSpace(
  spaceId: string,
  bookings: Booking[] = [],
  tasks: Task[] = []
): PendingBookingTurnover | null {
  for (const booking of bookings) {
    if (booking.bookingStatus !== 'checked_out' || !booking.spaceIds.includes(spaceId)) continue;
    const task = tasks.find(
      (candidate) => candidate.bookingId === booking.id && candidate.systemKey === 'booking_post_checkout'
    );
    if (!task || task.status !== 'completed') {
      return { bookingId: booking.id, task };
    }
  }
  return null;
}
