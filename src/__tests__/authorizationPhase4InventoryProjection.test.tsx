import React from 'react';
import { act, create, type ReactTestInstance, type ReactTestRenderer } from 'react-test-renderer';
import { describe, expect, it, vi as mock } from 'vitest';
import { AppContext, type AppContextType } from '../context/AppContext';
import { OperationalInventoryView } from '../components/views/OperationalInventoryView';
import type { Person, PersonRole } from '../types';

function person(role: PersonRole): Person {
  return {
    id: `${role}-person`,
    organizationId: 'org',
    name: role,
    email: `${role}@example.test`,
    phone: '',
    roles: [role],
    assignedLocationIds: ['loc-a'],
    status: 'active',
    createdAt: '2026-09-11T00:00:00.000Z',
    updatedAt: '2026-09-11T00:00:00.000Z',
  } as unknown as Person;
}

const location = {
  id: 'loc-a',
  organizationId: 'org',
  name: 'Location A',
  code: 'A',
  timezone: 'Asia/Ho_Chi_Minh',
} as any;
const category = { id: 'cat-a', organizationId: 'org', name: 'Housekeeping', active: true } as any;
const item = {
  id: 'item-a', organizationId: 'org', categoryId: 'cat-a', name: 'Towel', code: 'TOWEL',
  description: '', baseUnit: 'cái', minimumStock: 2, active: true,
} as any;
const stockLocation = {
  id: 'stock-a', organizationId: 'org', locationId: 'loc-a', name: 'Main stock', code: 'MAIN',
  description: '', active: true,
} as any;
const balance = {
  id: 'balance-a', organizationId: 'org', locationId: 'loc-a', stockLocationId: 'stock-a',
  inventoryItemId: 'item-a', quantity: 8, unit: 'cái',
} as any;

function contextFor(currentUser: Person): AppContextType {
  return {
    organization: { id: 'org', name: 'The 18th Place', code: '18P' },
    currentUser,
    locations: [location],
    currentLocationId: 'loc-a',
    activeLocation: location,
    setCurrentLocationId: mock.fn(),
    inventoryCategories: [category],
    inventoryItems: [item],
    stockLocations: [stockLocation],
    stockBalances: [balance],
    stockMovements: [],
    locationInventorySettings: [],
    recordStockMovement: mock.fn(async () => ({ success: true })),
  } as unknown as AppContextType;
}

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

describe('Authorization Phase 4 Inventory projection', () => {
  it.each(['security', 'accountant', 'collaborator'] as PersonRole[])(
    'keeps %s Inventory read-only without administrative or write affordances',
    async (role) => {
      const tree = await render(<OperationalInventoryView />, contextFor(person(role)));
      const rendered = textOf(tree.root);

      expect(rendered).toContain('Towel');
      expect(rendered).toContain('Lịch sử biến động');
      expect(rendered).not.toContain('Ghi nhận sử dụng vật tư');
      expect(rendered).not.toContain('Cấu hình Định mức');
      expect(rendered).not.toContain('Thêm vật tư');
      expect(rendered).not.toContain('Thêm kho');
      expect(rendered).not.toContain('Biến động kho (Nhập/Xuất/Chuyển)');

      await act(async () => tree.unmount());
    }
  );

  it.each(['reception', 'housekeeping', 'maintenance'] as PersonRole[])(
    'advertises only ordinary consumption to %s',
    async (role) => {
      const tree = await render(<OperationalInventoryView />, contextFor(person(role)));
      const rendered = textOf(tree.root);

      expect(rendered).toContain('Ghi nhận sử dụng vật tư');
      expect(rendered).not.toContain('Cấu hình Định mức');
      expect(rendered).not.toContain('Thêm vật tư');
      expect(rendered).not.toContain('Thêm kho');
      expect(rendered).not.toContain('Biến động kho (Nhập/Xuất/Chuyển)');

      const consume = tree.root.findAllByType('button').find((button) => textOf(button).includes('Ghi nhận sử dụng vật tư'));
      expect(consume).toBeTruthy();
      await act(async () => consume!.props.onClick());
      expect(textOf(tree.root)).toContain('Ghi nhận vật tư đã dùng tại cơ sở bạn được phân công.');
      expect(textOf(tree.root)).not.toContain('Nhập kho');
      expect(textOf(tree.root)).not.toContain('Chuyển kho');
      expect(textOf(tree.root)).not.toContain('Điều chỉnh');

      await act(async () => tree.unmount());
    }
  );
});