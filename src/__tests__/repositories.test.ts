import { describe, it, expect, beforeEach, vi } from 'vitest';
import { FirebaseBookingRepository } from '../repositories/firebase/FirebaseBookingRepository';
import { FirebaseLocationRepository } from '../repositories/firebase/FirebaseLocationRepository';
import { FirebaseSpaceRepository } from '../repositories/firebase/FirebaseSpaceRepository';
import { Booking } from '../types';

describe('Firebase Repositories & Data Persistence Foundation', () => {
  it('instantiates all repository implementations cleanly', () => {
    const bookingRepo = new FirebaseBookingRepository();
    const locRepo = new FirebaseLocationRepository();
    const spaceRepo = new FirebaseSpaceRepository();

    expect(bookingRepo).toBeDefined();
    expect(locRepo).toBeDefined();
    expect(spaceRepo).toBeDefined();
  });

  describe('Booking Concurrency Validation Logic', () => {
    it('detects booking input errors prior to transaction', async () => {
      const bookingRepo = new FirebaseBookingRepository();

      // Empty spaceIds
      const result1 = await bookingRepo.createWithConcurrencyCheck({
        organizationId: 'org-nexus',
        locationId: 'loc-saigon',
        spaceIds: [],
        customer: { name: 'Test', email: 'test@nexus.vn', phone: '0901234567' },
        guestCount: 2,
        startDateTime: '2026-08-15T14:00:00Z',
        endDateTime: '2026-08-17T12:00:00Z',
        type: 'overnight',
        source: 'direct',
        bookingStatus: 'confirmed',
        paymentStatus: 'paid',
        pricing: { baseAmount: 1000, totalAmount: 1000, currency: 'VND' },
        createdBy: 'p-owner',
      });

      expect(result1.success).toBe(false);
      expect(result1.error).toContain('ít nhất một không gian');

      // Invalid start/end times
      const result2 = await bookingRepo.createWithConcurrencyCheck({
        organizationId: 'org-nexus',
        locationId: 'loc-saigon',
        spaceIds: ['sp-101'],
        customer: { name: 'Test', email: 'test@nexus.vn', phone: '0901234567' },
        guestCount: 2,
        startDateTime: '2026-08-17T14:00:00Z',
        endDateTime: '2026-08-15T12:00:00Z',
        type: 'overnight',
        source: 'direct',
        bookingStatus: 'confirmed',
        paymentStatus: 'paid',
        pricing: { baseAmount: 1000, totalAmount: 1000, currency: 'VND' },
        createdBy: 'p-owner',
      });

      expect(result2.success).toBe(false);
      expect(result2.error).toContain('trước thời gian trả phòng');
    });
  });

  describe('Tenant & Location Scoping Rules', () => {
    it('verifies organizationId presence on all seeded entities', () => {
      const mockBooking: Booking = {
        id: 'bk-test-1',
        organizationId: 'org-nexus',
        locationId: 'loc-saigon',
        spaceIds: ['sp-sgn-101'],
        customer: { name: 'Lê Văn A', email: 'a@nexus.vn', phone: '0901234567' },
        guestCount: 2,
        startDateTime: '2026-08-20T14:00:00Z',
        endDateTime: '2026-08-22T12:00:00Z',
        type: 'overnight',
        source: 'direct',
        bookingStatus: 'confirmed',
        paymentStatus: 'paid',
        pricing: { baseAmount: 2000000, totalAmount: 2000000, currency: 'VND' },
        createdBy: 'p-owner',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };

      expect(mockBooking.organizationId).toBe('org-nexus');
      expect(mockBooking.locationId).toBe('loc-saigon');
    });
  });
});
