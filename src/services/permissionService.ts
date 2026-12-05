import { MaintenanceIssue, Person, PersonRole, Capability, Task, StockMovementType } from '../types';

export const ROLE_CAPABILITIES: Record<PersonRole, Capability[]> = {
  owner: [
    'manageOrganization',
    'manageLocations',
    'manageSpaces',
    'manageBookings',
    'manageAssets',
    'manageTasks',
    'assignTasks',
    'manageMaintenance',
    'managePeople',
    'manageFinance',
    'viewReports',
    'manageSettings',
    'viewInventory',
    'manageInventoryItems',
    'manageStockLocations',
    'recordStockMovement',
    'adjustStock',
    'viewStockHistory',
  ],
  admin: [
    'manageOrganization',
    'manageLocations',
    'manageSpaces',
    'manageBookings',
    'manageAssets',
    'manageTasks',
    'assignTasks',
    'manageMaintenance',
    'managePeople',
    'manageFinance',
    'viewReports',
    'manageSettings',
    'viewInventory',
    'manageInventoryItems',
    'manageStockLocations',
    'recordStockMovement',
    'adjustStock',
    'viewStockHistory',
  ],
  location_manager: [
    'manageLocations',
    'manageSpaces',
    'manageBookings',
    'manageAssets',
    'manageTasks',
    'assignTasks',
    'manageMaintenance',
    'viewReports',
    'viewInventory',
    'manageStockLocations',
    'recordStockMovement',
    'adjustStock',
    'viewStockHistory',
  ],
  reception: [
    'manageBookings',
    'viewReports',
    'viewInventory',
    'recordStockMovement',
    'viewStockHistory',
  ],
  housekeeping: [
    'viewInventory',
    'recordStockMovement',
    'viewStockHistory',
  ],
  maintenance: [
    'manageAssets',
    'viewInventory',
    'recordStockMovement',
    'viewStockHistory',
  ],
  security: [
    'viewInventory',
    'viewStockHistory',
  ],
  accountant: [
    'manageFinance',
    'viewReports',
    'viewInventory',
    'viewStockHistory',
  ],
  collaborator: [
    'viewInventory',
    'viewStockHistory',
  ],
};

const ALL_ROLES: PersonRole[] = [
  'owner',
  'admin',
  'location_manager',
  'reception',
  'housekeeping',
  'maintenance',
  'security',
  'accountant',
  'collaborator',
];
const TASK_WORKER_ROLES: PersonRole[] = [
  'reception',
  'housekeeping',
  'maintenance',
  'security',
  'collaborator',
];
const MAINTENANCE_REPORTER_ROLES: PersonRole[] = [
  'owner',
  'admin',
  'location_manager',
  'reception',
  'housekeeping',
  'maintenance',
  'security',
];
const MANAGER_ROLES: PersonRole[] = ['owner', 'admin', 'location_manager'];
const ORGANIZATION_ADMIN_ROLES: PersonRole[] = ['owner', 'admin'];
const OPERATIONAL_STOCK_CONSUMER_ROLES: PersonRole[] = ['reception', 'housekeeping', 'maintenance'];
const BOOKING_WORKSPACE_ROLES: PersonRole[] = ['owner', 'admin', 'location_manager', 'reception'];
const OPERATIONAL_BOOKING_CONTEXT_ROLES: PersonRole[] = [
  'owner',
  'admin',
  'location_manager',
  'reception',
  'housekeeping',
  'maintenance',
  'security',
];
const TASK_SCREEN_ROLES: PersonRole[] = [
  'owner',
  'admin',
  'location_manager',
  'reception',
  'housekeeping',
  'maintenance',
  'security',
  'collaborator',
];
const ASSET_SCREEN_ROLES: PersonRole[] = ['owner', 'admin', 'location_manager', 'maintenance', 'accountant'];
const FINANCE_SCREEN_ROLES: PersonRole[] = ['owner', 'admin', 'location_manager', 'accountant'];
const ACTIVITY_SCREEN_ROLES: PersonRole[] = ['owner', 'admin', 'location_manager', 'accountant'];

