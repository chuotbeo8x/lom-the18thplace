import { describe, it, expect, beforeEach } from 'vitest';
import { InventoryService } from '../services/inventoryService';
import { hasCapabilityWithLocation } from '../services/permissionService';
import {
  InventoryItem,
  StockLocation,
  StockBalance,
  StockMovement,
  ActivityLog,
  LocationInventorySetting,
  Person,
  StockMovementType,
} from '../types';

describe('1. Inventory Domain Logic & Threshold Resolution', () => {
  const mockItems: InventoryItem[] = [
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

  const mockStockLocations: StockLocation[] = [
    {
      id: 'sl-sgn-main',
      organizationId: 'org-nexus',
      locationId: 'loc-saigon',
      name: 'Kho tổng T1 Sài Gòn',
      code: 'SGN-WH-101',
      description: 'Kho lưu trữ trung tâm',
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
      description: 'Tủ quầy lễ tân',
      active: true,
      createdAt: '2026-08-01T00:00:00Z',
      updatedAt: '2026-08-01T00:00:00Z',
    },
  ];

  const mockBalances: StockBalance[] = [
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

  const mockSettings: LocationInventorySetting[] = [
    {
      id: 'loc-saigon_inv-water-500',
      organizationId: 'org-nexus',
      locationId: 'loc-saigon',
      inventoryItemId: 'inv-water-500',
      minimumStock: 60, // Overrides default 50
      active: true,
      updatedAt: '2026-08-01T00:00:00Z',
    },
  ];

  it('Calculates total quantity across active stock locations', () => {
    const summary = InventoryService.calculateItemStockSummary(
      'inv-water-500',
      'loc-saigon',
      mockItems,
      mockBalances,
      mockStockLocations,
      []
    );

    expect(summary.totalQuantity).toBe(55); // 40 + 15
    expect(summary.minimumStock).toBe(50); // Item default
    expect(summary.status).toBe('healthy'); // 55 > 50
  });

  it('Location Inventory Setting overrides default item minimumStock threshold', () => {
    const summary = InventoryService.calculateItemStockSummary(
      'inv-water-500',
      'loc-saigon',
      mockItems,
      mockBalances,
      mockStockLocations,
      mockSettings
    );

    expect(summary.totalQuantity).toBe(55);
    expect(summary.minimumStock).toBe(60); // Overridden threshold
    expect(summary.status).toBe('low_stock'); // 55 <= 60
  });

  it('Reports out_of_stock when total quantity is 0', () => {
    const summary = InventoryService.calculateItemStockSummary(
      'inv-led-9w',
      'loc-saigon',
      mockItems,
      mockBalances,
      mockStockLocations,
      []
    );

    expect(summary.totalQuantity).toBe(0);
    expect(summary.status).toBe('out_of_stock');
  });

  it('Rejects non-positive movement quantity', async () => {
    const res = await InventoryService.recordStockMovement({
      organizationId: 'org-nexus',
      locationId: 'loc-saigon',
      inventoryItemId: 'inv-water-500',
      type: 'stock_in',
      toStockLocationId: 'sl-sgn-main',
      quantity: 0,
      unit: 'chai',
      performedBy: 'p-owner',
      actorName: 'Bảo Owner',
    });

    expect(res.success).toBe(false);
    expect(res.error).toContain('lớn hơn 0');
  });
});

describe('2. Inventory Role-Based Capability Enforcement', () => {
  const mockOwner: Person = {
    id: 'p-owner',
    organizationId: 'org-nexus',
    name: 'Bảo Owner',
    email: 'owner@nexus.vn',
    phone: '0901234567',
    roles: ['owner'],
    assignedLocationIds: ['loc-saigon', 'loc-danang'],
    status: 'active',
    createdAt: '2026-08-01T00:00:00Z',
    updatedAt: '2026-08-01T00:00:00Z',
  };

  const mockManager: Person = {
    id: 'p-manager',
    organizationId: 'org-nexus',
    name: 'Quản lý Sài Gòn',
    email: 'manager@nexus.vn',
    phone: '0901234568',
    roles: ['location_manager'],
    assignedLocationIds: ['loc-saigon'],
    status: 'active',
    createdAt: '2026-08-01T00:00:00Z',
    updatedAt: '2026-08-01T00:00:00Z',
  };

  const mockHousekeeping: Person = {
    id: 'p-housekeeping',
    organizationId: 'org-nexus',
    name: 'Buồng phòng',
    email: 'hk@nexus.vn',
    phone: '0901234569',
    roles: ['housekeeping'],
    assignedLocationIds: ['loc-saigon'],
    status: 'active',
    createdAt: '2026-08-01T00:00:00Z',
    updatedAt: '2026-08-01T00:00:00Z',
  };

  const mockViewer: Person = {
    id: 'p-viewer',
    organizationId: 'org-nexus',
    name: 'Quan sát viên',
    email: 'viewer@nexus.vn',
    phone: '0901234570',
    roles: ['collaborator'],
    assignedLocationIds: ['loc-saigon', 'loc-danang'],
    status: 'active',
    createdAt: '2026-08-01T00:00:00Z',
    updatedAt: '2026-08-01T00:00:00Z',
  };

  it('Owner and Admin can perform all inventory actions anywhere', () => {
    expect(hasCapabilityWithLocation(mockOwner, 'manageInventoryItems', 'loc-saigon')).toBe(true);
    expect(hasCapabilityWithLocation(mockOwner, 'manageStockLocations', 'loc-danang')).toBe(true);
    expect(hasCapabilityWithLocation(mockOwner, 'recordStockMovement', 'loc-saigon')).toBe(true);
  });

  it('Location Manager can perform inventory actions in assigned location only', () => {
    expect(hasCapabilityWithLocation(mockManager, 'manageInventoryItems', 'loc-saigon')).toBe(true);
    expect(hasCapabilityWithLocation(mockManager, 'recordStockMovement', 'loc-saigon')).toBe(true);
    expect(hasCapabilityWithLocation(mockManager, 'manageInventoryItems', 'loc-danang')).toBe(false);
  });

  it('Housekeeping and Maintenance can record stock movement (consumption) in assigned location', () => {
    expect(hasCapabilityWithLocation(mockHousekeeping, 'recordStockMovement', 'loc-saigon')).toBe(true);
    expect(hasCapabilityWithLocation(mockHousekeeping, 'manageInventoryItems', 'loc-saigon')).toBe(false);
    expect(hasCapabilityWithLocation(mockHousekeeping, 'manageStockLocations', 'loc-saigon')).toBe(false);
  });

  it('Viewer / Collaborator cannot perform any inventory mutations', () => {
    expect(hasCapabilityWithLocation(mockViewer, 'manageInventoryItems', 'loc-saigon')).toBe(false);
    expect(hasCapabilityWithLocation(mockViewer, 'manageStockLocations', 'loc-saigon')).toBe(false);
    expect(hasCapabilityWithLocation(mockViewer, 'recordStockMovement', 'loc-saigon')).toBe(false);
  });
});

/**
 * Mock Transaction Simulator for Inventory Workflows & Concurrency
 */
class MockFirestoreInventoryStore {
  public stockBalances = new Map<string, StockBalance>();
  public stockMovements = new Map<string, StockMovement>();
  public activities = new Map<string, ActivityLog>();
  public balanceVersions = new Map<string, number>();

  public runTransaction<T>(
    transactionFn: (ctx: {
      getBalance: (docId: string) => StockBalance | undefined;
      setBalance: (docId: string, b: StockBalance) => void;
      setMovement: (docId: string, m: StockMovement) => void;
      setActivity: (docId: string, a: ActivityLog) => void;
    }) => Promise<T>
  ): Promise<T> {
    return new Promise(async (resolve, reject) => {
      let attempts = 0;
      const maxAttempts = 10;

      while (attempts < maxAttempts) {
        attempts++;
        const readVersions = new Map<string, number>();
        const pendingBalanceWrites = new Map<string, StockBalance>();
        const pendingMovementWrites = new Map<string, StockMovement>();
        const pendingActivityWrites = new Map<string, ActivityLog>();

        const ctx = {
          getBalance: (docId: string) => {
            const version = this.balanceVersions.get(docId) || 0;
            readVersions.set(docId, version);
            const val = this.stockBalances.get(docId);
            return val ? JSON.parse(JSON.stringify(val)) : undefined;
          },
          setBalance: (docId: string, b: StockBalance) => {
            pendingBalanceWrites.set(docId, b);
          },
          setMovement: (docId: string, m: StockMovement) => {
            pendingMovementWrites.set(docId, m);
          },
          setActivity: (docId: string, a: ActivityLog) => {
            pendingActivityWrites.set(docId, a);
          },
        };

        try {
          const result = await transactionFn(ctx);

          // Optimistic Concurrency Check
          let hasConflict = false;
          for (const [docId, readVersion] of readVersions.entries()) {
            const currentVersion = this.balanceVersions.get(docId) || 0;
            if (currentVersion !== readVersion) {
              hasConflict = true;
              break;
            }
          }

          if (hasConflict) {
            await new Promise((r) => setTimeout(r, Math.random() * 10 + 5));
            continue;
          }

          // Atomic Commit
          for (const [docId, b] of pendingBalanceWrites.entries()) {
            this.stockBalances.set(docId, JSON.parse(JSON.stringify(b)));
            const v = this.balanceVersions.get(docId) || 0;
            this.balanceVersions.set(docId, v + 1);
          }
          for (const [docId, m] of pendingMovementWrites.entries()) {
            this.stockMovements.set(docId, JSON.parse(JSON.stringify(m)));
          }
          for (const [docId, a] of pendingActivityWrites.entries()) {
            this.activities.set(docId, JSON.parse(JSON.stringify(a)));
          }

          return resolve(result);
        } catch (err) {
          return reject(err);
        }
      }
      reject(new Error('Transaction retry limit exceeded due to heavy contention.'));
    });
  }
}

async function recordMovementInMockStore(
  store: MockFirestoreInventoryStore,
  params: {
    type: StockMovementType;
    inventoryItemId: string;
    fromStockLocationId?: string;
    toStockLocationId?: string;
    quantity: number;
    unit: string;
    reason?: string;
  }
) {
  const movId = `mov-${Math.random().toString(36).substr(2, 6)}`;
  const actId = `act-${Math.random().toString(36).substr(2, 6)}`;
  const now = new Date().toISOString();

  return store.runTransaction(async (ctx) => {
    if (params.quantity <= 0) {
      throw new Error('Số lượng biến động phải lớn hơn 0.');
    }

    if (params.type === 'transfer') {
      if (!params.fromStockLocationId || !params.toStockLocationId) {
        throw new Error('Cần chọn kho nguồn và kho đích.');
      }
      if (params.fromStockLocationId === params.toStockLocationId) {
        throw new Error('Kho nguồn và kho đích trùng nhau.');
      }

      const fromKey = `${params.inventoryItemId}_${params.fromStockLocationId}`;
      const toKey = `${params.inventoryItemId}_${params.toStockLocationId}`;

      const fromBal = ctx.getBalance(fromKey);
      const toBal = ctx.getBalance(toKey);

      const curFromQty = fromBal ? fromBal.quantity : 0;
      const curToQty = toBal ? toBal.quantity : 0;

      if (curFromQty < params.quantity) {
        throw new Error(`Số lượng tồn kho nguồn không đủ (Hiện có: ${curFromQty}, Cần: ${params.quantity}).`);
      }

      ctx.setBalance(fromKey, {
        id: fromKey,
        organizationId: 'org-nexus',
        locationId: 'loc-saigon',
        inventoryItemId: params.inventoryItemId,
        stockLocationId: params.fromStockLocationId,
        quantity: curFromQty - params.quantity,
        updatedAt: now,
      });

      ctx.setBalance(toKey, {
        id: toKey,
        organizationId: 'org-nexus',
        locationId: 'loc-saigon',
        inventoryItemId: params.inventoryItemId,
        stockLocationId: params.toStockLocationId,
        quantity: curToQty + params.quantity,
        updatedAt: now,
      });
    } else if (
      params.type === 'stock_out' ||
      params.type === 'consumption' ||
      params.type === 'adjustment_out' ||
      params.type === 'damaged' ||
      params.type === 'lost'
    ) {
      if (!params.fromStockLocationId) throw new Error('Cần chọn kho nguồn.');
      const fromKey = `${params.inventoryItemId}_${params.fromStockLocationId}`;
      const fromBal = ctx.getBalance(fromKey);
      const curQty = fromBal ? fromBal.quantity : 0;

      if (curQty < params.quantity) {
        throw new Error(`Số lượng tồn kho không đủ (Hiện có: ${curQty}, Cần: ${params.quantity}).`);
      }

      ctx.setBalance(fromKey, {
        id: fromKey,
        organizationId: 'org-nexus',
        locationId: 'loc-saigon',
        inventoryItemId: params.inventoryItemId,
        stockLocationId: params.fromStockLocationId,
        quantity: curQty - params.quantity,
        updatedAt: now,
      });
    } else {
      // stock_in or adjustment_in
      if (!params.toStockLocationId) throw new Error('Cần chọn kho đích.');
      const toKey = `${params.inventoryItemId}_${params.toStockLocationId}`;
      const toBal = ctx.getBalance(toKey);
      const curQty = toBal ? toBal.quantity : 0;

      ctx.setBalance(toKey, {
        id: toKey,
        organizationId: 'org-nexus',
        locationId: 'loc-saigon',
        inventoryItemId: params.inventoryItemId,
        stockLocationId: params.toStockLocationId,
        quantity: curQty + params.quantity,
        updatedAt: now,
      });
    }

    ctx.setMovement(movId, {
      id: movId,
      organizationId: 'org-nexus',
      locationId: 'loc-saigon',
      inventoryItemId: params.inventoryItemId,
      type: params.type,
      fromStockLocationId: params.fromStockLocationId,
      toStockLocationId: params.toStockLocationId,
      quantity: params.quantity,
      unit: params.unit,
      reason: params.reason,
      performedBy: 'p-tester',
      createdAt: now,
    });

    ctx.setActivity(actId, {
      id: actId,
      organizationId: 'org-nexus',
      locationId: 'loc-saigon',
      actorId: 'p-tester',
      actorName: 'Tester',
      entityType: 'inventory',
      entityId: params.inventoryItemId,
      action: `STOCK_MOVEMENT_${params.type.toUpperCase()}`,
      description: `Thực hiện ${params.type}`,
      createdAt: now,
    });

    return movId;
  });
}

describe('3. Inventory Workflows & Atomicity', () => {
  let store: MockFirestoreInventoryStore;

  beforeEach(() => {
    store = new MockFirestoreInventoryStore();
    // Initial setup: main store has 100 units of water
    store.stockBalances.set('inv-water-500_sl-sgn-main', {
      id: 'inv-water-500_sl-sgn-main',
      organizationId: 'org-nexus',
      locationId: 'loc-saigon',
      inventoryItemId: 'inv-water-500',
      stockLocationId: 'sl-sgn-main',
      quantity: 100,
      updatedAt: new Date().toISOString(),
    });
  });

  it('Handles Stock In successfully', async () => {
    await recordMovementInMockStore(store, {
      type: 'stock_in',
      inventoryItemId: 'inv-water-500',
      toStockLocationId: 'sl-sgn-main',
      quantity: 50,
      unit: 'chai',
    });

    expect(store.stockBalances.get('inv-water-500_sl-sgn-main')?.quantity).toBe(150);
    expect(store.stockMovements.size).toBe(1);
    expect(store.activities.size).toBe(1);
  });

  it('Handles Stock Out successfully', async () => {
    await recordMovementInMockStore(store, {
      type: 'stock_out',
      inventoryItemId: 'inv-water-500',
      fromStockLocationId: 'sl-sgn-main',
      quantity: 30,
      unit: 'chai',
    });

    expect(store.stockBalances.get('inv-water-500_sl-sgn-main')?.quantity).toBe(70);
  });

  it('Handles Consumption successfully', async () => {
    await recordMovementInMockStore(store, {
      type: 'consumption',
      inventoryItemId: 'inv-water-500',
      fromStockLocationId: 'sl-sgn-main',
      quantity: 10,
      unit: 'chai',
    });

    expect(store.stockBalances.get('inv-water-500_sl-sgn-main')?.quantity).toBe(90);
  });

  it('Handles Transfer between locations atomically', async () => {
    await recordMovementInMockStore(store, {
      type: 'transfer',
      inventoryItemId: 'inv-water-500',
      fromStockLocationId: 'sl-sgn-main',
      toStockLocationId: 'sl-sgn-front',
      quantity: 25,
      unit: 'chai',
    });

    expect(store.stockBalances.get('inv-water-500_sl-sgn-main')?.quantity).toBe(75);
    expect(store.stockBalances.get('inv-water-500_sl-sgn-front')?.quantity).toBe(25);
  });

  it('Handles Adjustment In / Out', async () => {
    await recordMovementInMockStore(store, {
      type: 'adjustment_in',
      inventoryItemId: 'inv-water-500',
      toStockLocationId: 'sl-sgn-main',
      quantity: 5,
      unit: 'chai',
    });
    expect(store.stockBalances.get('inv-water-500_sl-sgn-main')?.quantity).toBe(105);

    await recordMovementInMockStore(store, {
      type: 'adjustment_out',
      inventoryItemId: 'inv-water-500',
      fromStockLocationId: 'sl-sgn-main',
      quantity: 3,
      unit: 'chai',
    });
    expect(store.stockBalances.get('inv-water-500_sl-sgn-main')?.quantity).toBe(102);
  });

  it('Handles Damaged and Lost stock recordings', async () => {
    await recordMovementInMockStore(store, {
      type: 'damaged',
      inventoryItemId: 'inv-water-500',
      fromStockLocationId: 'sl-sgn-main',
      quantity: 2,
      unit: 'chai',
      reason: 'Bị vỡ nắp',
    });
    expect(store.stockBalances.get('inv-water-500_sl-sgn-main')?.quantity).toBe(100 - 2);

    await recordMovementInMockStore(store, {
      type: 'lost',
      inventoryItemId: 'inv-water-500',
      fromStockLocationId: 'sl-sgn-main',
      quantity: 1,
      unit: 'chai',
      reason: 'Thất thoát kiểm kê',
    });
    expect(store.stockBalances.get('inv-water-500_sl-sgn-main')?.quantity).toBe(97);
  });

  it('Failed transfer due to insufficient stock leaves NO partial state or orphan movements', async () => {
    store.stockBalances.get('inv-water-500_sl-sgn-main')!.quantity = 10;

    await expect(
      recordMovementInMockStore(store, {
        type: 'transfer',
        inventoryItemId: 'inv-water-500',
        fromStockLocationId: 'sl-sgn-main',
        toStockLocationId: 'sl-sgn-front',
        quantity: 20, // Requesting 20 > 10 available
        unit: 'chai',
      })
    ).rejects.toThrow('Số lượng tồn kho nguồn không đủ');

    // Balance remains 10, destination balance remains undefined/0, 0 movements, 0 activities
    expect(store.stockBalances.get('inv-water-500_sl-sgn-main')?.quantity).toBe(10);
    expect(store.stockBalances.get('inv-water-500_sl-sgn-front')).toBeUndefined();
    expect(store.stockMovements.size).toBe(0);
    expect(store.activities.size).toBe(0);
  });
});

describe('4. Inventory Concurrency Verification', () => {
  it('Guarantees exactly 1 success and 1 failure when two clients attempt simultaneous consumption against limited stock', async () => {
    const store = new MockFirestoreInventoryStore();
    // Starting balance = 5
    store.stockBalances.set('inv-water-500_sl-sgn-main', {
      id: 'inv-water-500_sl-sgn-main',
      organizationId: 'org-nexus',
      locationId: 'loc-saigon',
      inventoryItemId: 'inv-water-500',
      stockLocationId: 'sl-sgn-main',
      quantity: 5,
      updatedAt: new Date().toISOString(),
    });

    // Client A attempts to consume 4, Client B attempts to consume 4 simultaneously
    const promiseA = recordMovementInMockStore(store, {
      type: 'consumption',
      inventoryItemId: 'inv-water-500',
      fromStockLocationId: 'sl-sgn-main',
      quantity: 4,
      unit: 'chai',
      reason: 'Client A request',
    });

    const promiseB = recordMovementInMockStore(store, {
      type: 'consumption',
      inventoryItemId: 'inv-water-500',
      fromStockLocationId: 'sl-sgn-main',
      quantity: 4,
      unit: 'chai',
      reason: 'Client B request',
    });

    const results = await Promise.allSettled([promiseA, promiseB]);

    const succeeded = results.filter((r) => r.status === 'fulfilled');
    const failed = results.filter((r) => r.status === 'rejected');

    expect(succeeded.length).toBe(1);
    expect(failed.length).toBe(1);

    // Final balance must be exactly 1 (5 - 4)
    expect(store.stockBalances.get('inv-water-500_sl-sgn-main')?.quantity).toBe(1);

    // Ledger contains exactly 1 successful movement record
    expect(store.stockMovements.size).toBe(1);

    // Error message on rejected attempt indicates insufficient stock
    const rejectedReason = (failed[0] as PromiseRejectedResult).reason.message;
    expect(rejectedReason).toContain('Số lượng tồn kho không đủ');
  });

  it('Guarantees safe execution when two clients attempt simultaneous transfer from the same source stock', async () => {
    const store = new MockFirestoreInventoryStore();
    store.stockBalances.set('inv-water-500_sl-sgn-main', {
      id: 'inv-water-500_sl-sgn-main',
      organizationId: 'org-nexus',
      locationId: 'loc-saigon',
      inventoryItemId: 'inv-water-500',
      stockLocationId: 'sl-sgn-main',
      quantity: 10,
      updatedAt: new Date().toISOString(),
    });

    // Client A transfers 7 to front desk, Client B transfers 7 to HK
    const pA = recordMovementInMockStore(store, {
      type: 'transfer',
      inventoryItemId: 'inv-water-500',
      fromStockLocationId: 'sl-sgn-main',
      toStockLocationId: 'sl-sgn-front',
      quantity: 7,
      unit: 'chai',
    });

    const pB = recordMovementInMockStore(store, {
      type: 'transfer',
      inventoryItemId: 'inv-water-500',
      fromStockLocationId: 'sl-sgn-main',
      toStockLocationId: 'sl-sgn-hk2',
      quantity: 7,
      unit: 'chai',
    });

    const results = await Promise.allSettled([pA, pB]);

    const succeeded = results.filter((r) => r.status === 'fulfilled');
    const failed = results.filter((r) => r.status === 'rejected');

    expect(succeeded.length).toBe(1);
    expect(failed.length).toBe(1);

    expect(store.stockBalances.get('inv-water-500_sl-sgn-main')?.quantity).toBe(3); // 10 - 7
    expect(store.stockMovements.size).toBe(1);
  });
});
