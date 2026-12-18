import { requireSupabase } from '../lib/supabase';
import type { RecordStockMovementParams } from '../repositories/types';
import { rpcWithClientRequestId, type ClientRequestOptions } from './clientRequestKey';

function referenceArgs(params: RecordStockMovementParams) {
  const referenceId = params.referenceId ?? null;
  return {
    p_booking_id: params.referenceType === 'booking' ? referenceId : null,
    p_task_id: params.referenceType === 'task' ? referenceId : null,
    p_space_id: params.referenceType === 'space' ? referenceId : null,
    p_maintenance_issue_id: params.referenceType === 'issue' ? referenceId : null,
  };
}

async function resolveCanonicalMovementLocationId(
  client: ReturnType<typeof requireSupabase>,
  params: RecordStockMovementParams
): Promise<string> {
  const endpointId = params.fromStockLocationId ?? params.toStockLocationId;
  if (!endpointId) return params.locationId;

  const { data, error } = await client
    .from('stock_locations')
    .select('location_id')
    .eq('id', endpointId)
    .maybeSingle();

  if (error) throw error;
  if (!data?.location_id) {
    throw new Error('Kho nguồn/đích không còn khả dụng trong phạm vi truy cập hiện tại.');
  }

  return String(data.location_id);
}

export class SupabaseInventoryService {
  static async recordStockMovement(
    params: RecordStockMovementParams,
    options?: ClientRequestOptions
  ): Promise<{ success: boolean; movementId?: string; error?: string }> {
    if (!Number.isFinite(params.quantity) || params.quantity <= 0) {
      return { success: false, error: 'Số lượng biến động phải lớn hơn 0.' };
    }

    try {
      const client = requireSupabase();
      const canonicalLocationId = await resolveCanonicalMovementLocationId(client, params);
      const { data, error } = await rpcWithClientRequestId(client, 'record_stock_movement', {
        p_location_id: canonicalLocationId,
        p_inventory_item_id: params.inventoryItemId,
        p_type: params.type,
        p_quantity: params.quantity,
        p_unit: params.unit,
        p_from_stock_location_id: params.fromStockLocationId ?? null,
        p_to_stock_location_id: params.toStockLocationId ?? null,
        p_reason: params.reason ?? null,
        p_note: params.note ?? null,
        ...referenceArgs(params),
      }, options);

      return error
        ? { success: false, error: error.message }
        : { success: true, movementId: String(data) };
    } catch (error) {
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Lỗi hệ thống khi cập nhật kho.',
      };
    }
  }
}
