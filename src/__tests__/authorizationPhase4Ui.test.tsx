import React from 'react';
import { act, create, type ReactTestInstance, type ReactTestRenderer } from 'react-test-renderer';
import { afterAll, beforeAll, describe, expect, it, vi as mock } from 'vitest';
import { AppContext, type AppContextType } from '../context/AppContext';
import { AppShell } from '../components/layout/AppShell';
import { PeopleDirectoryView } from '../components/views/PeopleDirectoryView';
import { vi } from '../locales/vi';
import type { MaintenanceIssue, Person, PersonRole } from '../types';
import {
  canAccessAppView,
  canAssignTaskAtLocation,
  canCloseMaintenance,
  canManageInventoryCatalog,
  canManagePeopleAccess,
  canRecordStockMovementType,
  getLocationNavigationViews,
  getPrimaryNavigationViews,
  resolveAuthorizedAppView,
} from '../services/permissionService';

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

const locations = [
  { id: 'loc-a', organizationId: 'org', name: 'Location A', code: 'A', timezone: 'Asia/Ho_Chi_Minh', active: true },
  { id: 'loc-b', organizationId: 'org', name: 'Location B', code: 'B', timezone: 'Asia/Ho_Chi_Minh', active: true },
] as any[];

function person(roles: PersonRole[], assignedLocationIds = ['loc-a']): Person {
  return {
    id: `person-${roles.join('-')}`,
    organizationId: 'org',
    name: roles.join(' + '),
    email: `${roles.join('-')}@example.test`,
    phone: '',
    roles,
    assignedLocationIds,
    status: 'active',
    createdAt: '2026-09-11T00:00:00.000Z',
    updatedAt: '2026-09-11T00:00:00.000Z',
  } as unknown as Person;
}

