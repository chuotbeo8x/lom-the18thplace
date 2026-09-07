import { describe, expect, it } from 'vitest';
import { InventoryService } from '../services/inventoryService';
import { hasCapabilityWithLocation } from '../services/permissionService';
import type {
  InventoryItem,
  LocationInventorySetting,
  Person,
  StockBalance,
  StockLocation,
} from '../types';

const items: InventoryItem[] = [
  {
    id: 'inv-water-500',
    organizationId: 'org-nexus',
    categoryId: 'cat-beverage',
    name: 'Nước suối 500ml',
    code: 'WATER-500',
    description: 'Chai nước tinh khiết 500ml',
    baseUnit: 'chai',
    minimumStock: 50,
    active: true,
    createdAt: '2026-08-01T00:00:00Z',
    updatedAt: '2026-08-01T00:00:00Z',
  },
  {
    id: 'inv-led-9w',
    organizationId: 'org-nexus',
    categoryId: 'cat-maint',
    name: 'Bóng đèn LED 9W',
    code: 'LED-9W',
    description: 'Bóng đèn LED 9W',
    baseUnit: 'cái',
    minimumStock: 10,
    active: true,
    createdAt: '2026-08-01T00:00:00Z',
    updatedAt: '2026-08-01T00:00:00Z',
  },
];

const stockLocations: StockLocation[] = [
  {
    id: 'sl-sgn-main',
    organizationId: 'org-nexus',
    locationId: 'loc-saigon',
    name: 'Kho tổng T1 Sài Gòn',
    code: 'SGN-WH-101',
    active: true,
    createdAt: '2026-08-01T00:00:00Z',
    updatedAt: '2026-08-01T00:00:00Z',
  },
  {
    id: 'sl-sgn-front',
    organizationId: 'org-nexus',
    locationId: 'loc-saigon',
    name: 'Kho quầy lễ tân',
    code: 'SGN-WH-REC',
    active: true,
    createdAt: '2026-08-01T00:00:00Z',
    updatedAt: '2026-08-01T00:00:00Z',
  },
];

const balances: StockBalance[] = [
  {
    id: 'inv-water-500_sl-sgn-main',
    organizationId: 'org-nexus',
    locationId: 'loc-saigon',
    inventoryItemId: 'inv-water-500',
    stockLocationId: 'sl-sgn-main',
    quantity: 40,
    updatedAt: '2026-08-01T00:00:00Z',
  },
  {
    id: 'inv-water-500_sl-sgn-front',
    organizationId: 'org-nexus',
    locationId: 'loc-saigon',
    inventoryItemId: 'inv-water-500',
    stockLocationId: 'sl-sgn-front',
    quantity: 15,
    updatedAt: '2026-08-01T00:00:00Z',
  },
];

const settings: LocationInventorySetting[] = [
  {
    id: 'loc-saigon_inv-water-500',
    organizationId: 'org-nexus',
    locationId: 'loc-saigon',
    inventoryItemId: 'inv-water-500',
    minimumStock: 60,
    active: true,
    updatedAt: '2026-08-01T00:00:00Z',
  },
];

describe('Inventory domain logic', () => {
  it('calculates total quantity across active stock locations', () => {
    const summary = InventoryService.calculateItemStockSummary(
      'inv-water-500',
      'loc-saigon',
      items,
      balances,
      stockLocations,
      []
    );

    expect(summary.totalQuantity).toBe(55);
    expect(summary.minimumStock).toBe(50);
    expect(summary.status).toBe('healthy');
  });

  it('uses location threshold override when present', () => {
    const summary = InventoryService.calculateItemStockSummary(
      'inv-water-500',
      'loc-saigon',
      items,
      balances,
      stockLocations,
      settings
    );

    expect(summary.totalQuantity).toBe(55);
    expect(summary.minimumStock).toBe(60);
    expect(summary.status).toBe('low_stock');
  });

  it('reports out of stock when no balance exists', () => {
    const summary = InventoryService.calculateItemStockSummary(
      'inv-led-9w',
      'loc-saigon',
      items,
      balances,
      stockLocations,
      []
    );

    expect(summary.totalQuantity).toBe(0);
    expect(summary.status).toBe('out_of_stock');
  });
});

const person = (
  id: string,
  roles: Person['roles'],
  assignedLocationIds: string[]
): Person => ({
  id,
  organizationId: 'org-nexus',
  name: id,
  email: `${id}@example.com`,
  phone: '',
  roles,
  assignedLocationIds,
  status: 'active',
  createdAt: '2026-08-01T00:00:00Z',
  updatedAt: '2026-08-01T00:00:00Z',
});

describe('Inventory capability rules', () => {
  it('allows owner inventory management across locations', () => {
    const owner = person('owner', ['owner'], ['loc-saigon', 'loc-danang']);
    expect(hasCapabilityWithLocation(owner, 'manageInventoryItems', 'loc-saigon')).toBe(true);
    expect(hasCapabilityWithLocation(owner, 'manageStockLocations', 'loc-danang')).toBe(true);
  });

  it('limits location manager to assigned locations', () => {
    const manager = person('manager', ['location_manager'], ['loc-saigon']);
    expect(hasCapabilityWithLocation(manager, 'recordStockMovement', 'loc-saigon')).toBe(true);
    expect(hasCapabilityWithLocation(manager, 'recordStockMovement', 'loc-danang')).toBe(false);
  });

  it('allows housekeeping consumption but not inventory configuration', () => {
    const housekeeping = person('housekeeping', ['housekeeping'], ['loc-saigon']);
    expect(hasCapabilityWithLocation(housekeeping, 'recordStockMovement', 'loc-saigon')).toBe(true);
    expect(hasCapabilityWithLocation(housekeeping, 'manageInventoryItems', 'loc-saigon')).toBe(false);
  });
});
