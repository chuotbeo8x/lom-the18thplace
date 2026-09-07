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
    'managePeople',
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
  
  // Custom overrides
  if (person.capabilities && person.capabilities.length > 0) {
    person.capabilities.forEach((c) => caps.add(c));
  }

  // Capabilities from roles
  person.roles.forEach((role) => {
    const roleCaps = ROLE_CAPABILITIES[role] || [];
    roleCaps.forEach((c) => caps.add(c));
  });

  return caps;
}

export function hasCapability(person: Person, capability: Capability): boolean {
  if (!person) return false;
  const caps = getPersonCapabilities(person);
  return caps.has(capability);
}

export function hasCapabilityWithLocation(
  person: Person,
  capability: Capability,
  targetLocationId?: string
): boolean {
  if (!person) return false;

  // Owner and Admin have cross-location super powers
  const isSuperUser = person.roles.includes('owner') || person.roles.includes('admin');
  if (isSuperUser) return true;

  // Location scoping
  if (
    targetLocationId &&
    person.assignedLocationIds &&
    person.assignedLocationIds.length > 0 &&
    !person.assignedLocationIds.includes(targetLocationId)
  ) {
    return false;
  }

  return hasCapability(person, capability);
}
