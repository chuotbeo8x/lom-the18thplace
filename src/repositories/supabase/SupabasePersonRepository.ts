import { supabase } from '../../lib/supabase';
import { Person } from '../../types';
import { IPersonRepository } from '../types';

const toPerson = (row: any): Person => ({
  id: row.id,
  organizationId: row.organization_id,
  name: row.name,
  avatar: row.avatar_url ?? undefined,
  phone: row.phone ?? '',
  email: row.email ?? '',
  status: row.status,
  assignedLocationIds: [],
  roles: [],
  capabilities: undefined,
  availabilityNote: row.availability_note ?? undefined,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
});

export class SupabasePersonRepository implements IPersonRepository {
  async getAll(orgId: string): Promise<Person[]> {
    const { data, error } = await supabase.from('people').select('*').eq('organization_id', orgId);
    if (error) throw error;
    return (data ?? []).map(toPerson);
  }

  async getById(id: string): Promise<Person | null> {
    const { data, error } = await supabase.from('people').select('*').eq('id', id).maybeSingle();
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
  }

  async saveAll(people: Person[]): Promise<void> {
    for (const person of people) await this.save(person);
  }

  subscribe(orgId: string, onData: (people: Person[]) => void): () => void {
    const refresh = async () => onData(await this.getAll(orgId));
    void refresh();
    const channel = supabase.channel(`people:${orgId}`).on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'people', filter: `organization_id=eq.${orgId}` },
      () => { void refresh(); }
    ).subscribe();
    return () => { void supabase.removeChannel(channel); };
  }
}
