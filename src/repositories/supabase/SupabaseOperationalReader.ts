import { requireSupabase } from '../../lib/supabase';
import type { ActivityLog, Asset, BookingPayment, BookingVoucher, InventoryCategory, InventoryItem, LocationInventorySetting, MaintenanceIssue, SpaceRateRule, StockBalance, StockLocation, StockMovement, Task } from '../../types';
import { fetchAllRows } from './fetchAllRows';
import { isMissingRpc } from './missingRpc';
import { mapActivityRow, mapAssetRow, mapBookingPaymentRow, mapBookingVoucherRow, mapInventoryCategoryRow, mapInventoryItemRow, mapLocationInventorySettingRow, mapMaintenanceRow, mapSpaceRateRuleRow, mapStockBalanceRow, mapStockLocationRow, mapStockMovementRow, mapTaskRow } from './operationalMappers';

const locationSelect = '*, locations!inner(organization_id)';

type Order = { column: string; ascending?: boolean };

const byId = (row: Record<string, any>) => String(row.id);

// Reads every row (see fetchAllRows). `order` must end with a unique key so pages are stable.
async function rows<T>(
  table: string,
  select: string,
  filter: (query: any) => any,
  order: Order[],
  keyOf: (row: Record<string, any>) => string,
  mapper: (row: any) => T,
): Promise<T[]> {
  const client = requireSupabase();
  const data = await fetchAllRows((from, to, withCount) => {
    let query = filter(client.from(table).select(select, withCount ? { count: 'exact' } : undefined));
    for (const { column, ascending = true } of order) query = query.order(column, { ascending });
    return query.range(from, to);
  }, keyOf);
  return data.map(mapper);
}

// Open work is always read in full; closed (completed/cancelled) tasks only if they
// changed on or after `closedSince`. Older history stays available in Activity.
const OPEN_TASK_STATUSES = '(todo,in_progress,blocked)';

async function projectedRows<T>(rpc: string, organizationId: string, mapper: (row: any) => T): Promise<T[]> {
  const client = requireSupabase();
  const { data, error } = await client.rpc(rpc, { p_organization_id: organizationId });
  if (error) throw error;
  return (Array.isArray(data) ? data : []).map(mapper);
}

