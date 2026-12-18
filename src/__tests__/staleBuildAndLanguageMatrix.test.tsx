/**
 * Wave 5 of the LOM test matrix: a tab left open across a release, and English
 * text that still reached staff.
 *
 * Found on Dec 18 and fixed in the same change:
 * - A missing screen file (old tab after a deploy) was answered with the app's
 *   HTML page; the service worker saved that page under the script's address and
 *   served it from then on, so the screen stayed broken until the cache was cleared.
 * - The error shown was "no connection" and the retry button could never work.
 * - Nothing told a long-open tab that a newer release was live.
 * - About 145 database messages, every check-in refusal, the activity log and the
 *   two booking tasks the database creates were shown in English.
 */
import React from 'react';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { ErrorBoundary } from '../components/common/ErrorBoundary';
import { useAppUpdate } from '../hooks/useAppUpdate';
import { vi as locale } from '../locales/vi';
import { presentActivityDescription } from '../services/activityPresentation';
import { hasNewerBuild, isStaleBuildError } from '../services/appUpdate';
import { localizeAppError } from '../services/errorLocalization';
import { systemTaskDescription, systemTaskTitle } from '../services/systemTaskText';
import { resolveBuildId } from '../../vite.config';

const ROOT = join(__dirname, '../..');
const VIETNAMESE = /[À-ỹĐđ]/;
const migrationsDir = join(ROOT, 'supabase/migrations');
const allMigrations = readdirSync(migrationsDir)
  .filter((name) => name.endsWith('.sql'))
  .sort()
  .map((name) => readFileSync(join(migrationsDir, name), 'utf8'))
  .join('\n');

const CHUNK_ERROR = new TypeError('Failed to fetch dynamically imported module: https://lom.example/assets/BookingsView-abc123.js');

describe('a tab left open across a release: hosting rules', () => {
  const vercel = JSON.parse(readFileSync(join(ROOT, 'vercel.json'), 'utf8'));
  const rewrite = vercel.rewrites.find((rule: { destination: string }) => rule.destination === '/index.html');
  // Vercel reads the source as a path pattern; as a plain regex it behaves the same here.
  const matches = (path: string) => new RegExp(`^${rewrite.source}$`).test(path);

  it('never answers a missing build file with the app page', () => {
    expect(matches('/assets/BookingsView-abc123.js')).toBe(false);
    expect(matches('/assets/index-abc123.css')).toBe(false);
  });

  it('still opens every screen address as the app', () => {
    expect(matches('/')).toBe(true);
    expect(matches('/bookings')).toBe(true);
    expect(matches('/locations/abc/tasks')).toBe(true);
  });

  it('lets the browser always ask for the live release id and service worker', () => {
    const headerFor = (source: string) =>
      vercel.headers.find((rule: { source: string }) => rule.source === source)?.headers?.[0];
    expect(headerFor('/version.json')).toEqual({ key: 'Cache-Control', value: 'no-store' });
    expect(headerFor('/sw.js')).toEqual({ key: 'Cache-Control', value: 'no-cache' });
  });

  it('names each build by its commit, so one release has one id', () => {
    expect(resolveBuildId({ VERCEL_GIT_COMMIT_SHA: '52660b7f0123456789' })).toBe('52660b7f0123');
    expect(resolveBuildId({ GITHUB_SHA: 'abcdef0123456789' })).toBe('abcdef012345');
    expect(resolveBuildId({}, 36 ** 3)).toBe('1000');
  });
});

