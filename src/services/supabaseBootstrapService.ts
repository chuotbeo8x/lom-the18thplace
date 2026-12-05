import type {
  ActivityLog, Asset, Booking, BookingPayment, BookingVoucher, InventoryCategory, InventoryItem, Location, LocationInventorySetting,
  MaintenanceIssue, Organization, OrganizationMembership, Person, Space, SpaceRateRule, StockBalance, StockLocation,
  StockMovement, Task,
} from '../types';
import { requireSupabase } from '../lib/supabase';
import { SupabaseLocationReader } from '../repositories/supabase/SupabaseLocationReader';
import { DATA_SLICES, type ReadOptions, type SlicePatch } from './dataSlices';
import { loadDataSlices } from './dataSliceLoader';
import { mapMembershipRow, mapOrganizationRow, mapPersonRow } from '../repositories/supabase/mappers';
import { isTransientAuthNetworkError } from './supabaseAuthService';

export interface SupabaseBootstrapData {
  userId: string;
  organization: Organization;
  membership: OrganizationMembership;
  person: Person | null;
  people: Person[];
  locations: Location[];
  spaces: Space[];
  bookings: Booking[];
  bookingPayments: BookingPayment[];
  spaceRateRules: SpaceRateRule[];
  bookingVouchers: BookingVoucher[];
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
  state: 'signed_out' | 'password_change_required' | 'no_access' | 'needs_organization' | 'ready';
  data?: SupabaseBootstrapData;
}

async function claimPendingInvitation(): Promise<void> {
  const client = requireSupabase();
  const { error } = await client.rpc('claim_membership_invitation');
  if (error) throw error;
}

async function loadPeopleWithAccess(organizationId: string): Promise<Person[]> {
  const client = requireSupabase();
  const { data, error } = await client.rpc('read_people_for_app', {
    p_organization_id: organizationId,
  });
  if (error) throw error;
  return (Array.isArray(data) ? data : []).map((row) => mapPersonRow(row));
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

export async function loadSupabaseBootstrap(options?: ReadOptions): Promise<SupabaseBootstrapResult> {
  const client = requireSupabase();
  const { data: sessionData, error: sessionError } = await client.auth.getSession();
  if (sessionError) throw sessionError;
  let user = sessionData.session?.user ?? null;
  if (!user) return { state: 'signed_out' };
  // Validate the session server-side so revoked logins and newly set
  // must_change_password flags take effect before any operational data loads.
  // Transient network/5xx errors throw to the retry screen instead of signing out.
  if (typeof client.auth.getUser === 'function') {
    const { data: verifiedData, error: verifiedError } = await client.auth.getUser();
    if (verifiedError) {
      if (isTransientAuthNetworkError(verifiedError)) throw verifiedError;
      await client.auth.signOut({ scope: 'local' }).catch(() => {});
      return { state: 'signed_out' };
    }
    if (!verifiedData?.user) {
      await client.auth.signOut({ scope: 'local' }).catch(() => {});
      return { state: 'signed_out' };
    }
    user = verifiedData.user;
  }
  // Set by the staff-accounts function whenever someone else chose this password.
  // Nothing else loads until the user has replaced it (the flag is cleared server-side).
  if (user.app_metadata?.must_change_password === true) return { state: 'password_change_required' };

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
  const [people, locations, slices] = await Promise.all([
    loadPeopleWithAccess(orgId), new SupabaseLocationReader().getAll(orgId), loadDataSlices(orgId, DATA_SLICES, options),
  ]);
  const locationsWithManagers = resolveLocationManagers(locations, people);
  const { spaces, bookings, bookingPayments, spaceRateRules, bookingVouchers, tasks, assets, maintenanceIssues, activityLogs, inventoryCategories, inventoryItems,
    stockLocations, stockBalances, stockMovements, locationInventorySettings } = slices as Required<SlicePatch>;

  return { state: 'ready', data: {
    userId: user.id, organization: mapOrganizationRow(organizationRow), membership,
    person: personRow ? mapPersonRow(personRow, membership) : null, people,
    locations: locationsWithManagers, spaces, bookings, bookingPayments: bookingPayments ?? [],
    spaceRateRules: spaceRateRules ?? [], bookingVouchers: bookingVouchers ?? [],
    tasks, assets, maintenanceIssues, activityLogs, inventoryCategories,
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
