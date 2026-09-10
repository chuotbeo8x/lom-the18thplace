import { beforeEach, describe, expect, it, vi } from 'vitest';
import { scopeStockMovementsForLocation } from '../context/AppContextRuntime';
import { requireSupabase } from '../lib/supabase';
import { mapStockMovementRow } from '../repositories/supabase/operationalMappers';
import { resolveLocationManagers } from '../services/supabaseBootstrapService';
import { updateAsset } from '../services/supabaseOperationalActions';
import type { Asset, Location, Person, StockMovement } from '../types';

vi.mock('../lib/supabase', () => ({ requireSupabase: vi.fn() }));
const mocked = <T,>(value: T) => value as T & ReturnType<typeof vi.fn>;

const movement = (id: string, locationId: string): StockMovement => ({
  id,
  organizationId: 'org-1',
  locationId,
  inventoryItemId: 'item-1',
  type: 'stock_in',
  toStockLocationId: `stock-${locationId}`,
  quantity: 3,
  unit: 'chai',
  performedBy: 'Người thực hiện',
  createdAt: '2026-09-10T01:00:00.000Z',
});

const asset: Asset = {
  id: 'asset-1',
  organizationId: 'org-1',
  locationId: 'loc-a',
  spaceId: 'space-a2',
  code: 'AST-001',
  name: 'Máy lạnh',
  category: 'Điện lạnh',
  description: 'Asset test',
  condition: 'needs_attention',
  purchasePrice: 12000000,
  images: [],
  createdAt: '2026-09-01T00:00:00.000Z',
  updatedAt: '2026-09-01T00:00:00.000Z',
};

describe('Phase 3 data presentation integrity', () => {
  beforeEach(() => {
    mocked(requireSupabase).mockReset();
  });

  it('projects the inventory movement ledger to the selected Location without changing organization-wide canonical state', () => {
    const canonical = [movement('m-a', 'loc-a'), movement('m-b', 'loc-b')];

    expect(scopeStockMovementsForLocation(canonical, 'loc-a').map((entry) => entry.id)).toEqual(['m-a']);
    expect(scopeStockMovementsForLocation(canonical, 'loc-b').map((entry) => entry.id)).toEqual(['m-b']);
    expect(scopeStockMovementsForLocation(canonical, null).map((entry) => entry.id)).toEqual(['m-a', 'm-b']);
    expect(canonical).toHaveLength(2);
  });

  it('resolves stock movement performer display from the exact canonical Person relationship', () => {
    const mapped = mapStockMovementRow({
      id: 'movement-1',
      location_id: 'loc-a',
      locations: { organization_id: 'org-1' },
      inventory_item_id: 'item-1',
      type: 'stock_in',
      to_stock_location_id: 'stock-a',
      quantity: 2,
      unit: 'chai',
      performed_by_person_id: 'person-uuid-1',
      performed_by_label: 'Legacy label',
      performed_by_person: { name: 'Nguyễn Văn A' },
      created_at: '2026-09-10T01:00:00.000Z',
    });

    expect(mapped.performedBy).toBe('Nguyễn Văn A');
  });

  it('keeps the historical performer label fallback when no Person relationship exists', () => {
    const mapped = mapStockMovementRow({
      id: 'movement-legacy',
      location_id: 'loc-a',
      locations: { organization_id: 'org-1' },
      inventory_item_id: 'item-1',
      type: 'stock_in',
      to_stock_location_id: 'stock-a',
      quantity: 1,
      unit: 'chai',
      performed_by_person_id: null,
      performed_by_label: 'Nhân viên cũ',
      performed_by_person: null,
      created_at: '2026-09-10T01:00:00.000Z',
    });

    expect(mapped.performedBy).toBe('Nhân viên cũ');
  });

  it('requires an Asset update to match one canonical row instead of treating a zero-row scope mismatch as success', async () => {
    const single = vi.fn().mockResolvedValue({
      data: null,
      error: { code: 'PGRST116', message: 'JSON object requested, no rows returned' },
    });
    const select = vi.fn(() => ({ single }));
    const secondEq = vi.fn(() => ({ select }));
    const firstEq = vi.fn(() => ({ eq: secondEq }));
    const update = vi.fn((payload: Record<string, unknown>) => ({ eq: firstEq }));
    const from = vi.fn(() => ({ update }));
    mocked(requireSupabase).mockReturnValue({ from } as any);

    await expect(updateAsset(asset)).rejects.toMatchObject({ code: 'PGRST116' });
    expect(from).toHaveBeenCalledWith('assets');
    expect(update).toHaveBeenCalledWith(expect.objectContaining({
      space_id: 'space-a2',
      condition: 'needs_attention',
    }));
    expect(update.mock.calls[0]?.[0]).not.toHaveProperty('location_id');
    expect(firstEq).toHaveBeenCalledWith('id', 'asset-1');
    expect(secondEq).toHaveBeenCalledWith('location_id', 'loc-a');
    expect(select).toHaveBeenCalledWith('id');
    expect(single).toHaveBeenCalledOnce();
  });

  it('derives Location managers from exact Person role and Location assignment IDs', () => {
    const locations = [
      { id: 'loc-a', managerIds: [] },
      { id: 'loc-b', managerIds: [] },
    ] as unknown as Location[];
    const people = [
      { id: 'manager-a', name: 'Nguyễn An', roles: ['location_manager'], assignedLocationIds: ['loc-a'] },
      { id: 'same-name-not-manager', name: 'Nguyễn An', roles: ['housekeeping'], assignedLocationIds: ['loc-a'] },
      { id: 'manager-b', name: 'Nguyễn Bình', roles: ['location_manager'], assignedLocationIds: ['loc-b'] },
    ] as unknown as Person[];

    const projected = resolveLocationManagers(locations, people);
    expect(projected.find((location) => location.id === 'loc-a')?.managerIds).toEqual(['manager-a']);
    expect(projected.find((location) => location.id === 'loc-b')?.managerIds).toEqual(['manager-b']);
  });
});
