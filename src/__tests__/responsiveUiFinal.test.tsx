import React from 'react';
import { readFileSync } from 'node:fs';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterAll, beforeAll, describe, expect, it, vi as mockVi } from 'vitest';
import { AppContext, type AppContextType } from '../context/AppContext';
import { StatCard } from '../components/common/StatCard';
import { TodayView } from '../components/views/TodayView';
import { LocationOverview } from '../components/views/LocationOverview';
import { vi } from '../locales/vi';
import { Calendar } from 'lucide-react';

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
  (globalThis as any).window = { addEventListener() {}, removeEventListener() {} };
  (globalThis as any).document = { body: { style: { overflow: '' } } };
});

const location = {
  id: 'L', organizationId: 'org', name: 'The 18th Place With An Extremely Long Vietnamese Location Name For Responsive Regression',
  code: 'LOCATION-CODE-WITH-AN-EXTREMELY-LONG-IDENTIFIER', type: 'Villa / Homestay',
  description: 'Mô tả dài', address: 'Địa chỉ rất dài, phường rất dài, quận rất dài, thành phố Hồ Chí Minh, Việt Nam',
  timezone: 'Asia/Ho_Chi_Minh', defaultCheckInTime: '14:00', defaultCheckOutTime: '12:00', status: 'active', managerIds: ['P'],
} as any;
const space = {
  id: 'S', organizationId: 'org', locationId: 'L', name: 'Không gian có tên rất dài để kiểm tra việc xuống dòng trên màn hình hẹp',
  code: 'SPACE-CODE-WITH-LONG-ID', type: 'bedroom', description: 'Mô tả không gian', capacity: 4, floorZone: 'Tầng 2', images: [], amenities: [],
  operationalStatus: 'active', occupancyStatus: 'vacant', housekeepingStatus: 'dirty',
} as any;
const person = {
  id: 'P', organizationId: 'org', name: 'Nguyễn Văn Quản Lý Có Tên Rất Dài Để Kiểm Tra Responsive', email: 'manager@example.com', phone: '0900000000',
  status: 'active', roles: ['location_manager'], assignedLocationIds: ['L'],
} as any;
const booking = {
  id: 'BOOKING-LONG-ID', organizationId: 'org', locationId: 'L', spaceIds: ['S'],
  customer: { name: 'Khách có tên rất dài để kiểm tra wrapping trên Today', email: 'guest@example.com', phone: '0900000001' },
  guestCount: 2, startDateTime: new Date().toISOString(), endDateTime: new Date(Date.now() + 3600000).toISOString(),
  type: 'overnight', bookingStatus: 'confirmed', paymentStatus: 'unpaid', pricing: { totalAmount: 1000000, currency: 'VND' },
} as any;
const task = {
  id: 'T', organizationId: 'org', locationId: 'L', title: 'Nhiệm vụ có tiêu đề rất dài để kiểm tra responsive ở Today và Location Overview',
  description: 'Mô tả nhiệm vụ rất dài để bảo đảm nội dung không đẩy action khỏi viewport.', type: 'housekeeping', priority: 'normal', status: 'todo',
  // Keep the fixture on the current operational day even when CI runs near midnight.
  dueAt: new Date().toISOString(), checklist: [{ id: 'C', text: 'Mục checklist dài cần có vùng chạm đủ lớn', completed: false }],
} as any;
const issue = {
  id: 'MAINTENANCE-ISSUE-WITH-AN-EXTREMELY-LONG-IDENTIFIER', organizationId: 'org', locationId: 'L', spaceId: 'S', reportedBy: 'Owner',
  severity: 'high', status: 'reported', description: 'Mô tả sự cố bảo trì rất dài để kiểm tra wrapping trên thẻ Today.', reportedAt: new Date().toISOString(),
} as any;
const currentUser = { id: 'owner', name: 'Owner', roles: ['owner'], assignedLocationIds: ['L'] } as any;

