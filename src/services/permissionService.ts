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
  if (issue.status !== 'assigned' || !hasLocationScope(person, issue.locationId)) return false;
  if (hasAnyRole(person, MANAGER_ROLES)) return true;
  return person.roles.includes('maintenance') && issue.assignedTo === person.id;
}

export function canResolveMaintenance(person: Person, issue: MaintenanceIssue): boolean {
  if (issue.status !== 'in_progress' || !hasLocationScope(person, issue.locationId)) return false;
  if (hasAnyRole(person, MANAGER_ROLES)) return true;
  return person.roles.includes('maintenance') && issue.assignedTo === person.id;
}

export function canCloseMaintenance(person: Person, issue: MaintenanceIssue): boolean {
  return issue.status === 'resolved' && hasRoleAtLocation(person, MANAGER_ROLES, issue.locationId);
}
