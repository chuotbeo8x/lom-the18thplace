import type { SupabaseBootstrapData } from './supabaseBootstrapService';

/**
 * Operational datasets that can be re-read on their own, without re-running the
 * whole bootstrap. Identity and authority data (organization, membership, people,
 * locations) are deliberately not slices: a change there always re-reads everything.
 */
export const DATA_SLICES = [
  'spaces',
  'bookings',
  'bookingPayments',
  'spaceRateRules',
  'bookingVouchers',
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
 * How much history each growing dataset loads. Open work and in-house stays are
 * always loaded in full; these bounds only trim history, and the user can extend
 * them from the screens that show it (calendar navigation, "load more").
 */
export const READ_DEFAULTS = {
  bookingPastDays: 30,
  bookingFutureDays: 180,
  closedTaskDays: 30,
  activityPageSize: 100,
  stockMovementPageSize: 200,
} as const;

export interface ReadOptions {
  bookingFrom: string;
  bookingTo: string;
  closedTasksSince: string;
  activityLimit: number;
  stockMovementLimit: number;
  /** Also read every stock movement on or after this time (ISO), beyond the newest N. */
  stockMovementsSince?: string;
}

/** What the user has asked to see beyond the defaults during this session. */
export interface ReadExtent {
  bookingFrom?: string;
  bookingTo?: string;
  activityLimit: number;
  stockMovementLimit: number;
  stockMovementsSince?: string;
}

export const defaultReadExtent = (): ReadExtent => ({
  activityLimit: READ_DEFAULTS.activityPageSize,
  stockMovementLimit: READ_DEFAULTS.stockMovementPageSize,
});

const DAY_MS = 24 * 60 * 60 * 1000;
// Day-aligned (UTC) so the window is stable within a day and comparable as strings.
const dayStart = (time: number) => new Date(Math.floor(time / DAY_MS) * DAY_MS).toISOString();
const dayEnd = (time: number) => new Date(Math.floor(time / DAY_MS) * DAY_MS + DAY_MS - 1).toISOString();

export function resolveReadOptions(extent: ReadExtent, now: Date = new Date()): ReadOptions {
  const defaultFrom = dayStart(now.getTime() - READ_DEFAULTS.bookingPastDays * DAY_MS);
  const defaultTo = dayEnd(now.getTime() + READ_DEFAULTS.bookingFutureDays * DAY_MS);
  return {
    bookingFrom: extent.bookingFrom && extent.bookingFrom < defaultFrom ? extent.bookingFrom : defaultFrom,
    bookingTo: extent.bookingTo && extent.bookingTo > defaultTo ? extent.bookingTo : defaultTo,
    closedTasksSince: dayStart(now.getTime() - READ_DEFAULTS.closedTaskDays * DAY_MS),
    activityLimit: extent.activityLimit,
    stockMovementLimit: extent.stockMovementLimit,
    stockMovementsSince: extent.stockMovementsSince,
  };
}

/**
 * Datasets read for the booking window. Payments follow their bookings, so a report
 * over a period always has every payment of the stays it shows.
 */
export const BOOKING_RANGE_SLICES: DataSlice[] = ['bookings', 'bookingPayments'];

/** Read stock movements back to `since` as well; returns null when already covered. */
export function extendStockMovementsSince(extent: ReadExtent, since: string): ReadExtent | null {
  const wanted = dayStart(new Date(since).getTime());
  if (extent.stockMovementsSince && extent.stockMovementsSince <= wanted) return null;
  return { ...extent, stockMovementsSince: wanted };
}

/** Widen the booking window to cover [from, to]; returns null when already covered. */
export function extendBookingRange(extent: ReadExtent, current: ReadOptions, from: string, to: string): ReadExtent | null {
  const wantFrom = dayStart(new Date(from).getTime());
  const wantTo = dayEnd(new Date(to).getTime());
  if (wantFrom >= current.bookingFrom && wantTo <= current.bookingTo) return null;
  return {
    ...extent,
    bookingFrom: wantFrom < current.bookingFrom ? wantFrom : current.bookingFrom,
    bookingTo: wantTo > current.bookingTo ? wantTo : current.bookingTo,
  };
}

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
  membership_invitations: 'all',
  locations: 'all',
  people: 'all',
  spaces: ['spaces'],
  bookings: ['bookings'],
  booking_payments: ['bookingPayments', 'bookings'],
  space_rate_rules: ['spaceRateRules'],
  booking_vouchers: ['bookingVouchers'],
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
