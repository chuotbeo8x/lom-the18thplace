import { beforeEach, describe, expect, it, vi } from 'vitest';
import { requireSupabase } from '../lib/supabase';
import { SupabaseInventoryService } from '../services/supabaseInventoryService';

vi.mock('../lib/supabase', () => ({ requireSupabase: vi.fn() }));
const mocked = <T,>(value: T) => value as T & ReturnType<typeof vi.fn>;

const movement = {
  organizationId: 'org-1',
  locationId: 'loc-a',
  inventoryItemId: 'item-a',
  type: 'stock_in',
  quantity: 2,
  unit: 'chai',
  toStockLocationId: 'stock-b',
  performedBy: 'person-owner',
  actorName: 'Owner',
} as any;

describe('Phase 6 cross-domain Inventory movement scope', () => {
  beforeEach(() => {
    mocked(requireSupabase).mockReset();
  });

  it('derives the movement Location from the selected canonical stock location instead of a global UI fallback', async () => {
    const maybeSingle = vi.fn().mockResolvedValue({ data: { location_id: 'loc-b' }, error: null });
    const eq = vi.fn(() => ({ maybeSingle }));
    const select = vi.fn(() => ({ eq }));
    const from = vi.fn(() => ({ select }));
    const rpc = vi.fn().mockResolvedValue({ data: 'movement-1', error: null });
    mocked(requireSupabase).mockReturnValue({ from, rpc } as any);

    const result = await SupabaseInventoryService.recordStockMovement(movement);

    expect(result).toEqual({ success: true, movementId: 'movement-1' });
    expect(from).toHaveBeenCalledWith('stock_locations');
    expect(eq).toHaveBeenCalledWith('id', 'stock-b');
    expect(rpc).toHaveBeenCalledWith('record_stock_movement', expect.objectContaining({
      p_location_id: 'loc-b',
      p_inventory_item_id: 'item-a',
      p_to_stock_location_id: 'stock-b',
    }));
  });

  it('rejects a missing or inaccessible stock-location endpoint before attempting the canonical movement RPC', async () => {
    const maybeSingle = vi.fn().mockResolvedValue({ data: null, error: null });
    const eq = vi.fn(() => ({ maybeSingle }));
    const select = vi.fn(() => ({ eq }));
    const from = vi.fn(() => ({ select }));
    const rpc = vi.fn();
    mocked(requireSupabase).mockReturnValue({ from, rpc } as any);

    const result = await SupabaseInventoryService.recordStockMovement(movement);

    expect(result.success).toBe(false);
    expect(result.error).toContain('không còn khả dụng');
    expect(rpc).not.toHaveBeenCalled();
  });
});
