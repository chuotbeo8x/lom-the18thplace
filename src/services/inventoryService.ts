import {
  InventoryItem,
  StockLocation,
  StockBalance,
  LocationInventorySetting,
  ItemStockSummary,
  LowStockStatus,
} from '../types';
import { RecordStockMovementParams } from '../repositories/types';
import { SupabaseInventoryService } from './supabaseInventoryService';

export class InventoryService {
  static recordStockMovement(params: RecordStockMovementParams) {
    return SupabaseInventoryService.recordStockMovement(params);
  }

  static calculateItemStockSummary(
    itemId: string,
    locationId: string | undefined,
    items: InventoryItem[],
    balances: StockBalance[],
    stockLocations: StockLocation[],
    locationSettings: LocationInventorySetting[]
  ): ItemStockSummary {
    const item = items.find((candidate) => candidate.id === itemId);
    const activeStockLocationIds = new Set(
      stockLocations
        .filter((stockLocation) => stockLocation.active && (!locationId || stockLocation.locationId === locationId))
        .map((stockLocation) => stockLocation.id)
    );

    const totalQuantity = balances
      .filter((balance) => balance.inventoryItemId === itemId && activeStockLocationIds.has(balance.stockLocationId))
      .reduce((sum, balance) => sum + (balance.quantity || 0), 0);

    let minimumStock = item?.minimumStock || 0;
    if (locationId) {
      const setting = locationSettings.find(
        (candidate) => candidate.locationId === locationId && candidate.inventoryItemId === itemId && candidate.active
      );
      if (setting) minimumStock = setting.minimumStock;
    }

    let status: LowStockStatus = 'healthy';
    if (totalQuantity === 0) status = 'out_of_stock';
    else if (totalQuantity <= minimumStock) status = 'low_stock';

    return { inventoryItemId: itemId, totalQuantity, minimumStock, status };
  }
}
