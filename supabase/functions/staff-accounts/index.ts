import { executeStaff } from './execute.ts';
// Deno resolves these pinned npm imports; this file is not in the Vite graph.
// @ts-ignore Deno npm specifier
import { createClient } from 'npm:@supabase/supabase-js@2.115.0';
// @ts-ignore Deno npm specifier
import postgres from 'npm:postgres@3.4.7';
import { handler, StaffError, type StaffInput } from './handler.ts';
declare const Deno: {env:{get(name:string):string|undefined};serve(fn:(req:Request)=>Promise<Response>):void};
const env=(name:string)=>{const v=Deno.env.get(name);if(!v)throw new Error('Missing server configuration');return v;};
const auth=createClient(env('SUPABASE_URL'),env('SUPABASE_SERVICE_ROLE_KEY'),{
  auth:{persistSession:false,autoRefreshToken:false},
  global:{fetch:(url:RequestInfo|URL,init?:RequestInit)=>fetch(url,{...init,signal:AbortSignal.timeout(10000)})},
});
const sql=postgres(env('SUPABASE_DB_URL'),{prepare:false,max:1,connect_timeout:10,idle_timeout:20,ssl:'require'});
Deno.serve(handler({
  async authenticate(token) {
    // Verify modern asymmetric (and legacy) Supabase access tokens without
    // depending on the Auth /user network path, then require the exact session
    // to still exist before allowing this sensitive administrative mutation.
    const {data,error}=await auth.auth.getClaims(token);
    const claims=data?.claims;
    const actor=typeof claims?.sub==='string'?claims.sub:null;
    const sessionId=typeof claims?.session_id==='string'?claims.session_id:null;
    const isUuid=(value:string|null)=>Boolean(value && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value));
    if(error || !isUuid(actor) || !isUuid(sessionId)) return null;
    const active=await sql`select 1 from auth.sessions
      where id=${sessionId}::uuid and user_id=${actor}::uuid
        and (not_after is null or not_after > now())
      limit 1`;
    return active.length===1?actor:null;
  },
  execute: (actor, input) => executeStaff(sql,auth,actor,input),
}));
