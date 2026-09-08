import type { Space } from '../../types';
import { requireSupabase } from '../../lib/supabase';
import { mapSpaceRow } from './mappers';

export type CreateSpaceInput = Omit<Space, 'id' | 'organizationId' | 'createdAt' | 'updatedAt'>;
export type UpdateSpaceInput = Omit<Space, 'organizationId' | 'createdAt' | 'updatedAt'>;

function spacePayload(input: CreateSpaceInput | UpdateSpaceInput) {
  return {
    location_id: input.locationId,
    name: input.name.trim(),
    code: input.code.trim(),
    type: input.type,
    description: input.description || null,
    capacity: input.capacity,
    floor_zone: input.floorZone || null,
    images: input.images,
    amenities: input.amenities,
    operational_status: input.operationalStatus,
    occupancy_status: input.occupancyStatus,
    housekeeping_status: input.housekeepingStatus,
  };
}

const SPACE_SELECT = '*, locations!inner(organization_id)';

export class SupabaseSpaceActions {
  async create(input: CreateSpaceInput): Promise<Space> {
    const client = requireSupabase();
    const { data, error } = await client
      .from('spaces')
      .insert(spacePayload(input))
      .select(SPACE_SELECT)
      .single();

    if (error) throw error;
    return mapSpaceRow(data);
  }

  async update(input: UpdateSpaceInput): Promise<Space> {
    const client = requireSupabase();
    const { data, error } = await client
      .from('spaces')
      .update({
        ...spacePayload(input),
        updated_at: new Date().toISOString(),
      })
      .eq('id', input.id)
      .select(SPACE_SELECT)
      .single();

    if (error) throw error;
    return mapSpaceRow(data);
  }
}
