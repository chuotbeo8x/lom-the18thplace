import { supabase } from '../../lib/supabase';
import { StockBalance } from '../../types';
import { IStockBalanceRepository } from '../types';
import { getOrganizationLocationIds } from './helpers';

const toBalance = (row: any, organizationId = '', locationId = ''): StockBalance => ({
  id: `${row.inventory_item_id}_${row.stock_location_id}`,
  organizationId,
  locationId,
  inventoryItemId: row.inventory_item_id,
  stockLocationId: row.stock_location_id,
  quantity: Number(row.quantity),
  updatedAt: row.updated_at,
});

export class SupabaseStockBalanceRepository implements IStockBalanceRepository {
  async getAll(orgId: string): Promise<StockBalance[]> {
    const locationIds = await getOrganizationLocationIds(orgId); if (locationIds.length === 0) return [];
    const { data: stockLocations, error: slError } = await supabase.from('stock_locations').select('id,location_id').in('location_id', locationIds);
    if (slError) throw slError;
    const map = new Map((stockLocations ?? []).map((row:any)=>[row.id,row.location_id]));
    const ids = [...map.keys()]; if (ids.length === 0) return [];
    const { data, error } = await supabase.from('stock_balances').select('*').in('stock_location_id', ids);
    if (error) throw error;
    return (data ?? []).map((row:any)=>toBalance(row, orgId, map.get(row.stock_location_id) ?? ''));
  }
  async getByLocation(locationId: string): Promise<StockBalance[]> {
    const { data: stockLocations, error: slError } = await supabase.from('stock_locations').select('id').eq('location_id', locationId);
    if (slError) throw slError; const ids=(stockLocations??[]).map((r:any)=>r.id); if(ids.length===0)return[];
    const { data, error } = await supabase.from('stock_balances').select('*').in('stock_location_id', ids); if(error)throw error;
    return (data??[]).map((row:any)=>toBalance(row,'',locationId));
  }
  async getByStockLocation(stockLocationId: string): Promise<StockBalance[]> {
    const { data, error }=await supabase.from('stock_balances').select('*').eq('stock_location_id',stockLocationId); if(error)throw error;
    return (data??[]).map((row:any)=>toBalance(row));
  }
  async get(inventoryItemId:string, stockLocationId:string): Promise<StockBalance|null> {
    const { data,error }=await supabase.from('stock_balances').select('*').eq('inventory_item_id',inventoryItemId).eq('stock_location_id',stockLocationId).maybeSingle(); if(error)throw error;
    return data?toBalance(data):null;
  }
  async saveAll(_balances: StockBalance[]): Promise<void> { throw new Error('Stock balances are derived and may only be changed through record_stock_movement.'); }
  subscribe(orgId:string,onData:(balances:StockBalance[])=>void):()=>void {
    const refresh=async()=>onData(await this.getAll(orgId)); void refresh();
    const channel=supabase.channel(`stock-balances:${orgId}`).on('postgres_changes',{event:'*',schema:'public',table:'stock_balances'},()=>{void refresh();}).subscribe();
    return()=>{void supabase.removeChannel(channel);};
  }
}