/** Runs public/sw.js against small fakes of the service worker globals. */
function loadServiceWorker() {
  const stores = new Map<string, Map<string, Response>>();
  const open = async (name: string) => {
    if (!stores.has(name)) stores.set(name, new Map());
    const store = stores.get(name)!;
    return {
      put: async (request: Request, response: Response) => { store.set(request.url, response); },
      match: async (request: Request | string) => store.get(typeof request === 'string' ? request : request.url),
      keys: async () => [...store.keys()].map((url) => new Request(url)),
      delete: async (request: Request) => store.delete(request.url),
      addAll: async () => undefined,
    };
  };
  const caches = {
    open,
    keys: async () => [...stores.keys()],
    delete: async (name: string) => stores.delete(name),
    match: async (request: Request | string) => {
      const url = typeof request === 'string' ? request : request.url;
      for (const store of stores.values()) if (store.has(url)) return store.get(url);
      return undefined;
    },
  };
  const listeners: Record<string, (event: any) => void> = {};
  const self = {
    location: { origin: 'https://lom.example' },
    addEventListener: (type: string, listener: (event: any) => void) => { listeners[type] = listener; },
    skipWaiting: async () => undefined,
    clients: { claim: async () => undefined },
  };
  const network = vi.fn<(request: Request) => Promise<Response>>();
  const source = readFileSync(join(ROOT, 'public/sw.js'), 'utf8');
  new Function('self', 'caches', 'fetch', 'Response', source)(self, caches, network, Response);

  const request = (path: string, destination: string) => {
    const req = new Request(`https://lom.example${path}`);
    Object.defineProperty(req, 'destination', { value: destination });
    Object.defineProperty(req, 'mode', { value: 'no-cors' });
    return req;
  };
  async function get(path: string, destination = 'script') {
    const pending: Promise<unknown>[] = [];
    let answer: Promise<Response> | undefined;
    listeners.fetch({
      request: request(path, destination),
      respondWith: (value: Promise<Response>) => { answer = value; },
      waitUntil: (value: Promise<unknown>) => pending.push(value),
    });
    const response = answer ? await answer : undefined;
    await Promise.all(pending);
    return response;
  }
  const saved = (path: string) => caches.match(`https://lom.example${path}`);
  return { get, network, saved, open };
}

const html = () => new Response('<!doctype html><html></html>', { status: 200, headers: { 'content-type': 'text/html; charset=utf-8' } });
const js = () => new Response('export const x = 1;', { status: 200, headers: { 'content-type': 'application/javascript' } });

describe('a tab left open across a release: service worker', () => {
  it('does not save an HTML page under a script address', async () => {
    const sw = loadServiceWorker();
    sw.network.mockResolvedValueOnce(html());
    await sw.get('/assets/BookingsView-old.js');
    expect(await sw.saved('/assets/BookingsView-old.js')).toBeUndefined();
  });

  it('saves real build files and serves them offline', async () => {
    const sw = loadServiceWorker();
    sw.network.mockResolvedValueOnce(js());
    await sw.get('/assets/BookingsView-new.js');
    expect(await sw.saved('/assets/BookingsView-new.js')).toBeDefined();
    sw.network.mockRejectedValue(new TypeError('Failed to fetch'));
    const offline = await sw.get('/assets/BookingsView-new.js');
    expect(await offline?.text()).toBe('export const x = 1;');
  });

  it('asks the network again when an older version saved an HTML page as a script', async () => {
    const sw = loadServiceWorker();
    const cache = await sw.open('the18thplace-assets-v2');
    await cache.put(new Request('https://lom.example/assets/LocationsView-x.js'), html());
    sw.network.mockResolvedValueOnce(js());
    const response = await sw.get('/assets/LocationsView-x.js');
    expect(sw.network).toHaveBeenCalledTimes(1);
    expect(response?.headers.get('content-type')).toContain('javascript');
  });

  it('starts a new file store, so pages saved by the old worker are dropped', () => {
    const source = readFileSync(join(ROOT, 'public/sw.js'), 'utf8');
    expect(source).toContain("'the18thplace-assets-v2'");
    expect(source).not.toContain("'the18thplace-assets-v1'");
  });
});

