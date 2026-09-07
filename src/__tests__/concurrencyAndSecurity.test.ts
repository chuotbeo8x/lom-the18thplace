import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { isTimeOverlapping } from '../services/bookingService';
import { hasCapabilityWithLocation } from '../services/permissionService';
import { Person } from '../types';

const read = (relativePath: string) => fs.readFileSync(path.resolve(process.cwd(), relativePath), 'utf8');

describe('Booking interval semantics', () => {
  it('treats adjacent intervals as non-overlapping', () => {
    expect(isTimeOverlapping('2026-09-07T10:00:00Z', '2026-09-07T12:00:00Z', '2026-09-07T12:00:00Z', '2026-09-07T14:00:00Z')).toBe(false);
  });

  it('detects actual overlap', () => {
    expect(isTimeOverlapping('2026-09-07T10:00:00Z', '2026-09-07T12:00:00Z', '2026-09-07T11:59:00Z', '2026-09-07T14:00:00Z')).toBe(true);
  });
});

describe('Postgres concurrency architecture', () => {
  it('does not carry Firestore SpaceLock persistence into runtime', () => {
    const context = read('src/context/SupabaseAppContext.tsx');
    const bookingRepo = read('src/repositories/supabase/SupabaseBookingRepository.ts');
    expect(context).not.toContain('SpaceLock');
    expect(bookingRepo).not.toContain('SpaceLock');
    expect(bookingRepo).not.toContain('spaceLocks');
  });

  it('uses one trusted create RPC for booking plus space reservations', () => {
    const bookingRepo = read('src/repositories/supabase/SupabaseBookingRepository.ts');
    expect(bookingRepo).toContain("rpc('create_booking_with_spaces'");
  });

  it('uses one trusted update RPC for booking plus reservation replacement', () => {
    const bookingRepo = read('src/repositories/supabase/SupabaseBookingRepository.ts');
    expect(bookingRepo).toContain("rpc('update_booking_with_spaces'");
  });

  it('keeps booking status lifecycle in a trusted RPC', () => {
    const bookingRepo = read('src/repositories/supabase/SupabaseBookingRepository.ts');
    expect(bookingRepo).toContain("rpc('set_booking_status'");
  });
});

describe('Location authorization semantics', () => {
  const basePerson: Person = {
    id: '11111111-1111-1111-1111-111111111111',
    organizationId: '22222222-2222-2222-2222-222222222222',
    name: 'Operator',
    phone: '',
    email: 'operator@example.com',
    status: 'active',
    assignedLocationIds: ['33333333-3333-3333-3333-333333333333'],
    roles: ['reception'],
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  it('allows a scoped role inside an assigned location', () => {
    expect(hasCapabilityWithLocation(basePerson, 'manageBookings', '33333333-3333-3333-3333-333333333333')).toBe(true);
  });

  it('denies a scoped role outside assigned locations', () => {
    expect(hasCapabilityWithLocation(basePerson, 'manageBookings', '44444444-4444-4444-4444-444444444444')).toBe(false);
  });

  it('allows owner/admin cross-location access', () => {
    expect(hasCapabilityWithLocation({ ...basePerson, roles: ['owner'], assignedLocationIds: [] }, 'manageBookings', '44444444-4444-4444-4444-444444444444')).toBe(true);
  });
});
