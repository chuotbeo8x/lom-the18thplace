import { supabase } from '../../lib/supabase';
import { Organization } from '../../types';
import { IOrganizationRepository } from '../types';

const toOrganization=(row:any):Organization=>({id:row.id,name:row.name,code:row.code,logo:row.logo_url??undefined});

export class SupabaseOrganizationRepository implements IOrganizationRepository {
  async get():Promise<Organization|null>{
    const {data:sessionData,error:sessionError}=await supabase.auth.getSession(); if(sessionError)throw sessionError;
    const userId=sessionData.session?.user.id; if(!userId)return null;
    const {data:membership,error:membershipError}=await supabase.from('organization_memberships').select('organization_id').eq('user_id',userId).eq('status','active').limit(1).maybeSingle();
    if(membershipError)throw membershipError; if(!membership)return null;
    const {data,error}=await supabase.from('organizations').select('*').eq('id',membership.organization_id).maybeSingle(); if(error)throw error;
    return data?toOrganization(data):null;
  }
  async save(org:Organization):Promise<void>{
    const {error}=await supabase.from('organizations').upsert({id:org.id,name:org.name,code:org.code,logo_url:org.logo??null,updated_at:new Date().toISOString()}); if(error)throw error;
  }
  subscribe(onData:(org:Organization|null)=>void):()=>void{
    let organizationId:string|null=null;
    const refresh=async()=>{const org=await this.get(); organizationId=org?.id??null; onData(org);}; void refresh();
    const channel=supabase.channel('organization:current').on('postgres_changes',{event:'*',schema:'public',table:'organizations'},(payload:any)=>{
      if(!organizationId||payload.new?.id===organizationId||payload.old?.id===organizationId)void refresh();
    }).subscribe();
    return()=>{void supabase.removeChannel(channel);};
  }
}