describe('a tab left open across a release: what staff see', () => {
  it('recognises every way an old tab fails', () => {
    for (const error of [
      CHUNK_ERROR,
      new TypeError('error loading dynamically imported module'),
      new TypeError('Importing a module script failed.'),
      new Error('Unable to preload CSS for /assets/index-abc.css'),
      { code: 'PGRST202', message: 'Could not find the function public.record_booking_payment(p_amount) in the schema cache' },
    ]) {
      expect(isStaleBuildError(error)).toBe(true);
      expect(localizeAppError(error)).toBe(locale.messages.appUpdated);
    }
    expect(isStaleBuildError(new TypeError('Failed to fetch'))).toBe(false);
    expect(localizeAppError(new TypeError('Failed to fetch'))).toBe(locale.messages.networkError);
  });

  it('asks the server which release is live, and never in development', async () => {
    const serving = (buildId: string) => vi.fn(async () => new Response(JSON.stringify({ buildId }), { status: 200 })) as unknown as typeof fetch;
    expect(await hasNewerBuild(serving('b2'), 'b1')).toBe(true);
    expect(await hasNewerBuild(serving('b1'), 'b1')).toBe(false);
    expect(await hasNewerBuild(serving('b2'), 'dev')).toBe(false);
    const offline = vi.fn(async () => { throw new TypeError('Failed to fetch'); }) as unknown as typeof fetch;
    expect(await hasNewerBuild(offline, 'b1')).toBe(false);
  });
});

