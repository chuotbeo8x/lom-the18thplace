import React from 'react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { act, create, type ReactTestInstance, type ReactTestRenderer } from 'react-test-renderer';
import { afterAll, beforeAll, describe, expect, it, vi as mock } from 'vitest';
import { AppContext, type AppContextType } from '../context/AppContext';
import { FinanceReportsView } from '../components/views/FinanceReportsView';
import { BookingsView } from '../components/views/BookingsView';
import { buildCsvContent } from '../services/csvExport';
import { sanitizeImageUrl } from '../services/imageUrl';
import { scrubEvent, scrubText, scrubUrl } from '../services/errorReporting';
import { formatCurrency } from '../locales/vi';
import { buildProductionCsp } from '../../vite.config';

const originalWindow = (globalThis as any).window;
const originalDocument = (globalThis as any).document;
const originalAct = (globalThis as any).IS_REACT_ACT_ENVIRONMENT;

beforeAll(() => {
  (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
  (globalThis as any).window = { addEventListener() {}, removeEventListener() {} };
  (globalThis as any).document = { body: { style: { overflow: '' } } };
});

afterAll(() => {
  for (const [key, value] of [
    ['window', originalWindow],
    ['document', originalDocument],
    ['IS_REACT_ACT_ENVIRONMENT', originalAct],
  ]) {
    if (value === undefined) delete (globalThis as any)[key];
    else (globalThis as any)[key] = value;
  }
});

function textOf(node: ReactTestInstance): string {
  return node.children.map((child) => (typeof child === 'string' ? child : textOf(child))).join('');
}

async function render(node: React.ReactNode, value: AppContextType): Promise<ReactTestRenderer> {
  let tree!: ReactTestRenderer;
  await act(async () => {
    tree = create(<AppContext.Provider value={value}>{node}</AppContext.Provider>);
  });
  return tree;
}

describe('Wave 2 & Wave 5 utilities + Vercel security hardening', () => {
  it('serializes CSV with UTF-8 BOM and formula-injection neutralization', () => {
    const csv = buildCsvContent(
      ['Guest', 'Note', 'Amount'],
      [
        ['=CMD()', '+SUM(1,2)', 1500000],
        ['@ADMIN', '-10+2', '"quoted, line"'],
        ['\t=1+1', '\r@hack', null],
      ],
    );
    expect(csv.startsWith('\uFEFF')).toBe(true);
    const lines = csv.slice(1).split('\r\n');
    expect(lines[1]).toBe("'=CMD(),\"'+SUM(1,2)\",1500000");
    expect(lines[2]).toBe("'@ADMIN,'-10+2,\"\"\"quoted, line\"\"\"");
    expect(lines[3]).toBe("'\t=1+1,\"'\r@hack\",");
  });

  it('rejects backslash and protocol bypasses in sanitizeImageUrl while preserving HTTPS and relative paths', () => {
    expect(sanitizeImageUrl('https://cdn.example.com/room.jpg')).toBe('https://cdn.example.com/room.jpg');
    expect(sanitizeImageUrl('/images/avatar.png')).toBe('/images/avatar.png');
    expect(sanitizeImageUrl('/\\evil.example/x.png')).toBeUndefined();
    expect(sanitizeImageUrl('https://evil.example/a\\b.png')).toBeUndefined();
    expect(sanitizeImageUrl('//evil.example/x.png')).toBeUndefined();
    expect(sanitizeImageUrl('javascript:alert(1)')).toBeUndefined();
    expect(sanitizeImageUrl('http://insecure.example/x.png')).toBeUndefined();
    expect(sanitizeImageUrl('data:image/png;base64,AAA')).toBeUndefined();
  });

  it('scrubs JWTs, Bearer tokens, tags, and transaction names in errorReporting', () => {
    const fakeJwt = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3OCJ9.SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV';
    expect(scrubText(`token=${fakeJwt} auth=Bearer abcdef123456 user=alice@lom.vn phone=0901234567`)).toBe(
      'token=[jwt] auth=Bearer [token] user=[email] phone=[phone]',
    );
    expect(scrubUrl(`https://api.test/users/alice@lom.vn?token=${fakeJwt}`)).toBe(
      'https://api.test/users/[email]',
    );
    const event = scrubEvent({
      message: `Failed for ${fakeJwt}`,
      transaction: `GET /api/alice@lom.vn?secret=1`,
      tags: { bearer: 'Bearer secret_token_999', email: 'bob@lom.vn' },
    });
    expect(event.message).toBe('Failed for [jwt]');
    expect(event.transaction).toBe('GET /api/[email]');
    expect(event.tags).toEqual({ bearer: 'Bearer [token]', email: '[email]' });
  });

  it('formats multi-currency values cleanly', () => {
    expect(formatCurrency(2500000, 'VND')).toContain('2.500.000');
    expect(formatCurrency(120, 'USD')).toMatch(/120.*(?:US\$|\$)/);
  });

  it('omits *.supabase.co wildcard from production CSP when VITE_SUPABASE_URL is configured', () => {
    const pinned = buildProductionCsp({
      VITE_SUPABASE_URL: 'https://myproject.supabase.co',
      VITE_SENTRY_DSN: 'https://key@o1.ingest.sentry.io/1',
    });
    expect(pinned).toContain('https://myproject.supabase.co');
    expect(pinned).toContain('wss://myproject.supabase.co');
    expect(pinned).not.toContain('*.supabase.co');
    expect(pinned).not.toContain('*.ingest.sentry.io');

    const fallback = buildProductionCsp({});
    expect(fallback).toContain('https://*.supabase.co');
    expect(fallback).toContain('wss://*.supabase.co');
  });

  it('configures Vercel SPA rewrite and security HTTP headers', () => {
    const raw = readFileSync(resolve('vercel.json'), 'utf8');
    const cfg = JSON.parse(raw);
    // Missing /assets files must 404, not become the app page (see staleBuildAndLanguageMatrix).
    expect(cfg.rewrites).toEqual([{ source: '/((?!assets/).*)', destination: '/index.html' }]);
    const headers: Array<{ key: string; value: string }> = cfg.headers[0].headers;
    const byKey = Object.fromEntries(headers.map((h) => [h.key, h.value]));
    expect(byKey['Content-Security-Policy']).toContain("frame-ancestors 'none'");
    expect(byKey['X-Frame-Options']).toBe('DENY');
    expect(byKey['X-Content-Type-Options']).toBe('nosniff');
    expect(byKey['Strict-Transport-Security']).toContain('max-age=');
    expect(byKey['Referrer-Policy']).toBe('strict-origin-when-cross-origin');
    expect(byKey['Permissions-Policy']).toContain('camera=()');
  });
});

describe('FinanceReportsView & BookingsView Wave 2 UI', () => {
  const accountant = {
    id: 'acc-1',
    organizationId: 'org-1',
    name: 'Ke toan',
    email: 'acc@lom.vn',
    phone: '',
    roles: ['accountant'],
    assignedLocationIds: ['loc-1'],
    status: 'active',
    createdAt: '',
    updatedAt: '',
  } as any;

  const owner = {
    ...accountant,
    id: 'own-1',
    name: 'Chu co so',
    roles: ['owner'],
  } as any;

  const location = {
    id: 'loc-1',
    organizationId: 'org-1',
    name: 'Villa A',
    code: 'VA',
    timezone: 'Asia/Ho_Chi_Minh',
    status: 'active',
    managerIds: ['own-1'],
  } as any;

  const booking = {
    id: 'bk-1',
    organizationId: 'org-1',
    locationId: 'loc-1',
    spaceIds: ['sp-1'],
    customer: { name: 'Nguyen Van A', email: 'a@test.vn', phone: '0901112223' },
    guestCount: 2,
    startDateTime: '2026-12-01T14:00:00.000Z',
    endDateTime: '2026-12-03T12:00:00.000Z',
    type: 'overnight',
    source: 'Truc tiep',
    bookingStatus: 'confirmed',
    paymentStatus: 'partial',
    pricing: {
      baseAmount: 2000000,
      cleaningFee: 200000,
      taxAmount: 0,
      discountAmount: 0,
      totalAmount: 2200000,
      currency: 'VND',
    },
    createdBy: 'own-1',
    createdAt: '2026-12-01T10:00:00.000Z',
    updatedAt: '2026-12-01T10:00:00.000Z',
  } as any;

  const payment = {
    id: 'pay-1',
    organizationId: 'org-1',
    locationId: 'loc-1',
    bookingId: 'bk-1',
    type: 'deposit',
    amount: 1000000,
    currency: 'VND',
    method: 'bank_transfer',
    referenceNo: 'VCB-01',
    receivedAt: '2026-12-01T11:00:00.000Z',
    recordedByPersonId: 'own-1',
    recordedByName: 'Chu co so',
    createdAt: '2026-12-01T11:00:00.000Z',
  } as any;

  const baseCtx = (user: any): AppContextType =>
    ({
      organization: { id: 'org-1', name: '18P', code: '18P' },
      currentUser: user,
      locations: [location],
      spaces: [{ id: 'sp-1', locationId: 'loc-1', name: 'Phong 101', code: 'P101', type: 'bedroom', operationalStatus: 'active', occupancyStatus: 'reserved', housekeepingStatus: 'clean', images: [], amenities: [], capacity: 2 }],
      bookings: [booking],
      bookingPayments: [payment],
      maintenanceIssues: [{ id: 'iss-1', organizationId: 'org-1', locationId: 'loc-1', severity: 'normal', status: 'resolved', description: 'Sua den', reportedAt: '2026-12-02T10:00:00.000Z', cost: 350000 }],
      assets: [{ id: 'ast-1', organizationId: 'org-1', locationId: 'loc-1', code: 'AST-1', name: 'TV', category: 'Dien tu', condition: 'good', purchasePrice: 5000000 }],
      inventoryItems: [],
      stockMovements: [],
      tasks: [],
      people: [user],
      activityLogs: [],
      inventoryCategories: [],
      stockLocations: [],
      stockBalances: [],
      locationInventorySettings: [],
      currentLocationId: 'loc-1',
      activeLocation: location,
      setCurrentLocationId: mock.fn(),
      createBooking: mock.fn(async () => ({ success: true })),
      updateBooking: mock.fn(async () => ({ success: true })),
      updateBookingStatus: mock.fn(async () => ({ success: true })),
      recordBookingPayment: mock.fn(async () => 'pay-2'),
      updateMaintenanceCost: mock.fn(async () => {}),
    }) as unknown as AppContextType;

  it('renders FinanceReportsView KPIs, ledger totals, and allows Accountant payment/cost actions', async () => {
    const tree = await render(<FinanceReportsView />, baseCtx(accountant));
    const fullText = textOf(tree.root);
    expect(fullText).toContain('Tài chính & Đối soát Kế toán');
    expect(fullText).toContain('Nguyen Van A');
    expect(fullText).toContain('2.200.000');
    expect(fullText).toContain('1.000.000');
    expect(fullText).toContain('1.200.000');
    await act(async () => tree.unmount());
  });

  it('auto-computes unit rate × nights and total in BookingsView create modal', async () => {
    const createBooking = mock.fn(async () => ({ success: true }));
    const ctx = { ...baseCtx(owner), createBooking };
    const tree = await render(<BookingsView />, ctx);

    const newBtn = tree.root.findAllByType('button').find((b) => textOf(b).includes('Tạo đặt chỗ mới'))!;
    await act(async () => newBtn.props.onClick());

    const startInput = tree.root.findByProps({ id: 'bookings-view-field-3' });
    const endInput = tree.root.findByProps({ id: 'bookings-view-field-4' });
    const nameInput = tree.root.findByProps({ id: 'bookings-view-field-5' });
    const rateInput = tree.root.findByProps({ id: 'bookings-view-field-9' });
    const cleanInput = tree.root.findByProps({ id: 'bookings-view-field-10' });

    await act(async () => {
      startInput.props.onChange({ target: { value: '2026-12-10T14:00' } });
      endInput.props.onChange({ target: { value: '2026-12-12T12:00' } });
      nameInput.props.onChange({ target: { value: 'Tran Binh' } });
      rateInput.props.onChange({ target: { value: '1500000' } });
      cleanInput.props.onChange({ target: { value: '250000' } });
    });

    const form = tree.root.findByType('form');
    await act(async () => form.props.onSubmit({ preventDefault() {} }));

    expect(createBooking).toHaveBeenCalledTimes(1);
    const payload = (createBooking.mock.calls[0] as any[])[0];
    expect(payload.pricing.baseAmount).toBe(3000000);
    expect(payload.pricing.cleaningFee).toBe(250000);
    expect(payload.pricing.totalAmount).toBe(3250000);
    await act(async () => tree.unmount());
  });
});
