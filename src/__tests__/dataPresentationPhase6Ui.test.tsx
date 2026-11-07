import { shortCode } from '../services/displayCodes';
import React from 'react';
import { act, create, type ReactTestInstance, type ReactTestRenderer } from 'react-test-renderer';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { AppContext, type AppContextType } from '../context/AppContext';
import { CalendarView } from '../components/views/CalendarView';

const originalWindow = (globalThis as any).window;
const originalDocument = (globalThis as any).document;
const originalAct = (globalThis as any).IS_REACT_ACT_ENVIRONMENT;

beforeAll(() => {
  (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
  (globalThis as any).window = { addEventListener() {}, removeEventListener() {} };
  (globalThis as any).document = { body: { style: {} } };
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

const location = {
  id: 'loc-a', organizationId: 'org-1', name: 'Location A', code: 'A', timezone: 'Asia/Ho_Chi_Minh',
  status: 'active', managerIds: [], defaultCheckInTime: '14:00', defaultCheckOutTime: '12:00',
} as any;
const owner = {
  id: 'owner', organizationId: 'org-1', name: 'Owner', email: '', phone: '', status: 'active',
  roles: ['owner'], assignedLocationIds: [], createdAt: '', updatedAt: '',
} as any;
const space = {
  id: 'space-a', organizationId: 'org-1', locationId: 'loc-a', name: 'Phòng A', code: 'A1', type: 'bedroom',
  description: '', capacity: 2, images: [], amenities: [], operationalStatus: 'active', occupancyStatus: 'vacant',
  housekeepingStatus: 'clean', createdAt: '', updatedAt: '',
} as any;

function booking(name: string, note: string) {
  const now = Date.now();
  return {
    id: 'booking-a', organizationId: 'org-1', locationId: 'loc-a', spaceIds: ['space-a'],
    customer: { name, email: 'guest@example.test', phone: '0900', identification: '' }, guestCount: 2,
    startDateTime: new Date(now - 60 * 60 * 1000).toISOString(),
    endDateTime: new Date(now + 24 * 60 * 60 * 1000).toISOString(),
    type: 'overnight', source: 'direct', bookingStatus: 'confirmed', paymentStatus: 'unpaid',
    pricing: { baseAmount: 1000, cleaningFee: 0, totalAmount: 1000, currency: 'VND' },
    depositAmount: 0, notes: note, specialRequests: '', createdBy: 'owner', createdAt: '', updatedAt: '',
  } as any;
}

function context(bookings: any[]): AppContextType {
  return {
    organization: { id: 'org-1', name: 'Org', code: 'ORG' }, currentUser: owner,
    locations: [location], activeLocation: location, currentLocationId: 'loc-a',
    spaces: [space], bookings, tasks: [], people: [owner], assets: [], maintenanceIssues: [], activityLogs: [],
    inventoryCategories: [], inventoryItems: [], stockLocations: [], stockBalances: [], stockMovements: [],
    locationInventorySettings: [], setCurrentLocationId: vi.fn(),
  } as unknown as AppContextType;
}

function textOf(node: ReactTestInstance): string {
  return node.children.map((child) => typeof child === 'string' ? child : textOf(child)).join('');
}

function bookingButton(tree: ReactTestRenderer, name: string): ReactTestInstance {
  const button = tree.root.findAllByType('button').find((candidate) => textOf(candidate).includes(name));
  if (!button) throw new Error(`Booking button not found: ${name}`);
  return button;
}

describe('Phase 6 selected-entity convergence', () => {
  it('keeps an open Calendar Booking detail resolved from the latest provider snapshot and drops an inaccessible record', async () => {
    let tree!: ReactTestRenderer;
    await act(async () => {
      tree = create(<AppContext.Provider value={context([booking('Guest Original', 'old note')])}><CalendarView /></AppContext.Provider>);
    });

    await act(async () => bookingButton(tree, 'Guest Original').props.onClick());
    expect(textOf(tree.root)).toContain('old note');

    await act(async () => {
      tree.update(<AppContext.Provider value={context([booking('Guest Canonical', 'canonical refreshed')])}><CalendarView /></AppContext.Provider>);
    });
    expect(textOf(tree.root)).toContain(`Đặt phòng #${shortCode('booking-a')}: Guest Canonical`);
    expect(textOf(tree.root)).toContain('canonical refreshed');
    expect(textOf(tree.root)).not.toContain('old note');

    await act(async () => {
      tree.update(<AppContext.Provider value={context([])}><CalendarView /></AppContext.Provider>);
    });
    expect(tree.root.findAllByProps({ role: 'dialog' })).toHaveLength(0);

    await act(async () => tree.unmount());
  });
});
