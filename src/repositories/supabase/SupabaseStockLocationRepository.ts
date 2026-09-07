import { supabase } from '../../lib/supabase';
import { StockLocation } from '../../types';
import { IStockLocationRepository } from '../types';
import { getOrganizationLocationIds } from './helpers';

const toStockLocation = (row: any, organizationId = ''): StockLocation => ({
  id: row.id,
  organizationId,
  locationId: row.location_id,
  name: row.name,
  code: row.code,
  spaceId: row.space_id ?? undefined,
  description: row.description ?? undefined,
  active: row.active,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
});

export class SupabaseStockLocationRepository implements IStockLocationRepository {
  async getAll(orgId: string): Promise<StockLocation[]> {
    const ids = await getOrganizationLocationIds(orgId); if (ids.length === 0) return [];
    const { data, error } = await supabase.from('stock_locations').select('*').in('location_id', ids);
    if (error) throw error;
    return (data ?? []).map((row) => toStockLocation(row, orgId));
  }
  async getByLocation(locationId: string): Promise<StockLocation[]> {
    const { data, error } = await supabase.from('stock_locations').select('*').eq('location_id', locationId);
    if (error) throw error;
    return (data ?? []).map((row) => toStockLocation(row));
  }
  async save(location: StockLocation): Promise<void> {
    const { error } = await supabase.from('stock_locations').upsert({id:location.id,location_id:location.locationId,space_id:location.spaceId??null,name:location.name,code:location.code,description:location.description??null,active:location.active,updated_at:new Date().toISOString()});
    if (error) throw error;
  }
  async saveAll(locations: StockLocation[]): Promise<void> { for (const location of locations) await this.save(location); }
  subscribe(orgId: string, onData: (locations: StockLocation[]) => void): () => void {
    const refresh = async () => onData(await this.getAll(orgId)); void refresh();
    const channel = supabase.channel(`stock-locations:${orgId}`).on('postgres_changes',{event:'*',schema:'public',table:'stock_locations'},()=>{void refresh();}).subscribe();
    return () => { void supabase.removeChannel(channel); };
  }
}
