import { supabase } from '../../lib/supabase';
import { Space } from '../../types';
import { ISpaceRepository } from '../types';

type SpaceRow = {
  id: string;
  location_id: string;
  name: string;
  code: string;
  type: Space['type'];
  description: string | null;
  capacity: number;
  floor_zone: string | null;
  images: string[] | null;
  amenities: string[] | null;
  operational_status: Space['operationalStatus'];
  occupancy_status: Space['occupancyStatus'];
  housekeeping_status: Space['housekeepingStatus'];
  created_at: string;
  updated_at: string;
  locations?: { organization_id: string } | null;
};

const toSpace = (row: SpaceRow): Space => ({
  id: row.id,
  organizationId: row.locations?.organization_id ?? '',
  locationId: row.location_id,
  name: row.name,
  code: row.code,
  type: row.type,
  description: row.description ?? '',
  capacity: row.capacity,
  floorZone: row.floor_zone ?? undefined,
  images: row.images ?? [],
  amenities: row.amenities ?? [],
  operationalStatus: row.operational_status,
  occupancyStatus: row.occupancy_status,
  housekeepingStatus: row.housekeeping_status,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
});

export class SupabaseSpaceRepository implements ISpaceRepository {
  private selection = '*, locations!inner(organization_id)';

  async getAll(orgId: string): Promise<Space[]> {
    const { data, error } = await supabase
      .from('spaces')
      .select(this.selection)
      .eq('locations.organization_id', orgId)
      .order('name');
    if (error) throw error;
    return (data as unknown as SpaceRow[]).map(toSpace);
  }

  async getByLocation(locationId: string): Promise<Space[]> {
    const { data, error } = await supabase
      .from('spaces')
      .select(this.selection)
      .eq('location_id', locationId)
      .order('name');
    if (error) throw error;
    return (data as unknown as SpaceRow[]).map(toSpace);
  }

  async getById(id: string): Promise<Space | null> {
    const { data, error } = await supabase.from('spaces').select(this.selection).eq('id', id).maybeSingle();
    if (error) throw error;
    return data ? toSpace(data as unknown as SpaceRow) : null;
  }

  async save(space: Space): Promise<void> {
    const { error } = await supabase.from('spaces').upsert({
      id: space.id,
      location_id: space.locationId,
      name: space.name,
      code: space.code,
      type: space.type,
      description: space.description || null,
      capacity: space.capacity,
      floor_zone: space.floorZone ?? null,
      images: space.images,
      amenities: space.amenities,
      operational_status: space.operationalStatus,
      occupancy_status: space.occupancyStatus,
      housekeeping_status: space.housekeepingStatus,
      updated_at: space.updatedAt,
    });
    if (error) throw error;
  }

  async saveAll(spaces: Space[]): Promise<void> {
    for (const space of spaces) await this.save(space);
  }

  subscribe(orgId: string, onData: (spaces: Space[]) => void): () => void {
    const refresh = async () => {
      try { onData(await this.getAll(orgId)); } catch (error) { console.warn('Spaces refresh error:', error); }
    };
    void refresh();
    const channel = supabase
      .channel(`spaces:${orgId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'spaces' }, refresh)
      .subscribe();
    return () => { void supabase.removeChannel(channel); };
  }
}
