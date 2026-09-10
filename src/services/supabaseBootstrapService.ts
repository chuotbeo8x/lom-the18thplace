import type {
  ActivityLog, Asset, Booking, InventoryCategory, InventoryItem, Location, LocationInventorySetting,
  MaintenanceIssue, Organization, OrganizationMembership, Person, Space, StockBalance, StockLocation,
  StockMovement, Task,
} from '../types';
import { requireSupabase } from '../lib/supabase';
import { SupabaseBookingRepository } from '../repositories/supabase/SupabaseBookingRepository';
import { SupabaseLocationReader } from '../repositories/supabase/SupabaseLocationReader';
import { SupabaseOperationalReader } from '../repositories/supabase/SupabaseOperationalReader';
import { SupabaseSpaceReader } from '../repositories/supabase/SupabaseSpaceReader';
import { mapMembershipRow, mapOrganizationRow, mapPersonRow } from '../repositories/supabase/mappers';

export interface SupabaseBootstrapData {
  userId: string;
  organization: Organization;
  membership: OrganizationMembership;
  person: Person | null;
  people: Person[];
  locations: Location[];
  spaces: Space[];
  bookings: Booking[];
  tasks: Task[];
  assets: Asset[];
  maintenanceIssues: MaintenanceIssue[];
  activityLogs: ActivityLog[];
  inventoryCategories: InventoryCategory[];
  inventoryItems: InventoryItem[];
  stockLocations: StockLocation[];
  stockBalances: StockBalance[];
  stockMovements: StockMovement[];
  locationInventorySettings: LocationInventorySetting[];
}

export interface SupabaseBootstrapResult {
  state: 'signed_out' | 'no_access' | 'needs_organization' | 'ready';
  data?: SupabaseBootstrapData;
}

async function claimPendingInvitation(): Promise<void> {
  const client = requireSupabase();
  const { error } = await client.rpc('claim_membership_invitation');
  if (error) throw error;
}

async function loadPeopleWithAccess(organizationId: string): Promise<Person[]> {
  const client = requireSupabase();
  const [{ data: peopleRows, error: peopleError }, { data: membershipRows, error: membershipsError }, { data: invitations, error: invitationError }] = await Promise.all([
    client.from('people').select('*').eq('organization_id', organizationId).order('name'),
    client.from('organization_memberships')
      .select('*, membership_locations(location_id)')
      .eq('organization_id', organizationId)
      .eq('status', 'active'),
    client.from('membership_invitations').select('*, membership_invitation_locations(location_id)')
      .eq('organization_id', organizationId).eq('status', 'pending').gt('expires_at', new Date().toISOString()),
  ]);
  if (peopleError) throw peopleError;
  if (membershipsError) throw membershipsError;
  if (invitationError) throw invitationError;

  const membershipByPersonId = new Map<string, OrganizationMembership>();
  for (const row of invitations ?? []) {
    membershipByPersonId.set(row.person_id, mapMembershipRow({ ...row, user_id: '', capability_overrides: [] },
      (row.membership_invitation_locations ?? []).map((assignment: { location_id: string }) => assignment.location_id)));
  }
  for (const row of membershipRows ?? []) {
    if (!row.person_id) continue;
    membershipByPersonId.set(
      row.person_id,
      mapMembershipRow(
        row,
        (row.membership_locations ?? []).map((assignment: { location_id: string }) => assignment.location_id)
      )
    );
  }

  return (peopleRows ?? []).map((row) => mapPersonRow(row, membershipByPersonId.get(row.id)));
}

export function resolveLocationManagers(locations: Location[], people: Person[]): Location[] {
  return locations.map((location) => ({
    ...location,
    managerIds: people
      .filter(
        (person) =>
          person.roles.includes('location_manager') &&
          person.assignedLocationIds.includes(location.id)
      )
      .map((person) => person.id),
  }));
}

export async function loadSupabaseBootstrap(): Promise<SupabaseBootstrapResult> {
  const client = requireSupabase();
  const { data: sessionData, error: sessionError } = await client.auth.getSession();
  if (sessionError) throw sessionError;
  const user = sessionData.session?.user;
  if (!user) return { state: 'signed_out' };

  await claimPendingInvitation();
  const { data: membershipRows, error: membershipError } = await client.from('organization_memberships')
    .select('*').eq('user_id', user.id).eq('status', 'active').order('created_at').limit(1);
  if (membershipError) throw membershipError;
  const membershipRow = membershipRows?.[0];
  if (!membershipRow) {
    const { data: canBootstrap, error: bootstrapError } = await client.rpc('can_bootstrap_organization');
    if (bootstrapError) throw bootstrapError;
    return { state: canBootstrap ? 'needs_organization' : 'no_access' };
  }

  const { data: assignmentRows, error: assignmentError } = await client.from('membership_locations')
    .select('location_id').eq('membership_id', membershipRow.id);
  if (assignmentError) throw assignmentError;
  const membership = mapMembershipRow(membershipRow, (assignmentRows ?? []).map((row) => row.location_id));

  const [{ data: organizationRow, error: organizationError }, { data: personRow, error: personError }] = await Promise.all([
    client.from('organizations').select('*').eq('id', membership.organizationId).single(),
    membership.personId ? client.from('people').select('*').eq('id', membership.personId).maybeSingle() : Promise.resolve({ data: null, error: null }),
  ]);
  if (organizationError) throw organizationError;
  if (personError) throw personError;

  const orgId = membership.organizationId;
  const [people, locations, spaces, bookings, tasks, assets, maintenanceIssues, activityLogs, inventoryCategories,
    inventoryItems, stockLocations, stockBalances, stockMovements, locationInventorySettings] = await Promise.all([
    loadPeopleWithAccess(orgId), new SupabaseLocationReader().getAll(orgId), new SupabaseSpaceReader().getAll(orgId),
    new SupabaseBookingRepository().getAll(orgId), SupabaseOperationalReader.tasks(orgId), SupabaseOperationalReader.assets(orgId),
    SupabaseOperationalReader.maintenance(orgId), SupabaseOperationalReader.activity(orgId), SupabaseOperationalReader.inventoryCategories(orgId),
    SupabaseOperationalReader.inventoryItems(orgId), SupabaseOperationalReader.stockLocations(orgId), SupabaseOperationalReader.stockBalances(orgId),
    SupabaseOperationalReader.stockMovements(orgId), SupabaseOperationalReader.inventorySettings(orgId),
  ]);
  const locationsWithManagers = resolveLocationManagers(locations, people);

  return { state: 'ready', data: {
    userId: user.id, organization: mapOrganizationRow(organizationRow), membership,
    person: personRow ? mapPersonRow(personRow, membership) : null, people,
    locations: locationsWithManagers, spaces, bookings, tasks, assets, maintenanceIssues, activityLogs, inventoryCategories,
    inventoryItems, stockLocations, stockBalances, stockMovements, locationInventorySettings,
  }};
}

export async function bootstrapFirstOrganization(input: { organizationName: string; organizationCode: string; personName: string; personEmail?: string; personPhone?: string }): Promise<void> {
  const client = requireSupabase();
  const { error } = await client.rpc('bootstrap_first_organization', {
    p_organization_name: input.organizationName, p_organization_code: input.organizationCode,
    p_person_name: input.personName, p_person_email: input.personEmail ?? null, p_person_phone: input.personPhone ?? null,
  });
  if (error) throw error;
}
