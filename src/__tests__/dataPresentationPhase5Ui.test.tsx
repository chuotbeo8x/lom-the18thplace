import React from 'react';
import { act, create, type ReactTestInstance, type ReactTestRenderer } from 'react-test-renderer';
import { describe, expect, it, vi } from 'vitest';
import { AppContext, type AppContextType } from '../context/AppContext';
import { InventoryView } from '../components/views/InventoryView';

const owner = {
  id: 'owner', organizationId: 'org-1', name: 'Owner', email: '', phone: '',
  status: 'active', roles: ['owner'], assignedLocationIds: [], createdAt: '', updatedAt: '',
} as any;
const location = {
  id: 'loc-a', organizationId: 'org-1', name: 'Location A', code: 'A', type: 'Villa / Homestay',
  description: '', address: '', timezone: 'Asia/Ho_Chi_Minh', defaultCheckInTime: '14:00',
  defaultCheckOutTime: '12:00', status: 'active', managerIds: [], createdAt: '', updatedAt: '',
} as any;
const category = {
  id: 'cat-a', organizationId: 'org-1', name: 'Consumables', active: true, createdAt: '', updatedAt: '',
} as any;
const item = {
  id: 'item-a', organizationId: 'org-1', categoryId: 'cat-a', name: 'Water', code: 'WATER',
  baseUnit: 'chai', minimumStock: 10, active: true, createdAt: '', updatedAt: '',
} as any;

function context(updateLocationInventorySetting: ReturnType<typeof vi.fn>, minimumStock = 10): AppContextType {
  return {
    organization: { id: 'org-1', name: 'Org', code: 'ORG' }, currentUser: owner,
    locations: [location], activeLocation: location, currentLocationId: 'loc-a',
    spaces: [], bookings: [], tasks: [], people: [owner], assets: [], maintenanceIssues: [], activityLogs: [],
    inventoryCategories: [category], inventoryItems: [item], stockLocations: [], stockBalances: [], stockMovements: [],
    locationInventorySettings: minimumStock === 10 ? [] : [{
      id: 'setting-a', organizationId: 'org-1', locationId: 'loc-a', inventoryItemId: 'item-a',
      minimumStock, active: true, updatedAt: '',
    } as any],
    setCurrentLocationId: vi.fn(), addInventoryCategory: vi.fn(async () => {}), addInventoryItem: vi.fn(async () => {}),
    updateInventoryItem: vi.fn(async () => {}), addStockLocation: vi.fn(async () => {}),
    recordStockMovement: vi.fn(async () => ({ success: true })), updateLocationInventorySetting,
  } as unknown as AppContextType;
}

function textOf(node: ReactTestInstance): string {
  return node.children.map((child) => typeof child === 'string' ? child : textOf(child)).join('');
}

async function render(value: AppContextType): Promise<ReactTestRenderer> {
  let tree!: ReactTestRenderer;
  await act(async () => {
    tree = create(<AppContext.Provider value={value}><InventoryView /></AppContext.Provider>);
  });
  return tree;
}

async function openSettings(tree: ReactTestRenderer) {
  const button = tree.root.findAllByType('button').find((candidate) => textOf(candidate).includes('Cấu hình Định mức'));
  if (!button) throw new Error('Inventory settings button not found');
  await act(async () => button.props.onClick());
}

function thresholdInput(tree: ReactTestRenderer): ReactTestInstance {
  const input = tree.root.findAllByType('input').find((candidate) => candidate.props.type === 'number');
  if (!input) throw new Error('Inventory threshold input not found');
  return input;
}

describe('Phase 5 Inventory mutation UI convergence', () => {
  it('commits only the final typed threshold instead of dropping later keystrokes while a mutation is pending', async () => {
    const update = vi.fn(async () => {});
    const tree = await render(context(update));
    await openSettings(tree);

    let input = thresholdInput(tree);
    await act(async () => input.props.onChange({ target: { value: '2' } }));
    input = thresholdInput(tree);
    await act(async () => input.props.onChange({ target: { value: '25' } }));

    expect(update).not.toHaveBeenCalled();
    input = thresholdInput(tree);
    await act(async () => input.props.onBlur());

    expect(update).toHaveBeenCalledTimes(1);
    expect(update).toHaveBeenCalledWith(expect.objectContaining({
      locationId: 'loc-a', inventoryItemId: 'item-a', minimumStock: 25,
    }));
    await act(async () => tree.unmount());
  });

  it('does not overwrite a newer canonical threshold with a stale draft', async () => {
    const update = vi.fn(async () => {});
    const tree = await render(context(update));
    await openSettings(tree);

    let input = thresholdInput(tree);
    await act(async () => input.props.onChange({ target: { value: '25' } }));
    await act(async () => {
      tree.update(<AppContext.Provider value={context(update, 20)}><InventoryView /></AppContext.Provider>);
    });

    input = thresholdInput(tree);
    expect(input.props.value).toBe('25');
    await act(async () => input.props.onBlur());

    expect(update).not.toHaveBeenCalled();
    expect(textOf(tree.root)).toContain('Định mức đã thay đổi trong lúc chỉnh sửa');
    await act(async () => tree.unmount());
  });
});
