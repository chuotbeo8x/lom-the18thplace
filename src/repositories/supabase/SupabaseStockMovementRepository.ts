import { supabase } from '../../lib/supabase';
import { StockMovement } from '../../types';
import { IStockMovementRepository } from '../types';
import { getOrganizationLocationIds } from './helpers';

const toMovement = (row:any,organizationId=''):StockMovement=>({
  id:row.id,organizationId,locationId:row.location_id,inventoryItemId:row.inventory_item_id,type:row.type,
  fromStockLocationId:row.from_stock_location_id??undefined,toStockLocationId:row.to_stock_location_id??undefined,
  quantity:Number(row.quantity),unit:row.unit,reason:row.reason??undefined,note:row.note??undefined,
  referenceType:row.booking_id?'booking':row.task_id?'task':row.space_id?'space':row.maintenance_issue_id?'issue':'manual',
  referenceId:row.booking_id??row.task_id??row.space_id??row.maintenance_issue_id??undefined,
  performedBy:row.performed_by_person_id??row.performed_by_label??'',createdAt:row.created_at,
});

export class SupabaseStockMovementRepository implements IStockMovementRepository {
  async getAll(orgId:string):Promise<StockMovement[]>{
    const ids=await getOrganizationLocationIds(orgId); if(ids.length===0)return[];
    const {data,error}=await supabase.from('stock_movements').select('*').in('location_id',ids).order('created_at',{ascending:false}); if(error)throw error;
    return(data??[]).map((row:any)=>toMovement(row,orgId));
  }
  async getByLocation(locationId:string):Promise<StockMovement[]>{
    const {data,error}=await supabase.from('stock_movements').select('*').eq('location_id',locationId).order('created_at',{ascending:false}); if(error)throw error;
    return(data??[]).map((row:any)=>toMovement(row));
  }
  async getByItem(inventoryItemId:string):Promise<StockMovement[]>{
    const {data,error}=await supabase.from('stock_movements').select('*').eq('inventory_item_id',inventoryItemId).order('created_at',{ascending:false}); if(error)throw error;
    return(data??[]).map((row:any)=>toMovement(row));
  }
  async saveAll(_movements:StockMovement[]):Promise<void>{throw new Error('Stock movements are append-only and may only be created through record_stock_movement.');}
  subscribe(orgId:string,onData:(movements:StockMovement[])=>void):()=>void{
    const refresh=async()=>onData(await this.getAll(orgId)); void refresh();
    const channel=supabase.channel(`stock-movements:${orgId}`).on('postgres_changes',{event:'INSERT',schema:'public',table:'stock_movements'},()=>{void refresh();}).subscribe();
    return()=>{void supabase.removeChannel(channel);};
  }
}
