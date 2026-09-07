import {
  Booking,
  Space,
  Task,
  MaintenanceIssue,
  Asset,
  ActivityLog,
  PersonRole,
  AssetCondition,
} from '../types';

/**
 * Check if a date range overlaps with another date range.
 */
export function datesOverlap(startA: string, endA: string, startB: string, endB: string): boolean {
  const aStart = new Date(startA).getTime();
  const aEnd = new Date(endA).getTime();
  const bStart = new Date(startB).getTime();
  const bEnd = new Date(endB).getTime();

  return aStart < bEnd && aEnd > bStart;
}

/**
 * 1. BOOKING VALIDATION & CONFLICT ENGINE
 */
export interface ConflictResult {
  hasConflict: boolean;
  conflictingBooking?: Booking;
  conflictingSpaceId?: string;
  message?: string;
}

export interface MaintenanceConflictResult {
  isBlocked: boolean;
  blockedSpace?: Space;
  message?: string;
}

export function checkBookingOverlap(
  spaces: Space[],
  existingBookings: Booking[],
  newStart: string,
  newEnd: string,
  targetSpaceIds: string[],
  excludeBookingId?: string
): ConflictResult {
  // Only active bookings (confirmed, checked_in) create conflicts
  const activeBookings = existingBookings.filter(
    (b) =>
      (b.bookingStatus === 'confirmed' || b.bookingStatus === 'checked_in') &&
      b.id !== excludeBookingId
  );

  for (const spaceId of targetSpaceIds) {
    for (const booking of activeBookings) {
      if (booking.spaceIds.includes(spaceId)) {
        if (datesOverlap(newStart, newEnd, booking.startDateTime, booking.endDateTime)) {
          const space = spaces.find((s) => s.id === spaceId);
          return {
            hasConflict: true,
            conflictingBooking: booking,
            conflictingSpaceId: spaceId,
            message: `Không gian '${space?.name || spaceId}' đã có lịch đặt (#${booking.id}) từ ${new Date(
              booking.startDateTime
            ).toLocaleString('vi-VN')} đến ${new Date(booking.endDateTime).toLocaleString('vi-VN')}.`,
          };
        }
      }
    }
  }

  return { hasConflict: false };
}

export function checkMaintenanceConflict(
  spaces: Space[],
  targetSpaceIds: string[]
): MaintenanceConflictResult {
  for (const spaceId of targetSpaceIds) {
    const space = spaces.find((s) => s.id === spaceId);
    if (space && (space.operationalStatus === 'maintenance' || space.operationalStatus === 'unavailable')) {
      return {
        isBlocked: true,
        blockedSpace: space,
        message: `Không gian '${space.name}' đang ở trạng thái ${
          space.operationalStatus === 'maintenance' ? 'Bảo trì' : 'Tạm ngưng phục vụ'
        } và không thể đặt phòng.`,
      };
    }
  }

  return { isBlocked: false };
}

export function validateBookingRequest(
  spaces: Space[],
  existingBookings: Booking[],
  newStart: string,
  newEnd: string,
  targetSpaceIds: string[],
  excludeBookingId?: string
): { valid: boolean; errorMessage?: string } {
  // Target space requirement check
  if (!targetSpaceIds || targetSpaceIds.length === 0) {
    return { valid: false, errorMessage: 'Vui lòng chọn ít nhất một không gian hoặc phòng.' };
  }

  // Date sanity check
  if (new Date(newStart).getTime() >= new Date(newEnd).getTime()) {
    return { valid: false, errorMessage: 'Thời gian nhận phòng phải trước thời gian trả phòng.' };
  }

  // Maintenance check
  const maintResult = checkMaintenanceConflict(spaces, targetSpaceIds);
  if (maintResult.isBlocked) {
    return { valid: false, errorMessage: maintResult.message };
  }

  // Overlap check
  const overlapResult = checkBookingOverlap(
    spaces,
    existingBookings,
    newStart,
    newEnd,
    targetSpaceIds,
    excludeBookingId
  );
  if (overlapResult.hasConflict) {
    return { valid: false, errorMessage: overlapResult.message };
  }

  return { valid: true };
}

/**
 * 2. BOOKING STATE WORKFLOWS
 */
