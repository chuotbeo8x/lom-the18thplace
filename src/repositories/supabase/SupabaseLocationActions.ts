import type { Location } from '../../types';
import { requireSupabase } from '../../lib/supabase';
import { mapLocationRow } from './mappers';

export type CreateLocationInput = Omit<Location, 'id' | 'managerIds' | 'createdAt' | 'updatedAt'>;
export type UpdateLocationInput = Omit<Location, 'organizationId' | 'managerIds' | 'createdAt' | 'updatedAt'>;

function locationPayload(input: CreateLocationInput | UpdateLocationInput) {
  return {
    name: input.name.trim(),
    code: input.code.trim(),
    type: input.type,
    description: input.description || null,
    address: input.address || null,
    contact_phone: input.contactPhone || null,
    contact_email: input.contactEmail || null,
    cover_image_url: input.coverImage || null,
    timezone: input.timezone,
    default_check_in_time: input.defaultCheckInTime || null,
    default_check_out_time: input.defaultCheckOutTime || null,
    status: input.status,
  };
}

export class SupabaseLocationActions {
  async create(input: CreateLocationInput): Promise<Location> {
    const client = requireSupabase();
    const { data, error } = await client
      .from('locations')
      .insert({
        organization_id: input.organizationId,
        ...locationPayload(input),
      })
      .select('*')
      .single();

    if (error) throw error;
    return mapLocationRow(data);
  }

  async update(input: UpdateLocationInput): Promise<Location> {
    const client = requireSupabase();
    const { data, error } = await client
      .from('locations')
      .update({
        ...locationPayload(input),
        updated_at: new Date().toISOString(),
      })
      .eq('id', input.id)
      .select('*')
      .single();

    if (error) throw error;
    return mapLocationRow(data);
  }
}
