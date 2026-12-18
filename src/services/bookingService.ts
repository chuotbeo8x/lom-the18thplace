import { Booking, MaintenanceIssue } from '../types';
import { vi } from '../locales/vi';
import { shortCode } from './displayCodes';

export interface ConflictCheckResult {
  hasConflict: boolean;
  conflictingBooking?: Booking;
  conflictingIssue?: MaintenanceIssue;
  reason?: string;
}

export function isTimeOverlapping(
  startA: string | Date,
  endA: string | Date,
  startB: string | Date,
  endB: string | Date
): boolean {
  const aStart = new Date(startA).getTime();
  const aEnd = new Date(endA).getTime();
  const bStart = new Date(startB).getTime();
  const bEnd = new Date(endB).getTime();

  return aStart < bEnd && aEnd > bStart;
}

export function validateBookingConflict(
  newOrUpdatedBooking: Partial<Booking> & {
    id?: string;
    spaceIds: string[];
    startDateTime: string;
    endDateTime: string;
  },
  existingBookings: Booking[],
  maintenanceIssues: MaintenanceIssue[] = [],
  originalBooking?: Booking
): ConflictCheckResult {
  if (!newOrUpdatedBooking.spaceIds || newOrUpdatedBooking.spaceIds.length === 0) {
    return { hasConflict: false };
  }

  const activeBookingStatuses = ['pending', 'confirmed', 'checked_in'];
  // Inactive/terminal bookings do not hold active reservations.
  if (
    newOrUpdatedBooking.bookingStatus &&
    !activeBookingStatuses.includes(newOrUpdatedBooking.bookingStatus)
  ) {
    return { hasConflict: false };
  }

  // Metadata-only edits (guest contact, payment, notes) preserve the existing commitment
  // and must remain allowed even if a critical maintenance incident is open on the room.
  if (originalBooking) {
    const sameSpaces =
      originalBooking.spaceIds.length === newOrUpdatedBooking.spaceIds.length &&
      [...originalBooking.spaceIds].sort().every(
        (spaceId, idx) => spaceId === [...newOrUpdatedBooking.spaceIds].sort()[idx]
      );
    const sameStart =
      new Date(originalBooking.startDateTime).getTime() ===
      new Date(newOrUpdatedBooking.startDateTime).getTime();
    const sameEnd =
      new Date(originalBooking.endDateTime).getTime() ===
      new Date(newOrUpdatedBooking.endDateTime).getTime();
    if (sameSpaces && sameStart && sameEnd) {
      return { hasConflict: false };
    }
  }

  // Check overlap with active bookings
  for (const booking of existingBookings) {
    // Skip checking against itself when editing an existing booking
    if (newOrUpdatedBooking.id && booking.id === newOrUpdatedBooking.id) {
      continue;
    }

    if (!activeBookingStatuses.includes(booking.bookingStatus)) {
      continue;
    }

    // Check if any space overlaps
    const sharedSpaces = booking.spaceIds.filter((spaceId) =>
      newOrUpdatedBooking.spaceIds.includes(spaceId)
    );

    if (sharedSpaces.length > 0) {
      if (
        isTimeOverlapping(
          newOrUpdatedBooking.startDateTime,
          newOrUpdatedBooking.endDateTime,
          booking.startDateTime,
          booking.endDateTime
        )
      ) {
        return {
          hasConflict: true,
          conflictingBooking: booking,
          reason: vi.bookingRules.conflict(
            shortCode(booking.id),
            booking.customer.name,
            new Date(booking.startDateTime).toLocaleString('vi-VN'),
            new Date(booking.endDateTime).toLocaleString('vi-VN'),
          ),
        };
      }
    }
  }

  // Check overlap with active maintenance issues blocking spaces
  for (const issue of maintenanceIssues) {
    if (issue.status === 'closed' || issue.status === 'resolved') {
      continue;
    }
    if (
      issue.spaceId &&
      newOrUpdatedBooking.spaceIds.includes(issue.spaceId) &&
      issue.severity === 'critical'
    ) {
      return {
        hasConflict: true,
        conflictingIssue: issue,
        reason: vi.bookingRules.criticalMaintenance(issue.description),
      };
    }
  }

  return { hasConflict: false };
}
