import type { Location } from '../../types';
import { requireSupabase } from '../../lib/supabase';
import { mapLocationRow } from './mappers';

export class SupabaseLocationReader {
  async getAll(organizationId: string): Promise<Location[]> {
    const client = requireSupabase();
    const { data, error } = await client
      .from('locations')
      .select('*')
      .eq('organization_id', organizationId)
      .order('name');

    if (error) throw error;
    return (data ?? []).map(mapLocationRow);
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
