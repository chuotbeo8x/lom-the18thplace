import {describe,it,expect,vi} from 'vitest';
import {handler,parseInput,StaffError} from '../../supabase/functions/staff-accounts/handler';
import {executeStaff} from '../../supabase/functions/staff-accounts/execute';
const org='00000000-0000-0000-0000-000000000011';
const value={action:'provision',organizationId:org,email:' Staff@Example.test ',password:'Temporary!1234',roles:['security'],locationIds:[org],profile:{name:'Staff',password:'MUST_NOT_COPY'}};
const request=(body:any=value,token=true)=>new Request('https://test',{method:'POST',headers:token?{authorization:'Bearer token'}:{},body:JSON.stringify(body)});
describe('staff account server boundary',()=>{
  it('rejects unauthenticated callers before any mutation',async()=>{
    const execute=vi.fn();const res=await handler({authenticate:async()=>null,execute})(request());
    expect(res.status).toBe(401);expect(execute).not.toHaveBeenCalled();
  });
  it('does not trust a supplied actor or forward profile password fields',async()=>{
    const execute=vi.fn(async(_actor:string,_input:unknown)=>({personId:org}));const res=await handler({authenticate:async()=> 'verified',execute})(request({...value,actor:'owner'}));
    expect(res.status).toBe(200);expect(execute.mock.calls[0][0]).toBe('verified');
    expect(parseInput(value).profile).toEqual({name:'Staff',phone:'',avatar:'',availabilityNote:''});
  });
  it.each(['', 'short', 'x'.repeat(129)])('rejects invalid password length',async(password)=>{
    const execute=vi.fn();const res=await handler({authenticate:async()=>org,execute})(request({...value,password}));
    expect(res.status).toBe(400);expect(execute).not.toHaveBeenCalled();
  });
  it('never echoes raw exceptions or credentials',async()=>{
    const res=await handler({authenticate:async()=>org,execute:async()=>{throw Error(value.password);}})(request());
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
    expect(r.admin.createUser).toHaveBeenCalledWith({email:'staff@example.test',password:value.password,email_confirm:true,ban_duration:'876000h'});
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
    expect(r.admin.updateUserById).toHaveBeenCalledWith('existing',{password:value.password});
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
});
