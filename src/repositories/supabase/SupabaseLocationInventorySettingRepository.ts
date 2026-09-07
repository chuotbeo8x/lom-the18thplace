import { supabase } from '../../lib/supabase';
import { LocationInventorySetting } from '../../types';
import { ILocationInventorySettingRepository } from '../types';
import { getOrganizationLocationIds } from './helpers';

const toSetting=(row:any,organizationId=''):LocationInventorySetting=>({
  id:`${row.location_id}_${row.inventory_item_id}`,
  organizationId,
  locationId:row.location_id,
  inventoryItemId:row.inventory_item_id,
  minimumStock:Number(row.minimum_stock),
  active:row.active,
  updatedAt:row.updated_at,
});

export class SupabaseLocationInventorySettingRepository implements ILocationInventorySettingRepository {
  async getAll(orgId:string):Promise<LocationInventorySetting[]>{
    const ids=await getOrganizationLocationIds(orgId); if(ids.length===0)return[];
    const {data,error}=await supabase.from('location_inventory_settings').select('*').in('location_id',ids); if(error)throw error;
    return(data??[]).map((row:any)=>toSetting(row,orgId));
  }
  async getByLocation(locationId:string):Promise<LocationInventorySetting[]>{
    const {data,error}=await supabase.from('location_inventory_settings').select('*').eq('location_id',locationId); if(error)throw error;
    return(data??[]).map((row:any)=>toSetting(row));
  }
  async save(setting:LocationInventorySetting):Promise<void>{
    const {error}=await supabase.from('location_inventory_settings').upsert({location_id:setting.locationId,inventory_item_id:setting.inventoryItemId,minimum_stock:setting.minimumStock,active:setting.active,updated_at:new Date().toISOString()}); if(error)throw error;
  }
  async saveAll(settings:LocationInventorySetting[]):Promise<void>{for(const setting of settings)await this.save(setting);}
  subscribe(orgId:string,onData:(settings:LocationInventorySetting[])=>void):()=>void{
    const refresh=async()=>onData(await this.getAll(orgId)); void refresh();
    const channel=supabase.channel(`location-inventory-settings:${orgId}`).on('postgres_changes',{event:'*',schema:'public',table:'location_inventory_settings'},()=>{void refresh();}).subscribe();
    return()=>{void supabase.removeChannel(channel);};
  }
}
