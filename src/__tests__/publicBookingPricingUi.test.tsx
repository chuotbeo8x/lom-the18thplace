import React from 'react';
import { act, create, type ReactTestInstance, type ReactTestRenderer } from 'react-test-renderer';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { requireSupabase } from '../lib/supabase';
import { AppContext, type AppContextType } from '../context/AppContext';
import { LocationsView } from '../components/views/LocationsView';
import { SpacesView } from '../components/views/SpacesView';
import { BookingsView } from '../components/views/BookingsView';
import { mapBookingRow, mapLocationRow, mapSpaceRow } from '../repositories/supabase/mappers';
import { mapBookingVoucherRow, mapSpaceRateRuleRow } from '../repositories/supabase/operationalMappers';
import { SupabaseLocationActions } from '../repositories/supabase/SupabaseLocationActions';
import { SupabaseSpaceActions } from '../repositories/supabase/SupabaseSpaceActions';
import { REALTIME_TABLES, refreshScopeForTable } from '../services/dataSlices';
import { localizeAppError } from '../services/errorLocalization';
import { vi as viLocale } from '../locales/vi';
import type { Booking, BookingQuoteResult, BookingVoucher, Location, Person, Space, SpaceRateRule } from '../types';

vi.mock('../lib/supabase', () => ({ requireSupabase: vi.fn() }));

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

