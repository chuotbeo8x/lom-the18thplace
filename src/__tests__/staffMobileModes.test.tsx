import React from 'react';
import { act, create, type ReactTestInstance, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi as mockVi } from 'vitest';
import { MainRouter, preloadViews } from '../App';
import { AppShell } from '../components/layout/AppShell';
import { OperationalTodayView } from '../components/views/OperationalTodayView';
import { AppContext, type AppContextType } from '../context/AppContext';
import { vi } from '../locales/vi';
import {
  getStaffBottomNavItems,
  getStaffMobileMode,
  shouldUseReceptionShiftOverview,
} from '../services/staffMobileMode';
import type { Location, MaintenanceIssue, Person, PersonRole, Space, Task } from '../types';

const originalWindow = globalThis.window;
const originalDocument = globalThis.document;
const originalAct = (globalThis as any).IS_REACT_ACT_ENVIRONMENT;

beforeAll(async () => {
  await preloadViews();
});

let mountedTree: ReactTestRenderer | undefined;

beforeEach(() => {
  (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
  (globalThis as any).window = new EventTarget();
  (globalThis as any).document = { body: { style: { overflow: '' } } };
});

afterEach(async () => {
  await act(async () => {
    mountedTree?.unmount();
  });
  mountedTree = undefined;
  for (const [key, value] of [
    ['window', originalWindow],
    ['document', originalDocument],
    ['IS_REACT_ACT_ENVIRONMENT', originalAct],
  ]) {
    if (value === undefined) delete (globalThis as any)[key];
    else (globalThis as any)[key] = value;
  }
});

const stamp = '2026-12-06T09:00:00.000Z';

function makePerson(roles: PersonRole[], assignedLocationIds = ['loc-a'], id = 'actor-1'): Person {
  return {
    id,
    organizationId: 'org-1',
    name: `User ${roles.join('+')}`,
    email: `${id}@example.test`,
    phone: '0900000001',
    roles,
    assignedLocationIds,
    status: 'active',
    createdAt: stamp,
    updatedAt: stamp,
  };
}

const locationA: Location = {
  id: 'loc-a',
  organizationId: 'org-1',
  name: 'Villa A',
  code: 'VA',
  type: 'Villa / Homestay',
  description: '',
  address: '10 Test Street',
  timezone: 'Asia/Ho_Chi_Minh',
  defaultCheckInTime: '14:00',
  defaultCheckOutTime: '12:00',
  status: 'active',
  managerIds: [],
  createdAt: stamp,
  updatedAt: stamp,
};

function makeContext(currentUser: Person, overrides: Partial<AppContextType> = {}): AppContextType {
  return {
    organization: { id: 'org-1', name: 'The 18th Place', code: '18P' },
    locations: [locationA],
    currentLocationId: 'loc-a',
    activeLocation: locationA,
    setCurrentLocationId: mockVi.fn(),
    currentUser,
    spaces: [],
    bookings: [],
    bookingPayments: [],
    spaceRateRules: [],
    bookingVouchers: [],
    tasks: [],
    people: [currentUser],
    assets: [],
    maintenanceIssues: [],
    activityLogs: [],
    inventoryCategories: [],
    inventoryItems: [],
    stockLocations: [],
    stockBalances: [],
    stockMovements: [],
    locationInventorySettings: [],
    updateSpaceStatuses: mockVi.fn(async () => undefined),
    toggleChecklistItem: mockVi.fn(async () => undefined),
    completeTask: mockVi.fn(async () => undefined),
    addIssue: mockVi.fn(async () => undefined),
    updateIssueStatus: mockVi.fn(async () => undefined),
    updateBookingStatus: mockVi.fn(async () => ({ success: true })),
    ...overrides,
  } as unknown as AppContextType;
}

async function renderWithContext(node: React.ReactNode, value: AppContextType): Promise<ReactTestRenderer> {
  await act(async () => {
    mountedTree = create(<AppContext.Provider value={value}>{node}</AppContext.Provider>);
  });
  return mountedTree!;
}

function textOf(node: ReactTestInstance): string {
  return node.children.map((child) => (typeof child === 'string' ? child : textOf(child))).join('');
}

function findButton(tree: ReactTestRenderer, labelPart: string): ReactTestInstance | undefined {
  return tree.root.findAllByType('button').find((button) => textOf(button).includes(labelPart));
}

describe('Staff Mobile Modes (Basic Field Staff + Reception Shift)', () => {
  it('resolves mobile modes and bottom navigation items accurately across all 9 roles and multi-role combinations', () => {
    for (const nonMobileRole of ['owner', 'admin', 'location_manager', 'accountant'] as PersonRole[]) {
      const staff = makePerson([nonMobileRole]);
      expect(getStaffMobileMode(staff)).toBe('none');
      expect(shouldUseReceptionShiftOverview(staff)).toBe(false);
      expect(getStaffBottomNavItems(staff, 'loc-a')).toEqual({
        mode: 'none',
        tabs: [],
        hasMoreDrawer: false,
      });
    }

    expect(getStaffMobileMode(makePerson(['reception']))).toBe('reception_shift');
    expect(shouldUseReceptionShiftOverview(makePerson(['reception']))).toBe(true);
    expect(getStaffBottomNavItems(makePerson(['reception']), 'loc-a')).toEqual({
      mode: 'reception_shift',
      tabs: ['loc_overview', 'loc_bookings', 'loc_calendar', 'loc_tasks'],
      hasMoreDrawer: true,
    });

    expect(getStaffBottomNavItems(makePerson(['housekeeping']), 'loc-a')).toEqual({
      mode: 'field_basic',
      tabs: ['loc_overview', 'loc_tasks', 'loc_spaces', 'loc_maintenance'],
      hasMoreDrawer: true,
    });

    expect(getStaffBottomNavItems(makePerson(['maintenance']), null)).toEqual({
      mode: 'field_basic',
      tabs: ['today', 'maintenance', 'tasks', 'assets'],
      hasMoreDrawer: true,
    });

    expect(getStaffBottomNavItems(makePerson(['security']), 'loc-a')).toEqual({
      mode: 'field_basic',
      tabs: ['loc_overview', 'loc_tasks', 'loc_spaces', 'loc_maintenance'],
      hasMoreDrawer: true,
    });

    expect(getStaffBottomNavItems(makePerson(['collaborator']), 'loc-a')).toEqual({
      mode: 'field_basic',
      tabs: ['loc_overview', 'loc_tasks', 'loc_inventory', 'loc_people'],
      hasMoreDrawer: false,
    });

    // Combined operational roles preserve additive scope while elevating Reception when paired with Housekeeping
    const comboReception = makePerson(['reception', 'housekeeping']);
    expect(getStaffMobileMode(comboReception)).toBe('reception_shift');
    expect(getStaffBottomNavItems(comboReception, 'loc-a').tabs).toEqual([
      'loc_overview',
      'loc_bookings',
      'loc_calendar',
      'loc_tasks',
    ]);

    // Management overrides stay full web mode even if combined with reception
    const managerPlusReception = makePerson(['location_manager', 'reception']);
    expect(getStaffMobileMode(managerPlusReception)).toBe('none');
  });

  it('renders mobile bottom tab bar only for staff mobile roles and toggles the offline banner on connectivity events', async () => {
    const ownerTree = await renderWithContext(
      <AppShell currentTab="today" onSelectTab={() => {}}><div>content</div></AppShell>,
      makeContext(makePerson(['owner']), { currentLocationId: null, activeLocation: null }),
    );
    expect(
      ownerTree.root.findAllByType('nav').some((nav) => nav.props['aria-label'] === vi.shell.mobileBottomNav),
    ).toBe(false);

    const hkTree = await renderWithContext(
      <AppShell currentTab="loc_overview" onSelectTab={() => {}}><div>content</div></AppShell>,
      makeContext(makePerson(['housekeeping'])),
    );
    const bottomNav = hkTree.root
      .findAllByType('nav')
      .find((nav) => nav.props['aria-label'] === vi.shell.mobileBottomNav);
    expect(bottomNav).toBeDefined();
    expect(bottomNav!.findAllByType('button').map(textOf)).toEqual([
      vi.mobileTabs.loc_overview,
      vi.mobileTabs.loc_tasks,
      vi.mobileTabs.loc_spaces,
      vi.mobileTabs.loc_maintenance,
      vi.shell.moreMenu,
    ]);

    // Collaborator fits entirely into the 4 bottom tabs and has no redundant More button
    const collabTree = await renderWithContext(
      <AppShell currentTab="loc_overview" onSelectTab={() => {}}><div>content</div></AppShell>,
      makeContext(makePerson(['collaborator'])),
    );
    const collabNav = collabTree.root
      .findAllByType('nav')
      .find((nav) => nav.props['aria-label'] === vi.shell.mobileBottomNav);
    expect(collabNav!.findAllByType('button').map(textOf)).toEqual([
      vi.mobileTabs.loc_overview,
      vi.mobileTabs.loc_tasks,
      vi.mobileTabs.loc_inventory,
      vi.mobileTabs.loc_people,
    ]);

    // Offline banner reflects browser offline/online transitions
    expect(textOf(collabTree.root)).not.toContain(vi.shell.offlineBanner);
    await act(async () => {
      window.dispatchEvent(new Event('offline'));
    });
    expect(textOf(collabTree.root)).toContain(vi.shell.offlineBanner);
    await act(async () => {
      window.dispatchEvent(new Event('online'));
    });
    expect(textOf(collabTree.root)).not.toContain(vi.shell.offlineBanner);
  });

  it('routes single-location reception loc_overview directly to TodayView while keeping LocationOverview for managers', async () => {
    const reception = makePerson(['reception']);
    const receptionTree = await renderWithContext(
      <MainRouter initialTab="loc_overview" />,
      makeContext(reception),
    );
    const receptionText = textOf(receptionTree.root);
    expect(receptionText).toContain(vi.shell.receptionModeBadge);
    expect(receptionText).toContain(vi.today.quickBooking);
    expect(receptionText).toContain(vi.today.reportIssueQuick);

    const manager = makePerson(['location_manager']);
    const managerTree = await renderWithContext(
      <MainRouter initialTab="loc_overview" />,
      makeContext(manager),
    );
    const managerText = textOf(managerTree.root);
    expect(managerText).not.toContain(vi.shell.receptionModeBadge);
    expect(managerText).toContain(vi.locationOverview.arrivalsToday);
  });

  it('supports 1-tap task checklist completion, standalone room cleaning, turnover modal launch, and quick issue reporting for Housekeeping', async () => {
    const hk = makePerson(['housekeeping'], ['loc-a'], 'p-hk');
    const dueIso = new Date().toISOString();
    const standaloneTask: Task = {
      id: 't-std',
      organizationId: 'org-1',
      locationId: 'loc-a',
      spaceId: 'sp-clean',
      title: 'Lau kinh phong khach',
      description: 'Dung khan sach',
      type: 'housekeeping',
      priority: 'normal',
      status: 'in_progress',
      assignedTo: 'p-hk',
      dueAt: dueIso,
      checklist: [{ id: 'chk-1', text: 'Kiem tra ban', completed: true }],
      createdAt: stamp,
      updatedAt: stamp,
    };
    const turnoverTask: Task = {
      id: 't-turn',
      organizationId: 'org-1',
      locationId: 'loc-a',
      spaceId: 'sp-turn',
      bookingId: 'bk-out',
      systemKey: 'booking_post_checkout',
      title: 'Don tra phong Villa 2',
      description: 'Turnover',
      type: 'housekeeping',
      priority: 'high',
      status: 'todo',
      assignedTo: 'p-hk',
      dueAt: new Date(Date.now() + 86400000).toISOString(),
      checklist: [{ id: 'chk-t1', text: 'Thay ga goi', completed: false }],
      createdAt: stamp,
      updatedAt: stamp,
    };
    const cleanableSpace: Space = {
      id: 'sp-clean',
      organizationId: 'org-1',
      locationId: 'loc-a',
      name: 'Phong 101',
      code: 'P101',
      type: 'bedroom',
      description: '',
      capacity: 2,
      images: [],
      amenities: [],
      operationalStatus: 'active',
      occupancyStatus: 'vacant',
      housekeepingStatus: 'dirty',
      createdAt: stamp,
      updatedAt: stamp,
    };
    const turnoverSpace: Space = {
      ...cleanableSpace,
      id: 'sp-turn',
      name: 'Phong 102',
      code: 'P102',
    };
    const checkedOutBooking = {
      id: 'bk-out',
      organizationId: 'org-1',
      locationId: 'loc-a',
      spaceIds: ['sp-turn'],
      bookingStatus: 'checked_out',
      paymentStatus: 'paid',
      startDateTime: stamp,
      endDateTime: stamp,
      guestCount: 2,
      type: 'overnight',
      customer: { name: 'Guest', email: '', phone: '' },
      pricing: { totalAmount: 0, currency: 'VND' },
      createdAt: stamp,
      updatedAt: stamp,
    } as any;

    const toggleChecklistItem = mockVi.fn(async () => undefined);
    const completeTask = mockVi.fn(async () => undefined);
    const updateSpaceStatuses = mockVi.fn(async () => undefined);
    const addIssue = mockVi.fn(async () => undefined);

    const tree = await renderWithContext(
      <OperationalTodayView onNavigate={() => {}} />,
      makeContext(hk, {
        spaces: [cleanableSpace, turnoverSpace],
        tasks: [standaloneTask, turnoverTask],
        bookings: [checkedOutBooking],
        toggleChecklistItem,
        completeTask,
        updateSpaceStatuses,
        addIssue,
      }),
    );

    // 1. Open inline task work modal directly from task row and complete task
    const taskBtn = findButton(tree, 'Lau kinh phong khach');
    expect(taskBtn).toBeDefined();
    await act(async () => {
      taskBtn!.props.onClick();
    });
    expect(tree.root.findByProps({ role: 'dialog' })).toBeDefined();

    const checkbox = tree.root.findByProps({ type: 'checkbox' });
    await act(async () => {
      checkbox.props.onChange();
    });
    expect(toggleChecklistItem).toHaveBeenCalledWith('t-std', 'chk-1');

    const finalizeBtn = findButton(tree, vi.tasks.finalize);
    expect(finalizeBtn).toBeDefined();
    await act(async () => {
      finalizeBtn!.props.onClick();
    });
    expect(completeTask).toHaveBeenCalledWith('t-std', '');

    // 2. Standalone dirty room has 1-tap markCleanQuick; turnover room opens turnover modal
    const markCleanBtn = findButton(tree, vi.myWork.markCleanQuick);
    expect(markCleanBtn).toBeDefined();
    await act(async () => {
      markCleanBtn!.props.onClick();
    });
    expect(updateSpaceStatuses).toHaveBeenCalledWith('sp-clean', undefined, undefined, 'clean');

    const openTurnoverBtn = findButton(tree, vi.myWork.openTurnoverTask);
    expect(openTurnoverBtn).toBeDefined();
    await act(async () => {
      openTurnoverBtn!.props.onClick();
    });
    expect(textOf(tree.root.findByProps({ role: 'dialog' }))).toContain('Don tra phong Villa 2');
    await act(async () => {
      findButton(tree, vi.common.cancel)!.props.onClick();
    });

    // 3. Quick issue report modal submits directly without leaving Today
    await act(async () => {
      findButton(tree, vi.myWork.reportIssueQuick)!.props.onClick();
    });
    const descArea = tree.root.findByProps({ id: 'op-today-report-description' });
    await act(async () => {
      descArea.props.onChange({ target: { value: 'Den hanh lang hong' } });
    });
    const form = tree.root.findByType('form');
    await act(async () => {
      form.props.onSubmit({ preventDefault() {} });
    });
    expect(addIssue).toHaveBeenCalledWith(
      expect.objectContaining({
        organizationId: 'org-1',
        locationId: 'loc-a',
        severity: 'normal',
        description: 'Den hanh lang hong',
        status: 'reported',
      }),
      expect.objectContaining({ clientRequestId: expect.any(String) }),
    );
  });

  it('supports Maintenance issue start/resolve on OperationalTodayView and hides unauthorized controls from Security and Collaborator', async () => {
    const maint = makePerson(['maintenance'], ['loc-a'], 'p-maint');
    const assignedIssue: MaintenanceIssue = {
      id: 'iss-assigned-01',
      organizationId: 'org-1',
      locationId: 'loc-a',
      description: 'Cong tac den nhay',
      reportedBy: 'HK',
      assignedTo: 'p-maint',
      severity: 'high',
      status: 'assigned',
      reportedAt: stamp,
      updatedAt: stamp,
    };
    const progressIssue: MaintenanceIssue = {
      id: 'iss-prog-02',
      organizationId: 'org-1',
      locationId: 'loc-a',
      description: 'Voi nuoc ro ri',
      reportedBy: 'HK',
      assignedTo: 'p-maint',
      severity: 'normal',
      status: 'in_progress',
      reportedAt: stamp,
      updatedAt: stamp,
    };
    const updateIssueStatus = mockVi.fn(async () => undefined);

    const maintTree = await renderWithContext(
      <OperationalTodayView onNavigate={() => {}} />,
      makeContext(maint, {
        maintenanceIssues: [assignedIssue, progressIssue],
        updateIssueStatus,
      }),
    );
    expect(textOf(maintTree.root)).toContain(vi.myWork.myIssuesTitle);

    await act(async () => {
      findButton(maintTree, vi.screens.maintenance.batDauXuLy)!.props.onClick();
    });
    expect(updateIssueStatus).toHaveBeenCalledWith('iss-assigned-01', 'in_progress');

    await act(async () => {
      findButton(maintTree, vi.screens.maintenance.danhDauDaGiaiQuyet)!.props.onClick();
    });
    await act(async () => {
      maintTree.root.findByProps({ id: 'op-today-resolve-note' }).props.onChange({ target: { value: 'Da thay van moi' } });
    });
    await act(async () => {
      findButton(maintTree, vi.screens.maintenance.xacNhanGiaiQuyet)!.props.onClick();
    });
    expect(updateIssueStatus).toHaveBeenCalledWith('iss-prog-02', 'resolved', 'Da thay van moi');

    // Security cannot clean rooms or consume inventory, only quick-report issues
    const secTree = await renderWithContext(
      <OperationalTodayView onNavigate={() => {}} />,
      makeContext(makePerson(['security']), {
        spaces: [{
          id: 'sp-dirty',
          organizationId: 'org-1',
          locationId: 'loc-a',
          name: 'Room S',
          code: 'RS',
          type: 'bedroom',
          description: '',
          capacity: 2,
          images: [],
          amenities: [],
          operationalStatus: 'active',
          occupancyStatus: 'vacant',
          housekeepingStatus: 'dirty',
          createdAt: stamp,
          updatedAt: stamp,
        }],
      }),
    );
    expect(findButton(secTree, vi.myWork.markCleanQuick)).toBeUndefined();
    expect(findButton(secTree, vi.myWork.recordConsumptionQuick)).toBeUndefined();
    expect(findButton(secTree, vi.myWork.reportIssueQuick)).toBeDefined();

    // Collaborator has none of quick-clean, consumption, or quick-report controls
    const collabTree = await renderWithContext(
      <OperationalTodayView onNavigate={() => {}} />,
      makeContext(makePerson(['collaborator'])),
    );
    expect(findButton(collabTree, vi.myWork.markCleanQuick)).toBeUndefined();
    expect(findButton(collabTree, vi.myWork.recordConsumptionQuick)).toBeUndefined();
    expect(findButton(collabTree, vi.myWork.reportIssueQuick)).toBeUndefined();
  });
});