export type AppViewId =
  | 'today'
  | 'locations'
  | 'calendar'
  | 'spaces'
  | 'bookings'
  | 'tasks'
  | 'maintenance'
  | 'assets'
  | 'inventory'
  | 'finance'
  | 'people'
  | 'activity'
  | 'loc_overview'
  | 'loc_spaces'
  | 'loc_bookings'
  | 'loc_calendar'
  | 'loc_tasks'
  | 'loc_maintenance'
  | 'loc_assets'
  | 'loc_inventory'
  | 'loc_finance'
  | 'loc_people'
  | 'loc_activity';

export const PRIMARY_NAVIGATION_VIEW_IDS: readonly AppViewId[] = [
  'today',
  'locations',
  'spaces',
  'calendar',
  'bookings',
  'tasks',
  'maintenance',
  'assets',
  'inventory',
  'finance',
  'people',
  'activity',
];

export const LOCATION_NAVIGATION_VIEW_IDS: readonly AppViewId[] = [
  'loc_overview',
  'loc_spaces',
  'loc_bookings',
  'loc_calendar',
  'loc_tasks',
  'loc_maintenance',
  'loc_assets',
  'loc_inventory',
  'loc_finance',
  'loc_people',
  'loc_activity',
];

const ALL_APP_VIEW_IDS: readonly AppViewId[] = [
  ...PRIMARY_NAVIGATION_VIEW_IDS,
  ...LOCATION_NAVIGATION_VIEW_IDS,
];

const APP_VIEW_ROLES: Record<AppViewId, readonly PersonRole[]> = {
  today: ALL_ROLES,
  locations: MANAGER_ROLES,
  calendar: OPERATIONAL_BOOKING_CONTEXT_ROLES,
  spaces: OPERATIONAL_BOOKING_CONTEXT_ROLES,
  bookings: BOOKING_WORKSPACE_ROLES,
  tasks: TASK_SCREEN_ROLES,
  maintenance: MAINTENANCE_REPORTER_ROLES,
  assets: ASSET_SCREEN_ROLES,
  inventory: ALL_ROLES,
  finance: FINANCE_SCREEN_ROLES,
  people: ALL_ROLES,
  activity: ACTIVITY_SCREEN_ROLES,
  loc_overview: ALL_ROLES,
  loc_spaces: OPERATIONAL_BOOKING_CONTEXT_ROLES,
  loc_bookings: BOOKING_WORKSPACE_ROLES,
  loc_calendar: OPERATIONAL_BOOKING_CONTEXT_ROLES,
  loc_tasks: TASK_SCREEN_ROLES,
  loc_maintenance: MAINTENANCE_REPORTER_ROLES,
  loc_assets: ASSET_SCREEN_ROLES,
  loc_inventory: ALL_ROLES,
  loc_finance: FINANCE_SCREEN_ROLES,
  loc_people: ALL_ROLES,
  loc_activity: ACTIVITY_SCREEN_ROLES,
};

function hasAnyRole(person: Person, roles: readonly PersonRole[]): boolean {
  return person.roles.some((role) => roles.includes(role));
}

function hasLocationScope(person: Person, targetLocationId?: string): boolean {
  if (!targetLocationId) return true;
  if (person.roles.includes('owner') || person.roles.includes('admin')) return true;
  return person.assignedLocationIds?.includes(targetLocationId) ?? false;
}

function hasRoleAtLocation(
  person: Person,
  roles: readonly PersonRole[],
  targetLocationId?: string
): boolean {
  return hasLocationScope(person, targetLocationId) && hasAnyRole(person, roles);
}

export function getPersonCapabilities(person: Person): Set<Capability> {
  const caps = new Set<Capability>();

  // The database authorizes roles, not capability_overrides.
  // Capabilities from roles are UX projections only.
  person.roles.forEach((role) => {
    const roleCaps = ROLE_CAPABILITIES[role] || [];
    roleCaps.forEach((c) => caps.add(c));
  });

  return caps;
}

