import type { Person } from '../types';
import {
  type AppViewId,
  canAccessAppView,
  getLocationNavigationViews,
  getPrimaryNavigationViews,
} from './permissionService';

export type StaffMobileMode = 'none' | 'field_basic' | 'reception_shift';

type MobileTabKey =
  | 'today'
  | 'bookings'
  | 'calendar'
  | 'spaces'
  | 'tasks'
  | 'maintenance'
  | 'assets'
  | 'inventory'
  | 'people';

export function getStaffMobileMode(person: Person): StaffMobileMode {
  if (!person?.roles?.length) return 'none';
  if (
    person.roles.some(
      (role) =>
        role === 'owner' ||
        role === 'admin' ||
        role === 'location_manager' ||
        role === 'accountant',
    )
  ) {
    return 'none';
  }
  if (person.roles.includes('reception')) {
    return 'reception_shift';
  }
  if (
    person.roles.some(
      (role) =>
        role === 'housekeeping' ||
        role === 'maintenance' ||
        role === 'security' ||
        role === 'collaborator',
    )
  ) {
    return 'field_basic';
  }
  return 'none';
}

export function shouldUseReceptionShiftOverview(person: Person): boolean {
  return getStaffMobileMode(person) === 'reception_shift';
}

function toScopedViewId(key: MobileTabKey, locationId: string | null): AppViewId {
  if (key === 'today') {
    return locationId ? 'loc_overview' : 'today';
  }
  return (locationId ? `loc_${key}` : key) as AppViewId;
}

export function getStaffBottomNavItems(
  person: Person,
  locationId: string | null,
): { mode: StaffMobileMode; tabs: AppViewId[]; hasMoreDrawer: boolean } {
  const mode = getStaffMobileMode(person);
  if (mode === 'none') {
    return { mode: 'none', tabs: [], hasMoreDrawer: false };
  }

  let preferredKeys: MobileTabKey[];
  if (mode === 'reception_shift') {
    preferredKeys = ['today', 'bookings', 'calendar', 'tasks'];
  } else if (person.roles.includes('housekeeping')) {
    preferredKeys = ['today', 'tasks', 'spaces', 'maintenance'];
  } else if (person.roles.includes('maintenance')) {
    preferredKeys = ['today', 'maintenance', 'tasks', 'assets'];
  } else if (person.roles.includes('security')) {
    preferredKeys = ['today', 'tasks', 'spaces', 'maintenance'];
  } else {
    preferredKeys = ['today', 'tasks', 'inventory', 'people'];
  }

  const tabs = Array.from(
    new Set(preferredKeys.map((key) => toScopedViewId(key, locationId))),
  ).filter((viewId) => canAccessAppView(person, viewId, locationId ?? undefined));

  const permitted = locationId
    ? getLocationNavigationViews(person, locationId)
    : getPrimaryNavigationViews(person);
  const hasMoreDrawer = permitted.some((viewId) => !tabs.includes(viewId));

  return { mode, tabs, hasMoreDrawer };
}
