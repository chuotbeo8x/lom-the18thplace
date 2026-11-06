import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { AppContext, type AppContextType } from '../context/AppContext';
import { ActivityView } from '../components/views/ActivityView';
import { BookingsView } from '../components/views/BookingsView';
import { CalendarView } from '../components/views/CalendarView';
import { TasksView } from '../components/views/TasksView';

const originals = { window: (globalThis as any).window, document: (globalThis as any).document, act: (globalThis as any).IS_REACT_ACT_ENVIRONMENT };
beforeAll(() => {
  (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
  (globalThis as any).window = Object.assign(new EventTarget(), { confirm: () => true, alert: () => {} });
  (globalThis as any).document = Object.assign(new EventTarget(), { body: { style: { overflow: '' } }, visibilityState: 'visible' });
});
afterAll(() => {
  for (const [key, value] of [['window', originals.window], ['document', originals.document], ['IS_REACT_ACT_ENVIRONMENT', originals.act]] as const) {
    if (value === undefined) delete (globalThis as any)[key]; else (globalThis as any)[key] = value;
  }
});

const owner = { id: 'u', organizationId: 'o', name: 'Owner', email: '', phone: '', status: 'active', roles: ['owner'], assignedLocationIds: [], createdAt: '', updatedAt: '' };
const base = (extra: Partial<AppContextType>) => ({
  organization: { id: 'o', name: 'Org', code: 'o' }, currentUser: owner, people: [owner],
  locations: [{ id: 'l1', organizationId: 'o', name: 'L1', code: 'l1', timezone: 'Asia/Ho_Chi_Minh', managerIds: [] }],
  spaces: [], bookings: [], tasks: [], assets: [], maintenanceIssues: [], activityLogs: [],
  inventoryCategories: [], inventoryItems: [], stockLocations: [], stockBalances: [], stockMovements: [], locationInventorySettings: [],
  currentLocationId: null, activeLocation: null, setCurrentLocationId() {},
  ...extra,
}) as unknown as AppContextType;

const text = (tree: ReactTestRenderer) => JSON.stringify(tree.toJSON());
async function render(node: React.ReactNode, value: AppContextType) {
  let tree!: ReactTestRenderer;
  await act(async () => { tree = create(<AppContext.Provider value={value}>{node}</AppContext.Provider>); });
  return tree;
}
const button = (tree: ReactTestRenderer, label: string) =>
  tree.root.findAll((node) => node.type === 'button' && node.children.join('') === label)[0];

describe('bounded history controls', () => {
  it('Activity shows how much is loaded and loads more on request', async () => {
    const loadMoreActivity = vi.fn(async () => {});
    const logs = [{ id: 'a', action: 'X', description: 'd', actorName: 'n', entityType: 'task', entityId: 't', createdAt: '2026-11-01T00:00:00Z' }];
    const tree = await render(<ActivityView />, base({ activityLogs: logs as any, hasMoreActivity: true, loadMoreActivity }));
    expect(text(tree)).toContain('Đang hiển thị 1 hoạt động gần nhất.');
    await act(async () => button(tree, 'Tải thêm').props.onClick());
    expect(loadMoreActivity).toHaveBeenCalledOnce();

    const done = await render(<ActivityView />, base({ activityLogs: logs as any, hasMoreActivity: false, loadMoreActivity }));
    expect(button(done, 'Tải thêm')).toBeUndefined();
  });

  it('Bookings states the loaded window and loads 3 more months back', async () => {
    const ensureBookingRange = vi.fn(async () => {});
    const bookingRange = { from: '2026-10-07T00:00:00.000Z', to: '2027-05-05T23:59:59.999Z' };
    const tree = await render(<BookingsView />, base({ bookingRange, ensureBookingRange }));
    expect(text(tree)).toContain('mọi khách đang lưu trú');
    await act(async () => button(tree, 'Xem thêm 3 tháng trước').props.onClick());
    expect(ensureBookingRange).toHaveBeenCalledWith('2026-07-09T00:00:00.000Z', bookingRange.to);
  });

  it('Calendar asks for the visible period so navigation outside the window loads it', async () => {
    const ensureBookingRange = vi.fn(async () => {});
    const tree = await render(<CalendarView />, base({ ensureBookingRange }));
    expect(ensureBookingRange).toHaveBeenCalled();
    const [from, to] = ensureBookingRange.mock.calls.at(-1) as unknown as [string, string];
    expect(new Date(to).getTime() - new Date(from).getTime()).toBeGreaterThanOrEqual(10 * 86400000);
    // The forward-week button (ChevronRight) moves the visible period 7 days ahead.
    const forward = tree.root.findAll((node) => node.type === 'button' && String(node.props.onClick).includes('moveDays(7)'))[0];
    expect(forward).toBeDefined();
    await act(async () => forward.props.onClick());
    const [nextFrom] = ensureBookingRange.mock.calls.at(-1) as unknown as [string, string];
    expect(new Date(nextFrom).getTime() - new Date(from).getTime()).toBe(7 * 86400000);
  });

  it('Tasks explains that closed work is limited to recent days', async () => {
    const tree = await render(<TasksView />, base({ closedTaskDays: 30 }));
    expect(text(tree)).toContain('trong 30 ngày gần nhất');
  });
});
