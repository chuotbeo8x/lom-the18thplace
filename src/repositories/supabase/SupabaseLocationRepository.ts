import { supabase } from '../../lib/supabase';
import { Location } from '../../types';
import { ILocationRepository } from '../types';

type LocationRow = {
  id: string;
  organization_id: string;
  name: string;
  code: string;
  type: string;
  description: string | null;
  address: string | null;
  contact_phone: string | null;
  contact_email: string | null;
  cover_image_url: string | null;
  timezone: string;
  default_check_in_time: string | null;
  default_check_out_time: string | null;
  status: Location['status'];
  created_at: string;
  updated_at: string;
};

const toLocation = (row: LocationRow): Location => ({
  id: row.id,
  organizationId: row.organization_id,
  name: row.name,
  code: row.code,
  type: row.type,
  description: row.description ?? '',
  address: row.address ?? '',
  contactPhone: row.contact_phone ?? undefined,
  contactEmail: row.contact_email ?? undefined,
  coverImage: row.cover_image_url ?? undefined,
  timezone: row.timezone,
  defaultCheckInTime: row.default_check_in_time ?? '',
  defaultCheckOutTime: row.default_check_out_time ?? '',
  status: row.status,
  managerIds: [],
  createdAt: row.created_at,
  updatedAt: row.updated_at,
});

export class SupabaseLocationRepository implements ILocationRepository {
  async getAll(orgId: string): Promise<Location[]> {
    const { data, error } = await supabase
      .from('locations')
      .select('*')
      .eq('organization_id', orgId)
      .order('name');
    if (error) throw error;
    return (data as LocationRow[]).map(toLocation);
  }

  async getById(id: string): Promise<Location | null> {
    const { data, error } = await supabase.from('locations').select('*').eq('id', id).maybeSingle();
    if (error) throw error;
    return data ? toLocation(data as LocationRow) : null;
  }

  async save(location: Location): Promise<void> {
    const { error } = await supabase.from('locations').upsert({
      id: location.id,
      organization_id: location.organizationId,
      name: location.name,
      code: location.code,
      type: location.type,
      description: location.description || null,
      address: location.address || null,
      contact_phone: location.contactPhone ?? null,
      contact_email: location.contactEmail ?? null,
      cover_image_url: location.coverImage ?? null,
      timezone: location.timezone,
      default_check_in_time: location.defaultCheckInTime || null,
      default_check_out_time: location.defaultCheckOutTime || null,
      status: location.status,
      updated_at: location.updatedAt,
    });
    if (error) throw error;
  }

  async saveAll(locations: Location[]): Promise<void> {
    for (const location of locations) await this.save(location);
  }

  subscribe(orgId: string, onData: (locations: Location[]) => void): () => void {
    const refresh = async () => {
      try { onData(await this.getAll(orgId)); } catch (error) { console.warn('Locations refresh error:', error); }
    };
    void refresh();
    const channel = supabase
      .channel(`locations:${orgId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'locations', filter: `organization_id=eq.${orgId}` }, refresh)
      .subscribe();
    return () => { void supabase.removeChannel(channel); };
  }
}
