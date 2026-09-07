import { supabase } from '../../lib/supabase';
import { Person, PersonRole } from '../../types';
import { IPersonRepository } from '../types';

const selection = '*, organization_memberships(roles,capability_overrides,status,membership_locations(location_id))';

const toPerson = (row: any): Person => {
  const membership = (row.organization_memberships ?? []).find((item: any) => item.status === 'active');
  return {
    id: row.id,
    organizationId: row.organization_id,
    name: row.name,
    avatar: row.avatar_url ?? undefined,
    phone: row.phone ?? '',
    email: row.email ?? '',
    status: row.status,
    assignedLocationIds: (membership?.membership_locations ?? []).map((item: any) => item.location_id),
    roles: membership?.roles ?? [],
    capabilities: membership?.capability_overrides?.length ? membership.capability_overrides : undefined,
    availabilityNote: row.availability_note ?? undefined,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
};

export class SupabasePersonRepository implements IPersonRepository {
  async getAll(orgId: string): Promise<Person[]> {
    const { data, error } = await supabase.from('people').select(selection).eq('organization_id', orgId);
    if (error) throw error;
    return (data ?? []).map(toPerson);
  }

  async getById(id: string): Promise<Person | null> {
    const { data, error } = await supabase.from('people').select(selection).eq('id', id).maybeSingle();
    if (error) throw error;
    return data ? toPerson(data) : null;
  }

  async save(person: Person): Promise<void> {
    const { error } = await supabase.from('people').upsert({
      id: person.id,
      organization_id: person.organizationId,
      name: person.name,
      email: person.email || null,
      phone: person.phone || null,
      avatar_url: person.avatar ?? null,
      status: person.status,
      availability_note: person.availabilityNote ?? null,
      updated_at: new Date().toISOString(),
    });
    if (error) throw error;

    if (person.roles.length > 0) {
      await this.setAccess(person.id, person.email, person.roles, person.assignedLocationIds);
    }
  }

  async setAccess(personId: string, email: string, roles: PersonRole[], assignedLocationIds: string[]): Promise<'active' | 'pending'> {
    const { data, error } = await supabase.rpc('set_person_access', {
      p_person_id: personId,
      p_email: email,
      p_roles: roles,
      p_location_ids: assignedLocationIds,
    });
    if (error) throw error;
    return (data as { status: 'active' | 'pending' }).status;
  }

  async saveAll(people: Person[]): Promise<void> { for (const person of people) await this.save(person); }

  subscribe(orgId: string, onData: (people: Person[]) => void): () => void {
    const refresh = async () => onData(await this.getAll(orgId));
    void refresh();
    const channel = supabase.channel(`people:${orgId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'people', filter: `organization_id=eq.${orgId}` }, () => { void refresh(); })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'organization_memberships', filter: `organization_id=eq.${orgId}` }, () => { void refresh(); })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'membership_locations' }, () => { void refresh(); })
      .subscribe();
    return () => { void supabase.removeChannel(channel); };
  }
}
