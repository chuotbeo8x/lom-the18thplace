import { doc, runTransaction } from 'firebase/firestore';
import { db } from '../lib/firebase';
import {
  StockBalance,
  StockMovement,
  ActivityLog,
  InventoryItem,
  StockLocation,
  LocationInventorySetting,
  ItemStockSummary,
  LowStockStatus,
} from '../types';
import { RecordStockMovementParams } from '../repositories/types';
import { FirebaseStockBalanceRepository } from '../repositories/firebase/FirebaseStockBalanceRepository';

export class InventoryService {
  /**
   * Executes atomic stock movement transaction inside Firestore runTransaction.
   * Enforces non-negative stock balance rules and writes movement + activity logs atomically.
   */
  static async recordStockMovement(
    params: RecordStockMovementParams
  ): Promise<{ success: boolean; movementId?: string; error?: string }> {
    if (params.quantity <= 0) {
      return { success: false, error: 'Số lượng biến động phải lớn hơn 0.' };
    }

    const movId = `mov-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;
    const actId = `act-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;
    const nowIso = new Date().toISOString();

    try {
      await runTransaction(db, async (transaction) => {
        let fromDocKey: string | undefined;
        let toDocKey: string | undefined;

        // 1. Transactional reads & validation according to movement type
        if (params.type === 'transfer') {
          if (!params.fromStockLocationId || !params.toStockLocationId) {
            throw new Error('Thao tác chuyển kho yêu cầu chọn đầy đủ kho nguồn và kho đích.');
          }
          if (params.fromStockLocationId === params.toStockLocationId) {
            throw new Error('Kho nguồn và kho đích không được trùng nhau.');
          }

          fromDocKey = FirebaseStockBalanceRepository.getBalanceDocId(params.inventoryItemId, params.fromStockLocationId);
          toDocKey = FirebaseStockBalanceRepository.getBalanceDocId(params.inventoryItemId, params.toStockLocationId);

          const fromRef = doc(db, 'stockBalances', fromDocKey);
          const toRef = doc(db, 'stockBalances', toDocKey);

          const fromSnap = await transaction.get(fromRef);
          const toSnap = await transaction.get(toRef);

          const currentFromQty = fromSnap.exists() ? (fromSnap.data() as StockBalance).quantity || 0 : 0;
          const currentToQty = toSnap.exists() ? (toSnap.data() as StockBalance).quantity || 0 : 0;

          if (currentFromQty < params.quantity) {
            throw new Error(
              `Không thể chuyển kho: Số lượng tồn kho nguồn không đủ (Hiện có: ${currentFromQty}, Yêu cầu: ${params.quantity}).`
            );
          }

          const updatedFromBalance: StockBalance = {
            id: fromDocKey,
            organizationId: params.organizationId,
            locationId: params.locationId,
            inventoryItemId: params.inventoryItemId,
            stockLocationId: params.fromStockLocationId,
            quantity: currentFromQty - params.quantity,
            updatedAt: nowIso,
          };

          const updatedToBalance: StockBalance = {
            id: toDocKey,
            organizationId: params.organizationId,
            locationId: params.locationId,
            inventoryItemId: params.inventoryItemId,
            stockLocationId: params.toStockLocationId,
            quantity: currentToQty + params.quantity,
            updatedAt: nowIso,
          };

          transaction.set(fromRef, updatedFromBalance, { merge: true });
          transaction.set(toRef, updatedToBalance, { merge: true });
        } else if (
          params.type === 'stock_out' ||
          params.type === 'consumption' ||
          params.type === 'adjustment_out' ||
          params.type === 'damaged' ||
          params.type === 'lost'
        ) {
          if (!params.fromStockLocationId) {
            throw new Error('Vui lòng chọn kho thực hiện xuất/sử dụng vật tư.');
          }

          fromDocKey = FirebaseStockBalanceRepository.getBalanceDocId(params.inventoryItemId, params.fromStockLocationId);
          const fromRef = doc(db, 'stockBalances', fromDocKey);
          const fromSnap = await transaction.get(fromRef);

          const currentQty = fromSnap.exists() ? (fromSnap.data() as StockBalance).quantity || 0 : 0;

          if (currentQty < params.quantity) {
            throw new Error(
              `Không thể xuất/sử dụng vật tư: Số lượng tồn kho không đủ (Hiện có: ${currentQty}, Yêu cầu: ${params.quantity}).`
            );
          }

          const updatedBalance: StockBalance = {
            id: fromDocKey,
            organizationId: params.organizationId,
            locationId: params.locationId,
            inventoryItemId: params.inventoryItemId,
            stockLocationId: params.fromStockLocationId,
            quantity: currentQty - params.quantity,
            updatedAt: nowIso,
          };

          transaction.set(fromRef, updatedBalance, { merge: true });
        } else {
          // stock_in or adjustment_in
          if (!params.toStockLocationId) {
            throw new Error('Vui lòng chọn kho nhận nhập vật tư.');
          }

          toDocKey = FirebaseStockBalanceRepository.getBalanceDocId(params.inventoryItemId, params.toStockLocationId);
          const toRef = doc(db, 'stockBalances', toDocKey);
          const toSnap = await transaction.get(toRef);

          const currentQty = toSnap.exists() ? (toSnap.data() as StockBalance).quantity || 0 : 0;

          const updatedBalance: StockBalance = {
            id: toDocKey,
            organizationId: params.organizationId,
            locationId: params.locationId,
            inventoryItemId: params.inventoryItemId,
            stockLocationId: params.toStockLocationId,
            quantity: currentQty + params.quantity,
            updatedAt: nowIso,
          };

          transaction.set(toRef, updatedBalance, { merge: true });
        }

        // 2. Save StockMovement record
        const movement: StockMovement = {
          id: movId,
          organizationId: params.organizationId,
          locationId: params.locationId,
          inventoryItemId: params.inventoryItemId,
          type: params.type,
          fromStockLocationId: params.fromStockLocationId,
          toStockLocationId: params.toStockLocationId,
          quantity: params.quantity,
          unit: params.unit,
          reason: params.reason,
          note: params.note,
          referenceType: params.referenceType || 'manual',
          referenceId: params.referenceId,
          performedBy: params.performedBy,
          createdAt: nowIso,
        };

        const movRef = doc(db, 'stockMovements', movId);
        transaction.set(movRef, movement);

        // 3. Save ActivityLog
        const activity: ActivityLog = {
          id: actId,
          organizationId: params.organizationId,
          locationId: params.locationId,
          actorId: params.performedBy,
          actorName: params.actorName,
          entityType: 'inventory',
          entityId: params.inventoryItemId,
          action: `STOCK_MOVEMENT_${params.type.toUpperCase()}`,
          description: InventoryService.formatMovementDescription(params),
          createdAt: nowIso,
        };

        const actRef = doc(db, 'activities', actId);
        transaction.set(actRef, activity);
      });

      return { success: true, movementId: movId };
    } catch (err: any) {
      console.error('Inventory movement transaction failed:', err);
      return { success: false, error: err?.message || 'Lỗi hệ thống khi cập nhật kho.' };
    }
  }

