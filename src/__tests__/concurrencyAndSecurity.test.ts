import { describe, it, expect, beforeEach, vi } from 'vitest';
import { SpaceLock, SpaceReservationInterval, OrganizationMembership, Booking, PersonRole } from '../types';

/**
 * MOCK AUTHORITATIVE FIRESTORE TRANSACTION SIMULATOR
 * Simulates real optimistic concurrency, document-level read locks, and automatic retries.
 */
class MockFirestoreLockStore {
  public spaceLocks = new Map<string, SpaceLock>();
  public bookings = new Map<string, Booking>();
  public lockVersions = new Map<string, number>();

  public getSpaceLock(spaceId: string): SpaceLock {
    const existing = this.spaceLocks.get(spaceId);
    if (existing) {
      return JSON.parse(JSON.stringify(existing));
    }
    return {
      spaceId,
      organizationId: 'org-nexus',
      locationId: 'loc-saigon',
      intervals: [],
      updatedAt: new Date().toISOString(),
    };
  }

  public runTransaction<T>(
    transactionFn: (ctx: {
      getLock: (spaceId: string) => SpaceLock;
      setLock: (spaceId: string, lock: SpaceLock) => void;
      setBooking: (bookingId: string, booking: Booking) => void;
    }) => Promise<T>
  ): Promise<T> {
    return new Promise(async (resolve, reject) => {
      let attempts = 0;
      const maxAttempts = 10;

      while (attempts < maxAttempts) {
        attempts++;
        const readVersions = new Map<string, number>();
        const pendingLockWrites = new Map<string, SpaceLock>();
        const pendingBookingWrites = new Map<string, Booking>();

        const ctx = {
          getLock: (spaceId: string) => {
            const version = this.lockVersions.get(spaceId) || 0;
            readVersions.set(spaceId, version);
            return this.getSpaceLock(spaceId);
          },
          setLock: (spaceId: string, lock: SpaceLock) => {
            pendingLockWrites.set(spaceId, lock);
          },
          setBooking: (bookingId: string, booking: Booking) => {
            pendingBookingWrites.set(bookingId, booking);
          },
        };

        try {
          const result = await transactionFn(ctx);

          // Optimistic Concurrency Commit Verification
          let hasConflict = false;
          for (const [spaceId, readVersion] of readVersions.entries()) {
            const currentVersion = this.lockVersions.get(spaceId) || 0;
            if (currentVersion !== readVersion) {
              hasConflict = true;
              break;
            }
          }

          if (hasConflict) {
            // Simulated transaction retry delay
            await new Promise((r) => setTimeout(r, Math.random() * 10 + 5));
            continue;
          }

          // Atomic Commit
          for (const [spaceId, lock] of pendingLockWrites.entries()) {
            this.spaceLocks.set(spaceId, JSON.parse(JSON.stringify(lock)));
            const v = this.lockVersions.get(spaceId) || 0;
            this.lockVersions.set(spaceId, v + 1);
          }
          for (const [bId, b] of pendingBookingWrites.entries()) {
            this.bookings.set(bId, JSON.parse(JSON.stringify(b)));
          }

          return resolve(result);
        } catch (err) {
          return reject(err);
        }
      }
      reject(new Error('Transaction exceeded maximum retry attempts due to heavy contention.'));
    });
  }
}

/**
 * CONCURRENCY RESERVATION ENGINE USING MOCK FIRESTORE STORE
 */