export function canCheckIn(booking: Booking, spaces: Space[]): { allowed: boolean; reason?: string } {
  if (booking.bookingStatus === 'checked_in') {
    return { allowed: false, reason: 'Đơn đặt phòng này đã nhận phòng trước đó (Checked-in).' };
  }
  if (booking.bookingStatus === 'checked_out') {
    return { allowed: false, reason: 'Đơn đặt phòng này đã hoàn tất trả phòng (Checked-out).' };
  }
  if (booking.bookingStatus === 'cancelled') {
    return { allowed: false, reason: 'Đơn đặt phòng đã bị hủy, không thể làm thủ tục nhận phòng.' };
  }
  if (booking.bookingStatus !== 'confirmed' && booking.bookingStatus !== 'pending') {
    return { allowed: false, reason: 'Chỉ đơn đặt phòng ở trạng thái Đã xác nhận hoặc Chờ xử lý mới có thể nhận phòng.' };
  }

  const maintResult = checkMaintenanceConflict(spaces, booking.spaceIds);
  if (maintResult.isBlocked) {
    return { allowed: false, reason: maintResult.message };
  }

  return { allowed: true };
}

export function canCheckOut(booking: Booking): { allowed: boolean; reason?: string } {
  if (booking.bookingStatus === 'checked_out') {
    return { allowed: false, reason: 'Đơn đặt phòng này đã hoàn tất trả phòng trước đó (Checked-out).' };
  }
  if (booking.bookingStatus !== 'checked_in') {
    return { allowed: false, reason: 'Đơn đặt phòng chưa ở trạng thái Đã nhận phòng, không thể trả phòng.' };
  }
  return { allowed: true };
}

/**
 * 3. TASK CALCULATIONS & ENGINE
 */
export function isTaskOverdue(task: Task, nowIso: string = new Date().toISOString()): boolean {
  if (task.status === 'completed' || task.status === 'cancelled') {
    return false;
  }
  return new Date(task.dueAt).getTime() < new Date(nowIso).getTime();
}

/**
 * 4. ASSET ENGINE
 */
export function recordAssetMovement(
  asset: Asset,
  newLocationId: string,
  newSpaceId: string | undefined
): Asset {
  return {
    ...asset,
    locationId: newLocationId,
    spaceId: newSpaceId,
    updatedAt: new Date().toISOString(),
  };
}

export function recordAssetConditionChange(
  asset: Asset,
  newCondition: AssetCondition,
  notes: string
): Asset {
  return {
    ...asset,
    condition: newCondition,
    notes: notes ? `${asset.notes || ''}\n[${new Date().toLocaleDateString('vi-VN')}] ${notes}` : asset.notes,
    updatedAt: new Date().toISOString(),
  };
}

/**
 * 5. PERMISSIONS ENGINE
 */
export type CapabilityKey =
  | 'manage_organization'
  | 'manage_locations'
  | 'manage_spaces'
  | 'manage_personnel'
  | 'manage_bookings'
  | 'check_in_out'
  | 'manage_housekeeping'
  | 'manage_maintenance'
  | 'manage_assets'
  | 'view_all';

export function hasPermission(
  role: PersonRole,
  capability: CapabilityKey,
  userAssignedLocations: string[] = [],
  targetLocationId?: string
): boolean {
  // Super admin / Owner
  if (role === 'owner' || role === 'admin') {
    return true;
  }

  // Location scoping check
  if (
    targetLocationId &&
    userAssignedLocations.length > 0 &&
    !userAssignedLocations.includes(targetLocationId)
  ) {
    return false;
  }

  switch (role) {
    case 'location_manager':
      return capability !== 'manage_organization';

    case 'reception':
      return [
        'view_all',
        'manage_bookings',
        'check_in_out',
        'manage_housekeeping',
        'manage_assets',
      ].includes(capability);

    case 'housekeeping':
      return ['view_all', 'manage_housekeeping'].includes(capability);

    case 'maintenance':
      return ['view_all', 'manage_maintenance', 'manage_assets'].includes(capability);

    case 'collaborator':
    case 'security':
    case 'accountant':
      return capability === 'view_all';

    default:
      return false;
  }
}

/**
 * 6. AUDIT LOG HELPER
 */
export function createAuditLog(
  actorName: string,
  actorRole: string,
  action: string,
  details: string,
  locationId?: string,
  spaceId?: string
): ActivityLog {
  return {
    id: `ACT-${Math.floor(100000 + Math.random() * 900000)}`,
    organizationId: 'org-1',
    actorId: 'p-1',
    actorName: `${actorName} (${actorRole})`,
    entityType: 'booking',
    entityId: spaceId || 'general',
    action,
    description: details,
    createdAt: new Date().toISOString(),
    locationId,
  };
}
