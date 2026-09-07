import { supabase } from '../../lib/supabase';
import { InventoryItem } from '../../types';
import { IInventoryItemRepository } from '../types';

const toItem = (row: any): InventoryItem => ({
  id: row.id,
  organizationId: row.organization_id,
  categoryId: row.category_id,
  name: row.name,
  code: row.code,
  description: row.description ?? undefined,
  baseUnit: row.base_unit,
  minimumStock: Number(row.minimum_stock),
  active: row.active,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
});

export class SupabaseInventoryItemRepository implements IInventoryItemRepository {
  async getAll(orgId: string): Promise<InventoryItem[]> {
    const { data, error } = await supabase.from('inventory_items').select('*').eq('organization_id', orgId);
    if (error) throw error;
    return (data ?? []).map(toItem);
  }
  async save(item: InventoryItem): Promise<void> {
    const { error } = await supabase.from('inventory_items').upsert({
      id: item.id,
      organization_id: item.organizationId,
      category_id: item.categoryId,
      name: item.name,
      code: item.code,
      description: item.description ?? null,
      base_unit: item.baseUnit,
      minimum_stock: item.minimumStock,
      active: item.active,
      updated_at: new Date().toISOString(),
    });
    if (error) throw error;
  }
  async saveAll(items: InventoryItem[]): Promise<void> { for (const item of items) await this.save(item); }
  subscribe(orgId: string, onData: (items: InventoryItem[]) => void): () => void {
    const refresh = async () => onData(await this.getAll(orgId)); void refresh();
    const channel = supabase.channel(`inventory-items:${orgId}`).on('postgres_changes',{event:'*',schema:'public',table:'inventory_items',filter:`organization_id=eq.${orgId}`},()=>{void refresh();}).subscribe();
    return () => { void supabase.removeChannel(channel); };
  }
}
