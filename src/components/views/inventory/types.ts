import type React from 'react';
import type { InventoryItem, ItemStockSummary, StockMovementType } from '../../../types';
import { vi } from '../../../locales/vi';

/** State setter as returned by useState. */
export type Setter<T> = React.Dispatch<React.SetStateAction<T>>;

export type InventoryTab = 'overview' | 'locations' | 'movements' | 'settings';
export type StatusFilter = 'all' | 'low_stock' | 'out_of_stock';

export interface ItemSummary {
  item: InventoryItem;
  summary: ItemStockSummary;
}

export interface InventoryMetricsSummary {
  total: number;
  lowStock: number;
  outOfStock: number;
  healthy: number;
}

export interface MovementOption {
  value: StockMovementType;
  label: string;
}

export const MOVEMENT_TYPE_OPTIONS: MovementOption[] = [
  { value: 'stock_in', label: vi.inventory.movementTypes.stock_in },
  { value: 'stock_out', label: vi.inventory.movementTypes.stock_out },
  { value: 'consumption', label: vi.inventory.movementTypes.consumption },
  { value: 'transfer', label: vi.inventory.movementTypes.transfer },
  { value: 'adjustment_in', label: vi.inventory.movementTypes.adjustment_in },
  { value: 'adjustment_out', label: vi.inventory.movementTypes.adjustment_out },
  { value: 'damaged', label: vi.inventory.movementTypes.damaged },
  { value: 'lost', label: vi.inventory.movementTypes.lost },
];

export interface MovementFormState {
  inventoryItemId: string;
  type: StockMovementType;
  fromStockLocationId: string;
  toStockLocationId: string;
  quantity: number | string;
  reason: string;
  note: string;
}

export interface NewItemFormState {
  categoryId: string;
  name: string;
  code: string;
  description: string;
  baseUnit: string;
  minimumStock: number | string;
}

export interface NewCategoryFormState {
  name: string;
  description: string;
}

export interface NewStockLocationFormState {
  locationId: string;
  name: string;
  code: string;
  description: string;
}

/** Unsaved par-level edits keyed by `${locationId}:${inventoryItemId}`. */
export type MinimumStockDrafts = Record<string, { value: string; base: number }>;
