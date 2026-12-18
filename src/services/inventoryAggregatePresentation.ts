import { vi } from '../locales/vi';
import type { InventoryCategory, InventoryItem, StockBalance } from '../types';

export function getActiveInventoryItems(items: InventoryItem[]): InventoryItem[] {
  return items.filter((item) => item.active);
}

export function getActiveInventoryCategories(categories: InventoryCategory[]): InventoryCategory[] {
  return categories.filter((category) => category.active);
}

export function formatStockLocationQuantitySummary(
  balances: StockBalance[],
  items: InventoryItem[]
): string {
  const itemById = new Map(items.map((item) => [item.id, item]));
  const quantityByUnit = new Map<string, number>();

  for (const balance of balances) {
    if (!Number.isFinite(balance.quantity) || balance.quantity <= 0) continue;
    const item = itemById.get(balance.inventoryItemId);
    const unit = item?.baseUnit?.trim() || vi.inventoryRules.defaultUnit;
    quantityByUnit.set(unit, (quantityByUnit.get(unit) ?? 0) + balance.quantity);
  }

  if (quantityByUnit.size === 0) return '0';

  return [...quantityByUnit.entries()]
    .sort(([left], [right]) => left.localeCompare(right, 'vi'))
    .map(([unit, quantity]) => `${quantity} ${unit}`)
    .join(' • ');
}