async function executeReserveBooking(
  store: MockFirestoreLockStore,
  bookingData: {
    id: string;
    organizationId: string;
    locationId: string;
    spaceIds: string[];
    startDateTime: string;
    endDateTime: string;
    customerName: string;
  }
): Promise<{ success: boolean; bookingId?: string; error?: string }> {
  const newStart = new Date(bookingData.startDateTime).getTime();
  const newEnd = new Date(bookingData.endDateTime).getTime();

  return store.runTransaction(async (ctx) => {
    // 1. Transactional reads: acquire locks for ALL requested spaces
    const locks = bookingData.spaceIds.map((sId) => ctx.getLock(sId));

    // 2. Interval collision check: newStart < existingEnd && newEnd > existingStart
    for (const lock of locks) {
      for (const inv of lock.intervals) {
        if (inv.status === 'cancelled') continue;

        const exStart = new Date(inv.startDateTime).getTime();
        const exEnd = new Date(inv.endDateTime).getTime();

        if (newStart < exEnd && newEnd > exStart) {
          return {
            success: false,
            error: `Xung đột lịch đặt phòng: Không gian ${lock.spaceId} đã có đơn đặt #${inv.bookingId} trong khoảng thời gian này.`,
          };
        }
      }
    }

    // 3. Update locks for all spaces atomically
    const newInterval: SpaceReservationInterval = {
      bookingId: bookingData.id,
      startDateTime: bookingData.startDateTime,
      endDateTime: bookingData.endDateTime,
      status: 'confirmed',
    };

    for (const lock of locks) {
      const updatedLock: SpaceLock = {
        ...lock,
        intervals: [...lock.intervals, newInterval],
        updatedAt: new Date().toISOString(),
      };
      ctx.setLock(lock.spaceId, updatedLock);
    }

    // 4. Save booking
    const booking: Booking = {
      id: bookingData.id,
      organizationId: bookingData.organizationId,
      locationId: bookingData.locationId,
      spaceIds: bookingData.spaceIds,
      customer: { name: bookingData.customerName, email: 'test@nexus.vn', phone: '0901234567' },
      guestCount: 2,
      startDateTime: bookingData.startDateTime,
      endDateTime: bookingData.endDateTime,
      type: 'overnight',
      source: 'direct',
      bookingStatus: 'confirmed',
      paymentStatus: 'paid',
      pricing: { baseAmount: 1000, totalAmount: 1000, currency: 'VND' },
      createdBy: 'p-owner',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    ctx.setBooking(bookingData.id, booking);

    return { success: true, bookingId: bookingData.id };
  });
}

describe('Authoritative Booking Concurrency & Multi-Space Atomicity Tests', () => {
  let store: MockFirestoreLockStore;

  beforeEach(() => {
    store = new MockFirestoreLockStore();
  });

  it('1. Simultaneous Single-Space Concurrency Test: Exactly 1 succeeds, 1 fails with conflict, no orphan locks', async () => {
    const spaceId = 'sp-sgn-101';
    const start = '2026-09-01T14:00:00Z';
    const end = '2026-09-03T12:00:00Z';

    const req1 = executeReserveBooking(store, {
      id: 'bk-client-1',
      organizationId: 'org-nexus',
      locationId: 'loc-saigon',
      spaceIds: [spaceId],
      startDateTime: start,
      endDateTime: end,
      customerName: 'Khách Hàng 1',
    });

    const req2 = executeReserveBooking(store, {
      id: 'bk-client-2',
      organizationId: 'org-nexus',
      locationId: 'loc-saigon',
      spaceIds: [spaceId],
      startDateTime: start,
      endDateTime: end,
      customerName: 'Khách Hàng 2',
    });

    // Execute near-simultaneously
    const [res1, res2] = await Promise.all([req1, req2]);

    const successes = [res1, res2].filter((r) => r.success);
    const failures = [res1, res2].filter((r) => !r.success);

    expect(successes).toHaveLength(1);
    expect(failures).toHaveLength(1);
    expect(failures[0].error).toContain('Xung đột lịch đặt phòng');

    // Verify exactly 1 booking exists in store
    expect(store.bookings.size).toBe(1);

    // Verify space lock state
    const lock = store.getSpaceLock(spaceId);
    expect(lock.intervals).toHaveLength(1);
    expect(lock.intervals[0].bookingId).toBe(successes[0].bookingId);
  });

  it('2. Simultaneous Multi-Space Atomicity Test: Conflict on Space B leaves ZERO orphan lock on Space C', async () => {
    // Client 1 reserves Space A & Space B
    // Client 2 reserves Space B & Space C
    const req1 = executeReserveBooking(store, {
      id: 'bk-multispace-1',
      organizationId: 'org-nexus',
      locationId: 'loc-saigon',
      spaceIds: ['sp-A', 'sp-B'],
      startDateTime: '2026-09-10T14:00:00Z',
      endDateTime: '2026-09-12T12:00:00Z',
      customerName: 'Đoàn Khách 1',
    });

    const req2 = executeReserveBooking(store, {
      id: 'bk-multispace-2',
      organizationId: 'org-nexus',
      locationId: 'loc-saigon',
      spaceIds: ['sp-B', 'sp-C'],
      startDateTime: '2026-09-10T14:00:00Z',
      endDateTime: '2026-09-12T12:00:00Z',
      customerName: 'Đoàn Khách 2',
    });

    const [res1, res2] = await Promise.all([req1, req2]);

    const successes = [res1, res2].filter((r) => r.success);
    const failures = [res1, res2].filter((r) => !r.success);

    expect(successes).toHaveLength(1);
    expect(failures).toHaveLength(1);

    // Identify winning & losing space requests
    const winningId = successes[0].bookingId;
    const losingId = failures[0] === res1 ? 'bk-multispace-1' : 'bk-multispace-2';

    // Verify Space C is either clean or properly owned by winner, with NO orphan lock from loser
    const lockC = store.getSpaceLock('sp-C');
    const orphanLocksOnC = lockC.intervals.filter((i) => i.bookingId === losingId);
    expect(orphanLocksOnC).toHaveLength(0);
  });

  it('3. Boundary Interval Test: Adjacent bookings (checkout == next checkin) ARE ALLOWED', async () => {
    const spaceId = 'sp-sgn-102';

    // Booking 1: Sept 1 to Sept 3 (ends at 12:00)
    const res1 = await executeReserveBooking(store, {
      id: 'bk-adj-1',
      organizationId: 'org-nexus',
      locationId: 'loc-saigon',
      spaceIds: [spaceId],
      startDateTime: '2026-09-01T14:00:00Z',
      endDateTime: '2026-09-03T12:00:00Z',
      customerName: 'Khách Hàng Rời đi',
    });

    // Booking 2: Sept 3 (starts at 12:00) to Sept 5
    const res2 = await executeReserveBooking(store, {
      id: 'bk-adj-2',
      organizationId: 'org-nexus',
      locationId: 'loc-saigon',
      spaceIds: [spaceId],
      startDateTime: '2026-09-03T12:00:00Z',
      endDateTime: '2026-09-05T12:00:00Z',
      customerName: 'Khách Hàng Đến mới',
    });

    expect(res1.success).toBe(true);
    expect(res2.success).toBe(true);

    const lock = store.getSpaceLock(spaceId);
    expect(lock.intervals).toHaveLength(2);
  });
});

describe('Multi-Tenant Organization Membership & Security Rules Simulation', () => {
  const mockMemberships: Record<string, OrganizationMembership> = {
    'user-owner-A_org-nexus': {
      id: 'user-owner-A_org-nexus',
      userId: 'user-owner-A',
      organizationId: 'org-nexus',
      personId: 'p-owner',
      roles: ['owner'],
      assignedLocationIds: ['loc-saigon', 'loc-danang', 'loc-hanoi'],
      status: 'active',
      createdAt: '2026-01-01T00:00:00Z',
      updatedAt: '2026-01-01T00:00:00Z',
    },
    'user-reception-saigon_org-nexus': {
      id: 'user-reception-saigon_org-nexus',
      userId: 'user-reception-saigon',
      organizationId: 'org-nexus',
      personId: 'p-letan-saigon',
      roles: ['reception'],
      assignedLocationIds: ['loc-saigon'],
      status: 'active',
      createdAt: '2026-01-01T00:00:00Z',
      updatedAt: '2026-01-01T00:00:00Z',
    },
    'user-viewer_org-nexus': {
      id: 'user-viewer_org-nexus',
      userId: 'user-viewer',
      organizationId: 'org-nexus',
      personId: 'p-viewer',
      roles: ['collaborator'],
      assignedLocationIds: ['loc-saigon'],
      status: 'active',
      createdAt: '2026-01-01T00:00:00Z',
      updatedAt: '2026-01-01T00:00:00Z',
    },
  };

  function evaluateSecurityRule(
    uid: string,
    action: 'read' | 'write' | 'update_membership',
    docOrgId: string,
    docLocationId?: string,
    requestedRoles?: PersonRole[]
  ): { allowed: boolean; reason?: string } {
    const membership = mockMemberships[`${uid}_${docOrgId}`];

    // 1. Cross-organization access denial
    if (!membership || membership.status !== 'active') {
      return { allowed: false, reason: 'CROSS_TENANT_DENIED: No active membership in organization.' };
    }

    // 2. Membership update privilege escalation protection
    if (action === 'update_membership') {
      const isOwnerOrAdmin = membership.roles.includes('owner') || membership.roles.includes('admin');
      if (!isOwnerOrAdmin) {
        return { allowed: false, reason: 'PRIVILEGE_ESCALATION_DENIED: Only Owner or Admin can modify memberships.' };
      }
      return { allowed: true };
    }

    // 3. Read evaluation
    if (action === 'read') {
      return { allowed: true };
    }

    // 4. Write evaluation
    if (action === 'write') {
      // Viewer write denial
      const isViewer = membership.roles.length === 1 && (membership.roles.includes('collaborator'));
      if (isViewer) {
        return { allowed: false, reason: 'VIEWER_WRITE_DENIED: Viewer/Collaborator role has read-only access.' };
      }

      // Location scope check
      if (docLocationId) {
        const isOwnerOrAdmin = membership.roles.includes('owner') || membership.roles.includes('admin');
        const hasLocationAccess = isOwnerOrAdmin || membership.assignedLocationIds.includes(docLocationId);

        if (!hasLocationAccess) {
          return { allowed: false, reason: 'UNAUTHORIZED_LOCATION_DENIED: User is not assigned to this location.' };
        }
      }

      return { allowed: true };
    }

    return { allowed: false, reason: 'UNKNOWN_ACTION' };
  }

  it('4. Authenticated Organization Membership resolves access correctly', () => {
    const res = evaluateSecurityRule('user-owner-A', 'read', 'org-nexus');
    expect(res.allowed).toBe(true);
  });

  it('5. Cross-organization read denial: User A in Org A cannot read Org B', () => {
    const res = evaluateSecurityRule('user-owner-A', 'read', 'org-other-corp');
    expect(res.allowed).toBe(false);
    expect(res.reason).toContain('CROSS_TENANT_DENIED');
  });

  it('6. Cross-organization write denial: User A in Org A cannot write to Org B', () => {
    const res = evaluateSecurityRule('user-owner-A', 'write', 'org-other-corp');
    expect(res.allowed).toBe(false);
    expect(res.reason).toContain('CROSS_TENANT_DENIED');
  });

  it('7. Unauthorized Location denial: Saigon Receptionist cannot write to Da Nang location', () => {
    const res = evaluateSecurityRule('user-reception-saigon', 'write', 'org-nexus', 'loc-danang');
    expect(res.allowed).toBe(false);
    expect(res.reason).toContain('UNAUTHORIZED_LOCATION_DENIED');
  });

  it('8. Viewer write denial: Collaborator/Viewer role cannot write or modify bookings', () => {
    const res = evaluateSecurityRule('user-viewer', 'write', 'org-nexus', 'loc-saigon');
    expect(res.allowed).toBe(false);
    expect(res.reason).toContain('VIEWER_WRITE_DENIED');
  });

  it('9. Privilege escalation denial: Receptionist cannot edit own membership to Admin', () => {
    const res = evaluateSecurityRule('user-reception-saigon', 'update_membership', 'org-nexus', undefined, ['admin']);
    expect(res.allowed).toBe(false);
    expect(res.reason).toContain('PRIVILEGE_ESCALATION_DENIED');
  });
});