  /**
   * Helper to format readable Vietnamese descriptions for ActivityLogs
   */
  private static formatMovementDescription(params: RecordStockMovementParams): string {
    const typeLabels: Record<string, string> = {
      stock_in: 'Nhập kho',
      stock_out: 'Xuất kho',
      transfer: 'Chuyển kho',
      consumption: 'Sử dụng vật tư',
      adjustment_in: 'Điều chỉnh tăng',
      adjustment_out: 'Điều chỉnh giảm',
      damaged: 'Ghi nhận hư hỏng',
      lost: 'Ghi nhận thất thoát',
    };

    const label = typeLabels[params.type] || params.type;
    let desc = `${label} ${params.quantity} ${params.unit}`;
    if (params.reason) desc += ` (${params.reason})`;
    return desc;
  }

  /**
   * Calculate total available quantity and low stock status for an item across active stock locations in a location or org.
   */
  static calculateItemStockSummary(
    itemId: string,
    locationId: string | undefined,
    items: InventoryItem[],
    balances: StockBalance[],
    stockLocations: StockLocation[],
    locationSettings: LocationInventorySetting[]
  ): ItemStockSummary {
    const item = items.find((i) => i.id === itemId);
    const activeStockLocIds = new Set(
      stockLocations
        .filter((sl) => sl.active && (!locationId || sl.locationId === locationId))
        .map((sl) => sl.id)
    );

    const relevantBalances = balances.filter(
      (b) => b.inventoryItemId === itemId && activeStockLocIds.has(b.stockLocationId)
    );

    const totalQuantity = relevantBalances.reduce((sum, b) => sum + (b.quantity || 0), 0);

    // Determine minimum stock: check location setting first, fallback to item default
    let minimumStock = item?.minimumStock || 0;
    if (locationId) {
      const setting = locationSettings.find(
        (s) => s.locationId === locationId && s.inventoryItemId === itemId && s.active
      );
      if (setting && typeof setting.minimumStock === 'number') {
        minimumStock = setting.minimumStock;
      }
    }

    let status: LowStockStatus = 'healthy';
    if (totalQuantity === 0) {
      status = 'out_of_stock';
    } else if (totalQuantity <= minimumStock) {
      status = 'low_stock';
    }

    return {
      inventoryItemId: itemId,
      totalQuantity,
      minimumStock,
      status,
    };
  }
}
