import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SupabaseAppProvider } from '../context/SupabaseAppProvider';
import { loadSupabaseBootstrap } from '../services/supabaseBootstrapService';
import { subscribeSupabaseAuth } from '../services/supabaseAuthService';
import { requireSupabase } from '../lib/supabase';
import { useApp } from '../context/AppContext';

vi.mock('../services/supabaseBootstrapService', () => ({ loadSupabaseBootstrap: vi.fn(), bootstrapFirstOrganization: vi.fn() }));
vi.mock('../services/supabaseAuthService', () => ({ subscribeSupabaseAuth: vi.fn(), signInWithPassword: vi.fn(), signOutSupabase: vi.fn() }));
vi.mock('../lib/supabase', () => ({ requireSupabase: vi.fn() }));

const mocked = <T,>(value: T) => value as T & ReturnType<typeof vi.fn>;
const originalWindow = globalThis.window;
const originalDocument = globalThis.document;
const originalAct = (globalThis as any).IS_REACT_ACT_ENVIRONMENT;
let tree: ReactTestRenderer | undefined;
let auth: Parameters<typeof subscribeSupabaseAuth>[0];
let events: (() => void)[];
let channels: any[];
let client: any;
let unsubscribe: ReturnType<typeof vi.fn>;
const ready = (userId = 'one', name = 'First organization') => ({ state: 'ready' as const, data: {
  userId, organization: { id: name, name }, membership: { id: userId, roles: ['owner'], assignedLocationIds: [], personId: userId },
  person: { id: userId, name: userId, roles: ['owner'], assignedLocationIds: [] },
  people: [], locations: [], spaces: [], bookings: [], tasks: [], assets: [], maintenanceIssues: [], activityLogs: [],
  inventoryCategories: [], inventoryItems: [], stockLocations: [], stockBalances: [], stockMovements: [], locationInventorySettings: [],
} } as any);
function Consumer() { return <span>{useApp().organization.name}</span>; }
async function mount() { await act(async () => { tree = create(<SupabaseAppProvider><Consumer /></SupabaseAppProvider>); }); }
async function authEvent(userId: string | null, event: any = 'SIGNED_IN') {
  await act(async () => { auth(event, { user: userId ? { id: userId } as any : null, session: null }); });
}
async function tick(ms: number) { await act(async () => { vi.advanceTimersByTime(ms); }); }
const text = () => JSON.stringify(tree!.toJSON());
beforeEach(() => {
  vi.useFakeTimers(); vi.clearAllMocks(); events = []; channels = [];
  (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
  (globalThis as any).window = new EventTarget();
  (globalThis as any).document = Object.assign(new EventTarget(), { visibilityState: 'visible' });
  unsubscribe = vi.fn();
  mocked(subscribeSupabaseAuth).mockImplementation(callback => { auth = callback; return unsubscribe; });
  mocked(loadSupabaseBootstrap).mockResolvedValue(ready());
  client = { channel: vi.fn(() => {
    const channel = { on: vi.fn((_type, _filter, handler) => { events.push(handler); return channel; }), subscribe: vi.fn() };
    channels.push(channel); return channel;
  }), removeChannel: vi.fn(), from: vi.fn(() => {
    const query = { select: () => query, eq: () => query, maybeSingle: async () => ({ data: null, error: null }) }; return query;
  }) };
  mocked(requireSupabase).mockReturnValue(client);
});
afterEach(async () => {
  await act(async () => { tree?.unmount(); }); tree = undefined;
  vi.useRealTimers();
  for (const [key, value] of [['window', originalWindow], ['document', originalDocument], ['IS_REACT_ACT_ENVIRONMENT', originalAct]]) {
    if (value === undefined) delete (globalThis as any)[key]; else (globalThis as any)[key] = value;
  }
});
describe('mounted Supabase provider lifecycle', () => {
  it('clears the old organization immediately when accounts change', async () => {
    await mount(); await authEvent('one'); await tick(0); expect(text()).toContain('First organization');
    let resolve!: (value: any) => void;
    mocked(loadSupabaseBootstrap).mockImplementationOnce(() => new Promise(r => { resolve = r; }));
    await authEvent('two'); expect(text()).not.toContain('First organization'); await tick(0);
    await act(async () => { resolve(ready('two', 'Second organization')); });
    expect(text()).toContain('Second organization'); expect(client.removeChannel).toHaveBeenCalledWith(channels[0]);
  });
  it('debounces realtime bursts and retains one channel across ordinary refreshes', async () => {
    await mount(); await authEvent('one'); await tick(0);
    await act(async () => { events[0](); events[1](); events[2](); });
    await tick(79); expect(loadSupabaseBootstrap).toHaveBeenCalledTimes(1);
    await tick(1); expect(loadSupabaseBootstrap).toHaveBeenCalledTimes(2); expect(client.channel).toHaveBeenCalledTimes(1);
  });
  it('clears revoked membership on focus and removes its operational channel', async () => {
    await mount(); await authEvent('one'); await tick(0);
    mocked(loadSupabaseBootstrap).mockResolvedValue({ state: 'no_access' });
    await act(async () => { window.dispatchEvent(new Event('focus')); });
    expect(text()).not.toContain('First organization'); expect(text()).toContain('Tài khoản chưa có quyền');
    expect(client.removeChannel).toHaveBeenCalledWith(channels[0]);
  });
  it('does not perform periodic membership reads in hidden tabs and revalidates on return', async () => {
    await mount(); await authEvent('one'); await tick(0);
    (document as any).visibilityState = 'hidden'; await tick(30000); expect(client.from).not.toHaveBeenCalled();
    (document as any).visibilityState = 'visible';
    await act(async () => { document.dispatchEvent(new Event('visibilitychange')); });
    expect(client.from).toHaveBeenCalledTimes(1);
  });
  it('cancels scheduled refresh and revalidation work on unmount', async () => {
    await mount(); await authEvent('one'); await tick(0);
    await act(async () => { events[0](); tree!.unmount(); }); tree = undefined;
    await tick(30000); window.dispatchEvent(new Event('focus')); document.dispatchEvent(new Event('visibilitychange'));
    expect(loadSupabaseBootstrap).toHaveBeenCalledTimes(1); expect(client.from).not.toHaveBeenCalled();
    expect(unsubscribe).toHaveBeenCalledTimes(1); expect(client.removeChannel).toHaveBeenCalledTimes(1);
  });
});
