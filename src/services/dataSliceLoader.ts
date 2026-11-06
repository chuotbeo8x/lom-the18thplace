import { SupabaseBookingRepository } from '../repositories/supabase/SupabaseBookingRepository';
import { SupabaseOperationalReader } from '../repositories/supabase/SupabaseOperationalReader';
import { SupabaseSpaceReader } from '../repositories/supabase/SupabaseSpaceReader';
import type { SupabaseBootstrapData } from './supabaseBootstrapService';
import type { DataSlice, SlicePatch } from './dataSlices';

const bookingRepository = new SupabaseBookingRepository();
const spaceReader = new SupabaseSpaceReader();

export const SLICE_LOADERS: { [K in DataSlice]: (organizationId: string) => Promise<SupabaseBootstrapData[K]> } = {
  spaces: (orgId) => spaceReader.getAll(orgId),
  bookings: (orgId) => bookingRepository.getAll(orgId),
  tasks: SupabaseOperationalReader.tasks,
  assets: SupabaseOperationalReader.assets,
  maintenanceIssues: SupabaseOperationalReader.maintenance,
  activityLogs: SupabaseOperationalReader.activity,
  inventoryCategories: SupabaseOperationalReader.inventoryCategories,
  inventoryItems: SupabaseOperationalReader.inventoryItems,
  stockLocations: SupabaseOperationalReader.stockLocations,
  stockBalances: SupabaseOperationalReader.stockBalances,
  stockMovements: SupabaseOperationalReader.stockMovements,
  locationInventorySettings: SupabaseOperationalReader.inventorySettings,
};

export async function loadDataSlices(organizationId: string, slices: readonly DataSlice[]): Promise<SlicePatch> {
  const entries = await Promise.all(
    slices.map(async (slice) => [slice, await SLICE_LOADERS[slice](organizationId)] as const),
  );
  return Object.fromEntries(entries) as SlicePatch;
}
