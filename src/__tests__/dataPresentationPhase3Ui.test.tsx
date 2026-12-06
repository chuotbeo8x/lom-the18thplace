import React from 'react';
import { act, create, type ReactTestRenderer, type ReactTestInstance } from 'react-test-renderer';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { AppContext, type AppContextType } from '../context/AppContext';
import { AssetsView } from '../components/views/AssetsView';
import { InventoryView } from '../components/views/InventoryView';
import { SpacesView } from '../components/views/SpacesView';
import { SearchableSelect } from '../components/common/SearchableSelect';

const originalWindow = (globalThis as any).window;
const originalDocument = (globalThis as any).document;
const originalAct = (globalThis as any).IS_REACT_ACT_ENVIRONMENT;

afterAll(() => {
  for (const [key, value] of [
    ['window', originalWindow],
    ['document', originalDocument],
    ['IS_REACT_ACT_ENVIRONMENT', originalAct],
  ]) {
    if (value === undefined) delete (globalThis as any)[key];
    else (globalThis as any)[key] = value;
  }
});

beforeAll(() => {
  (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
  (globalThis as any).window = { addEventListener() {}, removeEventListener() {} };
  (globalThis as any).document = { body: { style: {} } };
});

const locations = [
  { id: 'loc-a', organizationId: 'org', name: 'Location A', code: 'A', timezone: 'Asia/Ho_Chi_Minh', active: true },
  { id: 'loc-b', organizationId: 'org', name: 'Location B', code: 'B', timezone: 'UTC', active: true },
] as any[];

const owner = {
  id: 'owner',
  organizationId: 'org',
  name: 'Owner',
  email: 'owner@example.com',
  roles: ['owner'],
  assignedLocationIds: [],
  status: 'active',
} as any;

const base = {
  organization: { id: 'org', name: 'Org', code: 'ORG' },
  currentUser: owner,
  locations,
  spaces: [],
  people: [owner],
  bookings: [],
  tasks: [],
  assets: [],
  maintenanceIssues: [],
  activityLogs: [],
  inventoryCategories: [],
  inventoryItems: [],
  stockLocations: [],
  stockBalances: [],
  stockMovements: [],
  locationInventorySettings: [],
  currentLocationId: 'loc-a',
  activeLocation: locations[0],
  setCurrentLocationId: vi.fn(),
  addLocation: vi.fn(async () => {}),
  updateLocation: vi.fn(async () => {}),
  addSpace: vi.fn(async () => {}),
  updateSpace: vi.fn(async () => {}),
  updateSpaceStatuses: vi.fn(async () => {}),
  createBooking: vi.fn(async () => ({ success: true })),
  updateBooking: vi.fn(async () => ({ success: true })),
  updateBookingStatus: vi.fn(async () => ({ success: true })),
  addTask: vi.fn(async () => {}),
  updateTask: vi.fn(async () => {}),
  toggleChecklistItem: vi.fn(async () => {}),
  completeTask: vi.fn(async () => {}),
  addIssue: vi.fn(async () => {}),
  updateIssueStatus: vi.fn(async () => {}),
  addAsset: vi.fn(async () => {}),
  updateAsset: vi.fn(async () => {}),
  addPerson: vi.fn(async () => {}),
  updatePerson: vi.fn(async () => {}),
  provisionStaff: vi.fn(async () => {}),
  resetStaffPassword: vi.fn(async () => {}),
  addInventoryCategory: vi.fn(async () => {}),
  addInventoryItem: vi.fn(async () => {}),
  updateInventoryItem: vi.fn(async () => {}),
  addStockLocation: vi.fn(async () => {}),
  updateStockLocation: vi.fn(async () => {}),
  recordStockMovement: vi.fn(async () => ({ success: true })),
  updateLocationInventorySetting: vi.fn(async () => {}),
  logActivity: vi.fn(async () => {}),
} as unknown as AppContextType;

async function render(node: React.ReactNode, value: AppContextType): Promise<ReactTestRenderer> {
  let tree!: ReactTestRenderer;
  await act(async () => {
    tree = create(<AppContext.Provider value={value}>{node}</AppContext.Provider>);
  });
  return tree;
}

function textOf(node: ReactTestInstance): string {
  return node.children
    .map((child) => typeof child === 'string' ? child : textOf(child))
    .join('');
}

function buttonContaining(tree: ReactTestRenderer, text: string): ReactTestInstance {
  const button = tree.root.findAllByType('button').find((candidate) => textOf(candidate).includes(text));
  if (!button) throw new Error(`Button not found: ${text}`);
  return button;
}

describe('Phase 3 presentation UI contracts', () => {
  it('does not advertise Asset Location reassignment after creation', async () => {
    const asset = {
      id: 'asset-a', organizationId: 'org', locationId: 'loc-a', spaceId: 'space-a',
      code: 'AST-A', name: 'Máy lạnh A', category: 'Điện lạnh', description: '', condition: 'good',
      purchasePrice: 100, images: [], createdAt: '2026-09-01T00:00:00Z', updatedAt: '2026-09-01T00:00:00Z',
    } as any;
    const space = {
      id: 'space-a', organizationId: 'org', locationId: 'loc-a', code: 'SPA', name: 'Phòng A', type: 'bedroom',
      description: '', capacity: 2, images: [], amenities: [], operationalStatus: 'active', occupancyStatus: 'vacant',
      housekeepingStatus: 'clean', createdAt: '2026-09-01T00:00:00Z', updatedAt: '2026-09-01T00:00:00Z',
    } as any;
    const tree = await render(<AssetsView />, { ...base, assets: [asset], spaces: [space] });

    await act(async () => buttonContaining(tree, 'Chỉnh sửa').props.onClick());
    const locationSelect = tree.root.findAllByType(SearchableSelect).find((select) => select.props.value === 'loc-a');
    expect(locationSelect?.props.disabled).toBe(true);

    await act(async () => tree.unmount());
  });

  it('does not advertise Space Location reassignment after creation', async () => {
    const space = {
      id: 'space-a', organizationId: 'org', locationId: 'loc-a', code: 'SPA', name: 'Phòng A', type: 'bedroom',
      description: '', capacity: 2, images: [], amenities: [], operationalStatus: 'active', occupancyStatus: 'vacant',
      housekeepingStatus: 'clean', createdAt: '2026-09-01T00:00:00Z', updatedAt: '2026-09-01T00:00:00Z',
    } as any;
    const tree = await render(<SpacesView />, { ...base, spaces: [space] });

    const edit = tree.root.findByProps({ 'aria-label': 'Chỉnh sửa Phòng A' });
    await act(async () => edit.props.onClick());
    const locationSelect = tree.root.findAllByType(SearchableSelect).find((select) => select.props.value === 'loc-a');
    expect(locationSelect?.props.disabled).toBe(true);

    await act(async () => tree.unmount());
  });

  it('keeps Asset and Space creation inside the selected Location workspace', async () => {
    const assetsTree = await render(<AssetsView />, base);
    await act(async () => buttonContaining(assetsTree, 'Thêm tài sản mới').props.onClick());
    const assetLocation = assetsTree.root.findAllByType(SearchableSelect).find((select) => select.props.value === 'loc-a');
    expect(assetLocation?.props.disabled).toBe(true);
    expect(assetLocation?.props.options.map((option) => option.value)).toEqual(['loc-a']);
    await act(async () => assetsTree.unmount());

    const spacesTree = await render(<SpacesView />, base);
    await act(async () => buttonContaining(spacesTree, 'Thêm không gian mới').props.onClick());
    const spaceLocation = spacesTree.root.findAllByType(SearchableSelect).find((select) => select.props.value === 'loc-a');
    expect(spaceLocation?.props.disabled).toBe(true);
    expect(spaceLocation?.props.options.map((option) => option.value)).toEqual(['loc-a']);
    await act(async () => spacesTree.unmount());
  });

  it('keeps Inventory settings and new stock-location creation inside the selected Location', async () => {
    const category = { id: 'cat', organizationId: 'org', name: 'Amenities', active: true } as any;
    const item = {
      id: 'item', organizationId: 'org', categoryId: 'cat', name: 'Nước suối', code: 'WATER', baseUnit: 'chai',
      minimumStock: 5, active: true, createdAt: '2026-09-01T00:00:00Z', updatedAt: '2026-09-01T00:00:00Z',
    } as any;
    const value = {
      ...base,
      inventoryCategories: [category],
      inventoryItems: [item],
      locationInventorySettings: [
        { id: 'sa', organizationId: 'org', locationId: 'loc-a', inventoryItemId: 'item', minimumStock: 11, active: true },
        { id: 'sb', organizationId: 'org', locationId: 'loc-b', inventoryItemId: 'item', minimumStock: 22, active: true },
      ],
    } as AppContextType;
    const tree = await render(<InventoryView />, value);

    await act(async () => buttonContaining(tree, 'Cấu hình Định mức').props.onClick());
    const thresholdValues = tree.root.findAllByType('input')
      .filter((input) => input.props.type === 'number')
      .map((input) => input.props.value);
    expect(thresholdValues).toContain(11);
    expect(thresholdValues).not.toContain(22);

    await act(async () => buttonContaining(tree, 'Vị trí kho lưu trữ').props.onClick());
    await act(async () => buttonContaining(tree, 'Thêm kho/vị trí mới').props.onClick());
    const locationSelect = tree.root.findAllByType(SearchableSelect).find((select) => select.props.value === 'loc-a');
    expect(locationSelect?.props.disabled).toBe(true);
    expect(locationSelect?.props.options.map((option) => option.value)).toEqual(['loc-a']);

    await act(async () => tree.unmount());
  });

  it('renders Inventory movement time in the movement Location IANA timezone', async () => {
    const category = { id: 'cat', organizationId: 'org', name: 'Amenities', active: true } as any;
    const item = {
      id: 'item', organizationId: 'org', categoryId: 'cat', name: 'Nước suối', code: 'WATER', baseUnit: 'chai',
      minimumStock: 5, active: true, createdAt: '2026-09-01T00:00:00Z', updatedAt: '2026-09-01T00:00:00Z',
    } as any;
    const stockLocation = {
      id: 'stock-a', organizationId: 'org', locationId: 'loc-a', name: 'Kho A', code: 'KA', active: true,
      createdAt: '2026-09-01T00:00:00Z', updatedAt: '2026-09-01T00:00:00Z',
    } as any;
    const movement = {
      id: 'move-a', organizationId: 'org', locationId: 'loc-a', inventoryItemId: 'item', type: 'stock_in',
      toStockLocationId: 'stock-a', quantity: 2, unit: 'chai', performedBy: 'Nguyễn Văn A',
      createdAt: '2026-09-09T18:30:00.000Z',
    } as any;
    const tree = await render(<InventoryView />, {
      ...base,
      inventoryCategories: [category],
      inventoryItems: [item],
      stockLocations: [stockLocation],
      stockMovements: [movement],
    });

    await act(async () => buttonContaining(tree, 'Lịch sử biến động').props.onClick());
    expect(tree.root.findAllByType('td').some((cell) => textOf(cell).includes('01:30 10/09/2026'))).toBe(true);

    await act(async () => tree.unmount());
  });
});
