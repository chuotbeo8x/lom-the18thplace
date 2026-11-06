import {describe,it,expect,vi} from 'vitest';
import {handler,parseInput,StaffError} from '../../supabase/functions/staff-accounts/handler';
import {changeOwnPassword,consumeStaffRateLimit,executeStaff} from '../../supabase/functions/staff-accounts/execute';
const org='00000000-0000-0000-0000-000000000011';
const value={action:'provision',organizationId:org,email:' Staff@Example.test ',password:'Temporary!1234',roles:['security'],locationIds:[org],profile:{name:'Staff',password:'MUST_NOT_COPY'}};
const request=(body:any=value,token=true,extra:Record<string,string>={})=>new Request('https://test',{method:'POST',headers:{...(token?{authorization:'Bearer token'}:{}),...extra},body:JSON.stringify(body)});
// Default dependencies: within the rate limit, no self-service password change expected.
const deps=(overrides:Record<string,any>)=>({authenticate:async()=>'verified',execute:vi.fn(),changeOwnPassword:vi.fn(async()=>{}),consumeRateLimit:vi.fn(async()=>true),...overrides});
describe('staff account server boundary',()=>{
  it('rejects unauthenticated callers before any mutation',async()=>{
    const execute=vi.fn();const res=await handler(deps({authenticate:async()=>null,execute}))(request());
    expect(res.status).toBe(401);expect(execute).not.toHaveBeenCalled();
  });
  it('does not trust a supplied actor or forward profile password fields',async()=>{
    const execute=vi.fn(async(_actor:string,_input:unknown)=>({personId:org}));const res=await handler(deps({authenticate:async()=> 'verified',execute}))(request({...value,actor:'owner'}));
    expect(res.status).toBe(200);expect(execute.mock.calls[0][0]).toBe('verified');
    expect(parseInput(value).profile).toEqual({name:'Staff',phone:'',avatar:'',availabilityNote:''});
  });
  it.each(['', 'short', 'x'.repeat(129)])('rejects invalid password length',async(password)=>{
    const execute=vi.fn();const res=await handler(deps({authenticate:async()=>org,execute}))(request({...value,password}));
    expect(res.status).toBe(400);expect(execute).not.toHaveBeenCalled();
  });
  it('never echoes raw exceptions or credentials',async()=>{
    const res=await handler(deps({authenticate:async()=>org,execute:async()=>{throw Error(value.password);}}))(request());
    expect(await res.text()).toBe('{"error":"staff_operation_failed"}');
  });
  function runtime(context:any={user_id:null}) {
    const calls:any[]=[];
    const tx:any=async(parts:TemplateStringsArray,...params:any[])=>{
      calls.push([parts.join('?'),params]);
      if(parts.join('').includes('prepare_staff_account'))return [{context}];
      if(parts.join('').includes('finish_staff_account'))return [{person_id:org}];
      return [];
    };tx.json=(v:any)=>v;
    const sql={begin:async(fn:any)=>fn(tx)};
    const admin={createUser:vi.fn(async()=>({data:{user:{id:'new-user'}},error:null})),updateUserById:vi.fn(async()=>({error:null})),deleteUser:vi.fn()};
    return {calls,tx,sql,admin,auth:{auth:{admin}}};
  }
  it('creates a confirmed banned Auth account, commits exact link, then enables login; SQL never receives password',async()=>{
    const r=runtime();await executeStaff(r.sql,r.auth,'actor',parseInput(value));
    expect(r.admin.createUser).toHaveBeenCalledWith({email:'staff@example.test',password:value.password,email_confirm:true,ban_duration:'876000h',app_metadata:{must_change_password:true}});
    expect(r.calls.find(c=>c[0].includes('finish_staff_account'))[1][2]).toBe('new-user');
    expect(JSON.stringify(r.calls)).not.toContain(value.password);
    expect(r.admin.updateUserById).toHaveBeenCalledWith('new-user',{ban_duration:'none'});
  });
  it('database authorization failure prevents Auth calls',async()=>{
    const r=runtime();r.sql.begin=async()=>{throw Error('staff_owner_required');};
    await expect(executeStaff(r.sql,r.auth,'actor',parseInput(value))).rejects.toThrow('staff_owner_required');
    expect(r.admin.createUser).not.toHaveBeenCalled();expect(r.admin.updateUserById).not.toHaveBeenCalled();
  });
  it('duplicate Auth email never links or resets the existing identity',async()=>{
    const r=runtime();r.admin.createUser.mockResolvedValue({data:null,error:{code:'email_exists'}} as any);
    await expect(executeStaff(r.sql,r.auth,'actor',parseInput(value))).rejects.toThrow('staff_email_exists');
    expect(r.calls.some(c=>c[0].includes('finish_staff_account'))).toBe(false);expect(r.admin.updateUserById).not.toHaveBeenCalled();
  });
  it('reset targets only the database-resolved identity and never modifies membership',async()=>{
    const r=runtime({user_id:'existing'});await executeStaff(r.sql,r.auth,'actor',parseInput({...value,action:'reset',personId:org}));
    expect(r.admin.updateUserById).toHaveBeenCalledWith('existing',{password:value.password,app_metadata:{must_change_password:true}});
    expect(r.admin.createUser).not.toHaveBeenCalled();expect(r.calls.some(c=>c[0].includes('finish_staff_account'))).toBe(false);
  });
  it('reset audits, then revokes every existing session, then changes the password (all in one transaction)',async()=>{
    const r=runtime({user_id:'existing'});const order:string[]=[];
    r.admin.updateUserById.mockImplementation(async()=>{order.push('auth:update');return {error:null};});
    const tx=r.tx;r.sql.begin=async(fn:any)=>fn(Object.assign(async(parts:TemplateStringsArray,...params:any[])=>{
      const text=parts.join('?');
      if(text.includes('append_activity'))order.push('audit');
      if(text.includes('auth.sessions'))order.push('revoke:'+params[0]);
      return tx(parts,...params);
    },{json:tx.json}));
    await executeStaff(r.sql,r.auth,'actor',parseInput({...value,action:'reset',personId:org}));
    expect(order).toEqual(['audit','revoke:existing','auth:update']);
    expect(r.calls.some(c=>c[0].includes('delete from auth.sessions where user_id = ?::uuid'))).toBe(true);
  });
  it('reset fails closed when Auth rejects the new password, so audit and revocation roll back',async()=>{
    const r=runtime({user_id:'existing'});r.admin.updateUserById.mockResolvedValue({error:{code:'weak_password'}} as any);
    await expect(executeStaff(r.sql,r.auth,'actor',parseInput({...value,action:'reset',personId:org}))).rejects.toThrow('staff_auth_update_failed');
  });
  it('reactivating an existing identity on provision also revokes its old sessions',async()=>{
    const r=runtime({user_id:'existing'});await executeStaff(r.sql,r.auth,'actor',parseInput(value));
    expect(r.calls.some(c=>c[0].includes('auth.sessions')&&c[1][0]==='existing')).toBe(true);
    expect(r.calls.some(c=>c[0].includes('append_activity'))).toBe(false);
  });
  it('ambiguous commit does not enable or delete the new account',async()=>{
    const r=runtime();r.sql.begin=async(fn:any)=>{await fn(r.tx);throw Error('connection lost at commit');};
    await expect(executeStaff(r.sql,r.auth,'actor',parseInput(value))).rejects.toThrow('staff_provision_incomplete');
    expect(r.admin.updateUserById).not.toHaveBeenCalled();expect(r.admin.deleteUser).not.toHaveBeenCalled();
  });

  it('rate-limits a caller before parsing or any privileged work',async()=>{
    const d=deps({consumeRateLimit:vi.fn(async()=>false)});
    const res=await handler(d)(request());
    expect(res.status).toBe(429);expect(await res.json()).toEqual({error:'staff_rate_limited'});
    expect(d.execute).not.toHaveBeenCalled();expect(d.changeOwnPassword).not.toHaveBeenCalled();
    const anonymous=deps({authenticate:async()=>null});
    await handler(anonymous)(request());
    expect(anonymous.consumeRateLimit).not.toHaveBeenCalled();
  });
  it('self password change targets only the authenticated caller and ignores any other ids',async()=>{
    const d=deps({});
    const res=await handler(d)(request({action:'self_password',password:'A-new-secret-123',personId:org,organizationId:org,email:'x@y.z'}));
    expect(res.status).toBe(200);expect(await res.json()).toEqual({ok:true});
    expect(d.changeOwnPassword).toHaveBeenCalledWith('verified','A-new-secret-123');
    expect(d.execute).not.toHaveBeenCalled();
    expect((await handler(d)(request({action:'self_password',password:'short'}))).status).toBe(400);
  });
  it('changing your own password clears the forced-change flag and maps Auth refusals',async()=>{
    const admin={updateUserById:vi.fn(async()=>({error:null}))};
    const differs=vi.fn(async()=>false);
    await changeOwnPassword({auth:{admin}},'me','A-new-secret-123',differs);
    expect(differs).toHaveBeenCalledWith('me','A-new-secret-123');
    expect(admin.updateUserById).toHaveBeenCalledWith('me',{password:'A-new-secret-123',app_metadata:{must_change_password:false}});
    admin.updateUserById.mockResolvedValueOnce({error:{code:'weak_password'}} as any);
    await expect(changeOwnPassword({auth:{admin}},'me','A-new-secret-123',differs)).rejects.toThrow('staff_weak_password');
  });
  it('re-entering the temporary password is refused and leaves the flag set',async()=>{
    // The admin update path does not compare with the current password itself.
    const admin={updateUserById:vi.fn(async()=>({error:null}))};
    await expect(changeOwnPassword({auth:{admin}},'me','Temp-password-123',async()=>true)).rejects.toThrow('staff_same_password');
    expect(admin.updateUserById).not.toHaveBeenCalled();
    // If the current hash cannot be checked, nothing changes (fail closed).
    await expect(changeOwnPassword({auth:{admin}},'me','A-new-secret-123',async()=>{throw new Error('db down');})).rejects.toThrow('staff_operation_failed');
    expect(admin.updateUserById).not.toHaveBeenCalled();
  });
  it('restricts browser origins when an allow-list is configured',async()=>{
    const d=deps({execute:vi.fn(async()=>({personId:org}))});
    const restricted=handler(d,{allowedOrigins:['https://lom.example.com/']});
    const ok=await restricted(request(value,true,{origin:'https://lom.example.com'}));
    expect(ok.status).toBe(200);expect(ok.headers.get('access-control-allow-origin')).toBe('https://lom.example.com');
    const blocked=await restricted(request(value,true,{origin:'https://evil.example'}));
    expect(blocked.status).toBe(403);expect(blocked.headers.get('access-control-allow-origin')).toBeNull();
    const preflight=await restricted(new Request('https://test',{method:'OPTIONS',headers:{origin:'https://evil.example'}}));
    expect(preflight.status).toBe(403);
    expect(d.execute).toHaveBeenCalledTimes(1);
    // Without an allow-list the previous behaviour is kept.
    expect((await handler(d)(request(value,true,{origin:'https://anywhere.example'}))).headers.get('access-control-allow-origin')).toBe('*');
  });
  it('rate-limit lookup fails closed except when its migration is not installed yet',async()=>{
    const sqlReturning=(value:any)=>Object.assign(async()=>value,{});
    expect(await consumeStaffRateLimit(sqlReturning([{allowed:true}]),'a')).toBe(true);
    expect(await consumeStaffRateLimit(sqlReturning([{allowed:false}]),'a')).toBe(false);
    const failing=(code:string)=>async()=>{throw Object.assign(new Error('db'),{code});};
    expect(await consumeStaffRateLimit(failing('42883'),'a')).toBe(true);
    await expect(consumeStaffRateLimit(failing('57014'),'a')).rejects.toThrow('staff_operation_failed');
  });
});
