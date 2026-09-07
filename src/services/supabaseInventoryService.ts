import { supabase } from '../lib/supabase';
import { RecordStockMovementParams } from '../repositories/types';

export class SupabaseInventoryService {
  static async recordStockMovement(
    params: RecordStockMovementParams
  ): Promise<{ success: boolean; movementId?: string; error?: string }> {
    const reference = {
      booking: { p_booking_id: params.referenceId ?? null },
      task: { p_task_id: params.referenceId ?? null },
      space: { p_space_id: params.referenceId ?? null },
      issue: { p_maintenance_issue_id: params.referenceId ?? null },
      manual: {},
    }[params.referenceType ?? 'manual'];

    const { data, error } = await supabase.rpc('record_stock_movement', {
      p_location_id: params.locationId,
      p_inventory_item_id: params.inventoryItemId,
      p_type: params.type,
      p_quantity: params.quantity,
      p_unit: params.unit,
      p_from_stock_location_id: params.fromStockLocationId ?? null,
      p_to_stock_location_id: params.toStockLocationId ?? null,
      p_reason: params.reason ?? null,
      p_note: params.note ?? null,
      p_booking_id: null,
      p_task_id: null,
      p_space_id: null,
      p_maintenance_issue_id: null,
      ...reference,
    });

    if (error) {
      return { success: false, error: error.message };
    }

    return { success: true, movementId: data as string };
  }
}
