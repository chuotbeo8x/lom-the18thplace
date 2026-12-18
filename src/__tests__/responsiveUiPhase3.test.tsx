import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppContext, type AppContextType } from '../context/AppContext';
import { LocationsView } from '../components/views/LocationsView';
import { SpacesView } from '../components/views/SpacesView';
import { AssetsView } from '../components/views/AssetsView';
import { InventoryView } from '../components/views/InventoryView';
import { ActivityView } from '../components/views/ActivityView';
import { SearchableSelect } from '../components/common/SearchableSelect';
import { vi as locale } from '../locales/vi';

const originalWindow = (globalThis as any).window;
const originalDocument = (globalThis as any).document;
const originalAct = (globalThis as any).IS_REACT_ACT_ENVIRONMENT;

afterAll(() => {
  for (const [key, value] of [['window', originalWindow], ['document', originalDocument], ['IS_REACT_ACT_ENVIRONMENT', originalAct]]) {
    if (value === undefined) delete (globalThis as any)[key]; else (globalThis as any)[key] = value;
  }
});

beforeAll(() => {
  (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
  (globalThis as any).window = { addEventListener() {}, removeEventListener() {}, setTimeout };
  (globalThis as any).document = { body: { style: { overflow: '' } } };
});

const location = {
  id: 'L', organizationId: 'org', name: 'The 18th Place With A Very Long Location Name', code: 'LOCATION-CODE-WITH-LONG-ID',
  type: 'Villa / Homestay', description: 'Mô tả địa điểm dài để kiểm tra wrapping trên điện thoại.',
  address: 'Địa chỉ rất dài, phường rất dài, quận rất dài, thành phố Hồ Chí Minh',
  timezone: 'Asia/Ho_Chi_Minh', defaultCheckInTime: '14:00', defaultCheckOutTime: '12:00', status: 'active', managerIds: [],
} as any;
const space = {
  id: 'S', organizationId: 'org', locationId: 'L', name: 'Suite With A Very Long Operational Space Name', code: 'SPACE-LONG-CODE',
  type: 'bedroom', description: 'Mô tả không gian dài', capacity: 4, floorZone: 'Tầng 2 Khu Đông', images: [],
  amenities: ['Giường King cỡ lớn', 'Điều hòa', 'Wi-Fi tốc độ cao'], operationalStatus: 'active', occupancyStatus: 'vacant', housekeepingStatus: 'clean',
} as any;
const asset = {
  id: 'A', organizationId: 'org', locationId: 'L', spaceId: 'S', code: 'ASSET-SERIAL-WITH-A-VERY-LONG-IDENTIFIER',
  name: 'Thiết bị có tên rất dài để kiểm tra metadata wrapping', category: 'Điện tử & Giải trí', description: 'Mô tả tài sản dài',
  condition: 'good', purchasePrice: 15000000,
} as any;
const currentUser = { id: 'owner', name: 'Owner', roles: ['owner'], assignedLocationIds: ['L'] } as any;

const base = {
  organization: { id: 'org', name: 'The 18th Place', code: 'lom' },
  currentUser,
  locations: [location], spaces: [space], assets: [asset], people: [], bookings: [], tasks: [], maintenanceIssues: [], activityLogs: [],
  inventoryCategories: [], inventoryItems: [], stockLocations: [], stockBalances: [], stockMovements: [], locationInventorySettings: [],
  currentLocationId: null, activeLocation: null,
  setCurrentLocationId() {},
  addLocation: async () => {}, updateLocation: async () => {},
  addSpace: async () => {}, updateSpace: async () => {}, updateSpaceStatuses: async () => {},
  addAsset: async () => {}, updateAsset: async () => {},
  addInventoryCategory: async () => {}, addInventoryItem: async () => {}, updateInventoryItem: async () => {}, addStockLocation: async () => {},
  recordStockMovement: async () => ({ success: true }), updateLocationInventorySetting: async () => {},
} as unknown as AppContextType;

async function render(node: React.ReactNode, value = base) {
  let tree!: ReactTestRenderer;
  await act(async () => {
    tree = create(<AppContext.Provider value={value}>{node}</AppContext.Provider>);
  });
  return tree;
}

const withClass = (tree: ReactTestRenderer, value: string) => tree.root.findAll(
  node => typeof node.props.className === 'string' && node.props.className.includes(value),
);

const addButton = (tree: ReactTestRenderer) => tree.root.findAllByType('button').find(button =>
  typeof button.props.className === 'string' && button.props.className.includes('bg-indigo-600') && button.props.className.includes('w-full'),
);

describe('responsive UI Phase 3 resource management', () => {
  it('keeps Location metadata and create/edit actions usable on narrow cards', async () => {
    const tree = await render(<LocationsView onOpenWorkspace={() => {}} />);
    expect(withClass(tree, 'min-[430px]:grid-cols-2').length).toBeGreaterThan(0);
    expect(withClass(tree, 'break-words').length).toBeGreaterThan(0);
    const add = addButton(tree);
    expect(add).toBeDefined();
    expect(add!.props.className).toContain('min-h-11');
    await act(async () => add!.props.onClick());
    const form = tree.root.findByType('form');
    const controls = [...form.findAllByType('input'), ...form.findAllByType(SearchableSelect)];
    expect(controls.length).toBeGreaterThan(0);
    expect(controls.every(control => control.props.className.includes('min-h-11'))).toBe(true);
    expect(form.findAll(node => typeof node.props.className === 'string' && node.props.className.includes('sticky bottom-0')).length).toBe(1);
    await act(async () => tree.unmount());
  });

  it('keeps Space filters, edit/status actions and create form touch-sized', async () => {
    const tree = await render(<SpacesView />);
    const filterSelects = tree.root.findAllByType(SearchableSelect).slice(0, 4);
    expect(filterSelects.length).toBe(4);
    expect(filterSelects.every(select => select.props.className.includes('min-h-11'))).toBe(true);
    const edit = tree.root.findByProps({ 'aria-label': `Chỉnh sửa ${space.name}` });
    expect(edit.props.className).toContain('min-h-11');
    const status = tree.root.findAllByType('button').find(button =>
      typeof button.props.className === 'string' && button.props.className.includes('bg-indigo-600') && button.props.className.includes('w-full'),
    );
    expect(status).toBeDefined();
    expect(status!.props.className).toContain('min-h-11');
    const add = addButton(tree);
    expect(add).toBeDefined();
    await act(async () => add!.props.onClick());
    const form = tree.root.findByType('form');
    expect(form.findAll(node => typeof node.props.className === 'string' && node.props.className.includes('sticky bottom-0')).length).toBe(1);
    await act(async () => tree.unmount());
  });

  it('stacks Asset metadata and keeps editing/create controls reachable', async () => {
    const tree = await render(<AssetsView />);
    expect(withClass(tree, 'min-[430px]:grid-cols-[auto_minmax(0,1fr)]').length).toBe(2);
    const edit = tree.root.findAllByType('button').find(button =>
      typeof button.props.className === 'string' && button.props.className.includes('text-indigo-700') && button.props.className.includes('min-h-11'),
    );
    expect(edit).toBeDefined();
    expect(edit!.props.className).toContain('min-h-11');
    const add = addButton(tree);
    expect(add).toBeDefined();
    await act(async () => add!.props.onClick());
    const form = tree.root.findByType('form');
    const controls = [...form.findAllByType('input'), ...form.findAllByType(SearchableSelect)];
    expect(controls.every(control => control.props.className.includes('min-h-11'))).toBe(true);
    expect(form.findAll(node => typeof node.props.className === 'string' && node.props.className.includes('sticky bottom-0')).length).toBe(1);
    await act(async () => tree.unmount());
  });

  it('keeps Inventory anchored to its module-scoped responsive table/dialog rules', async () => {
    const tree = await render(<InventoryView />);
    const root = tree.root.findAll(node => node.type === 'div' && node.props.className === 'space-y-6 pb-12');
    expect(root.length).toBe(1);
    expect(withClass(tree, 'overflow-x-auto').length).toBeGreaterThanOrEqual(2);
    expect(tree.root.findAllByType('table').length).toBe(1);
    await act(async () => tree.unmount());
  });

  it('stacks Activity action/timestamp and actor/location metadata for long text', async () => {
    const log = {
      id: 'LOG-LONG-ID', organizationId: 'org', locationId: 'L', actorName: 'Nhân viên có tên rất dài để kiểm tra wrapping',
      action: 'BOOKING_STATUS_UPDATED_WITH_A_VERY_LONG_ACTION_IDENTIFIER',
      description: 'Mô tả hoạt động rất dài bằng tiếng Việt để chắc chắn timeline không đẩy nội dung ra khỏi viewport điện thoại.',
      createdAt: new Date().toISOString(),
    } as any;
    const tree = await render(<ActivityView />, { ...base, activityLogs: [log] });
    const search = tree.root.findByType('input');
    expect(search.props.className).toContain('min-h-11');
    expect(withClass(tree, 'min-[430px]:flex-row').length).toBeGreaterThanOrEqual(2);
    // An unknown action code is no longer printed raw: staff see a plain label that wraps.
    expect(JSON.stringify(tree.toJSON())).toContain(locale.activityText.otherAction);
    expect(JSON.stringify(tree.toJSON())).not.toContain('BOOKING_STATUS_UPDATED_WITH_A_VERY_LONG_ACTION_IDENTIFIER"]');
    expect(withClass(tree, 'break-words').length).toBeGreaterThan(0);
    await act(async () => tree.unmount());
  });
});