const base = {
  organization: { id: 'org', name: 'The 18th Place', code: 'lom' }, currentUser,
  locations: [location], activeLocation: location, currentLocationId: null, spaces: [space], people: [person], bookings: [booking], tasks: [task], maintenanceIssues: [issue], assets: [], activityLogs: [],
  inventoryCategories: [], inventoryItems: [], stockLocations: [], stockBalances: [], stockMovements: [], locationInventorySettings: [],
  setCurrentLocationId() {},
  updateBookingStatus: async () => ({ success: true }),
  toggleChecklistItem: async () => {}, completeTask: async () => {},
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

describe('final whole-product responsive regression', () => {
  it('keeps clickable StatCards semantic, keyboard-reachable and long-content safe', async () => {
    const onClick = mockVi.fn();
    let tree!: ReactTestRenderer;
    await act(async () => {
      tree = create(<StatCard title="Tiêu đề thống kê rất dài" value={12} subtitle="Phụ đề dài" icon={Calendar} onClick={onClick} />);
    });
    const button = tree.root.findByType('button');
    expect(button.props.type).toBe('button');
    expect(button.props.className).toContain('focus-visible:ring-2');
    expect(button.props.className).toContain('min-w-0');
    await act(async () => button.props.onClick());
    expect(onClick).toHaveBeenCalledTimes(1);
    await act(async () => tree.unmount());

    await act(async () => {
      tree = create(<StatCard title="Không có điều hướng" value={1} />);
    });
    expect(tree.root.findAllByType('button')).toHaveLength(0);
    await act(async () => tree.unmount());
  });

  it('keeps Today actions, long operational rows and task completion touch-sized on phones', async () => {
    const tree = await render(<TodayView onNavigate={() => {}} />);
    expect(withClass(tree, 'min-[430px]:grid-cols-2').length).toBeGreaterThan(0);
    expect(withClass(tree, 'min-[430px]:flex-row').length).toBeGreaterThanOrEqual(5);
    expect(withClass(tree, 'break-all').length).toBeGreaterThan(0);

    const touchButtons = tree.root.findAllByType('button').filter(button =>
      typeof button.props.className === 'string' && button.props.className.includes('min-h-11'),
    );
    // Fixture: two header actions, one arrival action and one task action.
    expect(touchButtons.length).toBeGreaterThanOrEqual(4);

    const checklist = tree.root.findAllByType('label').find(label =>
      typeof label.props.className === 'string' && label.props.className.includes('min-h-11'),
    );
    expect(checklist).toBeDefined();

    const complete = tree.root.findAllByType('button').find(button =>
      typeof button.props.className === 'string' && button.props.className.includes('bg-slate-100') && button.props.className.includes('min-h-11'),
    );
    expect(complete).toBeDefined();
    await act(async () => complete!.props.onClick());
    const textarea = tree.root.findByType('textarea');
    expect(textarea.props.className).toContain('min-h-28');
    const modalActions = tree.root.findAllByType('button').filter(button =>
      typeof button.props.className === 'string' && button.props.className.includes('min-[430px]:w-auto') && button.props.className.includes('min-h-11'),
    );
    expect(modalActions.length).toBeGreaterThanOrEqual(2);
    await act(async () => tree.unmount());
  });

  it('keeps Location Overview flow-based, wraps long metadata and avoids five cramped tablet columns', async () => {
    const tree = await render(<LocationOverview onNavigate={() => {}} />);
    expect(withClass(tree, 'relative flex min-h-52').length).toBe(1);
    expect(withClass(tree, 'min-[430px]:grid-cols-3').length).toBe(1);
    expect(withClass(tree, 'lg:grid-cols-5').length).toBe(1);
    expect(withClass(tree, 'break-words').length).toBeGreaterThan(5);
    expect(withClass(tree, 'min-[430px]:flex-row').length).toBeGreaterThanOrEqual(4);

    const statButtons = tree.root.findAllByType('button').filter(button =>
      typeof button.props.className === 'string' && button.props.className.includes('focus-visible:ring-2'),
    );
    expect(statButtons).toHaveLength(5);
    await act(async () => tree.unmount());
  });

  it('keeps Inventory dialogs on the shared Modal, which owns the single vertical scroll', () => {
    // UI audit U16: the four Inventory dialogs and the consumption dialog used to build
    // their own overlay, with different close, scroll and focus behaviour.
    const files = ['NewCategoryModal', 'NewItemModal', 'NewStockLocationModal', 'StockMovementModal']
      .map((name) => `../components/views/inventory/${name}.tsx`)
      .concat('../components/views/OperationalInventoryView.tsx');
    for (const file of files) {
      const source = readFileSync(new URL(file, import.meta.url), 'utf8');
      expect(source, file).toContain('<Modal');
      expect(source, file).not.toContain('fixed inset-0');
    }
    const modal = readFileSync(new URL('../components/common/Modal.tsx', import.meta.url), 'utf8');
    expect(modal).toContain('max-h-[calc(100dvh-1rem)]');
    expect(modal).toContain('overflow-y-auto overscroll-contain');
  });
});
