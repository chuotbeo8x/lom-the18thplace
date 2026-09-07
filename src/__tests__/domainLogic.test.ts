import { describe, it, expect } from 'vitest';
import {
  datesOverlap,
  checkBookingOverlap,
  checkMaintenanceConflict,
  validateBookingRequest,
  canCheckIn,
  canCheckOut,
  isTaskOverdue,
  recordAssetMovement,
  recordAssetConditionChange,
  hasPermission,
} from '../lib/domainLogic';
import { Space, Booking, Task, Asset } from '../types';

describe('Domain Logic - Pure Business Rules', () => {
  const mockSpaces: Space[] = [
    {
      id: 'sp-1',
      organizationId: 'org-1',
      locationId: 'loc-1',
      code: 'S101',
      name: 'Phòng Deluxe 101',
      type: 'bedroom',
      description: 'Phòng deluxe cao cấp',
      capacity: 2,
      floorZone: 'Tầng 1',
      images: [],
      amenities: ['Wifi', 'AC'],
      operationalStatus: 'active',
      occupancyStatus: 'vacant',
      housekeepingStatus: 'clean',
      createdAt: '2026-08-01T00:00:00Z',
      updatedAt: '2026-08-01T00:00:00Z',
    },
    {
      id: 'sp-2',
      organizationId: 'org-1',
      locationId: 'loc-1',
      code: 'S102',
      name: 'Phòng Suite 102',
      type: 'bedroom',
      description: 'Phòng suite cao cấp',
      capacity: 4,
      floorZone: 'Tầng 1',
      images: [],
      amenities: ['Wifi', 'AC', 'Kitchen'],
      operationalStatus: 'maintenance',
      occupancyStatus: 'vacant',
      housekeepingStatus: 'clean',
      createdAt: '2026-08-01T00:00:00Z',
      updatedAt: '2026-08-01T00:00:00Z',
    },
  ];

  const mockBookings: Booking[] = [
    {
      id: 'bk-1',
      organizationId: 'org-1',
      locationId: 'loc-1',
      spaceIds: ['sp-1'],
      customer: { name: 'Nguyen Van A', email: 'a@example.com', phone: '0901234567' },
      guestCount: 2,
      startDateTime: '2026-08-15T14:00:00Z',
      endDateTime: '2026-08-17T12:00:00Z',
      type: 'overnight',
      source: 'direct',
      bookingStatus: 'confirmed',
      paymentStatus: 'paid',
      pricing: { baseAmount: 3000000, totalAmount: 3000000, currency: 'VND' },
      createdBy: 'p-1',
      createdAt: '2026-08-01T10:00:00Z',
      updatedAt: '2026-08-01T10:00:00Z',
    },
    {
      id: 'bk-cancelled',
      organizationId: 'org-1',
      locationId: 'loc-1',
      spaceIds: ['sp-1'],
      customer: { name: 'Tran Van B', email: 'b@example.com', phone: '0907654321' },
      guestCount: 1,
      startDateTime: '2026-08-15T14:00:00Z',
      endDateTime: '2026-08-17T12:00:00Z',
      type: 'overnight',
      source: 'direct',
      bookingStatus: 'cancelled',
      paymentStatus: 'refunded',
      pricing: { baseAmount: 1500000, totalAmount: 1500000, currency: 'VND' },
      createdBy: 'p-1',
      createdAt: '2026-08-01T11:00:00Z',
      updatedAt: '2026-08-02T10:00:00Z',
    },
  ];

  describe('Date Overlap Detection', () => {
    it('detects overlapping dates accurately', () => {
      // Direct overlap
      expect(
        datesOverlap(
          '2026-08-15T14:00:00Z',
          '2026-08-17T12:00:00Z',
          '2026-08-16T10:00:00Z',
          '2026-08-18T12:00:00Z'
        )
      ).toBe(true);

      // Back-to-back same day check-in/out non-overlap
      expect(
        datesOverlap(
          '2026-08-15T14:00:00Z',
          '2026-08-17T12:00:00Z',
          '2026-08-17T14:00:00Z',
          '2026-08-19T12:00:00Z'
        )
      ).toBe(false);

      // Completely separate dates
      expect(
        datesOverlap(
          '2026-08-15T14:00:00Z',
          '2026-08-17T12:00:00Z',
          '2026-08-20T14:00:00Z',
          '2026-08-22T12:00:00Z'
        )
      ).toBe(false);
    });
  });

  describe('Booking Overlap Rules', () => {
    it('prevents overlapping bookings for active confirmed bookings', () => {
      const result = checkBookingOverlap(
        mockSpaces,
        mockBookings,
        '2026-08-16T14:00:00Z',
        '2026-08-18T12:00:00Z',
        ['sp-1']
      );
      expect(result.hasConflict).toBe(true);
      expect(result.conflictingBooking?.id).toBe('bk-1');
    });

    it('ignores cancelled bookings when checking overlap', () => {
      const mockBookingsOnlyCancelled = [mockBookings[1]];
      const result = checkBookingOverlap(
        mockSpaces,
        mockBookingsOnlyCancelled,
        '2026-08-15T14:00:00Z',
        '2026-08-17T12:00:00Z',
        ['sp-1']
      );
      expect(result.hasConflict).toBe(false);
    });
  });

  describe('Maintenance Block Rules', () => {
    it('blocks bookings on spaces marked for maintenance', () => {
      const result = checkMaintenanceConflict(mockSpaces, ['sp-2']);
      expect(result.isBlocked).toBe(true);
      expect(result.blockedSpace?.name).toBe('Phòng Suite 102');
    });

    it('allows bookings on active spaces', () => {
      const result = checkMaintenanceConflict(mockSpaces, ['sp-1']);
      expect(result.isBlocked).toBe(false);
    });
  });

  describe('Validation Request Orchestrator', () => {
    it('rejects start date after end date', () => {
      const result = validateBookingRequest(
        mockSpaces,
        mockBookings,
        '2026-08-20T14:00:00Z',
        '2026-08-18T12:00:00Z',
        ['sp-1']
      );
      expect(result.valid).toBe(false);
      expect(result.errorMessage).toContain('trước');
    });
  });

  describe('Check-In / Check-Out Rules', () => {
    it('allows check-in for confirmed booking on active space', () => {
      const booking = mockBookings[0];
      const result = canCheckIn(booking, mockSpaces);
      expect(result.allowed).toBe(true);
    });

    it('prevents check-in if booking is not confirmed', () => {
      const booking = { ...mockBookings[0], bookingStatus: 'inquiry' as const };
      const result = canCheckIn(booking, mockSpaces);
      expect(result.allowed).toBe(false);
    });

    it('prevents check-in if booking is already checked_in (double check-in prevention)', () => {
      const booking = { ...mockBookings[0], bookingStatus: 'checked_in' as const };
      const result = canCheckIn(booking, mockSpaces);
      expect(result.allowed).toBe(false);
      expect(result.reason).toContain('Checked-in');
    });

    it('prevents check-in if booking is already checked_out', () => {
      const booking = { ...mockBookings[0], bookingStatus: 'checked_out' as const };
      const result = canCheckIn(booking, mockSpaces);
      expect(result.allowed).toBe(false);
      expect(result.reason).toContain('Checked-out');
    });

    it('prevents check-in if booking is cancelled', () => {
      const booking = { ...mockBookings[0], bookingStatus: 'cancelled' as const };
      const result = canCheckIn(booking, mockSpaces);
      expect(result.allowed).toBe(false);
      expect(result.reason).toContain('hủy');
    });

    it('prevents check-out if booking is not checked_in', () => {
      const booking = mockBookings[0]; // confirmed, not checked_in yet
      const result = canCheckOut(booking);
      expect(result.allowed).toBe(false);
    });

    it('allows check-out if booking is checked_in', () => {
      const booking = { ...mockBookings[0], bookingStatus: 'checked_in' as const };
      const result = canCheckOut(booking);
      expect(result.allowed).toBe(true);
    });

    it('prevents check-out if booking is already checked_out (double check-out prevention)', () => {
      const booking = { ...mockBookings[0], bookingStatus: 'checked_out' as const };
      const result = canCheckOut(booking);
      expect(result.allowed).toBe(false);
      expect(result.reason).toContain('Checked-out');
    });
  });

  describe('Task Overdue Calculation', () => {
    it('identifies overdue tasks accurately', () => {
      const pastTask: Task = {
        id: 'tsk-1',
        organizationId: 'org-1',
        locationId: 'loc-1',
        title: 'Dọn phòng',
        description: 'Vệ sinh phòng',
        type: 'housekeeping',
        priority: 'normal',
        status: 'todo',
        dueAt: '2026-08-01T10:00:00Z',
        checklist: [],
        createdAt: '2026-08-01T08:00:00Z',
        updatedAt: '2026-08-01T08:00:00Z',
      };

      const now = '2026-08-12T10:00:00Z';
      expect(isTaskOverdue(pastTask, now)).toBe(true);

      const completedTask = { ...pastTask, status: 'completed' as const };
      expect(isTaskOverdue(completedTask, now)).toBe(false);
    });
  });

  describe('Asset Movement and History', () => {
    it('records asset movement', () => {
      const asset: Asset = {
        id: 'ast-1',
        organizationId: 'org-1',
        code: 'AST-001',
        name: 'Tủ lạnh Panasonic 250L',
        category: 'Điện tử',
        locationId: 'loc-1',
        spaceId: 'sp-1',
        condition: 'good',
        createdAt: '2026-08-01T00:00:00Z',
        updatedAt: '2026-08-01T00:00:00Z',
      };

      const moved = recordAssetMovement(asset, 'loc-1', 'sp-2');
      expect(moved.spaceId).toBe('sp-2');
    });

    it('records asset condition change and notes', () => {
      const asset: Asset = {
        id: 'ast-1',
        organizationId: 'org-1',
        code: 'AST-001',
        name: 'Tủ lạnh Panasonic 250L',
        category: 'Điện tử',
        locationId: 'loc-1',
        spaceId: 'sp-1',
        condition: 'good',
        createdAt: '2026-08-01T00:00:00Z',
        updatedAt: '2026-08-01T00:00:00Z',
      };

      const updated = recordAssetConditionChange(asset, 'damaged', 'Bị rò rỉ gas');
      expect(updated.condition).toBe('damaged');
      expect(updated.notes).toContain('Bị rò rỉ gas');
    });
  });

  describe('Permissions Engine', () => {
    it('owner and admin have all capabilities', () => {
      expect(hasPermission('owner', 'manage_organization')).toBe(true);
      expect(hasPermission('admin', 'manage_bookings')).toBe(true);
    });

    it('location manager cannot manage organization', () => {
      expect(hasPermission('location_manager', 'manage_organization')).toBe(false);
      expect(hasPermission('location_manager', 'manage_spaces')).toBe(true);
    });

    it('reception can manage bookings and check in/out but not maintenance', () => {
      expect(hasPermission('reception', 'manage_bookings')).toBe(true);
      expect(hasPermission('reception', 'check_in_out')).toBe(true);
      expect(hasPermission('reception', 'manage_maintenance')).toBe(false);
    });

    it('housekeeping can only manage housekeeping and view', () => {
      expect(hasPermission('housekeeping', 'manage_housekeeping')).toBe(true);
      expect(hasPermission('housekeeping', 'manage_bookings')).toBe(false);
    });

    it('enforces location scope restrictions', () => {
      expect(hasPermission('location_manager', 'manage_spaces', ['loc-1'], 'loc-2')).toBe(false);
      expect(hasPermission('location_manager', 'manage_spaces', ['loc-1'], 'loc-1')).toBe(true);
    });
  });
});
