import type { Space } from '../../types';
import { requireSupabase } from '../../lib/supabase';
import { mapSpaceRow } from './mappers';

export class SupabaseSpaceReader {
  async getAll(organizationId: string): Promise<Space[]> {
    const client = requireSupabase();
    const { data, error } = await client
      .from('spaces')
      .select('*, locations!inner(organization_id)')
      .eq('locations.organization_id', organizationId)
      .order('name');

    if (error) throw error;
    return (data ?? []).map(mapSpaceRow);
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
