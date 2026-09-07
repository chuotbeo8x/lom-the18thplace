import { supabase } from '../../lib/supabase';
import { InventoryCategory } from '../../types';
import { IInventoryCategoryRepository } from '../types';

const toCategory = (row: any): InventoryCategory => ({
  id: row.id,
  organizationId: row.organization_id,
  name: row.name,
  description: row.description ?? undefined,
  active: row.active,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
});

export class SupabaseInventoryCategoryRepository implements IInventoryCategoryRepository {
  async getAll(orgId: string): Promise<InventoryCategory[]> {
    const { data, error } = await supabase.from('inventory_categories').select('*').eq('organization_id', orgId);
    if (error) throw error;
    return (data ?? []).map(toCategory);
  }
  async save(category: InventoryCategory): Promise<void> {
    const { error } = await supabase.from('inventory_categories').upsert({
      id: category.id,
      organization_id: category.organizationId,
      name: category.name,
      description: category.description ?? null,
      active: category.active,
      updated_at: new Date().toISOString(),
    });
    if (error) throw error;
  }
  async saveAll(categories: InventoryCategory[]): Promise<void> { for (const category of categories) await this.save(category); }
  subscribe(orgId: string, onData: (categories: InventoryCategory[]) => void): () => void {
    const refresh = async () => onData(await this.getAll(orgId)); void refresh();
    const channel = supabase.channel(`inventory-categories:${orgId}`).on('postgres_changes',{event:'*',schema:'public',table:'inventory_categories',filter:`organization_id=eq.${orgId}`},()=>{void refresh();}).subscribe();
    return () => { void supabase.removeChannel(channel); };
  }
}