export function hasCapability(person: Person, capability: Capability): boolean {
  if (!person) return false;
  return getPersonCapabilities(person).has(capability);
}

export function hasCapabilityWithLocation(
  person: Person,
  capability: Capability,
  targetLocationId?: string
): boolean {
  if (!person || !hasLocationScope(person, targetLocationId)) return false;
  return hasCapability(person, capability);
}

export function isAppViewId(value: string): value is AppViewId {
  return (ALL_APP_VIEW_IDS as readonly string[]).includes(value);
}

export function isLocationAppView(view: AppViewId): boolean {
  return view.startsWith('loc_');
}

export function canAccessAppView(
  person: Person,
  view: AppViewId,
  targetLocationId?: string
): boolean {
  if (!person) return false;
  if (isLocationAppView(view)) {
    if (!targetLocationId || !hasLocationScope(person, targetLocationId)) return false;
  }
  return hasAnyRole(person, APP_VIEW_ROLES[view]);
}

export function getPrimaryNavigationViews(person: Person): AppViewId[] {
  return PRIMARY_NAVIGATION_VIEW_IDS.filter((view) => canAccessAppView(person, view));
}

export function getLocationNavigationViews(person: Person, locationId: string): AppViewId[] {
  return LOCATION_NAVIGATION_VIEW_IDS.filter((view) => canAccessAppView(person, view, locationId));
}

/**
 * Resolve stale/restored UI state against the current canonical authorization snapshot.
 * This is a presentation fallback only; RLS/trusted RPCs remain authoritative.
 */
export function resolveAuthorizedAppView(
  person: Person,
  requestedView: string,
  currentLocationId?: string | null
): AppViewId {
  const requested = isAppViewId(requestedView) ? requestedView : null;

  if (currentLocationId) {
    if (
      requested &&
      isLocationAppView(requested) &&
      canAccessAppView(person, requested, currentLocationId)
    ) {
      return requested;
    }
    return canAccessAppView(person, 'loc_overview', currentLocationId) ? 'loc_overview' : 'today';
  }

  if (requested && !isLocationAppView(requested) && canAccessAppView(person, requested)) {
    return requested;
  }
  return 'today';
}

export function canManagePeopleAccess(person: Person): boolean {
  return hasAnyRole(person, ORGANIZATION_ADMIN_ROLES);
}

export function canCreateLocation(person: Person): boolean {
  return hasAnyRole(person, ORGANIZATION_ADMIN_ROLES);
}

export function canUpdateLocationAtLocation(person: Person, locationId: string): boolean {
  return hasRoleAtLocation(person, MANAGER_ROLES, locationId);
}

export function canManageInventoryCatalog(person: Person): boolean {
  return hasAnyRole(person, ORGANIZATION_ADMIN_ROLES);
}

export function canManageStockLocationsAtLocation(person: Person, locationId: string): boolean {
  return hasRoleAtLocation(person, MANAGER_ROLES, locationId);
}

export function canConfigureInventoryAtLocation(person: Person, locationId: string): boolean {
  return hasRoleAtLocation(person, MANAGER_ROLES, locationId);
}

export function canRecordStockMovementType(
  person: Person,
  locationId: string,
  type: StockMovementType
): boolean {
  if (!hasLocationScope(person, locationId)) return false;
  if (hasAnyRole(person, MANAGER_ROLES)) return true;
  return type === 'consumption' && hasAnyRole(person, OPERATIONAL_STOCK_CONSUMER_ROLES);
}

export function canManageSpaceDefinition(person: Person, locationId: string): boolean {
  return hasRoleAtLocation(person, MANAGER_ROLES, locationId);
}

export function canSetSpaceOperationalStatus(person: Person, locationId: string): boolean {
  return hasRoleAtLocation(person, MANAGER_ROLES, locationId);
}

