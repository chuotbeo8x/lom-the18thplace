import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppContext, type AppContextType } from '../context/AppContext';
import { BookingsView } from '../components/views/BookingsView';
import { CalendarView } from '../components/views/CalendarView';
import { TasksView } from '../components/views/TasksView';
import { MaintenanceView } from '../components/views/MaintenanceView';
import { SearchableSelect } from '../components/common/SearchableSelect';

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

const location = { id: 'L', organizationId: 'org', name: 'The 18th Place With A Long Location Name', code: 'LOC' } as any;
const space = {
  id: 'S', organizationId: 'org', locationId: 'L', name: 'Suite With A Long Operational Name', code: 'S1',
  operationalStatus: 'active', occupancyStatus: 'vacant', housekeepingStatus: 'clean',
} as any;
const currentUser = { id: 'owner', name: 'Owner', roles: ['owner'], assignedLocationIds: ['L'] } as any;

const base = {
  organization: { id: 'org', name: 'The 18th Place', code: 'lom' },
  currentUser,
  locations: [location],
  spaces: [space],
  people: [],
  bookings: [],
  tasks: [],
  maintenanceIssues: [],
  assets: [],
  activityLogs: [],
  inventoryCategories: [],
  inventoryItems: [],
  stockLocations: [],
  stockBalances: [],
  stockMovements: [],
  locationInventorySettings: [],
  currentLocationId: null,
  activeLocation: null,
  setCurrentLocationId() {},
  createBooking: async () => ({ success: true }),
  updateBookingStatus: async () => ({ success: true }),
  addTask: async () => {},
  updateTask: async () => {},
  toggleChecklistItem: async () => {},
  completeTask: async () => {},
  addIssue: async () => {},
  updateIssueStatus: async () => {},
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

const primaryButton = (tree: ReactTestRenderer) => tree.root.findAllByType('button').find(button =>
  typeof button.props.className === 'string' && button.props.className.includes('bg-indigo-600'),
);

describe('responsive UI Phase 2 core operations', () => {
  it('keeps Booking tables intentionally scrollable and create actions reachable on phones', async () => {
    const tree = await render(<BookingsView />);
    expect(withClass(tree, 'min-w-[980px]').length).toBe(1);
    expect(withClass(tree, 'overscroll-x-contain').length).toBe(1);

    const add = primaryButton(tree);
    expect(add).toBeDefined();
    expect(add!.props.className).toContain('min-h-11');
    expect(add!.props.className).toContain('w-full');
    await act(async () => add!.props.onClick());

    const form = tree.root.findByType('form');
    const controls = [...form.findAllByType('input'), ...form.findAllByType(SearchableSelect)];
    expect(controls.length).toBeGreaterThan(0);
    expect(controls.every(control => control.props.className.includes('min-h-11'))).toBe(true);
    expect(form.findAll(node => typeof node.props.className === 'string' && node.props.className.includes('sticky bottom-0')).length).toBe(1);
    const spaceButtons = form.findAllByType('button').filter(button => button.props['aria-pressed'] !== undefined);
    expect(spaceButtons.length).toBe(1);
    expect(spaceButtons[0].props.className).toContain('min-h-11');
    await act(async () => tree.unmount());
  });

  it('keeps Calendar navigation touch-sized and booking entries semantic while preserving the matrix', async () => {
    const booking = {
      id: 'BOOKING-WITH-LONG-ID', organizationId: 'org', locationId: 'L', spaceIds: ['S'],
      customer: { name: 'Khách có tên rất dài để kiểm tra wrapping', email: 'guest@example.com', phone: '0900000000' },
      guestCount: 2, startDateTime: new Date(Date.now() - 60 * 60 * 1000).toISOString(),
      endDateTime: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(), type: 'overnight',
      bookingStatus: 'confirmed', paymentStatus: 'unpaid', pricing: { totalAmount: 100, currency: 'USD' },
    } as any;
    const tree = await render(<CalendarView />, { ...base, bookings: [booking] });

    const previous = tree.root.findByProps({ 'aria-label': 'Lùi 7 ngày' });
    const next = tree.root.findByProps({ 'aria-label': 'Tiến 7 ngày' });
    expect(previous.props.className).toContain('min-h-11');
    expect(next.props.className).toContain('min-w-11');
    expect(withClass(tree, 'min-w-[760px]').length).toBe(1);
    expect(withClass(tree, 'w-36 min-w-36').length).toBe(1);

    const bookingButton = tree.root.findAllByType('button').find(button =>
      typeof button.props.className === 'string' && button.props.className.includes('text-xs') && button.props.className.includes('shadow-2xs'),
    );
    expect(bookingButton).toBeDefined();
    expect(bookingButton!.props.className).toContain('min-h-11');
    await act(async () => bookingButton!.props.onClick());
    expect(withClass(tree, 'flex-wrap items-center gap-2').length).toBeGreaterThan(0);
    await act(async () => tree.unmount());
  });

  it('keeps Task filters, list table, checklist actions and create form usable at narrow widths', async () => {
    const task = {
      id: 'T', organizationId: 'org', locationId: 'L', title: 'Nhiệm vụ có tiêu đề rất dài để kiểm tra wrapping',
      description: 'Mô tả công việc dài', type: 'housekeeping', priority: 'normal', status: 'todo',
      dueAt: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(), checklist: [{ id: '1', text: 'Một mục kiểm tra dài', completed: false }],
    } as any;
    const tree = await render(<TasksView />, { ...base, tasks: [task] });

    const filterSelects = tree.root.findAllByType(SearchableSelect).slice(0, 2);
    expect(filterSelects.every(select => select.props.className.includes('min-h-11'))).toBe(true);
    const modeButtons = tree.root.findAllByType('button').filter(button =>
      typeof button.props.className === 'string' && button.props.className.includes('min-h-9'),
    );
    expect(modeButtons.length).toBe(2);
    await act(async () => modeButtons[1].props.onClick());
    expect(withClass(tree, 'min-w-[900px]').length).toBe(1);
    expect(withClass(tree, 'overscroll-x-contain').length).toBe(1);

    await act(async () => modeButtons[0].props.onClick());
    const checklistLabel = withClass(tree, 'min-h-10')[0];
    expect(checklistLabel).toBeDefined();

    const add = primaryButton(tree);
    expect(add).toBeDefined();
    expect(add!.props.className).toContain('min-h-11');
    await act(async () => add!.props.onClick());
    const form = tree.root.findByType('form');
    expect(form.findAll(node => typeof node.props.className === 'string' && node.props.className.includes('sticky bottom-0')).length).toBe(1);
    const controls = [...form.findAllByType('input'), ...form.findAllByType(SearchableSelect)];
    expect(controls.every(control => control.props.className.includes('min-h-11'))).toBe(true);
    await act(async () => tree.unmount());
  });

  it('keeps Maintenance metadata/actions wrapping and report form touch-sized', async () => {
    const issue = {
      id: 'ISSUE-WITH-A-LONG-IDENTIFIER', organizationId: 'org', locationId: 'L', spaceId: 'S',
      reportedBy: 'Owner', severity: 'critical', status: 'reported', description: 'Mô tả sự cố rất dài cần xuống dòng thay vì đẩy card ra ngoài viewport.',
      reportedAt: new Date().toISOString(),
    } as any;
    const tree = await render(<MaintenanceView />, { ...base, maintenanceIssues: [issue] });

    expect(withClass(tree, 'min-[430px]:grid-cols-2').length).toBeGreaterThan(0);
    const triage = tree.root.findAllByType('button').find(button => button.children.includes('Đã phân loại'));
    expect(triage).toBeDefined();
    expect(triage!.props.className).toContain('min-h-11');
    expect(withClass(tree, 'flex w-full flex-wrap justify-end gap-2').length).toBeGreaterThan(0);

    const add = primaryButton(tree);
    expect(add).toBeDefined();
    await act(async () => add!.props.onClick());
    const form = tree.root.findByType('form');
    const selects = form.findAllByType(SearchableSelect);
    expect(selects.every(select => select.props.className.includes('min-h-11'))).toBe(true);
    expect(form.findAll(node => typeof node.props.className === 'string' && node.props.className.includes('sticky bottom-0')).length).toBe(1);
    await act(async () => tree.unmount());
  });
});