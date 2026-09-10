import { beforeEach, describe, expect, it, vi } from 'vitest';
import { requireSupabase } from '../lib/supabase';
import { SupabaseInventoryService } from '../services/supabaseInventoryService';

vi.mock('../lib/supabase', () => ({ requireSupabase: vi.fn() }));
const mocked = <T,>(value: T) => value as T & ReturnType<typeof vi.fn>;
const rpc = vi.fn();
const maybeSingle = vi.fn();
const eq = vi.fn(() => ({ maybeSingle }));
const select = vi.fn(() => ({ eq }));
const from = vi.fn(() => ({ select }));
beforeEach(() => {
  rpc.mockReset();
  maybeSingle.mockReset().mockResolvedValue({ data: { location_id: 'location' }, error: null });
  eq.mockClear();
  select.mockClear();
  from.mockClear();
  mocked(requireSupabase).mockReturnValue({ rpc, from } as any);
});
const movement = { organizationId: 'org', performedBy: 'person', actorName: 'Audit', locationId: 'location', inventoryItemId: 'item', type: 'transfer' as const,
  quantity: 5, unit: 'unit', fromStockLocationId: 'from', toStockLocationId: 'to' };
describe('inventory transport failure boundary', () => {
  it.each(['40P01', '40001'])('never reports SQLSTATE %s as a committed movement', async code => {
    rpc.mockResolvedValue({ data: null, error: { code, message: `retryable database failure ${code}` } });
    const result = await SupabaseInventoryService.recordStockMovement(movement);
    expect(result.success).toBe(false);
    expect(result.movementId).toBeUndefined();
    expect(result.error).toContain(code);
  });
  it('does not invent committed success after transport disconnect', async () => {
    rpc.mockRejectedValue(new Error('Connection lost'));
    const result = await SupabaseInventoryService.recordStockMovement(movement);
    expect(result).toEqual({ success: false, error: 'Connection lost' });
  });
});
