import type { Space } from '../../types';
import { requireSupabase } from '../../lib/supabase';
import { fetchAllRows } from './fetchAllRows';
import { mapSpaceRow } from './mappers';

export class SupabaseSpaceReader {
  async getAll(organizationId: string): Promise<Space[]> {
    const client = requireSupabase();
    const data = await fetchAllRows((from, to, withCount) => {
      const q = client.from('spaces').select('*, locations!inner(organization_id)', withCount ? { count: 'exact' } : undefined);
      return q.eq('locations.organization_id', organizationId).order('name').order('id').range(from, to);
    }, (row) => String(row.id));
    return data.map(mapSpaceRow);
  }

  async getByLocation(locationId: string): Promise<Space[]> {
    const client = requireSupabase();
    const { data, error } = await client
      .from('spaces')
      .select('*, locations!inner(organization_id)')
      .eq('location_id', locationId)
      .order('name');

    if (error) throw error;
    return (data ?? []).map(mapSpaceRow);
  }

  async getById(id: string): Promise<Space | null> {
    const client = requireSupabase();
    const { data, error } = await client
      .from('spaces')
      .select('*, locations!inner(organization_id)')
      .eq('id', id)
      .maybeSingle();

    if (error) throw error;
    return data ? mapSpaceRow(data) : null;
  }
}
