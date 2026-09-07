import { supabase } from '../../lib/supabase';
import { Asset } from '../../types';
import { IAssetRepository } from '../types';
import { getOrganizationLocationIds } from './helpers';

const toAsset = (row: any, organizationId = ''): Asset => ({
  id: row.id,
  organizationId,
  locationId: row.location_id,
  spaceId: row.space_id ?? undefined,
  code: row.code,
  name: row.name,
  category: row.category,
  description: row.description ?? undefined,
  condition: row.condition,
  purchaseDate: row.purchase_date ?? undefined,
  purchasePrice: row.purchase_price == null ? undefined : Number(row.purchase_price),
  warrantyUntil: row.warranty_until ?? undefined,
  supplier: row.supplier ?? undefined,
  images: row.images ?? [],
  notes: row.notes ?? undefined,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
});

export class SupabaseAssetRepository implements IAssetRepository {
  async getAll(orgId: string): Promise<Asset[]> {
    const locationIds = await getOrganizationLocationIds(orgId);
    if (locationIds.length === 0) return [];
    const { data, error } = await supabase.from('assets').select('*').in('location_id', locationIds);
    if (error) throw error;
    return (data ?? []).map((row) => toAsset(row, orgId));
  }

  async getByLocation(locationId: string): Promise<Asset[]> {
    const { data, error } = await supabase.from('assets').select('*').eq('location_id', locationId);
    if (error) throw error;
    return (data ?? []).map((row) => toAsset(row));
  }

  async save(asset: Asset): Promise<void> {
    const { error } = await supabase.from('assets').upsert({
      id: asset.id,
      location_id: asset.locationId,
      space_id: asset.spaceId ?? null,
      code: asset.code,
      name: asset.name,
      category: asset.category,
      description: asset.description ?? null,
      condition: asset.condition,
      purchase_date: asset.purchaseDate ?? null,
      purchase_price: asset.purchasePrice ?? null,
      warranty_until: asset.warrantyUntil ?? null,
      supplier: asset.supplier ?? null,
      images: asset.images ?? [],
      notes: asset.notes ?? null,
      updated_at: new Date().toISOString(),
    });
    if (error) throw error;
  }

  async saveAll(assets: Asset[]): Promise<void> {
    for (const asset of assets) await this.save(asset);
  }

  subscribe(orgId: string, onData: (assets: Asset[]) => void): () => void {
    const refresh = async () => onData(await this.getAll(orgId));
    void refresh();
    const channel = supabase.channel(`assets:${orgId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'assets' }, () => { void refresh(); })
      .subscribe();
    return () => { void supabase.removeChannel(channel); };
  }
}
