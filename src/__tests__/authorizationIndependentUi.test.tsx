import React from 'react';
import { act, create, type ReactTestInstance, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { AppContext, type AppContextType } from '../context/AppContext';
import { MainRouter, preloadViews } from '../App';
import { vi } from '../locales/vi';

const originalWindow = globalThis.window;
const originalDocument = globalThis.document;
const originalAct = (globalThis as any).IS_REACT_ACT_ENVIRONMENT;
let tree: ReactTestRenderer | undefined;

// Screens are code-split; load their chunks up front like the browser does on idle.
beforeAll(async () => { await preloadViews(); });

beforeEach(() => {
  (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
  (globalThis as any).window = new EventTarget();
  (globalThis as any).document = { body: { style: { overflow: '' } } };
});

afterEach(async () => {
  await act(async () => { tree?.unmount(); });
  tree = undefined;
  for (const [key, value] of [['window', originalWindow], ['document', originalDocument], ['IS_REACT_ACT_ENVIRONMENT', originalAct]]) {
    if (value === undefined) delete (globalThis as any)[key];
    else (globalThis as any)[key] = value;
  }
});

const stamp = '2026-09-11T00:00:00.000Z';
const locations = ['a', 'b'].map((suffix) => ({
  id: `loc-${suffix}`, organizationId: 'org', name: `Location ${suffix}`, code: suffix,
  type: 'Villa / Homestay', description: '', address: '', timezone: 'Asia/Ho_Chi_Minh',
  status: 'active', managerIds: [], createdAt: stamp, updatedAt: stamp,
}));
const asset = {
  id: 'asset-b', organizationId: 'org', locationId: 'loc-b', name: 'Asset B', code: 'AST-B',
  category: 'Equipment', description: '', condition: 'good', purchaseDate: '2026-01-01',
  purchasePrice: 123456, warrantyUntil: '2027-01-01', supplier: 'PRIVATE_SUPPLIER_B',
  notes: 'PRIVATE_PROCUREMENT_B', createdAt: stamp, updatedAt: stamp,
};
const issue = {
  id: 'issue-b', organizationId: 'org', locationId: 'loc-b', description: 'Review repair',
  reportedBy: 'Worker', severity: 'normal', status: 'reported', reportedAt: stamp,
};

function context(overrides: Partial<AppContextType> = {}): AppContextType {
  return {
    organization: { id: 'org', name: 'Review organization', code: 'review' },
    currentUser: { id: 'actor', organizationId: 'org', name: 'Actor', email: '', phone: '',
      roles: ['maintenance'], assignedLocationIds: ['loc-a', 'loc-b'], status: 'active',
      createdAt: stamp, updatedAt: stamp },
    locations, currentLocationId: null, activeLocation: null, setCurrentLocationId() {},
    spaces: [], bookings: [], tasks: [], people: [], assets: [asset], maintenanceIssues: [issue],
    activityLogs: [], inventoryCategories: [], inventoryItems: [], stockLocations: [],
    stockBalances: [], stockMovements: [], locationInventorySettings: [],
    ...overrides,
  } as unknown as AppContextType;
}

function textOf(node: ReactTestInstance): string {
  return node.children.map((child) => typeof child === 'string' ? child : textOf(child)).join('');
}

async function mount(value: AppContextType) {
  await act(async () => { tree = create(<AppContext.Provider value={value}><MainRouter /></AppContext.Provider>); });
}

async function refresh(value: AppContextType) {
  await act(async () => { tree!.update(<AppContext.Provider value={value}><MainRouter /></AppContext.Provider>); });
}

async function navigate(label: string) {
  const nav = tree!.root.findAllByType('nav').find((node) => node.props['aria-label'] === 'Điều hướng chính')!;
  const button = nav.findAllByType('button').find((node) => textOf(node) === label)!;
  await act(async () => { button.props.onClick(); });
}

async function openAsset() {
  await navigate(vi.nav.assets);
  const button = tree!.root.findAllByType('button').find((node) =>
    (node.props['aria-label'] ?? '').includes('Chỉnh sửa') || textOf(node).includes('Chỉnh sửa'))!;
  await act(async () => { button.props.onClick(); });
  expect(tree!.root.findAllByProps({ role: 'dialog' })).toHaveLength(1);
  expect(tree!.root.findAllByType('input').some((node) => node.props.value === 'PRIVATE_SUPPLIER_B')).toBe(true);
}

describe('Independent authorization review: mounted editor scope', () => {
  it('discards a global Asset editor when its Location assignment is revoked by a canonical refresh', async () => {
    const initial = context();
    await mount(initial);
    await openAsset();
    await refresh(context({ locations: [locations[0]] as any, assets: [], maintenanceIssues: [],
      currentUser: { ...initial.currentUser, assignedLocationIds: ['loc-a'] } }));
    expect(tree!.root.findAllByType('input').some((node) => node.props.value === 'PRIVATE_SUPPLIER_B')).toBe(false);
    expect(tree!.root.findAllByProps({ role: 'dialog' })).toHaveLength(0);
  });

  it('closes manager assignment controls when a role reduction leaves the same Maintenance screen available', async () => {
    const initial = context();
    initial.currentUser = { ...initial.currentUser, roles: ['location_manager', 'maintenance'] };
    await mount(initial);
    await navigate(vi.nav.maintenance);
    const button = tree!.root.findAllByType('button').find((node) => textOf(node) === 'Phân công')!;
    await act(async () => { button.props.onClick(); });
    expect(textOf(tree!.root)).toContain('Xác nhận phân công');
    await refresh(context());
    expect(textOf(tree!.root)).not.toContain('Xác nhận phân công');
    expect(tree!.root.findAllByProps({ role: 'dialog' })).toHaveLength(0);
  });

  it('preserves an open editor across ordinary refreshes with the same role and Location set', async () => {
    await mount(context());
    await openAsset();
    const name = tree!.root.findAllByType('input').find((node) => node.props.value === 'Asset B')!;
    await act(async () => { name.props.onChange({ target: { value: 'Unsaved work' } }); });
    const next = context();
    next.currentUser = { ...next.currentUser, assignedLocationIds: ['loc-b', 'loc-a'] };
    next.locations = [...next.locations].reverse();
    await refresh(next);
    expect(tree!.root.findAllByType('input').some((node) => node.props.value === 'Unsaved work')).toBe(true);
    expect(tree!.root.findAllByProps({ role: 'dialog' })).toHaveLength(1);
  });
});
