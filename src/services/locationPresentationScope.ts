import type { Location, Person } from '../types';

export type LocationPresentationScope = 'organization' | 'assigned' | 'none';

/**
 * Classify the presentation scope from the already RLS-scoped Location snapshot.
 * Owner/Admin retain organization-wide access even before the first Location exists.
 * Non-admin users need at least one backend-authorized Location to enter the workspace.
 */
export function getLocationPresentationScope(
  user: Pick<Person, 'roles'>,
  locations: ReadonlyArray<Pick<Location, 'id'>>
): LocationPresentationScope {
  if (user.roles.includes('owner') || user.roles.includes('admin')) return 'organization';
  return locations.length > 0 ? 'assigned' : 'none';
}
