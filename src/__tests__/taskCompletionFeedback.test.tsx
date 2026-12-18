import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { AppContext, type AppContextType } from '../context/AppContext';
import { TasksView } from '../components/views/TasksView';
import { canCompleteTask, localizeTaskCompletionError, taskCompletionBlocker } from '../services/supabaseTaskService';

const task = (extra: Record<string, unknown> = {}) => ({
  id: 't1', organizationId: 'o', locationId: 'l1', title: 'Chuẩn bị phòng đón khách — Phòng 102', description: '', type: 'housekeeping',
  priority: 'high', assignedTo: 'u', dueAt: '2026-11-06T06:30:00Z', status: 'todo', bookingId: 'b1', systemKey: 'booking_pre_arrival',
  checklist: [{ id: 'c1', text: 'Kiểm tra phòng', completed: true }, { id: 'c2', text: 'Đặt welcome kit', completed: false }],
  createdAt: '', updatedAt: '', ...extra,
}) as any;
const confirmed = [{ id: 'b1', bookingStatus: 'confirmed' }] as any;

describe('task completion rules mirror complete_task_with_operations', () => {
  it('blocks pre-arrival completion until the checklist is done and the booking is confirmed', () => {
    expect(taskCompletionBlocker(task(), confirmed)).toBe('Còn 1/2 mục checklist chưa xong.');
    expect(canCompleteTask(task(), confirmed)).toBe(false);
    const done = task({ checklist: [{ id: 'c1', text: 'x', completed: true }] });
    expect(canCompleteTask(done, confirmed)).toBe(true);
    expect(taskCompletionBlocker(done, [{ id: 'b1', bookingStatus: 'checked_in' }] as any)).toBe('Đặt phòng không còn ở trạng thái "Đã xác nhận".');
  });
  it('keeps post-checkout and ordinary task rules', () => {
    const turnover = task({ systemKey: 'booking_post_checkout', checklist: [] });
    expect(taskCompletionBlocker(turnover, [{ id: 'b1', bookingStatus: 'checked_in' }] as any)).toBe('Khách chưa trả phòng.');
    expect(canCompleteTask(turnover, [{ id: 'b1', bookingStatus: 'checked_out' }] as any)).toBe(true);
    expect(canCompleteTask(task({ systemKey: undefined }), [])).toBe(true);
    expect(taskCompletionBlocker(task({ status: 'completed' }), confirmed)).toBe('Công việc đã đóng.');
  });
  it('translates server rejections and keeps unknown messages', () => {
    expect(localizeTaskCompletionError('pre-arrival preparation checklist is incomplete')).toBe('Checklist chuẩn bị đón khách còn mục chưa xong.');
    expect(localizeTaskCompletionError('ERROR: booking turnover checklist is incomplete')).toBe('Checklist dọn phòng sau trả phòng còn mục chưa xong.');
    expect(localizeTaskCompletionError('something else')).toBe('Không thể hoàn thành công việc.');
  });
});

describe('TasksView completion feedback', () => {
  const originals = { window: (globalThis as any).window, document: (globalThis as any).document, act: (globalThis as any).IS_REACT_ACT_ENVIRONMENT };
  beforeAll(() => {
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
    (globalThis as any).window = Object.assign(new EventTarget(), {});
    (globalThis as any).document = Object.assign(new EventTarget(), { body: { style: { overflow: '' } } });
  });
  afterAll(() => {
    for (const [key, value] of [['window', originals.window], ['document', originals.document], ['IS_REACT_ACT_ENVIRONMENT', originals.act]] as const) {
      if (value === undefined) delete (globalThis as any)[key]; else (globalThis as any)[key] = value;
    }
  });
  const textOf = (node: any): string => typeof node === 'string' ? node : (node.children ?? []).map(textOf).join('');
  const user = { id: 'u', organizationId: 'o', name: 'Mai', email: '', phone: '', status: 'active', roles: ['housekeeping'], assignedLocationIds: ['l1'], createdAt: '', updatedAt: '' };
  const context = (tasks: any[], completeTask: AppContextType['completeTask']) => ({
    organization: { id: 'o', name: 'Org', code: 'o' }, currentUser: user, people: [user],
    locations: [{ id: 'l1', organizationId: 'o', name: 'HN', code: 'HN', timezone: 'Asia/Ho_Chi_Minh', managerIds: [] }],
    spaces: [], bookings: confirmed, tasks, assets: [], maintenanceIssues: [], activityLogs: [], currentLocationId: 'l1',
    activeLocation: null, setCurrentLocationId() {}, addTask: async () => {}, updateTask: async () => {}, toggleChecklistItem: async () => {}, completeTask,
  }) as unknown as AppContextType;

  it('explains why completion is blocked and disables the button', async () => {
    let tree!: ReactTestRenderer;
    await act(async () => { tree = create(<AppContext.Provider value={context([task()], async () => {})}><TasksView /></AppContext.Provider>); });
    expect(textOf(tree.root)).toContain('Còn 1/2 mục checklist chưa xong.');
    const complete = tree.root.findAll((n) => n.type === 'button' && textOf(n) === 'Hoàn thành')[0];
    expect(complete.props.disabled).toBe(true);
    await act(async () => tree.unmount());
  });

  it('shows a server rejection inside the completion modal', async () => {
    const completeTask = vi.fn(async () => { throw new Error('Checklist chuẩn bị đón khách còn mục chưa xong.'); });
    const ready = task({ checklist: [{ id: 'c1', text: 'x', completed: true }] });
    let tree!: ReactTestRenderer;
    await act(async () => { tree = create(<AppContext.Provider value={context([ready], completeTask)}><TasksView /></AppContext.Provider>); });
    await act(async () => tree.root.findAll((n) => n.type === 'button' && textOf(n) === 'Hoàn thành')[0].props.onClick());
    const dialog = tree.root.findByProps({ role: 'dialog' });
    const confirm = dialog.findAll((n) => n.type === 'button' && /Xác nhận|hoàn thành/i.test(textOf(n)) && !n.props['aria-label'])[0];
    await act(async () => confirm.props.onClick());
    expect(completeTask).toHaveBeenCalled();
    expect(textOf(tree.root.findByProps({ role: 'dialog' }))).toContain('Checklist chuẩn bị đón khách còn mục chưa xong.');
    await act(async () => tree.unmount());
  });
});
