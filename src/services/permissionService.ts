import { Person, PersonRole, Capability } from '../types';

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
    'manageSettings',
    'viewInventory',
    'manageInventoryItems',
    'manageStockLocations',
    'recordStockMovement',
    'adjustStock',
    'viewStockHistory',
  ],
  reception: [
    'manageBookings',
    'manageSpaces',
    'manageTasks',
    'manageMaintenance',
    'viewReports',
    'viewInventory',
    'recordStockMovement',
    'viewStockHistory',
  ],
  housekeeping: [
    'manageTasks',
    'manageSpaces',
    'manageMaintenance',
    'viewInventory',
    'recordStockMovement',
    'viewStockHistory',
  ],
  maintenance: [
    'manageTasks',
    'manageMaintenance',
    'manageAssets',
    'manageSpaces',
    'viewInventory',
    'recordStockMovement',
    'viewStockHistory',
  ],
  security: [
    'manageTasks',
    'manageMaintenance',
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
    'manageTasks',
    'viewInventory',
    'viewStockHistory',
  ],
};

export function getPersonCapabilities(person: Person): Set<Capability> {
  const caps = new Set<Capability>();

  // Authorization is role-derived. capability_overrides are intentionally not
  // allowed to elevate browser permissions until matching trusted DB semantics exist.
  person.roles.forEach((role) => {
    const roleCaps = ROLE_CAPABILITIES[role] || [];
    roleCaps.forEach((capability) => caps.add(capability));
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
  if (!person) return false;

  const isSuperUser = person.roles.includes('owner') || person.roles.includes('admin');
  if (isSuperUser) return hasCapability(person, capability);

  // RLS requires explicit membership_locations assignment for all non owner/admin users.
  if (targetLocationId && !person.assignedLocationIds.includes(targetLocationId)) {
    return false;
  }

  return hasCapability(person, capability);
}
