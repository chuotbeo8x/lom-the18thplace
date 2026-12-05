import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SupabaseAppProvider } from '../context/SupabaseAppProvider';
import { useApp, type AppContextType } from '../context/AppContext';
import { loadSupabaseBootstrap } from '../services/supabaseBootstrapService';
import { subscribeSupabaseAuth } from '../services/supabaseAuthService';
import { SupabaseInventoryService } from '../services/supabaseInventoryService';
import { requireSupabase } from '../lib/supabase';

vi.mock('../services/supabaseBootstrapService', () => ({
  loadSupabaseBootstrap: vi.fn(),
  bootstrapFirstOrganization: vi.fn(),
}));
vi.mock('../services/supabaseAuthService', () => ({
  subscribeSupabaseAuth: vi.fn(),
  signInWithPassword: vi.fn(),
  signOutSupabase: vi.fn(),
  isTransientAuthNetworkError: vi.fn(() => false),
}));
vi.mock('../lib/supabase', () => ({ requireSupabase: vi.fn() }));

const mocked = <T,>(value: T) => value as T & ReturnType<typeof vi.fn>;
const originalWindow = globalThis.window;
const originalDocument = globalThis.document;
const originalAct = (globalThis as any).IS_REACT_ACT_ENVIRONMENT;

let tree: ReactTestRenderer | undefined;
let auth: Parameters<typeof subscribeSupabaseAuth>[0];
let app: AppContextType | undefined;
let client: any;

const location = {
  id: 'loc-a', organizationId: 'org-1', name: 'Location A', code: 'A',
  timezone: 'Asia/Ho_Chi_Minh', status: 'active', managerIds: [],
} as any;

const ready = () => ({
  state: 'ready' as const,
  data: {
    userId: 'owner-user',
    organization: { id: 'org-1', name: 'Org', code: 'ORG' },
    membership: { id: 'member-1', roles: ['owner'], assignedLocationIds: [], personId: 'owner-person' },
    person: {
      id: 'owner-person', organizationId: 'org-1', name: 'Owner', email: '', phone: '',
      status: 'active', roles: ['owner'], assignedLocationIds: [], createdAt: '', updatedAt: '',
    },
    people: [], locations: [location], spaces: [], bookings: [], tasks: [], assets: [],
    maintenanceIssues: [], activityLogs: [], inventoryCategories: [], inventoryItems: [],
    stockLocations: [], stockBalances: [], stockMovements: [], locationInventorySettings: [],
  },
} as any);

function Consumer() {
  app = useApp();
  return <span>{app.organization.name}</span>;
}

async function mountReady() {
  await act(async () => {
    tree = create(<SupabaseAppProvider><Consumer /></SupabaseAppProvider>);
  });
  await act(async () => {
    auth('SIGNED_IN' as any, { user: { id: 'owner-user' } as any, session: null });
    vi.advanceTimersByTime(0);
  });
  expect(app).toBeDefined();
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.clearAllMocks();
  app = undefined;
  (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
  (globalThis as any).window = new EventTarget();
  (globalThis as any).document = Object.assign(new EventTarget(), { visibilityState: 'visible' });

  mocked(subscribeSupabaseAuth).mockImplementation((callback) => {
    auth = callback;
    return vi.fn();
  });
  mocked(loadSupabaseBootstrap).mockResolvedValue(ready());
  client = {
    channel: vi.fn(() => {
      const channel = {
        on: vi.fn(() => channel),
        subscribe: vi.fn(),
      };
      return channel;
    }),
    removeChannel: vi.fn(),
    from: vi.fn(() => {
      const query = {
        select: () => query,
        eq: () => query,
        maybeSingle: async () => ({ data: null, error: null }),
      };
      return query;
    }),
  };
  mocked(requireSupabase).mockReturnValue(client);
});

afterEach(async () => {
  vi.restoreAllMocks();
  await act(async () => { tree?.unmount(); });
  tree = undefined;
  vi.useRealTimers();
  for (const [key, value] of [
    ['window', originalWindow],
    ['document', originalDocument],
    ['IS_REACT_ACT_ENVIRONMENT', originalAct],
  ] as const) {
    if (value === undefined) delete (globalThis as any)[key];
    else (globalThis as any)[key] = value;
  }
});

describe('Phase 5 provider mutation convergence', () => {
  it('re-reads canonical Inventory state even when a movement result is an ambiguous failure', async () => {
    await mountReady();
    const movement = vi.spyOn(SupabaseInventoryService, 'recordStockMovement').mockResolvedValue({
      success: false,
      error: 'Connection lost',
    });
    const before = mocked(loadSupabaseBootstrap).mock.calls.length;

    let result: any;
    await act(async () => {
      result = await app!.recordStockMovement({
        locationId: 'loc-a',
        inventoryItemId: 'item-a',
        type: 'stock_in',
        toStockLocationId: 'stock-a',
        quantity: 5,
        unit: 'chai',
      } as any);
    });

    expect(result).toEqual({ success: false, error: 'Connection lost' });
    expect(movement).toHaveBeenCalledOnce();
    expect(mocked(loadSupabaseBootstrap).mock.calls.length).toBe(before + 1);
  });

  it('rejects a stale Space status target instead of silently reporting completion', async () => {
    await mountReady();

    await expect(app!.updateSpaceStatuses('space-no-longer-visible', 'maintenance')).rejects.toThrow(
      'Không tìm thấy không gian hiện tại'
    );
  });
});