export const SupabaseOperationalReader = {
  tasks: (orgId: string, closedSince?: string): Promise<Task[]> => rows('tasks', `${locationSelect}, task_checklist_items(*)`, (q) => {
    const scoped = q.eq('locations.organization_id', orgId);
    return closedSince ? scoped.or(`status.in.${OPEN_TASK_STATUSES},updated_at.gte.${closedSince}`) : scoped;
  }, [{ column: 'due_at' }, { column: 'id' }], byId, mapTaskRow),
  assets: (orgId: string): Promise<Asset[]> => projectedRows('read_assets_for_app', orgId, mapAssetRow),
  /**
   * Every payment received in [from, to] plus every payment of a booking the same
   * window shows. Falls back to the older newest-500 read while the RPC is not deployed.
   */
  bookingPayments: async (orgId: string, window?: { from: string; to: string }): Promise<BookingPayment[]> => {
    const client = requireSupabase();
    if (window) {
      const { data, error } = await client.rpc('read_booking_payments_window_for_app', {
        p_organization_id: orgId,
        p_from: window.from,
        p_to: window.to,
      });
      if (!error) return (Array.isArray(data) ? data : []).map(mapBookingPaymentRow);
      if (!isMissingRpc(error)) throw error;
    }
    const { data, error } = await client.rpc('read_booking_payments_for_app', { p_organization_id: orgId });
    if (error) {
      if (isMissingRpc(error)) return [];
      throw error;
    }
    return (Array.isArray(data) ? data : []).map(mapBookingPaymentRow);
  },
  spaceRateRules: async (orgId: string): Promise<SpaceRateRule[]> => {
    const client = requireSupabase();
    const { data, error } = await client.rpc('read_space_rate_rules_for_app', { p_organization_id: orgId });
    if (error) {
      if (isMissingRpc(error)) return [];
      throw error;
    }
    return (Array.isArray(data) ? data : []).map(mapSpaceRateRuleRow);
  },
  bookingVouchers: async (orgId: string): Promise<BookingVoucher[]> => {
    const client = requireSupabase();
    const { data, error } = await client.rpc('read_booking_vouchers_for_app', { p_organization_id: orgId });
    if (error) {
      if (isMissingRpc(error)) return [];
      throw error;
    }
    return (Array.isArray(data) ? data : []).map(mapBookingVoucherRow);
  },
  maintenance: (orgId: string): Promise<MaintenanceIssue[]> => projectedRows('read_maintenance_for_app', orgId, mapMaintenanceRow),
  inventoryCategories: (orgId: string): Promise<InventoryCategory[]> => rows('inventory_categories', '*', (q) => q.eq('organization_id', orgId), [{ column: 'name' }, { column: 'id' }], byId, mapInventoryCategoryRow),
  inventoryItems: (orgId: string): Promise<InventoryItem[]> => rows('inventory_items', '*', (q) => q.eq('organization_id', orgId), [{ column: 'name' }, { column: 'id' }], byId, mapInventoryItemRow),
  stockLocations: (orgId: string): Promise<StockLocation[]> => rows('stock_locations', locationSelect, (q) => q.eq('locations.organization_id', orgId), [{ column: 'name' }, { column: 'id' }], byId, mapStockLocationRow),
  stockBalances: (orgId: string): Promise<StockBalance[]> => rows('stock_balances', '*, stock_locations!inner(location_id, locations!inner(organization_id))', (q) => q.eq('stock_locations.locations.organization_id', orgId), [{ column: 'inventory_item_id' }, { column: 'stock_location_id' }], (row) => `${row.inventory_item_id}_${row.stock_location_id}`, mapStockBalanceRow),
  stockMovements: (orgId: string): Promise<StockMovement[]> => projectedRows('read_stock_movements_for_app', orgId, mapStockMovementRow),
  /**
   * Newest `limit` movements, plus every movement on or after `since` when given.
   * Falls back to the older reads while an RPC is not deployed.
   */
  recentStockMovements: async (orgId: string, limit: number, since?: string): Promise<StockMovement[]> => {
    const client = requireSupabase();
    if (since) {
      const { data, error } = await client.rpc('read_stock_movements_since_for_app', { p_organization_id: orgId, p_limit: limit, p_since: since });
      if (!error) return (Array.isArray(data) ? data : []).map(mapStockMovementRow);
      if (!isMissingRpc(error)) throw error;
    }
    const { data, error } = await client.rpc('read_stock_movements_recent_for_app', { p_organization_id: orgId, p_limit: limit });
    if (error) {
      if (isMissingRpc(error)) return (await SupabaseOperationalReader.stockMovements(orgId)).slice(0, limit);
      throw error;
    }
    return (Array.isArray(data) ? data : []).map(mapStockMovementRow);
  },
  inventorySettings: (orgId: string): Promise<LocationInventorySetting[]> => rows('location_inventory_settings', '*, locations!inner(organization_id)', (q) => q.eq('locations.organization_id', orgId), [{ column: 'location_id' }, { column: 'inventory_item_id' }], (row) => `${row.location_id}_${row.inventory_item_id}`, mapLocationInventorySettingRow),
  /** Newest `limit` activity entries (paged past the server row cap if needed). */
  activity: async (orgId: string, limit = 1000): Promise<ActivityLog[]> => {
    const client = requireSupabase();
    const data = await fetchAllRows((from, to, withCount) => client.from('activity_logs')
      .select('*', withCount ? { count: 'exact' } : undefined)
      .eq('organization_id', orgId)
      .order('created_at', { ascending: false })
      .order('id', { ascending: false })
      .range(from, to), byId, limit);
    return data.map(mapActivityRow);
  },
};
