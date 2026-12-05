import { Booking, Space, MaintenanceIssue, Task } from '../types';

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
          reason: `Xung đột lịch đặt: Không gian đã có đơn đặt phòng #${booking.id} (${booking.customer.name}) từ ${new Date(
            booking.startDateTime
          ).toLocaleString('vi-VN')} đến ${new Date(booking.endDateTime).toLocaleString('vi-VN')}. Vui lòng chọn khoảng thời gian hoặc không gian khác.`,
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
        reason: `Không thể đặt phòng: Không gian đang tạm khóa để bảo trì sự cố nghiêm trọng ("${issue.description}").`,
      };
    }
  }

  return { hasConflict: false };
}

export function validateCheckInReadiness(
  booking: Booking,
  spaces: Space[]
): { canCheckIn: boolean; warnings: string[]; blockers: string[] } {
  const warnings: string[] = [];
  const blockers: string[] = [];

  if (booking.bookingStatus !== 'confirmed' && booking.bookingStatus !== 'pending') {
    blockers.push(`Đơn đặt phòng cần ở trạng thái Đã xác nhận trước khi làm thủ tục nhận phòng (Hiện tại: ${booking.bookingStatus})`);
  }

  const assignedSpaces = spaces.filter((s) => booking.spaceIds.includes(s.id));

  for (const space of assignedSpaces) {
    if (space.operationalStatus === 'maintenance' || space.operationalStatus === 'unavailable') {
      blockers.push(`Không gian "${space.name}" đang ở trạng thái ${space.operationalStatus === 'maintenance' ? 'Bảo trì' : 'Tạm ngưng'}`);
    }
    if (space.housekeepingStatus === 'dirty') {
      warnings.push(`CẢNH BÁO VỆ SINH: Không gian "${space.name}" hiện ở trạng thái CHƯA DỌN (Dirty). Khuyến nghị làm sạch buồng phòng trước khi bàn giao cho khách.`);
    }
    if (space.occupancyStatus === 'occupied') {
      blockers.push(`Không gian "${space.name}" hiện đang có đoàn khách khác sử dụng (Occupied).`);
    }
  }

  return {
    canCheckIn: blockers.length === 0,
    warnings,
    blockers,
  };
}

export function generateOperationalTasksForBooking(
  booking: Booking,
  spaces: Space[]
): Partial<Task>[] {
  const tasks: Partial<Task>[] = [];
  const spaceNames = spaces
    .filter((s) => booking.spaceIds.includes(s.id))
    .map((s) => s.name)
    .join(', ');

  // Arrival preparation task
  const checkInDate = new Date(booking.startDateTime);
  tasks.push({
    organizationId: booking.organizationId,
    locationId: booking.locationId,
    spaceId: booking.spaceIds[0],
    bookingId: booking.id,
    title: `Pre-arrival inspection & turnover for ${booking.customer.name}`,
    description: `Prepare ${spaceNames} for arrival of ${booking.customer.name} (${booking.guestCount} guests). Ensure amenities are stocked and AC/utilities checked.`,
    type: 'inspection',
    priority: 'high',
    dueAt: new Date(checkInDate.getTime() - 2 * 60 * 60 * 1000).toISOString(), // 2 hours before
    status: 'todo',
    checklist: [
      { id: '1', text: 'Verify space cleanliness & fresh linen', completed: false },
      { id: '2', text: 'Check air conditioning & water heater', completed: false },
      { id: '3', text: 'Prepare welcome amenities & keycode', completed: false },
    ],
  });

  // Post-departure turnover task
  const checkOutDate = new Date(booking.endDateTime);
  tasks.push({
    organizationId: booking.organizationId,
    locationId: booking.locationId,
    spaceId: booking.spaceIds[0],
    bookingId: booking.id,
    title: `Post-checkout housekeeping & space reset (${booking.customer.name})`,
    description: `Deep clean and inspect ${spaceNames} after guest departure. Report any asset damages or missing items.`,
    type: 'housekeeping',
    priority: 'normal',
    dueAt: new Date(checkOutDate.getTime() + 1 * 60 * 60 * 1000).toISOString(), // 1 hour after checkout
    status: 'todo',
    checklist: [
      { id: 'c1', text: 'Strip bedsheets & collect towels for laundry', completed: false },
      { id: 'c2', text: 'Sanitize kitchen, bathroom & living areas', completed: false },
      { id: 'c3', text: 'Inspect assets (TV, AC, appliances) for damage', completed: false },
      { id: 'c4', text: 'Restock toiletries & paper supplies', completed: false },
    ],
  });

  return tasks;
}
