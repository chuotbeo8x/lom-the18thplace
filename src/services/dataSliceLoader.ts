import { SupabaseBookingRepository } from '../repositories/supabase/SupabaseBookingRepository';
import { SupabaseOperationalReader } from '../repositories/supabase/SupabaseOperationalReader';
import { SupabaseSpaceReader } from '../repositories/supabase/SupabaseSpaceReader';
import type { SupabaseBootstrapData } from './supabaseBootstrapService';
import { defaultReadExtent, resolveReadOptions, type DataSlice, type ReadOptions, type SlicePatch } from './dataSlices';

const bookingRepository = new SupabaseBookingRepository();
const spaceReader = new SupabaseSpaceReader();

type SliceLoader<K extends DataSlice> = (organizationId: string, options: ReadOptions) => Promise<SupabaseBootstrapData[K]>;

export const SLICE_LOADERS: { [K in DataSlice]: SliceLoader<K> } = {
  spaces: (orgId) => spaceReader.getAll(orgId),
  bookings: (orgId, options) => bookingRepository.getWindow(orgId, options.bookingFrom, options.bookingTo),
  bookingPayments: (orgId, options) => SupabaseOperationalReader.bookingPayments(orgId, { from: options.bookingFrom, to: options.bookingTo }),
  spaceRateRules: SupabaseOperationalReader.spaceRateRules,
  bookingVouchers: SupabaseOperationalReader.bookingVouchers,
  tasks: (orgId, options) => SupabaseOperationalReader.tasks(orgId, options.closedTasksSince),
  assets: SupabaseOperationalReader.assets,
  maintenanceIssues: SupabaseOperationalReader.maintenance,
  activityLogs: (orgId, options) => SupabaseOperationalReader.activity(orgId, options.activityLimit),
  inventoryCategories: SupabaseOperationalReader.inventoryCategories,
  inventoryItems: SupabaseOperationalReader.inventoryItems,
  stockLocations: SupabaseOperationalReader.stockLocations,
  stockBalances: SupabaseOperationalReader.stockBalances,
  stockMovements: (orgId, options) => SupabaseOperationalReader.recentStockMovements(orgId, options.stockMovementLimit, options.stockMovementsSince),
  locationInventorySettings: SupabaseOperationalReader.inventorySettings,
};

export async function loadDataSlices(
  organizationId: string,
  slices: readonly DataSlice[],
  options: ReadOptions = resolveReadOptions(defaultReadExtent()),
): Promise<SlicePatch> {
  const entries = await Promise.all(
    slices.map(async (slice) => [slice, await (SLICE_LOADERS[slice] as SliceLoader<DataSlice>)(organizationId, options)] as const),
  );
  return Object.fromEntries(entries) as SlicePatch;
}
