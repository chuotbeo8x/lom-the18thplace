import type { SupabaseBootstrapData } from './supabaseBootstrapService';

/**
 * Operational datasets that can be re-read on their own, without re-running the
 * whole bootstrap. Identity and authority data (organization, membership, people,
 * locations) are deliberately not slices: a change there always re-reads everything.
 */
export const DATA_SLICES = [
  'spaces',
  'bookings',
  'tasks',
  'assets',
  'maintenanceIssues',
  'activityLogs',
  'inventoryCategories',
  'inventoryItems',
  'stockLocations',
  'stockBalances',
  'stockMovements',
  'locationInventorySettings',
] as const;

export type DataSlice = typeof DATA_SLICES[number];
export type SlicePatch = Partial<Pick<SupabaseBootstrapData, DataSlice>>;
export type RefreshScope = 'all' | DataSlice[];

/**
 * Which datasets a Realtime change on `table` can affect.
 *
 * Each slice's reader only joins `locations` (for organization scoping) besides its
 * own tables, and a `locations` change re-reads everything, so a slice never shows
 * stale data from another table. Unknown tables fail safe to a full re-read.
 */
const TABLE_SCOPE: Record<string, RefreshScope> = {
  organizations: 'all',
  organization_memberships: 'all',
  membership_locations: 'all',
  locations: 'all',
  people: 'all',
  spaces: ['spaces'],
  bookings: ['bookings'],
  space_reservations: ['bookings'],
  tasks: ['tasks'],
  task_checklist_items: ['tasks'],
  assets: ['assets'],
  maintenance_issues: ['maintenanceIssues'],
  inventory_categories: ['inventoryCategories'],
  inventory_items: ['inventoryItems'],
  // Stock balances embed their stock location's location_id.
  stock_locations: ['stockLocations', 'stockBalances'],
  location_inventory_settings: ['locationInventorySettings'],
  stock_balances: ['stockBalances'],
  stock_movements: ['stockMovements'],
  activity_logs: ['activityLogs'],
};

export const REALTIME_TABLES = Object.keys(TABLE_SCOPE);

export function refreshScopeForTable(table: string | undefined): RefreshScope {
  return (table && TABLE_SCOPE[table]) || 'all';
}

/** Union of pending scopes; 'all' absorbs everything. */
export function mergeRefreshScopes(current: RefreshScope | null, next: RefreshScope): RefreshScope {
  if (current === 'all' || next === 'all') return 'all';
  return [...new Set([...(current ?? []), ...next])];
}
