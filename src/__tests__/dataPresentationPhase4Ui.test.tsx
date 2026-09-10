import React from 'react';
import { act, create, type ReactTestInstance, type ReactTestRenderer } from 'react-test-renderer';
import { describe, expect, it, vi } from 'vitest';
import { AppContext, type AppContextType } from '../context/AppContext';
import { CalendarView } from '../components/views/CalendarView';
import { InventoryView } from '../components/views/InventoryView';
import { getOperationalDateKey } from '../services/operationalPresentation';

const owner = {
  id: 'owner', organizationId: 'org-1', name: 'Owner', email: 'owner@example.test', phone: '',
  status: 'active', roles: ['owner'], assignedLocationIds: [], createdAt: '', updatedAt: '',
} as any;

const location = {
  id: 'loc-a', organizationId: 'org-1', name: 'Location A', code: 'A', type: 'Villa / Homestay',
  description: '', address: '', timezone: 'Asia/Ho_Chi_Minh', defaultCheckInTime: '14:00',
  defaultCheckOutTime: '12:00', status: 'active', managerIds: [], createdAt: '', updatedAt: '',
} as any;

const base = {
  organization: { id: 'org-1', name: 'Org', code: 'ORG' },
  currentUser: owner,
  locations: [location],
  spaces: [], bookings: [], tasks: [], assets: [], maintenanceIssues: [], people: [owner], activityLogs: [],
  inventoryCategories: [], inventoryItems: [], stockLocations: [], stockBalances: [], stockMovements: [],
  locationInventorySettings: [], currentLocationId: 'loc-a', activeLocation: location,
  setCurrentLocationId: vi.fn(),
  addInventoryCategory: vi.fn(async () => {}), addInventoryItem: vi.fn(async () => {}),
  updateInventoryItem: vi.fn(async () => {}), addStockLocation: vi.fn(async () => {}),
  recordStockMovement: vi.fn(async () => ({ success: true })), updateLocationInventorySetting: vi.fn(async () => {}),
} as unknown as AppContextType;

async function render(node: React.ReactNode, value: AppContextType): Promise<ReactTestRenderer> {
  let tree!: ReactTestRenderer;
  await act(async () => {
    tree = create(<AppContext.Provider value={value}>{node}</AppContext.Provider>);
  });
  return tree;
}

function textOf(node: ReactTestInstance): string {
  return node.children.map((child) => typeof child === 'string' ? child : textOf(child)).join('');
}

function buttonContaining(tree: ReactTestRenderer, text: string): ReactTestInstance {
  const button = tree.root.findAllByType('button').find((candidate) => textOf(candidate).includes(text));
  if (!button) throw new Error(`Button not found: ${text}`);
  return button;
}

describe('Phase 4 aggregate UI contracts', () => {
  it('reconciles Inventory operational totals with active items/categories and keeps mixed units separate', async () => {
    const categories = [
      { id: 'cat-active', organizationId: 'org-1', name: 'Active category', active: true, createdAt: '', updatedAt: '' },
      { id: 'cat-inactive', organizationId: 'org-1', name: 'Inactive category', active: false, createdAt: '', updatedAt: '' },
    ] as any[];
    const items = [
      { id: 'water', organizationId: 'org-1', categoryId: 'cat-active', name: 'Water', code: 'WATER', baseUnit: 'chai', minimumStock: 1, active: true, createdAt: '', updatedAt: '' },
      { id: 'paper', organizationId: 'org-1', categoryId: 'cat-active', name: 'Paper', code: 'PAPER', baseUnit: 'cuộn', minimumStock: 1, active: true, createdAt: '', updatedAt: '' },
      { id: 'archived', organizationId: 'org-1', categoryId: 'cat-inactive', name: 'Archived item', code: 'OLD', baseUnit: 'cái', minimumStock: 10, active: false, createdAt: '', updatedAt: '' },
    ] as any[];
    const stockLocations = [
      { id: 'stock-a', organizationId: 'org-1', locationId: 'loc-a', name: 'Kho A', code: 'KA', active: true, createdAt: '', updatedAt: '' },
    ] as any[];
    const stockBalances = [
      { id: 'water-stock', organizationId: 'org-1', locationId: 'loc-a', inventoryItemId: 'water', stockLocationId: 'stock-a', quantity: 5, updatedAt: '' },
      { id: 'paper-stock', organizationId: 'org-1', locationId: 'loc-a', inventoryItemId: 'paper', stockLocationId: 'stock-a', quantity: 3, updatedAt: '' },
      { id: 'archived-stock', organizationId: 'org-1', locationId: 'loc-a', inventoryItemId: 'archived', stockLocationId: 'stock-a', quantity: 0, updatedAt: '' },
    ] as any[];

    const tree = await render(<InventoryView />, {
      ...base,
      inventoryCategories: categories,
      inventoryItems: items,
      stockLocations,
      stockBalances,
    } as AppContextType);

    const allText = textOf(tree.root);
    expect(allText).toContain('Water');
    expect(allText).toContain('Paper');
    expect(allText).not.toContain('Archived item');

    const totalLabel = tree.root.findAllByType('span').find((node) => textOf(node).includes('Tổng mặt hàng tiêu hao'));
    expect(totalLabel).toBeDefined();
    expect(textOf(totalLabel!.parent!)).toContain('2');
    expect(textOf(totalLabel!.parent!)).toContain('1 danh mục quản lý');

    const outLabel = tree.root.findAllByType('span').find((node) => textOf(node).includes('Hết hàng (Out of stock)'));
    expect(outLabel).toBeDefined();
    expect(textOf(outLabel!.parent!)).toContain('0');

    await act(async () => buttonContaining(tree, 'Vị trí kho lưu trữ').props.onClick());
    const locationText = textOf(tree.root);
    expect(locationText).toContain('5 chai');
    expect(locationText).toContain('3 cuộn');
    expect(locationText).not.toContain('8 tổng đơn vị');

    await act(async () => tree.unmount());
  });

  it('uses the selected Location day for Calendar and starts maintenance projection on the reported day', async () => {
    const now = new Date();
    const operationalDay = getOperationalDateKey(now, 'Asia/Ho_Chi_Minh');
    if (!operationalDay) throw new Error('Expected a valid operational day');
    const [, month, day] = operationalDay.split('-');

    const space = {
      id: 'space-a', organizationId: 'org-1', locationId: 'loc-a', name: 'Phòng A', code: 'A1', type: 'bedroom',
      description: '', capacity: 2, images: [], amenities: [], operationalStatus: 'maintenance', occupancyStatus: 'vacant',
      housekeepingStatus: 'clean', createdAt: '', updatedAt: '',
    } as any;
    const issue = {
      id: 'issue-a', organizationId: 'org-1', locationId: 'loc-a', spaceId: 'space-a', reportedBy: 'owner',
      severity: 'critical', description: 'Maintenance', status: 'in_progress', reportedAt: now.toISOString(),
    } as any;

    const tree = await render(<CalendarView />, {
      ...base,
      spaces: [space],
      maintenanceIssues: [issue],
    } as AppContextType);

    const dayHeaders = tree.root.findAllByType('th').slice(1).map(textOf);
    expect(dayHeaders[0]).toContain(`${Number(day)}/${Number(month)}`);

    const previous = tree.root.findByProps({ 'aria-label': 'Lùi 7 ngày' });
    await act(async () => previous.props.onClick());
    const maintenanceCells = tree.root.findAllByType('span').filter((node) => textOf(node).trim() === 'Khóa bảo trì');
    expect(maintenanceCells).toHaveLength(3); // reported operational day + next two visible dates only.

    await act(async () => tree.unmount());
  });
});