const originalAct = (globalThis as any).IS_REACT_ACT_ENVIRONMENT;
beforeAll(() => { (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true; });
afterAll(() => { (globalThis as any).IS_REACT_ACT_ENVIRONMENT = originalAct; });

const textOf = (tree: ReactTestRenderer) => JSON.stringify(tree.toJSON());

describe('a tab left open across a release: screens', () => {
  const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
  afterEach(() => consoleError.mockClear());

  function Broken(): React.ReactElement {
    throw CHUNK_ERROR;
  }

  it('says a new version is ready and offers only a reload, not a retry that cannot work', async () => {
    let tree!: ReactTestRenderer;
    await act(async () => { tree = create(<ErrorBoundary scope="view"><Broken /></ErrorBoundary>); });
    const text = textOf(tree);
    expect(text).toContain(locale.errors.updateTitle);
    expect(text).toContain(locale.errors.reload);
    expect(text).not.toContain(locale.errors.retry);
    expect(text).not.toContain(locale.errors.viewTitle);
  });

  describe('the new-version notice', () => {
    const originalWindow = globalThis.window;
    const originalDocument = globalThis.document;
    let windowTarget: EventTarget & Record<string, unknown>;
    let documentTarget: EventTarget & Record<string, unknown>;
    let seen: boolean[] = [];

    function Probe({ check }: { check: () => Promise<boolean> }) {
      seen.push(useAppUpdate(check));
      return null;
    }

    afterEach(() => {
      (globalThis as any).window = originalWindow;
      (globalThis as any).document = originalDocument;
      seen = [];
    });

    async function mount(check: () => Promise<boolean>) {
      windowTarget = Object.assign(new EventTarget(), { setInterval: () => 1, clearInterval: () => undefined }) as any;
      documentTarget = Object.assign(new EventTarget(), { visibilityState: 'visible' }) as any;
      (globalThis as any).window = windowTarget;
      (globalThis as any).document = documentTarget;
      await act(async () => { create(<Probe check={check} />); });
    }

    it('shows when a screen file fails to load', async () => {
      await mount(async () => false);
      await act(async () => { windowTarget.dispatchEvent(new Event('vite:preloadError')); });
      expect(seen.at(-1)).toBe(true);
    });

    it('checks when staff come back to the tab and when the network returns', async () => {
      const check = vi.fn(async () => true);
      await mount(check);
      await act(async () => { documentTarget.dispatchEvent(new Event('visibilitychange')); });
      expect(check).toHaveBeenCalledTimes(1);
      expect(seen.at(-1)).toBe(true);
      await act(async () => { windowTarget.dispatchEvent(new Event('online')); });
      expect(check).toHaveBeenCalledTimes(2);
    });

    it('does not check while the tab is in the background', async () => {
      const check = vi.fn(async () => true);
      await mount(check);
      documentTarget.visibilityState = 'hidden';
      await act(async () => { documentTarget.dispatchEvent(new Event('visibilitychange')); });
      expect(check).not.toHaveBeenCalled();
    });
  });
});

describe('English reaching staff: database messages', () => {
  // Every message the database can refuse with, as written in the migrations.
  const raised = [...new Set([...allMigrations.matchAll(/raise exception '([^']+)'/gi)].map((match) => match[1]))]
    .filter((message) => message !== '%')
    .map((message) => message.replace(/%/g, 'x'));

  it('reads them all from the migrations', () => {
    expect(raised.length).toBeGreaterThan(200);
  });

  it('shows every one of them in Vietnamese', () => {
    const english = raised.filter((message) => !VIETNAMESE.test(localizeAppError(new Error(message))));
    expect(english).toEqual([]);
  });

  it('says what to do for the ones staff meet while working', () => {
    const rows: Array<[string, string]> = [
      ['space is not ready for check-in', locale.messages.spaceNotReadyForCheckIn],
      ['booking turnover checklist is incomplete', locale.messages.checklistIncomplete],
      ['pre-arrival preparation checklist is incomplete', locale.messages.checklistIncomplete],
      ['booking must be checked out before turnover completion', locale.messages.turnoverNeedsCheckout],
      ['space has an active maintenance block; resolve maintenance before reactivating', locale.messages.spaceHasMaintenance],
      ['cannot deactivate stock location with remaining balance', locale.messages.stockLocationHasBalance],
      ['cannot change base_unit after stock movements exist', locale.messages.baseUnitLocked],
      ['cannot deactivate your own account', locale.messages.selfDeactivate],
      ['inventory item is inactive', locale.messages.inventoryItemInactive],
      ['terminal task cannot be edited', locale.messages.taskClosed],
      ['invalid booking status transition: confirmed -> draft', locale.messages.statusChangeNotAllowed],
      ['booking not found', locale.messages.recordNotFound],
      ['reception may create guest-service tasks only', locale.messages.receptionTaskLimit],
      ['reason is required for adjustment, damaged, or lost stock movements', locale.messages.stockReasonRequired],
      ['not authorized to record booking payment', locale.messages.permissionDenied],
    ];
    for (const [raw, expected] of rows) expect(localizeAppError(new Error(raw))).toBe(expected);
  });

  it('never passes an unknown English message through', () => {
    expect(localizeAppError(new Error('some new rule nobody mapped yet'))).toBe(locale.messages.operationFailed);
    expect(localizeAppError(new Error('some new rule'), 'Không lưu được.')).toBe('Không lưu được.');
  });

  it('turns a refused check-in into each reason in Vietnamese, keeping room names', () => {
    const raw =
      'Check-in blocked: booking must be confirmed.; Check-in blocked: space "Phòng Sen 1" housekeeping is dirty.; ' +
      'Check-in blocked: space "A2" is occupied.; Check-in blocked: pre-arrival preparation task is incomplete.';
    expect(localizeAppError(new Error(raw))).toBe([
      locale.checkInBlockers.prefix,
      locale.checkInBlockers.bookingNotConfirmed,
      locale.checkInBlockers.spaceNotClean('Phòng Sen 1', locale.statuses.dirty),
      locale.checkInBlockers.spaceOccupied('A2'),
      locale.checkInBlockers.preArrivalIncomplete,
    ].join(' '));
  });

  it('covers every check-in reason the database can give', () => {
    const reasons = [...new Set([...allMigrations.matchAll(/'Check-in blocked: ([^']+)'/g)].map((match) => match[1].replace(/%s/g, 'X')))];
    expect(reasons.length).toBeGreaterThan(10);
    for (const reason of reasons) {
      const shown = localizeAppError(new Error(`Check-in blocked: ${reason}`));
      expect(shown.startsWith(locale.checkInBlockers.prefix), reason).toBe(true);
    }
  });
});

describe('English reaching staff: activity log and booking tasks', () => {
  // Lines the database writes, e.g. 'TASK_UPDATED', 'Task updated' or 'Asset updated: ' || name.
  const written = [...allMigrations.matchAll(/'([A-Z][A-Z_]{3,})',\s*(?:format\(\s*)?'([A-Z][a-z][^']{2,120})'/g)]
    // A line built with || ends where a value is added: add one, as the database would.
    .map((match) => ({
      action: match[1],
      description: match[2].endsWith('(')
        ? `${match[2]}deposit)`
        : / to $/.test(match[2])
          ? `${match[2]}resolved`
          : match[2].endsWith(' ')
            ? `${match[2]}Máy lạnh`
            : match[2],
    }));

  it('reads the lines from the migrations', () => {
    expect(written.length).toBeGreaterThan(15);
  });

  it('shows every activity line in Vietnamese', () => {
    const english = written.filter((log) => {
      const shown = presentActivityDescription(log);
      return !VIETNAMESE.test(shown.replace('Máy lạnh', ''));
    });
    expect(english).toEqual([]);
  });

  it('keeps the names inside a line', () => {
    expect(presentActivityDescription({ action: 'ASSET_UPDATED', description: 'Asset updated: Máy lạnh P101' }))
      .toBe(locale.activityText.assetUpdated('Máy lạnh P101'));
    expect(presentActivityDescription({ action: 'ISSUE_STATUS_CHANGED', description: 'Changed maintenance status to resolved' }))
      .toBe(locale.activityText.issueStatusChanged(locale.statuses.resolved));
    expect(presentActivityDescription({ action: 'PAYMENT_RECORDED', description: 'Recorded booking payment (deposit)' }))
      .toContain(locale.screens.bookings.thuTienCoc.toLowerCase());
  });

  it('leaves lines already in Vietnamese as they are', () => {
    expect(presentActivityDescription({ action: 'ASSET_CREATED', description: 'Đăng ký tài sản Tủ lạnh (TL-01)' }))
      .toBe('Đăng ký tài sản Tủ lạnh (TL-01)');
  });

  it('names the two booking tasks the database creates in Vietnamese', () => {
    expect(systemTaskTitle('booking_pre_arrival', 'Pre-arrival inspection & turnover')).toBe(locale.taskRules.preArrivalTitle);
    expect(systemTaskTitle('booking_post_checkout', 'Post-checkout housekeeping & space reset (Lan)')).toBe(locale.taskRules.turnoverTitle);
    expect(systemTaskDescription('booking_pre_arrival', 'Prepare A1, A2 for arrival. Ensure cleanliness, amenities and utilities are ready.'))
      .toBe(locale.taskRules.preArrivalDescription('A1, A2'));
    expect(systemTaskDescription('booking_post_checkout', 'Deep clean and inspect assigned spaces after departure. Report damage or missing items.'))
      .toBe(locale.taskRules.turnoverDescription(locale.taskRules.assignedSpaces));
  });

  it('keeps a title or description that someone typed', () => {
    expect(systemTaskTitle('booking_pre_arrival', 'Chuẩn bị phòng cho đoàn Hà Nội')).toBe('Chuẩn bị phòng cho đoàn Hà Nội');
    expect(systemTaskTitle(undefined, 'Pre-arrival inspection & turnover')).toBe('Pre-arrival inspection & turnover');
    expect(systemTaskDescription('booking_post_checkout', 'Thay ga giường')).toBe('Thay ga giường');
  });
});
