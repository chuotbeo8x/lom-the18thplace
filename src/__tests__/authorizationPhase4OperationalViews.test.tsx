import React from 'react';
import { act, create, type ReactTestInstance, type ReactTestRenderer } from 'react-test-renderer';
import { describe, expect, it, vi as mock } from 'vitest';
import { AppContext, type AppContextType } from '../context/AppContext';
import { OperationalTodayView } from '../components/views/OperationalTodayView';
import { OperationalSpacesView } from '../components/views/OperationalSpacesView';
import { SearchableSelect } from '../components/common/SearchableSelect';
import { vi } from '../locales/vi';
import type { Person, PersonRole } from '../types';

function person(role: PersonRole): Person {
  return {
    id: `${role}-person`,
    organizationId: 'org',
    name: role,
    email: `${role}@example.test`,
    phone: '',
    roles: [role],
    assignedLocationIds: ['loc-a'],
    status: 'active',
    createdAt: '2026-09-11T00:00:00.000Z',
    updatedAt: '2026-09-11T00:00:00.000Z',
  } as unknown as Person;
}

const location = {
  id: 'loc-a',
  organizationId: 'org',
  name: 'Location A',
  code: 'A',
  address: '1 Test Street',
  timezone: 'Asia/Ho_Chi_Minh',
} as any;

const space = {
  id: 'space-a',
  organizationId: 'org',
  locationId: 'loc-a',
  name: 'Room A',
  code: 'ROOM-A',
  type: 'bedroom',
  description: '',
  capacity: 2,
  floorZone: 'Tầng 1',
  images: [],
  amenities: [],
  operationalStatus: 'active',
  occupancyStatus: 'vacant',
  housekeepingStatus: 'dirty',
} as any;

function contextFor(currentUser: Person, overrides: Partial<AppContextType> = {}): AppContextType {
  return {
    organization: { id: 'org', name: 'The 18th Place', code: '18P' },
    currentUser,
    locations: [location],
    currentLocationId: null,
    activeLocation: null,
    setCurrentLocationId: mock.fn(),
    tasks: [],
    maintenanceIssues: [],
    spaces: [space],
    inventoryItems: [{ id: 'item', name: 'Towel' } as any],
    people: [currentUser],
    updateSpaceStatuses: mock.fn(async () => undefined),
    ...overrides,
  } as unknown as AppContextType;
}

async function render(node: React.ReactNode, value: AppContextType): Promise<ReactTestRenderer> {
  let tree!: ReactTestRenderer;
  await act(async () => {
    tree = create(<AppContext.Provider value={value}>{node}</AppContext.Provider>);
  });
  return tree;
}

function textOf(node: ReactTestInstance): string {
  return node.children.map((child) => typeof child === 'string' ? child : textOf(child)).join('');
}

function buttonTexts(tree: ReactTestRenderer): string[] {
  return tree.root.findAllByType('button').map(textOf);
}

describe('Authorization Phase 4 restricted operational views', () => {
  it('exposes authorized Finance/Asset/Inventory/People views without Booking/Task/Maintenance controls to Accountant', async () => {
    const tree = await render(
      <OperationalTodayView onNavigate={() => {}} />,
      contextFor(person('accountant'))
    );

    const buttons = buttonTexts(tree).join(' | ');
    expect(buttons).toContain(vi.nav.assets);
    expect(buttons).toContain(vi.nav.inventory);
    expect(buttons).toContain(vi.nav.finance);
    expect(buttons).toContain(vi.nav.people);
    expect(buttons).not.toContain(vi.nav.bookings);
    expect(buttons).not.toContain(vi.nav.spaces);
    expect(buttons).not.toContain(vi.nav.calendar);
    expect(buttons).not.toContain(vi.nav.tasks);
    expect(buttons).not.toContain(vi.nav.maintenance);
    expect(textOf(tree.root)).toContain('Tài chính');

    await act(async () => tree.unmount());
  });

  it('keeps Housekeeping Space workflow operational without structural controls', async () => {
    const updateSpaceStatuses = mock.fn(async () => undefined);
    const tree = await render(
      <OperationalSpacesView />,
      contextFor(person('housekeeping'), {
        currentLocationId: 'loc-a',
        activeLocation: location,
        updateSpaceStatuses,
      })
    );

    const rendered = textOf(tree.root);
    expect(rendered).toContain('Room A');
    expect(rendered).toContain('Trạng thái vệ sinh');
    expect(rendered).not.toContain('Thêm không gian');
    expect(rendered).not.toContain('Chỉnh sửa');

    const housekeepingSelect = tree.root.findAllByType(SearchableSelect)[0];
    expect(housekeepingSelect).toBeTruthy();
    await act(async () => housekeepingSelect.props.onChange('clean'));
    expect(updateSpaceStatuses).toHaveBeenCalledWith('space-a', undefined, undefined, 'clean');

    await act(async () => tree.unmount());
  });

  it('keeps Security Space context read-only', async () => {
    const updateSpaceStatuses = mock.fn(async () => undefined);
    const tree = await render(
      <OperationalSpacesView />,
      contextFor(person('security'), {
        currentLocationId: 'loc-a',
        activeLocation: location,
        updateSpaceStatuses,
      })
    );

    expect(textOf(tree.root)).toContain('Room A');
    expect(textOf(tree.root)).not.toContain('Trạng thái vệ sinh');
    expect(tree.root.findAllByType(SearchableSelect)).toHaveLength(0);
    expect(tree.root.findAllByType('button')).toHaveLength(0);
    expect(updateSpaceStatuses).not.toHaveBeenCalled();

    await act(async () => tree.unmount());
  });
});