function contextFor(currentUser: Person, currentLocationId: string | null = null, people: Person[] = [currentUser]): AppContextType {
  return {
    organization: { id: 'org', name: 'The 18th Place', code: '18P' },
    currentUser,
    locations,
    currentLocationId,
    activeLocation: currentLocationId ? locations.find((location) => location.id === currentLocationId) ?? null : null,
    setCurrentLocationId: mock.fn(),
    people,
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

function navigationLabels(tree: ReactTestRenderer, ariaLabel: string): string[] {
  const nav = tree.root.findAllByType('nav').find((candidate) => candidate.props['aria-label'] === ariaLabel);
  if (!nav) throw new Error(`Navigation not found: ${ariaLabel}`);
  return nav.findAllByType('button').map(textOf);
}

describe('Authorization Phase 4 role-aware UI projection', () => {
  it.each([
    ['owner', ['today','locations','spaces','calendar','bookings','tasks','maintenance','assets','inventory','finance','people','activity']],
    ['admin', ['today','locations','spaces','calendar','bookings','tasks','maintenance','assets','inventory','finance','people','activity']],
    ['location_manager', ['today','locations','spaces','calendar','bookings','tasks','maintenance','assets','inventory','finance','people','activity']],
    ['reception', ['today','spaces','calendar','bookings','tasks','maintenance','inventory','people']],
    ['housekeeping', ['today','spaces','calendar','tasks','maintenance','inventory','people']],
    ['maintenance', ['today','spaces','calendar','tasks','maintenance','assets','inventory','people']],
    ['security', ['today','spaces','calendar','tasks','maintenance','inventory','people']],
    ['accountant', ['today','assets','inventory','finance','people','activity']],
    ['collaborator', ['today','tasks','inventory','people']],
  ] as Array<[PersonRole, string[]]>)('projects the primary navigation for %s from supported workflows', (role, expected) => {
    expect(getPrimaryNavigationViews(person([role]))).toEqual(expected);
  });

  it.each([
    ['owner', ['loc_overview','loc_spaces','loc_bookings','loc_calendar','loc_tasks','loc_maintenance','loc_assets','loc_inventory','loc_finance','loc_people','loc_activity']],
    ['admin', ['loc_overview','loc_spaces','loc_bookings','loc_calendar','loc_tasks','loc_maintenance','loc_assets','loc_inventory','loc_finance','loc_people','loc_activity']],
    ['location_manager', ['loc_overview','loc_spaces','loc_bookings','loc_calendar','loc_tasks','loc_maintenance','loc_assets','loc_inventory','loc_finance','loc_people','loc_activity']],
    ['reception', ['loc_overview','loc_spaces','loc_bookings','loc_calendar','loc_tasks','loc_maintenance','loc_inventory','loc_people']],
    ['housekeeping', ['loc_overview','loc_spaces','loc_calendar','loc_tasks','loc_maintenance','loc_inventory','loc_people']],
    ['maintenance', ['loc_overview','loc_spaces','loc_calendar','loc_tasks','loc_maintenance','loc_assets','loc_inventory','loc_people']],
    ['security', ['loc_overview','loc_spaces','loc_calendar','loc_tasks','loc_maintenance','loc_inventory','loc_people']],
    ['accountant', ['loc_overview','loc_assets','loc_inventory','loc_finance','loc_people','loc_activity']],
    ['collaborator', ['loc_overview','loc_tasks','loc_inventory','loc_people']],
  ] as Array<[PersonRole, string[]]>)('projects the assigned-Location navigation for %s', (role, expected) => {
    expect(getLocationNavigationViews(person([role]), 'loc-a')).toEqual(expected);
  });

  it('keeps the required multi-role unions additive without scope expansion', () => {
    const managerAccountant = person(['location_manager', 'accountant']);
    expect(canAccessAppView(managerAccountant, 'loc_inventory', 'loc-a')).toBe(true);
    expect(canAccessAppView(managerAccountant, 'loc_inventory', 'loc-b')).toBe(false);
    expect(canManageInventoryCatalog(managerAccountant)).toBe(false);

    const receptionAccountant = person(['reception', 'accountant']);
    expect(canAccessAppView(receptionAccountant, 'bookings')).toBe(true);
    expect(canAccessAppView(receptionAccountant, 'assets')).toBe(true);
    expect(canAccessAppView(receptionAccountant, 'finance')).toBe(true);
    expect(canRecordStockMovementType(receptionAccountant, 'loc-a', 'consumption')).toBe(true);
    expect(canRecordStockMovementType(receptionAccountant, 'loc-a', 'stock_in')).toBe(false);

    const maintenanceAccountant = person(['maintenance', 'accountant']);
    expect(canAccessAppView(maintenanceAccountant, 'assets')).toBe(true);
    expect(canAccessAppView(maintenanceAccountant, 'bookings')).toBe(false);
    expect(canRecordStockMovementType(maintenanceAccountant, 'loc-a', 'adjustment_in')).toBe(false);

    const receptionMaintenance = person(['reception', 'maintenance']);
    expect(canAccessAppView(receptionMaintenance, 'bookings')).toBe(true);
    expect(canAccessAppView(receptionMaintenance, 'assets')).toBe(true);
    expect(canAccessAppView(receptionMaintenance, 'activity')).toBe(false);
    expect(canAssignTaskAtLocation(receptionMaintenance, 'loc-a')).toBe(false);
    expect(canRecordStockMovementType(receptionMaintenance, 'loc-a', 'transfer')).toBe(false);
    const resolvedIssue = {
      id: 'issue', locationId: 'loc-a', status: 'resolved', assignedTo: receptionMaintenance.id,
    } as unknown as MaintenanceIssue;
    expect(canCloseMaintenance(receptionMaintenance, resolvedIssue)).toBe(false);
  });

  it('fails stale/restored screen state closed after role or Location revocation', () => {
    const reception = person(['reception']);
    const accountant = person(['accountant']);
    const unassignedAccountant = person(['accountant'], []);

    expect(resolveAuthorizedAppView(reception, 'bookings', null)).toBe('bookings');
    expect(resolveAuthorizedAppView(accountant, 'bookings', null)).toBe('today');
    expect(resolveAuthorizedAppView(reception, 'loc_bookings', 'loc-a')).toBe('loc_bookings');
    expect(resolveAuthorizedAppView(accountant, 'loc_bookings', 'loc-a')).toBe('loc_overview');
    expect(resolveAuthorizedAppView(reception, 'loc_bookings', 'loc-b')).toBe('today');
    expect(resolveAuthorizedAppView(unassignedAccountant, 'loc_inventory', 'loc-a')).toBe('today');
    expect(resolveAuthorizedAppView(accountant, 'not-a-view', null)).toBe('today');
  });

  it('renders the same role-aware primary projection in desktop and mobile navigation', async () => {
    const accountant = person(['accountant']);
    const tree = await render(
      <AppShell currentTab="today" onSelectTab={() => {}}><div>content</div></AppShell>,
      contextFor(accountant)
    );

    const desktop = navigationLabels(tree, 'Điều hướng chính');
    expect(desktop).toEqual([vi.nav.today, vi.nav.assets, vi.nav.inventory, vi.nav.finance, vi.nav.people, vi.nav.activity]);
    expect(desktop).not.toContain(vi.nav.bookings);
    expect(desktop).not.toContain(vi.nav.spaces);

    const openMenu = tree.root.findByProps({ 'aria-label': 'Mở menu chính' });
    await act(async () => openMenu.props.onClick());
    expect(navigationLabels(tree, 'Điều hướng chính trên di động')).toEqual(desktop);

    await act(async () => tree.unmount());
  });

  it('renders only permitted Location tabs for an operational role', async () => {
    const housekeeping = person(['housekeeping']);
    const tree = await render(
      <AppShell currentTab="loc_overview" onSelectTab={() => {}}><div>content</div></AppShell>,
      contextFor(housekeeping, 'loc-a')
    );

    expect(navigationLabels(tree, 'Điều hướng chính')).toEqual([
      vi.nav.locationOverview,
      vi.nav.spaces,
      vi.nav.calendar,
      vi.nav.tasks,
      vi.nav.maintenance,
      vi.nav.inventory,
      vi.nav.people,
    ]);

    await act(async () => tree.unmount());
  });

  it('keeps People useful as a rendered read-only directory without access administration', async () => {
    const self = person(['housekeeping']);
    const coworker = {
      ...person(['reception']),
      id: 'coworker',
      name: 'Reception coworker',
      email: '',
      phone: '',
      roles: [],
      assignedLocationIds: ['loc-a'],
    } as Person;
    const tree = await render(<PeopleDirectoryView />, contextFor(self, 'loc-a', [self, coworker]));
    const rendered = textOf(tree.root);

    expect(rendered).toContain('Danh bạ vận hành');
    expect(rendered).toContain('Reception coworker');
    expect(rendered).not.toContain('Chỉnh sửa hồ sơ & vai trò');
    expect(rendered).not.toContain('Cấp tài khoản');
    expect(tree.root.findAllByType('button')).toHaveLength(0);
    expect(canManagePeopleAccess(self)).toBe(false);
    expect(canManagePeopleAccess(person(['owner']))).toBe(true);

    await act(async () => tree.unmount());
  });
});