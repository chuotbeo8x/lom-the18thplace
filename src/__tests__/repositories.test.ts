import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  SupabaseBookingRepository,
  SupabaseLocationRepository,
  SupabaseSpaceRepository,
  SupabaseTaskRepository,
  SupabaseAssetRepository,
  SupabaseMaintenanceRepository,
} from '../repositories/supabase';

const read = (relativePath: string) => fs.readFileSync(path.resolve(process.cwd(), relativePath), 'utf8');

describe('Supabase repository foundation', () => {
  it('instantiates core repository implementations', () => {
    expect(new SupabaseBookingRepository()).toBeDefined();
    expect(new SupabaseLocationRepository()).toBeDefined();
    expect(new SupabaseSpaceRepository()).toBeDefined();
    expect(new SupabaseTaskRepository()).toBeDefined();
    expect(new SupabaseAssetRepository()).toBeDefined();
    expect(new SupabaseMaintenanceRepository()).toBeDefined();
  });

  it('routes booking mutations through trusted RPCs', () => {
    const source = read('src/repositories/supabase/SupabaseBookingRepository.ts');
    expect(source).toContain("rpc('create_booking_with_spaces'");
    expect(source).toContain("rpc('update_booking_with_spaces'");
    expect(source).toContain("rpc('set_booking_status'");
    expect(source).not.toContain('spaceLocks');
    expect(source).not.toContain('runTransaction');
  });

  it('keeps browser Supabase config publishable-only', () => {
    const source = read('src/lib/supabase.ts');
    expect(source).toContain('VITE_SUPABASE_PUBLISHABLE_KEY');
    expect(source).not.toContain('service_role');
    expect(source).not.toContain('SUPABASE_SECRET');
  });

  it('routes inventory mutations through the trusted stock movement RPC', () => {
    const source = read('src/services/supabaseInventoryService.ts');
    expect(source).toContain("rpc('record_stock_movement'");
    expect(source).not.toContain("from('stock_balances').update");
  });

  it('runtime context no longer depends on Firestore seeding or Firebase repositories', () => {
    const source = read('src/context/SupabaseAppContext.tsx');
    expect(source).not.toContain('seedFirestoreData');
    expect(source).not.toContain('Firebase');
    expect(source).not.toContain('INITIAL_');
  });
});
