import { supabase } from '../../lib/supabase';
import { OrganizationMembership } from '../../types';
import { IOrganizationMembershipRepository } from '../types';

type MembershipRow = {
  id: string;
  user_id: string;
  organization_id: string;
  person_id: string | null;
  roles: OrganizationMembership['roles'];
  capability_overrides: OrganizationMembership['capabilities'] | null;
  status: OrganizationMembership['status'];
  created_at: string;
  updated_at: string;
  membership_locations?: { location_id: string }[] | null;
};

const toMembership = (row: MembershipRow): OrganizationMembership => ({
  id: row.id,
  userId: row.user_id,
  organizationId: row.organization_id,
  personId: row.person_id ?? '',
  roles: row.roles ?? [],
  capabilities: row.capability_overrides ?? undefined,
  assignedLocationIds: (row.membership_locations ?? []).map((item) => item.location_id),
  status: row.status,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
});

export class SupabaseOrganizationMembershipRepository
  implements IOrganizationMembershipRepository
{
  private selection = '*, membership_locations(location_id)';

  async getByUserIdAndOrgId(userId: string, orgId: string): Promise<OrganizationMembership | null> {
    const { data, error } = await supabase
      .from('organization_memberships')
      .select(this.selection)
      .eq('user_id', userId)
      .eq('organization_id', orgId)
      .maybeSingle();
    if (error) throw error;
    return data ? toMembership(data as unknown as MembershipRow) : null;
  }

  async getByUserId(userId: string): Promise<OrganizationMembership[]> {
    const { data, error } = await supabase
      .from('organization_memberships')
      .select(this.selection)
      .eq('user_id', userId)
      .eq('status', 'active');
    if (error) throw error;
    return (data as unknown as MembershipRow[]).map(toMembership);
  }

  async save(_membership: OrganizationMembership): Promise<void> {
    throw new Error('Membership writes require a dedicated trusted invitation/membership mutation.');
  }

  async saveAll(_memberships: OrganizationMembership[]): Promise<void> {
    throw new Error('Legacy demo membership seeding is intentionally unsupported in Supabase.');
  }

  subscribe(orgId: string, onData: (memberships: OrganizationMembership[]) => void): () => void {
    const refresh = async () => {
      const { data, error } = await supabase
        .from('organization_memberships')
        .select(this.selection)
        .eq('organization_id', orgId);
      if (error) {
        console.warn('Membership refresh error:', error);
        return;
      }
      onData((data as unknown as MembershipRow[]).map(toMembership));
    };

    void refresh();
    const channel = supabase
      .channel(`memberships:${orgId}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'organization_memberships', filter: `organization_id=eq.${orgId}` },
        refresh
      )
      .on('postgres_changes', { event: '*', schema: 'public', table: 'membership_locations' }, refresh)
      .subscribe();

    return () => { void supabase.removeChannel(channel); };
  }
}
