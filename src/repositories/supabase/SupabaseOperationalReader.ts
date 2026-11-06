import { requireSupabase } from '../../lib/supabase';
import type { ActivityLog, Asset, InventoryCategory, InventoryItem, LocationInventorySetting, MaintenanceIssue, StockBalance, StockLocation, StockMovement, Task } from '../../types';
import { fetchAllRows } from './fetchAllRows';
import { mapActivityRow, mapAssetRow, mapInventoryCategoryRow, mapInventoryItemRow, mapLocationInventorySettingRow, mapMaintenanceRow, mapStockBalanceRow, mapStockLocationRow, mapStockMovementRow, mapTaskRow } from './operationalMappers';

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

// Activity is append-only and grows without bound: keep only the newest page
// (the server cap) until the Activity view gets its own cursor pagination.
async function newestRows<T>(table: string, select: string, filter: (query: any) => any, mapper: (row: any) => T): Promise<T[]> {
  const client = requireSupabase();
  const { data, error } = await filter(client.from(table).select(select));
  if (error) throw error;
  return (data ?? []).map(mapper);
}

async function projectedRows<T>(rpc: string, organizationId: string, mapper: (row: any) => T): Promise<T[]> {
  const client = requireSupabase();
  const { data, error } = await client.rpc(rpc, { p_organization_id: organizationId });
  if (error) throw error;
  return (Array.isArray(data) ? data : []).map(mapper);
}

export const SupabaseOperationalReader = {
  tasks: (orgId: string): Promise<Task[]> => rows('tasks', `${locationSelect}, task_checklist_items(*)`, (q) => q.eq('locations.organization_id', orgId), [{ column: 'due_at' }, { column: 'id' }], byId, mapTaskRow),
  assets: (orgId: string): Promise<Asset[]> => projectedRows('read_assets_for_app', orgId, mapAssetRow),
  maintenance: (orgId: string): Promise<MaintenanceIssue[]> => projectedRows('read_maintenance_for_app', orgId, mapMaintenanceRow),
  inventoryCategories: (orgId: string): Promise<InventoryCategory[]> => rows('inventory_categories', '*', (q) => q.eq('organization_id', orgId), [{ column: 'name' }, { column: 'id' }], byId, mapInventoryCategoryRow),
  inventoryItems: (orgId: string): Promise<InventoryItem[]> => rows('inventory_items', '*', (q) => q.eq('organization_id', orgId), [{ column: 'name' }, { column: 'id' }], byId, mapInventoryItemRow),
  stockLocations: (orgId: string): Promise<StockLocation[]> => rows('stock_locations', locationSelect, (q) => q.eq('locations.organization_id', orgId), [{ column: 'name' }, { column: 'id' }], byId, mapStockLocationRow),
  stockBalances: (orgId: string): Promise<StockBalance[]> => rows('stock_balances', '*, stock_locations!inner(location_id, locations!inner(organization_id))', (q) => q.eq('stock_locations.locations.organization_id', orgId), [{ column: 'inventory_item_id' }, { column: 'stock_location_id' }], (row) => `${row.inventory_item_id}_${row.stock_location_id}`, mapStockBalanceRow),
  stockMovements: (orgId: string): Promise<StockMovement[]> => projectedRows('read_stock_movements_for_app', orgId, mapStockMovementRow),
  inventorySettings: (orgId: string): Promise<LocationInventorySetting[]> => rows('location_inventory_settings', '*, locations!inner(organization_id)', (q) => q.eq('locations.organization_id', orgId), [{ column: 'location_id' }, { column: 'inventory_item_id' }], (row) => `${row.location_id}_${row.inventory_item_id}`, mapLocationInventorySettingRow),
  activity: (orgId: string): Promise<ActivityLog[]> => newestRows('activity_logs', '*', (q) => q.eq('organization_id', orgId).order('created_at', { ascending: false }), mapActivityRow),
};
