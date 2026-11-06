import type { Location } from '../../types';
import { requireSupabase } from '../../lib/supabase';
import { fetchAllRows } from './fetchAllRows';
import { mapLocationRow } from './mappers';

export class SupabaseLocationReader {
  async getAll(organizationId: string): Promise<Location[]> {
    const client = requireSupabase();
    const data = await fetchAllRows((from, to, withCount) => {
      const q = client.from('locations').select('*', withCount ? { count: 'exact' } : undefined);
      return q.eq('organization_id', organizationId).order('name').order('id').range(from, to);
    }, (row) => String(row.id));
    return data.map(mapLocationRow);
  }

  async getById(id: string): Promise<Location | null> {
    const client = requireSupabase();
    const { data, error } = await client
      .from('locations')
      .select('*')
      .eq('id', id)
      .maybeSingle();

    if (error) throw error;
    return data ? mapLocationRow(data) : null;
  }
}
