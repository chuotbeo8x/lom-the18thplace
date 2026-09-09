export interface StaffInput {
  action: 'provision' | 'reset'; organizationId: string; personId: string | null;
  email: string; password: string; roles: string[]; locationIds: string[];
  profile: { name: string; phone: string; avatar: string; availabilityNote: string };
}
export class StaffError extends Error { constructor(public code: string, public status = 400) { super(code); } }
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function parseInput(value: unknown): StaffInput {
  const v = value as Record<string, any>;
  if (!v || !['provision','reset'].includes(v.action) || !uuid.test(v.organizationId) || (v.personId != null && !uuid.test(v.personId))) throw new StaffError('staff_invalid_request');
  if (typeof v.password !== 'string' || v.password.length < 12 || v.password.length > 128) throw new StaffError('staff_invalid_password');
  if (v.action === 'reset' && !v.personId) throw new StaffError('staff_person_not_found');
  const email = typeof v.email === 'string' ? v.email.trim().toLowerCase() : '';
  const profile = v.profile ?? {};
  if (v.action === 'provision' && (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length>254 || typeof profile.name!=='string' || !profile.name.trim() || profile.name.length>200 || !Array.isArray(v.roles) || v.roles.length>9 || !v.roles.every((r: unknown)=>typeof r==='string') || !Array.isArray(v.locationIds) || v.locationIds.length>100 || !v.locationIds.every((x: string)=>uuid.test(x)))) throw new StaffError('staff_invalid_request');
  // Explicit whitelist: never forward credentials or arbitrary JSON to SQL.
  const field = (key: string) => typeof profile[key]==='string' ? profile[key].slice(0,2000) : '';
  return {action:v.action, organizationId:v.organizationId, personId:v.personId??null,email,password:v.password,
    roles:v.action==='provision'?[...new Set(v.roles as string[])]:[], locationIds:v.action==='provision'?[...new Set(v.locationIds as string[])]:[],
    profile:{name:field('name'),phone:field('phone'),avatar:field('avatar'),availabilityNote:field('availabilityNote')}};
}
export interface StaffDependencies {
  authenticate(token: string): Promise<string | null>;
  execute(actor: string, input: StaffInput): Promise<{personId: string}>;
}
export function handler(deps: StaffDependencies) {
  const headers = {'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'authorization, apikey, content-type, x-client-info','Access-Control-Allow-Methods':'POST, OPTIONS','Content-Type':'application/json','Cache-Control':'no-store'};
  return async (req: Request): Promise<Response> => {
    if (req.method==='OPTIONS') return new Response(null,{status:204,headers});
    try {
      if (req.method!=='POST') throw new StaffError('staff_method_not_allowed',405);
      const token = req.headers.get('authorization')?.match(/^Bearer (.+)$/i)?.[1];
      if (!token) throw new StaffError('staff_not_authenticated',401);
      const actor = await deps.authenticate(token);
      if (!actor) throw new StaffError('staff_not_authenticated',401);
      const body=await req.text();
      if (body.length>16000) throw new StaffError('staff_invalid_request');
      let value: unknown; try {value=JSON.parse(body);} catch {throw new StaffError('staff_invalid_request');}
      const result=await deps.execute(actor,parseInput(value));
      return new Response(JSON.stringify(result),{headers});
    } catch(e) {
      // Never echo SDK/SQL/request errors: they may contain credentials or PII.
      const code=e instanceof StaffError?e.code:'staff_operation_failed';
      return new Response(JSON.stringify({error:code}),{status:e instanceof StaffError?e.status:500,headers});
    }
  };
}