export function canSetSpaceHousekeepingStatus(person: Person, locationId: string): boolean {
  return hasRoleAtLocation(person, [...MANAGER_ROLES, 'housekeeping'], locationId);
}

export function canCreateTaskAtLocation(person: Person, locationId: string): boolean {
  return hasRoleAtLocation(person, [...MANAGER_ROLES, 'reception'], locationId);
}

export function canAssignTaskAtLocation(person: Person, locationId: string): boolean {
  return hasRoleAtLocation(person, MANAGER_ROLES, locationId);
}

export function canWorkOnTask(person: Person, task: Task): boolean {
  if (!hasLocationScope(person, task.locationId)) return false;
  if (hasAnyRole(person, MANAGER_ROLES)) return true;
  return hasAnyRole(person, TASK_WORKER_ROLES) && task.assignedTo === person.id;
}

export function canReportMaintenanceAtLocation(person: Person, locationId: string): boolean {
  return hasRoleAtLocation(person, MAINTENANCE_REPORTER_ROLES, locationId);
}

export function canAssignMaintenanceAtLocation(person: Person, locationId: string): boolean {
  return hasRoleAtLocation(person, MANAGER_ROLES, locationId);
}

export function canSelfAssignMaintenanceAtLocation(person: Person, locationId: string): boolean {
  return hasRoleAtLocation(person, ['maintenance'], locationId);
}

export function canTriageMaintenance(person: Person, issue: MaintenanceIssue): boolean {
  return issue.status === 'reported' && hasRoleAtLocation(person, MANAGER_ROLES, issue.locationId);
}

export function canStartMaintenance(person: Person, issue: MaintenanceIssue): boolean {
  if (!hasLocationScope(person, issue.locationId)) return false;
  if (hasAnyRole(person, MANAGER_ROLES)) {
    return ['reported', 'triaged', 'assigned'].includes(issue.status);
  }
  return issue.status === 'assigned' && person.roles.includes('maintenance') && issue.assignedTo === person.id;
}

export function canResolveMaintenance(person: Person, issue: MaintenanceIssue): boolean {
  if (issue.status !== 'in_progress' || !hasLocationScope(person, issue.locationId)) return false;
  if (hasAnyRole(person, MANAGER_ROLES)) return true;
  return person.roles.includes('maintenance') && issue.assignedTo === person.id;
}

export function canCloseMaintenance(person: Person, issue: MaintenanceIssue): boolean {
  return ['reported', 'triaged', 'resolved'].includes(issue.status) && hasRoleAtLocation(person, MANAGER_ROLES, issue.locationId);
}

export function canViewFinance(person: Person, locationId?: string): boolean {
  return hasRoleAtLocation(person, FINANCE_SCREEN_ROLES, locationId);
}

export function canRecordBookingPayment(
  person: Person,
  locationId: string,
  paymentType: 'deposit' | 'payment' | 'refund' | 'adjustment' = 'payment',
  bookingStatus?: string
): boolean {
  if (!hasLocationScope(person, locationId)) return false;
  if (hasAnyRole(person, [...MANAGER_ROLES, 'accountant'])) return true;
  if (hasAnyRole(person, ['reception'])) {
    if (paymentType === 'refund' || paymentType === 'adjustment') return false;
    return !['checked_out', 'cancelled', 'no_show'].includes(bookingStatus ?? '');
  }
  return false;
}

export function canEditMaintenanceCost(person: Person, locationId: string, isClosed = false): boolean {
  if (!hasLocationScope(person, locationId)) return false;
  if (isClosed) return hasAnyRole(person, [...ORGANIZATION_ADMIN_ROLES, 'accountant']);
  return hasAnyRole(person, [...MANAGER_ROLES, 'accountant']);
}

export function canManageAssetFinancials(person: Person, locationId: string, isDisposed = false): boolean {
  if (!hasLocationScope(person, locationId)) return false;
  if (isDisposed) return hasAnyRole(person, ORGANIZATION_ADMIN_ROLES);
  return hasAnyRole(person, MANAGER_ROLES);
}