beforeEach(() => {
  vi.clearAllMocks();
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

const owner: Person = {
  id: 'p-owner',
  organizationId: 'org-1',
  name: 'Owner',
  phone: '0901000001',
  email: 'owner@test.com',
  status: 'active',
  assignedLocationIds: [],
  roles: ['owner'],
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-01T00:00:00Z',
};

const sampleLocation: Location = {
  id: 'loc-1',
  organizationId: 'org-1',
  name: 'The 18th Place Ha Noi',
  code: 'HN',
  type: 'Villa / Homestay',
  description: 'Center villa',
  address: '18 Hang Bac',
  timezone: 'Asia/Ho_Chi_Minh',
  defaultCheckInTime: '14:00',
  defaultCheckOutTime: '12:00',
  status: 'active',
  managerIds: [],
  publicBookable: false,
  weekendDays: [5, 6],
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-01T00:00:00Z',
};

const sampleSpace: Space = {
  id: 'sp-1',
  organizationId: 'org-1',
  locationId: 'loc-1',
  name: 'Phong Deluxe 101',
  code: 'P101',
  type: 'bedroom',
  description: 'Cozy room',
  capacity: 4,
  floorZone: 'Tang 1',
  images: [],
  amenities: ['Wifi'],
  operationalStatus: 'active',
  occupancyStatus: 'vacant',
  housekeepingStatus: 'clean',
  publicBookable: true,
  nightlyRate: 900_000,
  weekendRate: 1_200_000,
  cleaningFee: 100_000,
  includedGuests: 2,
  extraGuestFee: 150_000,
  currency: 'VND',
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-01T00:00:00Z',
};

const sampleBooking: Booking = {
  id: '00000000-0000-0000-0000-000000abcdef',
  organizationId: 'org-1',
  locationId: 'loc-1',
  spaceIds: ['sp-1'],
  customer: { name: 'Le Minh', email: 'minh@test.com', phone: '0909888777' },
  guestCount: 3,
  startDateTime: '2026-12-20T07:00:00Z',
  endDateTime: '2026-12-22T05:00:00Z',
  type: 'overnight',
  source: 'website',
  bookingStatus: 'pending',
  paymentStatus: 'unpaid',
  pricing: {
    baseAmount: 2_100_000,
    extraGuestFeeTotal: 300_000,
    cleaningFee: 100_000,
    discountAmount: 200_000,
    totalAmount: 2_000_000,
    currency: 'VND',
  },
  voucherId: 'vc-1',
  voucherCode: 'WELCOME10',
  createdBy: '',
  createdAt: '2026-12-01T00:00:00Z',
  updatedAt: '2026-12-01T00:00:00Z',
};

const baseContext = (overrides: Partial<AppContextType> = {}): AppContextType => ({
  organization: { id: 'org-1', name: 'The 18th Place', code: 'the18th' },
  locations: [sampleLocation],
  spaces: [sampleSpace],
  bookings: [sampleBooking],
  bookingPayments: [],
  spaceRateRules: [],
  bookingVouchers: [],
  tasks: [],
  people: [owner],
  assets: [],
  maintenanceIssues: [],
  activityLogs: [],
  inventoryCategories: [],
  inventoryItems: [],
  stockLocations: [],
  stockBalances: [],
  stockMovements: [],
  locationInventorySettings: [],
  currentLocationId: null,
  currentUser: owner,
  activeLocation: null,
  setCurrentLocationId: vi.fn(),
  addLocation: vi.fn(async () => {}),
  updateLocation: vi.fn(async () => {}),
  addSpace: vi.fn(async () => {}),
  updateSpace: vi.fn(async () => {}),
  updateSpaceStatuses: vi.fn(async () => {}),
  createBooking: vi.fn(async () => ({ success: true })),
  updateBooking: vi.fn(async () => ({ success: true })),
  updateBookingStatus: vi.fn(async () => ({ success: true })),
  addTask: vi.fn(async () => {}),
  updateTask: vi.fn(async () => {}),
  toggleChecklistItem: vi.fn(async () => {}),
  completeTask: vi.fn(async () => {}),
  addIssue: vi.fn(async () => {}),
  updateIssueStatus: vi.fn(async () => {}),
  addAsset: vi.fn(async () => {}),
  updateAsset: vi.fn(async () => {}),
  addPerson: vi.fn(async () => {}),
  updatePerson: vi.fn(async () => {}),
  provisionStaff: vi.fn(async () => {}),
  resetStaffPassword: vi.fn(async () => {}),
  addInventoryCategory: vi.fn(async () => {}),
  addInventoryItem: vi.fn(async () => {}),
  updateInventoryItem: vi.fn(async () => {}),
  addStockLocation: vi.fn(async () => {}),
  updateStockLocation: vi.fn(async () => {}),
  recordStockMovement: vi.fn(async () => ({ success: true })),
  updateLocationInventorySetting: vi.fn(async () => {}),
  logActivity: vi.fn(async () => {}),
  ...overrides,
});

describe('Public booking pricing, vouchers & online UI integration', () => {
  it('maps pricing, weekend_days, extra guest fees, rate rules, and vouchers cleanly', () => {
    const loc = mapLocationRow({
      id: 'l1',
      organization_id: 'org-1',
      name: 'Villa HN',
      code: 'HN',
      type: 'villa',
      status: 'active',
      public_bookable: true,
      weekend_days: [5, 6, 7],
      created_at: '2026-01-01T00:00:00Z',
      updated_at: '2026-01-01T00:00:00Z',
    });
    expect(loc.publicBookable).toBe(true);
    expect(loc.weekendDays).toEqual([5, 6, 7]);

    const sp = mapSpaceRow({
      id: 's1',
      organization_id: 'org-1',
      location_id: 'l1',
      name: 'Room 1',
      code: 'R1',
      type: 'bedroom',
      capacity: 4,
      operational_status: 'active',
      occupancy_status: 'vacant',
      housekeeping_status: 'clean',
      public_bookable: true,
      nightly_rate: '800000',
      weekend_rate: '1000000',
      cleaning_fee: '120000',
      included_guests: 2,
      extra_guest_fee: '150000',
      currency: 'VND',
      created_at: '2026-01-01T00:00:00Z',
      updated_at: '2026-01-01T00:00:00Z',
    });
    expect(sp.publicBookable).toBe(true);
    expect(sp.nightlyRate).toBe(800_000);
    expect(sp.weekendRate).toBe(1_000_000);
    expect(sp.cleaningFee).toBe(120_000);
    expect(sp.includedGuests).toBe(2);
    expect(sp.extraGuestFee).toBe(150_000);
    expect(sp.currency).toBe('VND');

    const bk = mapBookingRow({
      id: 'b1',
      organization_id: 'org-1',
      location_id: 'l1',
      customer_name: 'Guest',
      guest_count: 3,
      start_at: '2026-12-01T07:00:00Z',
      end_at: '2026-12-03T05:00:00Z',
      type: 'overnight',
      source: 'website',
      booking_status: 'pending',
      payment_status: 'unpaid',
      base_amount: 1_900_000,
      cleaning_fee: 100_000,
      extra_guest_fee_total: 300_000,
      tax_amount: 0,
      discount_amount: 200_000,
      total_amount: 1_800_000,
      currency: 'VND',
      voucher_id: 'v1',
      voucher_code: 'TET2027',
      space_reservations: [{ space_id: 's1', reservation_kind: 'booking' }],
      created_at: '2026-11-01T00:00:00Z',
      updated_at: '2026-11-01T00:00:00Z',
    });
    expect(bk.pricing.extraGuestFeeTotal).toBe(300_000);
    expect(bk.voucherId).toBe('v1');
    expect(bk.voucherCode).toBe('TET2027');

    const rule = mapSpaceRateRuleRow({
      id: 'rr1',
      organization_id: 'org-1',
      location_id: 'l1',
      space_id: null,
      name: 'Tet',
      rule_type: 'holiday',
      start_date: '2027-01-28T00:00:00Z',
      end_date: '2027-02-02',
      days_of_week: [5, 6],
      adjustment_type: 'percent',
      adjustment_value: '25',
      min_nights: 2,
      allow_promotion: false,
      priority: 10,
      active: true,
      created_at: '2026-11-01T00:00:00Z',
      updated_at: '2026-11-01T00:00:00Z',
    });
    expect(rule.startDate).toBe('2027-01-28');
    expect(rule.endDate).toBe('2027-02-02');
    expect(rule.daysOfWeek).toEqual([5, 6]);
    expect(rule.adjustmentValue).toBe(25);

    const voucher = mapBookingVoucherRow({
      id: 'vc1',
      organization_id: 'org-1',
      location_id: 'l1',
      code: ' welcome10 ',
      name: 'Welcome',
      discount_type: 'percent',
      discount_value: '10',
      max_discount_amount: '300000',
      min_subtotal: '500000',
      min_nights: 1,
      valid_from: '2026-12-01',
      valid_to: '2027-01-31',
      max_uses: 50,
      used_count: 5,
      allow_on_holiday: true,
      stackable_with_promotion: false,
      active: true,
      created_at: '2026-11-01T00:00:00Z',
      updated_at: '2026-11-01T00:00:00Z',
    });
    expect(voucher.code).toBe('WELCOME10');
    expect(voucher.maxDiscountAmount).toBe(300_000);
    expect(voucher.allowOnHoliday).toBe(true);
  });

  it('calls booking settings & space pricing RPCs from SupabaseLocationActions & SupabaseSpaceActions', async () => {
    const rpc = vi.fn(async () => ({ error: null }));
    const locationRow = {
      id: 'loc-1',
      organization_id: 'org-1',
      name: 'HN',
      code: 'HN',
      type: 'villa',
      timezone: 'Asia/Ho_Chi_Minh',
      status: 'active',
      public_bookable: true,
      weekend_days: [5, 6, 7],
      created_at: '',
      updated_at: '',
    };
    const spaceRow = {
      id: 'sp-1',
      location_id: 'loc-1',
      locations: { organization_id: 'org-1' },
      name: 'Room 1',
      code: 'R1',
      type: 'bedroom',
      description: '',
      capacity: 4,
      floor_zone: 'Tang 1',
      images: [],
      amenities: [],
      operational_status: 'active',
      occupancy_status: 'vacant',
      housekeeping_status: 'clean',
      public_bookable: false,
      nightly_rate: 800_000,
      weekend_rate: 1_000_000,
      cleaning_fee: 100_000,
      included_guests: 2,
      extra_guest_fee: 150_000,
      currency: 'VND',
      created_at: '',
      updated_at: '',
    };
    const from = vi.fn((table: string) => ({
      select: () => ({
        eq: () => ({
          single: async () => ({
            data: table === 'locations' ? locationRow : spaceRow,
            error: null,
          }),
        }),
      }),
    }));
    (requireSupabase as any).mockReturnValue({ rpc, from });

    const locActions = new SupabaseLocationActions();
    await locActions.update({
      ...sampleLocation,
      publicBookable: true,
      weekendDays: [7, 5, 6, 5],
    });
    expect(rpc).toHaveBeenCalledWith('update_location_operational', expect.objectContaining({ p_location_id: 'loc-1' }));
    expect(rpc).toHaveBeenCalledWith('update_location_booking_settings', {
      p_location_id: 'loc-1',
      p_public_bookable: true,
      p_weekend_days: [5, 6, 7],
    });

    rpc.mockClear();
    const spaceActions = new SupabaseSpaceActions();
    // Updating only non-pricing field (description) should NOT invoke update_space_pricing
    await spaceActions.update({
      id: 'sp-1',
      locationId: 'loc-1',
      name: 'Room 1',
      code: 'R1',
      type: 'bedroom',
      description: 'Updated text',
      capacity: 4,
      floorZone: 'Tang 1',
      images: [],
      amenities: [],
      operationalStatus: 'active',
      occupancyStatus: 'vacant',
      housekeepingStatus: 'clean',
    });
    expect(rpc).toHaveBeenCalledWith('update_space_definition', expect.objectContaining({ p_space_id: 'sp-1' }));
    expect(rpc).not.toHaveBeenCalledWith('update_space_pricing', expect.anything());

    rpc.mockClear();
    await spaceActions.update({
      id: 'sp-1',
      locationId: 'loc-1',
      name: 'Room 1',
      code: 'R1',
      type: 'bedroom',
      description: '',
      capacity: 4,
      floorZone: 'Tang 1',
      images: [],
      amenities: [],
      operationalStatus: 'active',
      occupancyStatus: 'vacant',
      housekeepingStatus: 'clean',
      publicBookable: true,
      nightlyRate: 950_000,
    });
    expect(rpc).toHaveBeenCalledWith(
      'update_space_pricing',
      expect.objectContaining({
        p_space_id: 'sp-1',
        p_public_bookable: true,
        p_nightly_rate: 950_000,
      }),
    );
  });

  it('registers space_rate_rules and booking_vouchers in Realtime slices and localizes pricing errors', () => {
    expect(REALTIME_TABLES).toContain('space_rate_rules');
    expect(REALTIME_TABLES).toContain('booking_vouchers');
    expect(refreshScopeForTable('space_rate_rules')).toEqual(['spaceRateRules']);
    expect(refreshScopeForTable('booking_vouchers')).toEqual(['bookingVouchers']);

    expect(localizeAppError('voucher_invalid')).toBe(viLocale.messages.voucherInvalid);
    expect(localizeAppError('voucher_expired')).toBe(viLocale.messages.voucherExpired);
    expect(localizeAppError('voucher_exhausted')).toBe(viLocale.messages.voucherExhausted);
    expect(localizeAppError('voucher_min_nights')).toBe(viLocale.messages.voucherMinNights);
    expect(localizeAppError('voucher_min_subtotal')).toBe(viLocale.messages.voucherMinSubtotal);
    expect(localizeAppError('voucher_not_allowed_on_holiday')).toBe(viLocale.messages.voucherNotAllowedOnHoliday);
    expect(localizeAppError('voucher_not_stackable')).toBe(viLocale.messages.voucherNotStackable);
    expect(localizeAppError('voucher_space_mismatch')).toBe(viLocale.messages.voucherSpaceMismatch);
    expect(localizeAppError('included_guests must be between 1 and space capacity')).toBe(
      viLocale.messages.includedGuestsInvalid,
    );
    expect(localizeAppError('guest_count_exceeds_capacity')).toBe(viLocale.messages.guestCountExceedsCapacity);
    expect(localizeAppError('mixed_currency_spaces')).toBe(viLocale.messages.mixedCurrencySpaces);
    expect(localizeAppError('space_not_bookable')).toBe(viLocale.messages.spaceNotBookable);
  });

  it('edits publicBookable switch and weekendDays pills in LocationsView', async () => {
    const updateLocation = vi.fn(async () => {});
    const tree = await render(<LocationsView onOpenWorkspace={() => {}} />, baseContext({ updateLocation }));

    const editBtn = tree.root.findAllByType('button').find((b) => textOf(b).includes(viLocale.common.edit))!;
    await act(async () => editBtn.props.onClick());

    const onlineSwitch = tree.root.findByProps({ role: 'switch', 'aria-label': viLocale.screens.locations.moDatTrucTuyen });
    const sundayPill = tree.root
      .findAllByType('button')
      .find((b) => typeof b.props['aria-pressed'] === 'boolean' && textOf(b) === 'CN')!;

    await act(async () => {
      onlineSwitch.props.onClick();
      sundayPill.props.onClick();
    });

    const form = tree.root.findByType('form');
    await act(async () => form.props.onSubmit({ preventDefault() {} }));

    expect(updateLocation).toHaveBeenCalledTimes(1);
    const updatedLoc = (updateLocation.mock.calls[0] as any[])[0] as Location;
    expect(updatedLoc.publicBookable).toBe(true);
    expect(updatedLoc.weekendDays).toEqual([5, 6, 7]);
    await act(async () => tree.unmount());
  });

  it('manages space pricing, holiday/promotion rate rules, and vouchers in SpacesView tabs', async () => {
    const updateSpace = vi.fn(async () => {});
    const saveSpaceRateRule = vi.fn(async () => 'rr-new');
    const removeSpaceRateRule = vi.fn(async () => {});
    const saveBookingVoucher = vi.fn(async () => 'vc-new');
    const removeBookingVoucher = vi.fn(async () => {});

    const existingRule: SpaceRateRule = {
      id: 'rr-1',
      organizationId: 'org-1',
      locationId: 'loc-1',
      name: 'Le 30/4',
      ruleType: 'holiday',
      startDate: '2027-04-29',
      endDate: '2027-05-02',
      adjustmentType: 'percent',
      adjustmentValue: 25,
      minNights: 1,
      allowPromotion: false,
      priority: 10,
      active: true,
      createdAt: '',
      updatedAt: '',
    };

    const existingVoucher: BookingVoucher = {
      id: 'vc-1',
      organizationId: 'org-1',
      locationId: 'loc-1',
      code: 'WELCOME10',
      name: 'Chao mung',
      discountType: 'percent',
      discountValue: 10,
      maxDiscountAmount: 300_000,
      minSubtotal: 500_000,
      minNights: 1,
      usedCount: 0,
      allowOnHoliday: false,
      stackableWithPromotion: false,
      active: true,
      createdAt: '',
      updatedAt: '',
    };

    const tree = await render(
      <SpacesView />,
      baseContext({
        spaceRateRules: [existingRule],
        bookingVouchers: [existingVoucher],
        updateSpace,
        saveSpaceRateRule,
        removeSpaceRateRule,
        saveBookingVoucher,
        removeBookingVoucher,
      }),
    );

    // 1. Edit Space pricing fields
    const editSpaceBtn = tree.root.findByProps({ 'aria-label': `${viLocale.common.edit} ${sampleSpace.name}` });
    await act(async () => editSpaceBtn.props.onClick());

    const nightlyInput = tree.root.findByProps({ id: 'spaces-view-field-nightly-rate' });
    const extraGuestInput = tree.root.findByProps({ id: 'spaces-view-field-extra-guest-fee' });
    await act(async () => {
      nightlyInput.props.onChange({ target: { value: '1050000' } });
      extraGuestInput.props.onChange({ target: { value: '200000' } });
    });

    const spaceForm = tree.root.findByType('form');
    await act(async () => spaceForm.props.onSubmit({ preventDefault() {} }));

    expect(updateSpace).toHaveBeenCalledTimes(1);
    const updatedSpace = (updateSpace.mock.calls[0] as any[])[0] as Space;
    expect(updatedSpace.nightlyRate).toBe(1_050_000);
    expect(updatedSpace.extraGuestFee).toBe(200_000);

    // 2. Switch to Rate Rules tab, create promotion (positive input auto-negated)
    const rateRulesTabBtn = tree.root
      .findAllByProps({ role: 'tab' })
      .find((b) => textOf(b).includes(viLocale.screens.spaces.tabQuyTacGia))!;
    await act(async () => rateRulesTabBtn.props.onClick());

    const addRuleBtn = tree.root
      .findAllByType('button')
      .find((b) => textOf(b).includes(viLocale.screens.pricing.themQuyTac))!;
    await act(async () => addRuleBtn.props.onClick());

    const ruleName = tree.root.findByProps({ id: 'rate-rule-name' });
    const ruleType = tree.root.findByProps({ id: 'rate-rule-type' });
    const adjValue = tree.root.findByProps({ id: 'rate-rule-adj-value' });
    await act(async () => {
      ruleName.props.onChange({ target: { value: 'Giam he' } });
      ruleType.props.onChange({ target: { value: 'promotion' } });
      adjValue.props.onChange({ target: { value: '15' } });
    });
    const ruleForm = tree.root.findByType('form');
    await act(async () => ruleForm.props.onSubmit({ preventDefault() {} }));

    expect(saveSpaceRateRule).toHaveBeenCalledTimes(1);
    expect((saveSpaceRateRule.mock.calls[0] as any[])[0]).toMatchObject({
      locationId: 'loc-1',
      name: 'Giam he',
      ruleType: 'promotion',
      adjustmentType: 'percent',
      adjustmentValue: -15,
    });

    // 3. Switch to Vouchers tab and save a voucher
    const vouchersTabBtn = tree.root
      .findAllByProps({ role: 'tab' })
      .find((b) => textOf(b).includes(viLocale.screens.spaces.tabVoucher))!;
    await act(async () => vouchersTabBtn.props.onClick());

    const addVoucherBtn = tree.root
      .findAllByType('button')
      .find((b) => textOf(b).includes(viLocale.screens.pricing.themVoucher))!;
    await act(async () => addVoucherBtn.props.onClick());

    const codeInput = tree.root.findByProps({ id: 'voucher-code' });
    const voucherNameInput = tree.root.findByProps({ id: 'voucher-name' });
    await act(async () => {
      codeInput.props.onChange({ target: { value: 'tet2027' } });
      voucherNameInput.props.onChange({ target: { value: 'Uu dai Tet' } });
    });
    const voucherForm = tree.root.findByType('form');
    await act(async () => voucherForm.props.onSubmit({ preventDefault() {} }));

    expect(saveBookingVoucher).toHaveBeenCalledTimes(1);
    expect((saveBookingVoucher.mock.calls[0] as any[])[0]).toMatchObject({
      locationId: 'loc-1',
      code: 'TET2027',
      name: 'Uu dai Tet',
    });

    await act(async () => tree.unmount());
  });

  it('displays online badges/voucher/extra-guest surcharge and calculates authoritative quotes in BookingsView', async () => {
    const mockQuote: BookingQuoteResult = {
      locationId: 'loc-1',
      checkIn: '2026-12-20',
      checkOut: '2026-12-22',
      startAt: '2026-12-20T07:00:00Z',
      endAt: '2026-12-22T05:00:00Z',
      nights: 2,
      guestCount: 3,
      includedGuests: 2,
      extraGuests: 1,
      roomSubtotal: 2_100_000,
      extraGuestFeeTotal: 300_000,
      baseAmount: 2_400_000,
      cleaningFee: 100_000,
      promotionDiscount: 0,
      voucherDiscount: 250_000,
      discountAmount: 250_000,
      totalAmount: 2_250_000,
      currency: 'VND',
      voucherId: 'vc-1',
      voucherCode: 'WELCOME10',
      appliedRules: [],
      nightlyBreakdown: [],
    };

    const quoteBookingPricing = vi.fn(async () => mockQuote);
    const tree = await render(<BookingsView />, baseContext({ quoteBookingPricing }));

    const listText = textOf(tree.root);
    expect(listText).toContain(viLocale.screens.bookings.donTuWebsite);
    expect(listText).toContain('WELCOME10');
    expect(listText).toContain('300.000');

    const newBtn = tree.root.findAllByType('button').find((b) => textOf(b).includes(viLocale.bookings.newBooking))!;
    await act(async () => newBtn.props.onClick());

    const startInput = tree.root.findByProps({ id: 'bookings-view-field-3' });
    const endInput = tree.root.findByProps({ id: 'bookings-view-field-4' });
    const guestsInput = tree.root.findByProps({ id: 'bookings-view-field-8' });
    const voucherInput = tree.root.findByProps({ id: 'bookings-view-quote-voucher' });
    await act(async () => {
      startInput.props.onChange({ target: { value: '2026-12-20T14:00' } });
      endInput.props.onChange({ target: { value: '2026-12-22T12:00' } });
      guestsInput.props.onChange({ target: { value: '3' } });
      voucherInput.props.onChange({ target: { value: 'welcome10' } });
    });

    const quoteBtn = tree.root
      .findAllByType('button')
      .find((b) => textOf(b).includes(viLocale.screens.bookings.tinhTheoBangGia))!;
    await act(async () => {
      await quoteBtn.props.onClick();
    });

    expect(quoteBookingPricing).toHaveBeenCalledWith({
      locationId: 'loc-1',
      spaceIds: ['sp-1'],
      checkIn: '2026-12-20',
      checkOut: '2026-12-22',
      guestCount: 3,
      voucherCode: 'WELCOME10',
    });

    const rateInput = tree.root.findByProps({ id: 'bookings-view-field-9' });
    const cleaningInput = tree.root.findByProps({ id: 'bookings-view-field-10' });
    const discountInput = tree.root.findByProps({ id: 'bookings-view-field-12' });
    expect(rateInput.props.value).toBe(1_200_000);
    expect(cleaningInput.props.value).toBe(100_000);
    expect(discountInput.props.value).toBe(250_000);

    expect(textOf(tree.root)).toContain(viLocale.screens.bookings.chiTietBaoGia);
    await act(async () => tree.unmount());
  });
});
