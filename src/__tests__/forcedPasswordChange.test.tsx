import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../lib/supabase', () => ({ requireSupabase: vi.fn() }));
vi.mock('../services/supabaseAuthService', () => ({ subscribeSupabaseAuth: vi.fn(), signInWithPassword: vi.fn(), signOutSupabase: vi.fn(), isTransientAuthNetworkError: vi.fn(() => false) }));

const { requireSupabase } = await import('../lib/supabase');
const { subscribeSupabaseAuth, signOutSupabase } = await import('../services/supabaseAuthService');
const { loadSupabaseBootstrap } = await import('../services/supabaseBootstrapService');
const { changeOwnPassword } = await import('../services/staffAccountService');
const { SupabaseAppProvider } = await import('../context/SupabaseAppProvider');

const mocked = <T,>(value: T) => value as T & ReturnType<typeof vi.fn>;
const originals = { window: (globalThis as any).window, document: (globalThis as any).document, act: (globalThis as any).IS_REACT_ACT_ENVIRONMENT };
let client: any;
let tree: ReactTestRenderer | undefined;

beforeEach(() => {
  vi.clearAllMocks();
  (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
  (globalThis as any).window = new EventTarget();
  (globalThis as any).document = Object.assign(new EventTarget(), { visibilityState: 'visible' });
  client = {
    auth: {
      getSession: vi.fn(async () => ({ data: { session: { user: { id: 'staff', email: 'staff@example.test', app_metadata: { must_change_password: true } } } }, error: null })),
      signInWithPassword: vi.fn(async () => ({ data: {}, error: null })),
      signOut: vi.fn(async () => ({ error: null })),
    },
    rpc: vi.fn(async () => ({ data: null, error: null })),
    from: vi.fn(),
    functions: { invoke: vi.fn(async () => ({ data: { ok: true }, error: null })) },
  };
  mocked(requireSupabase).mockReturnValue(client);
  mocked(subscribeSupabaseAuth).mockImplementation((callback: any) => { setTimeout(() => callback('SIGNED_IN', { user: { id: 'staff' }, session: null }), 0); return () => {}; });
});

afterEach(async () => {
  await act(async () => { tree?.unmount(); }); tree = undefined;
  for (const [key, value] of [['window', originals.window], ['document', originals.document], ['IS_REACT_ACT_ENVIRONMENT', originals.act]] as const) {
    if (value === undefined) delete (globalThis as any)[key]; else (globalThis as any)[key] = value;
  }
});

const text = () => JSON.stringify(tree!.toJSON());
const settle = async () => { for (let i = 0; i < 5; i++) await act(async () => { await new Promise((r) => setTimeout(r, 0)); }); };

describe('forced password change after a temporary password', () => {
  it('stops the bootstrap before any organization data is read', async () => {
    expect(await loadSupabaseBootstrap()).toEqual({ state: 'password_change_required' });
    expect(client.rpc).not.toHaveBeenCalled();
    expect(client.from).not.toHaveBeenCalled();
  });

  it('loads normally once the flag is cleared', async () => {
    client.auth.getSession.mockResolvedValueOnce({ data: { session: { user: { id: 'staff', app_metadata: { must_change_password: false } } } }, error: null });
    client.from.mockImplementation(() => {
      const q: any = { select: () => q, eq: () => q, order: () => q, limit: async () => ({ data: [], error: null }) };
      return q;
    });
    client.rpc.mockResolvedValue({ data: false, error: null });
    expect((await loadSupabaseBootstrap()).state).toBe('no_access');
  });

  it('changes the password through the server, then signs in again with it', async () => {
    await changeOwnPassword('A-new-secret-123');
    expect(client.functions.invoke).toHaveBeenCalledWith('staff-accounts', { body: { action: 'self_password', password: 'A-new-secret-123' } });
    // The server-side change revokes every session, so a refresh would fail.
    expect(client.auth.signInWithPassword).toHaveBeenCalledWith({ email: 'staff@example.test', password: 'A-new-secret-123' });
    expect(client.auth.signOut).not.toHaveBeenCalled();
  });

  it('falls back to the login screen if signing in again fails', async () => {
    client.auth.signInWithPassword.mockResolvedValueOnce({ data: {}, error: new Error('network') });
    await expect(changeOwnPassword('A-new-secret-123')).rejects.toThrow('Đã đổi mật khẩu. Vui lòng đăng nhập lại bằng mật khẩu mới.');
    expect(client.auth.signOut).toHaveBeenCalledWith({ scope: 'local' });
  });

  it('explains a refused change in Vietnamese and keeps the session', async () => {
    client.functions.invoke.mockResolvedValueOnce({ data: null, error: { context: { json: async () => ({ error: 'staff_same_password' }) } } });
    await expect(changeOwnPassword('A-new-secret-123')).rejects.toThrow('Mật khẩu mới phải khác mật khẩu tạm.');
    expect(client.auth.signInWithPassword).not.toHaveBeenCalled();
    expect(client.auth.signOut).not.toHaveBeenCalled();
  });

  it('shows only the change-password form, then continues after a successful change', async () => {
    await act(async () => { tree = create(<SupabaseAppProvider><span>APP CONTENT</span></SupabaseAppProvider>); });
    await settle();
    expect(text()).toContain('Đổi mật khẩu');
    expect(text()).not.toContain('APP CONTENT');

    const inputs = tree!.root.findAllByType('input');
    await act(async () => { inputs[0].props.onChange({ target: { value: 'A-new-secret-123' } }); });
    await act(async () => { inputs[1].props.onChange({ target: { value: 'A-new-secret-124' } }); });
    expect(text()).toContain('Hai mật khẩu chưa khớp.');
    const submit = tree!.root.findAll((node) => node.type === 'button' && node.props.type === 'submit')[0];
    expect(submit.props.disabled).toBe(true);

    await act(async () => { inputs[1].props.onChange({ target: { value: 'A-new-secret-123' } }); });
    expect(submit.props.disabled).toBe(false);
    // changeOwnPassword reads the email from the current (flagged) session first; after the
    // change and the fresh sign-in, later bootstrap reads no longer see the flag.
    client.auth.getSession
      .mockResolvedValueOnce({ data: { session: { user: { id: 'staff', email: 'staff@example.test', app_metadata: { must_change_password: true } } } }, error: null })
      .mockResolvedValue({ data: { session: null }, error: null });
    await act(async () => { tree!.root.findByType('form').props.onSubmit({ preventDefault() {} }); });
    await settle();
    expect(client.functions.invoke).toHaveBeenCalledWith('staff-accounts', { body: { action: 'self_password', password: 'A-new-secret-123' } });
    expect(client.auth.signInWithPassword).toHaveBeenCalledWith({ email: 'staff@example.test', password: 'A-new-secret-123' });
    expect(text()).not.toContain('Đổi mật khẩu và tiếp tục');
  });

  it('lets the user sign out instead', async () => {
    await act(async () => { tree = create(<SupabaseAppProvider><span>APP CONTENT</span></SupabaseAppProvider>); });
    await settle();
    const signOut = tree!.root.findAll((node) => node.type === 'button' && node.children.includes('Đăng xuất'))[0];
    await act(async () => { signOut.props.onClick(); });
    expect(signOutSupabase).toHaveBeenCalled();
  });
});
