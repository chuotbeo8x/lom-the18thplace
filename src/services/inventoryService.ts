import type {
  InventoryItem,
  ItemStockSummary,
  LocationInventorySetting,
  LowStockStatus,
  StockBalance,
  StockLocation,
} from '../types';

export class InventoryService {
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
    let status: LowStockStatus = 'healthy';

    if (locationId) {
      const setting = locationSettings.find(
        (candidate) =>
          candidate.locationId === locationId &&
          candidate.inventoryItemId === itemId &&
          candidate.active
      );
      if (setting) minimumStock = setting.minimumStock;

      if (totalQuantity === 0) status = 'out_of_stock';
      else if (totalQuantity <= minimumStock) status = 'low_stock';
    } else {
      // All-Locations view: evaluate each Location against its own threshold so
      // surplus at one Location cannot hide a stockout at another Location.
      const activeLocations = Array.from(
        new Set(
          stockLocations
            .filter((stockLocation) => stockLocation.active)
            .map((stockLocation) => stockLocation.locationId)
        )
      );

      if (activeLocations.length === 0) {
        if (totalQuantity === 0) status = 'out_of_stock';
        else if (totalQuantity <= minimumStock) status = 'low_stock';
      } else {
        let totalMinimum = 0;
        let hasOutOfStock = false;
        let hasLowStock = false;

        for (const locId of activeLocations) {
          const locStockIds = new Set(
            stockLocations
              .filter((sl) => sl.active && sl.locationId === locId)
              .map((sl) => sl.id)
          );
          const locQty = balances
            .filter((b) => b.inventoryItemId === itemId && locStockIds.has(b.stockLocationId))
            .reduce((sum, b) => sum + (b.quantity || 0), 0);
          const locSetting = locationSettings.find(
            (candidate) =>
              candidate.locationId === locId &&
              candidate.inventoryItemId === itemId &&
              candidate.active
          );
          const locMin = locSetting ? locSetting.minimumStock : (item?.minimumStock || 0);
          totalMinimum += locMin;
          if (locQty === 0) hasOutOfStock = true;
          else if (locQty <= locMin) hasLowStock = true;
        }

        minimumStock = totalMinimum;
        if (hasOutOfStock) status = 'out_of_stock';
        else if (hasLowStock) status = 'low_stock';
      }
    }

    return {
      inventoryItemId: itemId,
      totalQuantity,
      minimumStock,
      status,
    };
  }
}
