// Explicit opt-in only; requires the reviewed migration + Edge Function already
// installed in an integration project. Never deploys or applies migrations.
import assert from 'node:assert/strict';
import { randomUUID, randomBytes } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
const url=process.env.LOM_STAFF_TEST_URL;
const key=process.env.LOM_STAFF_TEST_PUBLISHABLE_KEY;
const secret=process.env.LOM_STAFF_TEST_SERVICE_ROLE_KEY;
if(process.env.LOM_STAFF_TEST_CONFIRM!=='disposable-fixtures' || !url || !key || !secret){
  console.error('BLOCKED: set LOM_STAFF_TEST_CONFIRM=disposable-fixtures and the three LOM_STAFF_TEST_* connection variables.');
  process.exit(2);
}
const client=(k)=>createClient(url,k,{auth:{persistSession:false,autoRefreshToken:false}});
const admin=client(secret),owner=client(key),staff=client(key);
const org=randomUUID(),ownerPerson=randomUUID(),location=randomUUID(),hiddenLocation=randomUUID();
const suffix=randomUUID();const ownerEmail=`lom-owner-${suffix}@example.test`,email=`lom-staff-${suffix}@example.test`;
const password=randomBytes(24).toString('base64url')+'aA!1',nextPassword=randomBytes(24).toString('base64url')+'aA!1',ownPassword=randomBytes(24).toString('base64url')+'aA!1';
let ownerId,staffId,staffPerson;
const check=({data,error})=>{if(error)throw new Error('Hosted API assertion failed');return data;};
try{
  ownerId=check(await admin.auth.admin.createUser({email:ownerEmail,password,email_confirm:true})).user.id;
  check(await admin.from('organizations').insert({id:org,name:'Disposable staff regression',code:suffix}));
  check(await admin.from('people').insert({id:ownerPerson,organization_id:org,name:'Test owner',email:ownerEmail}));
  check(await admin.from('organization_memberships').insert({organization_id:org,user_id:ownerId,person_id:ownerPerson,roles:['owner']}));
  check(await admin.from('locations').insert([{id:location,organization_id:org,name:'Allowed',code:'allowed'},{id:hiddenLocation,organization_id:org,name:'Hidden',code:'hidden'}]));
  check(await owner.auth.signInWithPassword({email:ownerEmail,password}));
  staffPerson=check(await owner.rpc('save_person_profile',{p_organization_id:org,p_person_id:null,p_name:'Test staff',p_email:email,p_phone:null,p_avatar_url:null,p_status:'active',p_availability_note:null,p_roles:[],p_location_ids:[]}));
  const body={action:'provision',organizationId:org,personId:staffPerson,email,password,roles:['security'],locationIds:[location],profile:{name:'Test staff'}};
  const provision=check(await owner.functions.invoke('staff-accounts',{body}));assert.equal(provision.personId,staffPerson);
  const membership=check(await admin.from('organization_memberships').select('*').eq('organization_id',org).eq('person_id',staffPerson).single());
  staffId=membership.user_id;assert.deepEqual(membership.roles,['security']);assert.equal(membership.status,'active');
  assert.deepEqual(check(await admin.from('membership_locations').select('location_id').eq('membership_id',membership.id)).map(x=>x.location_id),[location]);
  assert.equal(check(await staff.auth.signInWithPassword({email,password})).user.id,staffId);
  assert.deepEqual(check(await staff.from('locations').select('id').eq('organization_id',org)).map(x=>x.id),[location]);
  assert.ok((await staff.functions.invoke('staff-accounts',{body})).error);
  check(await owner.functions.invoke('staff-accounts',{body:{...body,action:'reset',password:nextPassword}}));
  // The pre-reset login must be revoked server-side: its refresh token no longer works.
  assert.ok((await staff.auth.refreshSession()).error);
  check(await staff.auth.signOut({scope:'local'}));assert.ok((await staff.auth.signInWithPassword({email,password})).error);
  const afterReset=check(await staff.auth.signInWithPassword({email,password:nextPassword}));
  assert.equal(afterReset.user.id,staffId);
  // A password chosen by the owner is temporary: the staff member must replace it.
  assert.equal(afterReset.user.app_metadata?.must_change_password,true);
  // Re-entering the temporary password must not clear the flag.
  assert.ok((await staff.functions.invoke('staff-accounts',{body:{action:'self_password',password:nextPassword}})).error);
  check(await staff.functions.invoke('staff-accounts',{body:{action:'self_password',password:ownPassword}}));
  // The server-side change signs out every session; the client signs in again.
  assert.ok((await staff.auth.refreshSession()).error);
  check(await staff.auth.signOut({scope:'local'}));
  assert.ok((await staff.auth.signInWithPassword({email,password:nextPassword})).error);
  const own=check(await staff.auth.signInWithPassword({email,password:ownPassword}));
  assert.equal(own.user.app_metadata?.must_change_password,false);
  const after=check(await admin.from('organization_memberships').select('*').eq('id',membership.id).single());
  assert.equal(after.person_id,staffPerson);assert.equal(after.user_id,staffId);assert.deepEqual(after.roles,membership.roles);
  // Owner cannot deactivate themselves; deactivating staff revokes membership, bans Auth user, and kills sessions.
  assert.ok((await owner.functions.invoke('staff-accounts',{body:{action:'deactivate',organizationId:org,personId:ownerPerson}})).error);
  check(await owner.functions.invoke('staff-accounts',{body:{action:'deactivate',organizationId:org,personId:staffPerson}}));
  const deactivatedPerson=check(await admin.from('people').select('status').eq('id',staffPerson).single());
  const deactivatedMembership=check(await admin.from('organization_memberships').select('status').eq('id',membership.id).single());
  assert.equal(deactivatedPerson.status,'inactive');
  assert.equal(deactivatedMembership.status,'inactive');
  assert.ok((await staff.auth.refreshSession()).error);
  check(await staff.auth.signOut({scope:'local'}));
  assert.ok((await staff.auth.signInWithPassword({email,password:ownPassword})).error);
  console.log('PASS: real Auth create/login/reset/deactivate (old session revoked, forced self-change, ban), exact Person membership, roles, locations, staff RLS, denied staff provisioning.');
}catch{
  console.error('FAIL: hosted staff regression; credentials and raw API errors omitted.');process.exitCode=1;
}finally{
  // Only delete IDs created by this script, never look up arbitrary email users.
  if(!staffId && staffPerson){const {data}=await admin.from('organization_memberships').select('user_id').eq('organization_id',org).eq('person_id',staffPerson).maybeSingle();staffId=data?.user_id;}
  let cleanupFailed=false;
  for(const id of [staffId,ownerId].filter(Boolean)){const {error}=await admin.auth.admin.deleteUser(id);if(error)cleanupFailed=true;}
  const {error}=await admin.from('organizations').delete().eq('id',org);if(error)cleanupFailed=true;
  if(cleanupFailed){console.error('FAIL: test-fixture cleanup requires review.');process.exitCode=1;}
}
