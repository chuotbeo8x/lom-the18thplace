import React from 'react';
import { act, create, type ReactTestInstance, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppContext, type AppContextType } from '../context/AppContext';
import { LocationsView } from '../components/views/LocationsView';
import { SpacesView } from '../components/views/SpacesView';
import { AssetsView } from '../components/views/AssetsView';
import { PeopleView } from '../components/views/PeopleView';
import { SearchableSelect } from '../components/common/SearchableSelect';

const originalWindow = globalThis.window;
const originalDocument = globalThis.document;
const originalActEnvironment = (globalThis as any).IS_REACT_ACT_ENVIRONMENT;

beforeEach(() => {
  (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
  (globalThis as any).window = new EventTarget();
  (globalThis as any).document = { body: { style: { overflow: '' } } };
});

afterEach(() => {
  if (originalWindow === undefined) delete (globalThis as any).window;
  else (globalThis as any).window = originalWindow;
  if (originalDocument === undefined) delete (globalThis as any).document;
  else (globalThis as any).document = originalDocument;
  if (originalActEnvironment === undefined) delete (globalThis as any).IS_REACT_ACT_ENVIRONMENT;
  else (globalThis as any).IS_REACT_ACT_ENVIRONMENT = originalActEnvironment;
});

const owner = {
  id: 'owner', organizationId: 'org-1', name: 'Owner', email: 'owner@example.test', phone: '',
  status: 'active', roles: ['owner'], assignedLocationIds: [], createdAt: '2026-09-01T00:00:00.000Z', updatedAt: '2026-09-01T00:00:00.000Z',
} as any;

const locationA = {
  id: 'loc-a', organizationId: 'org-1', name: 'Location A', code: 'LOC-A', type: 'Villa / Homestay',
  description: 'description A', address: 'address A', timezone: 'Asia/Ho_Chi_Minh', defaultCheckInTime: '14:00',
  defaultCheckOutTime: '12:00', status: 'active', managerIds: [], createdAt: '2026-09-01T00:00:00.000Z', updatedAt: '2026-09-10T01:00:00.000Z',
} as any;
const locationB = { ...locationA, description: 'canonical description B', updatedAt: '2026-09-10T02:00:00.000Z' };

const spaceA = {
  id: 'space-a', organizationId: 'org-1', locationId: 'loc-a', name: 'Room A', code: 'ROOM-A', type: 'bedroom',
  description: 'space description A', capacity: 2, floorZone: '1', images: [], amenities: ['Wi-Fi'],
  operationalStatus: 'active', occupancyStatus: 'vacant', housekeepingStatus: 'clean',
  createdAt: '2026-09-01T00:00:00.000Z', updatedAt: '2026-09-10T01:00:00.000Z',
} as any;
const spaceB = { ...spaceA, description: 'canonical space description B', occupancyStatus: 'occupied', updatedAt: '2026-09-10T02:00:00.000Z' };

const assetA = {
  id: 'asset-a', organizationId: 'org-1', locationId: 'loc-a', code: 'AST-A', name: 'Asset A', category: 'Equipment',
  description: 'asset description A', condition: 'good', purchaseDate: '2026-01-01', purchasePrice: 100,
  warrantyUntil: '2027-01-01', supplier: 'Supplier A', notes: 'notes A', createdAt: '2026-09-01T00:00:00.000Z', updatedAt: '2026-09-10T01:00:00.000Z',
} as any;
const assetB = { ...assetA, notes: 'canonical notes B', updatedAt: '2026-09-10T02:00:00.000Z' };

const personA = {
  id: 'person-a', organizationId: 'org-1', name: 'Person A', email: 'person@example.test', phone: '0901000000',
  status: 'active', roles: ['housekeeping'], assignedLocationIds: ['loc-a'], availabilityNote: 'note A',
  createdAt: '2026-09-01T00:00:00.000Z', updatedAt: '2026-09-10T01:00:00.000Z',
} as any;
const personB = { ...personA, phone: '0902000000', updatedAt: '2026-09-10T02:00:00.000Z' };

const base = {
  organization: { id: 'org-1', name: 'Org', code: 'ORG' }, currentUser: owner,
  locations: [locationA], activeLocation: locationA, currentLocationId: null,
  spaces: [spaceA], bookings: [], tasks: [], people: [personA], assets: [assetA], maintenanceIssues: [], activityLogs: [],
  inventoryCategories: [], inventoryItems: [], stockLocations: [], stockBalances: [], stockMovements: [], locationInventorySettings: [],
  setCurrentLocationId: vi.fn(), addLocation: vi.fn(async () => {}), updateLocation: vi.fn(async () => {}),
  addSpace: vi.fn(async () => {}), updateSpace: vi.fn(async () => {}), updateSpaceStatuses: vi.fn(async () => {}),
  createBooking: vi.fn(async () => ({ success: true })), updateBooking: vi.fn(async () => ({ success: true })), updateBookingStatus: vi.fn(async () => ({ success: true })),
  addTask: vi.fn(async () => {}), updateTask: vi.fn(async () => {}), toggleChecklistItem: vi.fn(async () => {}), completeTask: vi.fn(async () => {}),
  addIssue: vi.fn(async () => {}), updateIssueStatus: vi.fn(async () => {}), addAsset: vi.fn(async () => {}), updateAsset: vi.fn(async () => {}),
  addPerson: vi.fn(async () => {}), updatePerson: vi.fn(async () => {}), provisionStaff: vi.fn(async () => {}), resetStaffPassword: vi.fn(async () => {}),
  addInventoryCategory: vi.fn(async () => {}), addInventoryItem: vi.fn(async () => {}), updateInventoryItem: vi.fn(async () => {}), addStockLocation: vi.fn(async () => {}), updateStockLocation: vi.fn(async () => {}),
  recordStockMovement: vi.fn(async () => ({ success: true })), updateLocationInventorySetting: vi.fn(async () => {}), logActivity: vi.fn(async () => {}),
} as unknown as AppContextType;

function textOf(node: ReactTestInstance): string {
  return node.children.map((child) => typeof child === 'string' ? child : textOf(child)).join('');
}
function buttonContaining(tree: ReactTestRenderer, text: string): ReactTestInstance {
  const button = tree.root.findAllByType('button').find((candidate) => textOf(candidate).includes(text) || candidate.props['aria-label']?.includes(text));
  if (!button) throw new Error(`Button not found: ${text}`);
  return button;
}
async function render(node: React.ReactNode, value: AppContextType): Promise<ReactTestRenderer> {
  let tree!: ReactTestRenderer;
  await act(async () => { tree = create(<AppContext.Provider value={value}>{node}</AppContext.Provider>); });
  return tree;
}
async function rerender(tree: ReactTestRenderer, node: React.ReactNode, value: AppContextType) {
  await act(async () => { tree.update(<AppContext.Provider value={value}>{node}</AppContext.Provider>); });
}
async function submitLastForm(tree: ReactTestRenderer) {
  const forms = tree.root.findAllByType('form');
  const form = forms[forms.length - 1];
  await act(async () => { await form.props.onSubmit({ preventDefault() {} }); });
}

function versionB(overrides: Partial<AppContextType>): AppContextType {
  return { ...base, ...overrides } as AppContextType;
}

describe('Phase 5 stale edit-modal convergence', () => {
  it('rejects a Location save opened from A after provider refreshes the same row to B', async () => {
    const updateLocation = vi.fn(async () => {});
    const tree = await render(<LocationsView onOpenWorkspace={() => {}} />, versionB({ updateLocation }));
    await act(async () => buttonContaining(tree, 'Chỉnh sửa').props.onClick());
    await rerender(tree, <LocationsView onOpenWorkspace={() => {}} />, versionB({ locations: [locationB], activeLocation: locationB, updateLocation }));
    const name = tree.root.findAllByType('input').find((node) => node.props.value === 'Location A')!;
    await act(async () => name.props.onChange({ target: { value: 'User edit' } }));
    await submitLastForm(tree);
    expect(updateLocation).not.toHaveBeenCalled();
    expect(textOf(tree.root)).toContain('đã thay đổi');
    await act(async () => tree.unmount());
  });

  it('rejects a full Space save opened from A after provider refreshes the row to B', async () => {
    const updateSpace = vi.fn(async () => {});
    const tree = await render(<SpacesView />, versionB({ updateSpace }));
    await act(async () => buttonContaining(tree, 'Chỉnh sửa Room A').props.onClick());
    await rerender(tree, <SpacesView />, versionB({ spaces: [spaceB], updateSpace }));
    const name = tree.root.findAllByType('input').find((node) => node.props.value === 'Room A')!;
    await act(async () => name.props.onChange({ target: { value: 'User room edit' } }));
    await submitLastForm(tree);
    expect(updateSpace).not.toHaveBeenCalled();
    expect(textOf(tree.root)).toContain('đã thay đổi');
    await act(async () => tree.unmount());
  });

  it('rejects a Space status save when another status changed after the status modal opened', async () => {
    const updateSpaceStatuses = vi.fn(async () => {});
    const tree = await render(<SpacesView />, versionB({ updateSpaceStatuses }));
    await act(async () => buttonContaining(tree, 'Cập nhật trạng thái').props.onClick());
    await rerender(tree, <SpacesView />, versionB({ spaces: [spaceB], updateSpaceStatuses }));
    const operational = tree.root.findAllByType(SearchableSelect).find((node) => node.props.value === 'active')!;
    await act(async () => operational.props.onChange('maintenance'));
    await act(async () => buttonContaining(tree, 'Lưu trạng thái').props.onClick());
    expect(updateSpaceStatuses).not.toHaveBeenCalled();
    expect(textOf(tree.root)).toContain('đã thay đổi');
    await act(async () => tree.unmount());
  });

  it('rejects an Asset save opened from A after provider refreshes the row to B', async () => {
    const updateAsset = vi.fn(async () => {});
    const tree = await render(<AssetsView />, versionB({ updateAsset }));
    await act(async () => buttonContaining(tree, 'Chỉnh sửa').props.onClick());
    await rerender(tree, <AssetsView />, versionB({ assets: [assetB], updateAsset }));
    const name = tree.root.findAllByType('input').find((node) => node.props.value === 'Asset A')!;
    await act(async () => name.props.onChange({ target: { value: 'User asset edit' } }));
    await submitLastForm(tree);
    expect(updateAsset).not.toHaveBeenCalled();
    expect(textOf(tree.root)).toContain('đã thay đổi');
    await act(async () => tree.unmount());
  });

  it('rejects a Person save opened from A after provider refreshes profile/access state to B', async () => {
    const updatePerson = vi.fn(async () => {});
    const tree = await render(<PeopleView />, versionB({ updatePerson }));
    await act(async () => buttonContaining(tree, 'Chỉnh sửa hồ sơ & vai trò').props.onClick());
    await rerender(tree, <PeopleView />, versionB({ people: [personB], updatePerson }));
    const name = tree.root.findAllByType('input').find((node) => node.props.value === 'Person A')!;
    await act(async () => name.props.onChange({ target: { value: 'User person edit' } }));
    await submitLastForm(tree);
    expect(updatePerson).not.toHaveBeenCalled();
    expect(textOf(tree.root)).toContain('đã thay đổi');
    await act(async () => tree.unmount());
  });
});
