// Full-product hosted acceptance harness for The 18th Place.
// Runs only when explicitly invoked by the dedicated acceptance workflow.
// Uses ordinary browser-safe Supabase clients after a single synthetic Owner bootstrap.
import assert from 'node:assert/strict';
import { createClient } from '@supabase/supabase-js';

const url = process.env.VITE_SUPABASE_URL;
const key = process.env.VITE_SUPABASE_PUBLISHABLE_KEY;
const runId = process.env.LOM_ACCEPTANCE_ID || process.env.GITHUB_RUN_ID;
const executionId = process.env.GITHUB_RUN_ID || runId;
const attempt = process.env.GITHUB_RUN_ATTEMPT || '1';
const bootstrapRunId = process.env.LOM_AUTH_BOOTSTRAP_RUN_ID;
if (!url || !key || !runId || !executionId || !bootstrapRunId) throw new Error('Missing acceptance runtime configuration');

const orgCode = `uat-full-${runId}`;
const tag = `UAT-FULL-${runId}-R${executionId}-A${attempt}`;
const bootstrapEmail = 'authp1-uat-20260910-12b440-owner@gmail.com';
const bootstrapPassword = `AuthP1-12b440-${bootstrapRunId}!Aa1`;
const ownerEmail = `uat-full-owner-${executionId}-a${attempt}@gmail.com`;
const ownerPassword = `UatFull-${executionId}-A${attempt}-Owner!Aa9`;
const passwordFor = (role) => `UatFull-${runId}-R${executionId}-A${attempt}-${role}!Aa9`;
const emailFor = (role) => `uat-full-${role.toLowerCase().replaceAll('_','-')}-${runId}-r${executionId}-a${attempt}@example.test`;

const clients = [];
const client = (persist = false, storage) => {
  const c = createClient(url, key, { auth: { persistSession: persist, storage, autoRefreshToken: false, detectSessionInUrl: false } });
  clients.push(c);
  return c;
};
const bootstrap = client();
const owner = client();
const results = [];
const manifest = { runId, executionId, attempt, tag, orgCode, ownerEmail, people: {}, locations: {}, spaces: {} };

const check = async (name, fn) => {
  try {
    await fn();
    results.push({ name, status: 'PASS' });
    console.log('UAT_PASS', name);
  } catch (error) {
    results.push({ name, status: 'FAIL', error: error instanceof Error ? error.message : String(error) });
    console.error('UAT_FAIL', name, error instanceof Error ? error.message : String(error));
    throw error;
  }
};
const data = async (promise, label = 'request') => {
  const r = await promise;
  if (r.error) {
    let detail = '';
    try {
      const response = r.error.context;
      if (response && typeof response.clone === 'function') detail = await response.clone().text();
    } catch {}
    throw new Error(`${label}: ${r.error.code || ''} ${r.error.message || r.error}${detail ? ` | response=${detail}` : ''}`.trim());
  }
  return r.data;
};
const expectDenied = async (promise, label) => {
  const r = await promise;
  assert.ok(r.error, `${label}: operation unexpectedly succeeded`);
  return r.error;
};
const rpc = (c, name, args = {}) => data(c.rpc(name, args), `rpc:${name}`);
const invokeAsSignedIn = async (c, name, body, label) => {
  const session = await data(c.auth.getSession(), `${label} session`);
  const token = session.session?.access_token;
  assert.ok(token, `${label}: authenticated session token missing`);
  assert.equal(token.split('.').length, 3, `${label}: session access token is not a JWT`);
  return data(c.functions.invoke(name, { body, headers: { Authorization: `Bearer ${token}` } }), label);
};
const row = (c, table, values) => data(c.from(table).insert(values).select('*').single(), `insert:${table}`);
const maybe = (c, table, column, value) => data(c.from(table).select('*').eq(column, value).maybeSingle(), `read:${table}`);
const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));

const bootstrapLogin = await bootstrap.auth.signInWithPassword({ email: bootstrapEmail, password: bootstrapPassword });
if (bootstrapLogin.error) throw new Error(`bootstrap Owner sign-in: ${bootstrapLogin.error.message}`);

let org = await data(bootstrap.from('organizations').select('*').eq('code', orgCode).single(), 'bootstrap organization');
assert.equal(org.code, orgCode);

const ownerPersonId = await rpc(bootstrap, 'save_person_profile', {
  p_organization_id: org.id,
  p_person_id: null,
  p_name: `${tag} Owner`,
  p_email: ownerEmail,
  p_phone: '0000000000',
  p_avatar_url: null,
  p_status: 'active',
  p_availability_note: 'Synthetic full-product acceptance Owner',
  p_roles: ['owner'],
  p_location_ids: [],
});
await invokeAsSignedIn(bootstrap, 'staff-accounts', {
  action: 'provision',
  organizationId: org.id,
  personId: ownerPersonId,
  email: ownerEmail,
  password: ownerPassword,
  roles: ['owner'],
  locationIds: [],
  profile: {
    name: `${tag} Owner`,
    phone: '0000000000',
    avatar: '',
    availabilityNote: 'Synthetic full-product acceptance Owner',
  },
}, 'bootstrap provision UAT-FULL-OWNER');

const ownerLogin = await owner.auth.signInWithPassword({ email: ownerEmail, password: ownerPassword });
if (ownerLogin.error) throw new Error(`provisioned Owner sign-in: ${ownerLogin.error.message}`);

await check('Auth: valid Owner login and exact synthetic identity', async () => {
  assert.equal(ownerLogin.data.user.email, ownerEmail);
  const ownerMembership = await data(
    owner.from('organization_memberships')
      .select('organization_id,user_id,person_id,roles,status')
      .eq('organization_id', org.id)
      .eq('user_id', ownerLogin.data.user.id)
      .eq('person_id', ownerPersonId)
      .single(),
    'owner membership'
  );
  assert.equal(ownerMembership.organization_id, org.id);
  assert.equal(ownerMembership.user_id, ownerLogin.data.user.id);
  assert.equal(ownerMembership.person_id, ownerPersonId);
  assert.ok(ownerMembership.roles.includes('owner'));
  assert.equal(ownerMembership.status, 'active');
});

await check('Auth: invalid credentials rejected', async () => {
  const invalid = client();
  const r = await invalid.auth.signInWithPassword({ email: ownerEmail, password: ownerPassword + '-wrong' });
  assert.ok(r.error);
});

await check('Auth: session restore in a fresh client', async () => {
  const store = new Map();
  const storage = { getItem:k=>store.get(k) ?? null, setItem:(k,v)=>store.set(k,v), removeItem:k=>store.delete(k) };
  const a = client(true, storage);
  await data(a.auth.signInWithPassword({ email: ownerEmail, password: ownerPassword }), 'persisted sign-in');
  const b = client(true, storage);
  const s = await data(b.auth.getSession(), 'session restore');
  assert.equal(s.session?.user?.email, ownerEmail);
  await data(a.auth.signOut({ scope: 'local' }), 'persisted local sign-out');
});

let locA, locB, spaceA, spaceB, spaceC;
await check('Locations: create, read, update settings/status and reload', async () => {
  locA = await row(owner, 'locations', {
    organization_id: org.id, name: `${tag} Location Alpha`, code: `${tag}-A`,
    type: 'villa', description: 'Acceptance Alpha', address: 'Synthetic address Alpha',
    contact_phone: '0000000001', contact_email: `alpha-${runId}@example.test`,
    timezone: 'Asia/Ho_Chi_Minh', default_check_in_time: '14:00', default_check_out_time: '11:00', status: 'active'
  });
  locB = await row(owner, 'locations', {
    organization_id: org.id, name: `${tag} Location Beta`, code: `${tag}-B`,
    type: 'villa', description: 'Acceptance Beta', timezone: 'Asia/Bangkok',
    default_check_in_time: '15:00', default_check_out_time: '12:00', status: 'active'
  });
  manifest.locations = { a: locA.id, b: locB.id };
  await rpc(owner, 'update_location_operational', {
    p_location_id: locB.id, p_name: `${tag} Location Beta Updated`, p_code: `${tag}-B`,
    p_type: 'villa', p_description: 'Acceptance Beta updated', p_address: 'Synthetic Beta',
    p_contact_phone: '0000000002', p_contact_email: `beta-${runId}@example.test`,
    p_cover_image_url: null, p_timezone: 'Asia/Ho_Chi_Minh',
    p_default_check_in_time: '15:30', p_default_check_out_time: '11:30', p_status: 'maintenance'
  });
  const reread = await data(owner.from('locations').select('*').eq('id', locB.id).single());
  assert.equal(reread.name, `${tag} Location Beta Updated`);
  assert.equal(reread.status, 'maintenance');
  assert.equal(reread.timezone, 'Asia/Ho_Chi_Minh');
  await rpc(owner, 'update_location_operational', { p_location_id: locB.id, p_name: reread.name, p_code: reread.code,
    p_type: reread.type, p_description: reread.description, p_address: reread.address,
    p_contact_phone: reread.contact_phone, p_contact_email: reread.contact_email,
    p_cover_image_url: reread.cover_image_url, p_timezone: reread.timezone,
    p_default_check_in_time: reread.default_check_in_time, p_default_check_out_time: reread.default_check_out_time, p_status: 'active' });
});

await check('Spaces: create definitions, edit, operational/housekeeping state and scope', async () => {
  const createSpace = async (name, code) => {
    const id = await rpc(owner, 'create_space', {
      p_location_id: locA.id, p_name: `${tag} ${name}`, p_code: `${tag}-${code}`, p_type: 'bedroom',
      p_description: 'Synthetic UAT space', p_capacity: 4, p_floor_zone: 'Floor 1',
      p_images: [], p_amenities: ['Wi-Fi','Air conditioning'], p_operational_status: 'active', p_housekeeping_status: 'clean'
    });
    return data(owner.from('spaces').select('*').eq('id', id).single());
  };
  spaceA = await createSpace('Space A', 'SA');
  spaceB = await createSpace('Space B', 'SB');
  spaceC = await createSpace('Space C', 'SC');
  manifest.spaces = { a: spaceA.id, b: spaceB.id, c: spaceC.id };
  await rpc(owner, 'update_space_definition', {
    p_space_id: spaceC.id, p_name: `${tag} Space C Updated`, p_code: `${tag}-SC`, p_type: 'meeting_room',
    p_description: 'Updated', p_capacity: 8, p_floor_zone: 'Floor 2', p_images: [], p_amenities: ['Projector']
  });
  await rpc(owner, 'set_space_operational_status', { p_space_id: spaceC.id, p_status: 'maintenance' });
  await rpc(owner, 'set_space_housekeeping_status', { p_space_id: spaceC.id, p_status: 'dirty' });
  let reread = await data(owner.from('spaces').select('*').eq('id', spaceC.id).single());
  assert.equal(reread.operational_status, 'maintenance');
  assert.equal(reread.housekeeping_status, 'dirty');
  await rpc(owner, 'set_space_operational_status', { p_space_id: spaceC.id, p_status: 'active' });
  await rpc(owner, 'set_space_housekeeping_status', { p_space_id: spaceC.id, p_status: 'clean' });
});

const specs = {
  ADMIN: { roles:['admin'], locs:[] },
  MANAGER: { roles:['location_manager'], locs:['A','B'] },
  RECEPTION: { roles:['reception'], locs:['A'] },
  HOUSEKEEPING: { roles:['housekeeping'], locs:['A'] },
  MAINTENANCE: { roles:['maintenance'], locs:['A'] },
  SECURITY: { roles:['security'], locs:['A'] },
  ACCOUNTANT: { roles:['accountant'], locs:['A'] },
  COLLABORATOR: { roles:['collaborator'], locs:['A'] },
  MULTIROLE: { roles:['reception','housekeeping'], locs:['A','B'] },
};
const staff = {};
await check('People/access: provision all nine synthetic staff through real staff-accounts flow', async () => {
  for (const [name, spec] of Object.entries(specs)) {
    const email = emailFor(name);
    const password = passwordFor(name);
    const locationIds = spec.locs.map(x => x === 'A' ? locA.id : locB.id);
    const body = { action:'provision', organizationId:org.id, personId:null, email, password,
      roles:spec.roles, locationIds, profile:{ name:`UAT-FULL-${name}`, phone:'0000000000', avatar:'', availabilityNote:`${tag} synthetic` } };
    const provisioned = await invokeAsSignedIn(owner, 'staff-accounts', body, `provision ${name}`);
    const person = await data(owner.from('people').select('*').eq('id', provisioned.personId).single());
    const membership = await data(owner.from('organization_memberships').select('*').eq('person_id', person.id).eq('organization_id',org.id).single());
    const assignments = await data(owner.from('membership_locations').select('location_id').eq('membership_id',membership.id));
    assert.deepEqual([...membership.roles].sort(), [...spec.roles].sort());
    assert.deepEqual(assignments.map(x=>x.location_id).sort(), locationIds.sort());
    assert.equal(person.email, email);
    const c = client();
    const login = await data(c.auth.signInWithPassword({email,password}), `login ${name}`);
    assert.equal(login.user.id, membership.user_id);
    staff[name] = { client:c, email, password, person, membership };
    manifest.people[name] = { email, personId:person.id, membershipId:membership.id, userId:membership.user_id };
  }
});

await check('Roles/scopes: exact Location visibility for single/multi-location users', async () => {
  for (const name of ['MANAGER','RECEPTION','HOUSEKEEPING','MAINTENANCE','SECURITY','ACCOUNTANT','COLLABORATOR','MULTIROLE']) {
    const rows = await data(staff[name].client.from('locations').select('id').in('id',[locA.id,locB.id]));
    const actual = rows.map(x=>x.id).sort();
    const expected = specs[name].locs.map(x=>x==='A'?locA.id:locB.id).sort();
    assert.deepEqual(actual, expected, `${name} scope mismatch`);
  }
  const adminRows = await data(staff.ADMIN.client.from('locations').select('id').in('id',[locA.id,locB.id]));
  assert.equal(adminRows.length,2);
});

await check('Authorization: backend denial is independent from UI hiding', async () => {
  await expectDenied(staff.SECURITY.client.from('spaces').insert({ location_id:locA.id, name:`${tag} Forbidden`, code:`${tag}-FORBIDDEN`, type:'bedroom' }), 'security create space');
  await expectDenied(staff.ACCOUNTANT.client.rpc('create_booking_with_spaces',{
    p_location_id:locA.id,p_space_ids:[spaceB.id],p_customer_name:`${tag} forbidden accountant`,
    p_start_at:'2036-06-01T07:00:00Z',p_end_at:'2036-06-02T04:00:00Z'
  }), 'accountant booking');
  await expectDenied(staff.COLLABORATOR.client.rpc('create_maintenance_issue',{
    p_location_id:locA.id,p_space_id:spaceB.id,p_asset_id:null,p_reported_by_label:'UAT',
    p_assigned_to_person_id:null,p_severity:'low',p_description:`${tag} forbidden collaborator`
  }), 'collaborator maintenance');
});

let mainBooking, prepTask, turnoverTask, occupiedIssue;
await check('Guest lifecycle: Booking -> prep task -> check-in -> occupied -> critical incident -> check-out -> turnover -> clean', async () => {
  mainBooking = await rpc(staff.RECEPTION.client,'create_booking_with_spaces',{
    p_location_id:locA.id,p_space_ids:[spaceA.id],p_customer_name:`${tag} Guest Lifecycle`,
    p_customer_identification:'UAT-ID-001',p_start_at:'2036-01-10T07:00:00Z',p_end_at:'2036-01-12T04:00:00Z',
    p_type:'overnight',p_guest_count:2,p_customer_email:`guest-${runId}@example.test`,p_customer_phone:'0000000003',
    p_source:'UAT',p_notes:'Synthetic acceptance',p_special_requests:'Quiet room',
    p_base_amount:1000,p_cleaning_fee:100,p_tax_amount:50,p_discount_amount:0,p_total_amount:1150,p_currency:'VND',p_deposit_amount:200
  });
  let b = await data(owner.from('bookings').select('*').eq('id',mainBooking).single());
  assert.equal(b.booking_status,'pending');
  await rpc(staff.RECEPTION.client,'set_booking_status',{p_booking_id:mainBooking,p_status:'confirmed'});
  const tasks = await data(owner.from('tasks').select('*').eq('booking_id',mainBooking));
  prepTask = tasks.find(x=>x.system_key==='booking_pre_arrival');
  turnoverTask = tasks.find(x=>x.system_key==='booking_post_checkout');
  assert.ok(prepTask && turnoverTask);
  await rpc(owner,'update_task_core',{p_task_id:prepTask.id,p_space_id:prepTask.space_id,p_booking_id:mainBooking,p_asset_id:null,
    p_maintenance_issue_id:null,p_title:prepTask.title,p_description:prepTask.description,p_type:prepTask.type,p_priority:prepTask.priority,
    p_assigned_to_person_id:staff.HOUSEKEEPING.person.id,p_due_at:prepTask.due_at,p_status:'todo'});
  await rpc(staff.HOUSEKEEPING.client,'complete_task_with_operations',{p_task_id:prepTask.id,p_note:'UAT prepared'});
  await rpc(staff.RECEPTION.client,'set_booking_status',{p_booking_id:mainBooking,p_status:'checked_in'});
  let s = await data(owner.from('spaces').select('*').eq('id',spaceA.id).single());
  assert.equal(s.occupancy_status,'occupied');

  occupiedIssue = await rpc(staff.MAINTENANCE.client,'create_maintenance_issue',{
    p_location_id:locA.id,p_space_id:spaceA.id,p_asset_id:null,p_reported_by_label:'UAT-FULL-MAINTENANCE',
    p_assigned_to_person_id:null,p_severity:'critical',p_description:`${tag} critical occupied incident`
  });
  b = await data(owner.from('bookings').select('booking_status').eq('id',mainBooking).single());
  assert.equal(b.booking_status,'checked_in');
  await expectDenied(staff.RECEPTION.client.rpc('create_booking_with_spaces',{
    p_location_id:locA.id,p_space_ids:[spaceA.id],p_customer_name:`${tag} blocked admission`,
    p_start_at:'2036-01-10T08:00:00Z',p_end_at:'2036-01-11T04:00:00Z'
  }), 'critical occupied admission');

  await rpc(owner,'set_maintenance_issue_status',{p_issue_id:occupiedIssue,p_status:'triaged',p_resolution:null});
  // Assignment is a status transition driven by the selected assignee already on the issue record boundary.
  await rpc(owner,'assign_maintenance_issue',{p_issue_id:occupiedIssue,p_assigned_to_person_id:staff.MAINTENANCE.person.id});
  await rpc(staff.MAINTENANCE.client,'set_maintenance_issue_status',{p_issue_id:occupiedIssue,p_status:'in_progress',p_resolution:null});
  await rpc(staff.MAINTENANCE.client,'set_maintenance_issue_status',{p_issue_id:occupiedIssue,p_status:'resolved',p_resolution:'UAT repair complete'});
  await rpc(owner,'set_maintenance_issue_status',{p_issue_id:occupiedIssue,p_status:'closed',p_resolution:'UAT repair complete'});

  await rpc(staff.RECEPTION.client,'set_booking_status',{p_booking_id:mainBooking,p_status:'checked_out'});
  s = await data(owner.from('spaces').select('*').eq('id',spaceA.id).single());
  assert.equal(s.occupancy_status,'vacant');
  assert.equal(s.housekeeping_status,'dirty');
  turnoverTask = await data(owner.from('tasks').select('*').eq('booking_id',mainBooking).eq('system_key','booking_post_checkout').single());
  await rpc(owner,'update_task_core',{p_task_id:turnoverTask.id,p_space_id:turnoverTask.space_id,p_booking_id:mainBooking,p_asset_id:null,
    p_maintenance_issue_id:null,p_title:turnoverTask.title,p_description:turnoverTask.description,p_type:turnoverTask.type,p_priority:turnoverTask.priority,
    p_assigned_to_person_id:staff.HOUSEKEEPING.person.id,p_due_at:turnoverTask.due_at,p_status:'todo'});
  await rpc(staff.HOUSEKEEPING.client,'complete_task_with_operations',{p_task_id:turnoverTask.id,p_note:'UAT turnover complete'});
  // Retry must be idempotent.
  await rpc(staff.HOUSEKEEPING.client,'complete_task_with_operations',{p_task_id:turnoverTask.id,p_note:'UAT repeated completion'});
  s = await data(owner.from('spaces').select('*').eq('id',spaceA.id).single());
  assert.equal(s.occupancy_status,'vacant'); assert.equal(s.housekeeping_status,'clean');
});

await check('Bookings: overlap/different-space/adjacent/edit-conflict/cancel/no-show atomic behavior', async () => {
  const first = await rpc(owner,'create_booking_with_spaces',{p_location_id:locA.id,p_space_ids:[spaceB.id],p_customer_name:`${tag} Collision Base`,p_start_at:'2036-02-01T07:00:00Z',p_end_at:'2036-02-03T04:00:00Z'});
  await expectDenied(owner.rpc('create_booking_with_spaces',{p_location_id:locA.id,p_space_ids:[spaceB.id],p_customer_name:`${tag} Collision Loser`,p_start_at:'2036-02-02T07:00:00Z',p_end_at:'2036-02-04T04:00:00Z'}),'same-space overlap');
  const different = await rpc(owner,'create_booking_with_spaces',{p_location_id:locA.id,p_space_ids:[spaceC.id],p_customer_name:`${tag} Different Space`,p_start_at:'2036-02-02T07:00:00Z',p_end_at:'2036-02-04T04:00:00Z'});
  const adjacent = await rpc(owner,'create_booking_with_spaces',{p_location_id:locA.id,p_space_ids:[spaceB.id],p_customer_name:`${tag} Adjacent`,p_start_at:'2036-02-03T04:00:00Z',p_end_at:'2036-02-04T04:00:00Z'});
  assert.ok(different && adjacent);
  const editable = await rpc(owner,'create_booking_with_spaces',{p_location_id:locA.id,p_space_ids:[spaceC.id],p_customer_name:`${tag} Editable`,p_start_at:'2036-03-01T07:00:00Z',p_end_at:'2036-03-02T04:00:00Z'});
  await expectDenied(owner.rpc('update_booking_with_spaces',{p_booking_id:editable,p_space_ids:[spaceB.id],p_customer_name:`${tag} Editable`,p_start_at:'2036-02-02T07:00:00Z',p_end_at:'2036-02-03T04:00:00Z',p_type:'overnight',p_guest_count:1,p_customer_email:null,p_customer_phone:null,p_customer_identification:null,p_source:'UAT',p_booking_status:'pending',p_payment_status:'unpaid',p_base_amount:0,p_cleaning_fee:0,p_tax_amount:0,p_discount_amount:0,p_total_amount:0,p_currency:'VND',p_deposit_amount:0,p_notes:null,p_special_requests:null}),'edit into conflict');
  const unchanged = await data(owner.from('bookings').select('start_at').eq('id',editable).single());
  assert.ok(String(unchanged.start_at).startsWith('2036-03-01'));
  await rpc(owner,'set_booking_status',{p_booking_id:first,p_status:'cancelled'});
  const released = await data(owner.from('space_reservations').select('*').eq('booking_id',first));
  assert.ok(released.every(x=>!x.active));
  const noShow = await rpc(owner,'create_booking_with_spaces',{p_location_id:locA.id,p_space_ids:[spaceB.id],p_customer_name:`${tag} No Show`,p_start_at:'2036-04-01T07:00:00Z',p_end_at:'2036-04-02T04:00:00Z'});
  await rpc(owner,'set_booking_status',{p_booking_id:noShow,p_status:'confirmed'});
  await rpc(owner,'set_booking_status',{p_booking_id:noShow,p_status:'no_show'});
  assert.ok((await data(owner.from('space_reservations').select('*').eq('booking_id',noShow))).every(x=>!x.active));
});

await check('Bookings: all currently modeled booking types commit canonically', async () => {
  const types=['overnight','day_use','event','internal','maintenance_block'];
  for(let i=0;i<types.length;i++){
    const start=`2037-0${i+1}-01T07:00:00Z`, end=`2037-0${i+1}-02T04:00:00Z`;
    const id=await rpc(owner,'create_booking_with_spaces',{p_location_id:locA.id,p_space_ids:[spaceC.id],p_customer_name:`${tag} Type ${types[i]}`,p_start_at:start,p_end_at:end,p_type:types[i]});
    const b=await data(owner.from('bookings').select('type').eq('id',id).single()); assert.equal(b.type,types[i]);
    await rpc(owner,'set_booking_status',{p_booking_id:id,p_status:'cancelled'});
  }
});

let manualTask;
await check('Tasks: create/edit/reassign/checklist/complete plus worker boundaries', async () => {
  manualTask=await rpc(owner,'create_task_with_checklist',{p_location_id:locA.id,p_space_id:spaceB.id,p_booking_id:null,p_asset_id:null,p_maintenance_issue_id:null,
    p_title:`${tag} Manual Task`,p_description:'Initial',p_type:'housekeeping',p_priority:'high',p_assigned_to_person_id:staff.HOUSEKEEPING.person.id,p_due_at:'2036-05-01T07:00:00Z',p_status:'todo',p_checklist:[{text:'Step one'},{text:'Step two'}]});
  let items=await data(owner.from('task_checklist_items').select('*').eq('task_id',manualTask).order('sort_order'));
  await rpc(staff.HOUSEKEEPING.client,'set_task_checklist_item_completed',{p_item_id:items[0].id,p_completed:true});
  await expectDenied(staff.SECURITY.client.rpc('set_task_checklist_item_completed',{p_item_id:items[1].id,p_completed:true}),'unassigned security checklist');
  await rpc(owner,'update_task_core',{p_task_id:manualTask,p_space_id:spaceB.id,p_booking_id:null,p_asset_id:null,p_maintenance_issue_id:null,
    p_title:`${tag} Manual Task Updated`,p_description:'Updated',p_type:'housekeeping',p_priority:'urgent',p_assigned_to_person_id:staff.MULTIROLE.person.id,p_due_at:'2036-05-01T08:00:00Z',p_status:'in_progress'});
  await rpc(staff.MULTIROLE.client,'set_task_checklist_item_completed',{p_item_id:items[1].id,p_completed:true});
  await rpc(staff.MULTIROLE.client,'complete_task_with_operations',{p_task_id:manualTask,p_note:'UAT done'});
  const t=await data(owner.from('tasks').select('*').eq('id',manualTask).single());
  assert.equal(t.status,'completed'); assert.equal(t.priority,'urgent');
});

let asset;
await check('Assets: create/edit relationship and prohibited Location reassignment boundary', async () => {
  asset=await row(owner,'assets',{location_id:locA.id,space_id:spaceB.id,code:`${tag}-ASSET`,name:`${tag} Asset`,category:'equipment',condition:'good',purchase_price:100});
  await data(owner.from('assets').update({name:`${tag} Asset Updated`,condition:'needs_attention',updated_at:new Date().toISOString()}).eq('id',asset.id).eq('location_id',locA.id).select('id').single());
  const a=await data(owner.from('assets').select('*').eq('id',asset.id).single()); assert.equal(a.location_id,locA.id); assert.equal(a.condition,'needs_attention');
  // Location is deliberately not part of the product edit payload. A Maintenance user can manage Assets at A,
  // but has no scope at B. PostgREST may surface an RLS-filtered UPDATE as success with zero affected rows,
  // so verify both the affected-row result and the canonical persisted Location.
  const reassignment=await staff.MAINTENANCE.client.from('assets').update({location_id:locB.id}).eq('id',asset.id).select('id,location_id');
  if(reassignment.error){
    assert.ok(reassignment.error,'asset reassignment denial error expected');
  }else{
    assert.equal(reassignment.data?.length ?? 0,0,'out-of-scope asset reassignment affected a row');
  }
  const persisted=await data(owner.from('assets').select('location_id').eq('id',asset.id).single());
  assert.equal(persisted.location_id,locA.id,'asset Location changed across scope boundary');
});

await check('Maintenance: all severities + assignment/status lifecycle + generated repair task', async () => {
  for(const severity of ['low','normal','high']){
    const id=await rpc(owner,'create_maintenance_issue',{p_location_id:locA.id,p_space_id:spaceB.id,p_asset_id:asset.id,p_reported_by_label:'UAT-FULL',p_assigned_to_person_id:null,p_severity:severity,p_description:`${tag} ${severity} issue`});
    const repair=await data(owner.from('tasks').select('*').eq('maintenance_issue_id',id)); assert.equal(repair.length,1);
    await rpc(owner,'set_maintenance_issue_status',{p_issue_id:id,p_status:'triaged',p_resolution:null});
    await rpc(owner,'assign_maintenance_issue',{p_issue_id:id,p_assigned_to_person_id:staff.MAINTENANCE.person.id});
    await rpc(staff.MAINTENANCE.client,'set_maintenance_issue_status',{p_issue_id:id,p_status:'in_progress',p_resolution:null});
    await rpc(staff.MAINTENANCE.client,'set_maintenance_issue_status',{p_issue_id:id,p_status:'resolved',p_resolution:`${severity} fixed`});
    await rpc(owner,'set_maintenance_issue_status',{p_issue_id:id,p_status:'closed',p_resolution:`${severity} fixed`});
  }
  await expectDenied(staff.SECURITY.client.rpc('set_maintenance_issue_status',{p_issue_id:occupiedIssue,p_status:'closed',p_resolution:'forbidden'}),'security close issue');
});

let item, stockA, stockB;
await check('Inventory: catalog, stock locations/settings, in/transfer/consumption/adjustment and atomic rejection', async () => {
  const category=await row(owner,'inventory_categories',{organization_id:org.id,name:`${tag} Category`,description:'Synthetic',active:true});
  item=await row(owner,'inventory_items',{organization_id:org.id,category_id:category.id,name:`${tag} Item`,code:`${tag}-ITEM`,base_unit:'unit',minimum_stock:20,active:true});
  stockA=await row(owner,'stock_locations',{location_id:locA.id,space_id:spaceB.id,name:`${tag} Store A`,code:`${tag}-STORE-A`,active:true});
  stockB=await row(owner,'stock_locations',{location_id:locA.id,name:`${tag} Store B`,code:`${tag}-STORE-B`,active:true});
  await data(owner.from('location_inventory_settings').upsert({location_id:locA.id,inventory_item_id:item.id,minimum_stock:25,active:true},{onConflict:'location_id,inventory_item_id'}));
  const move=(c,type,qty,from,to,reason)=>c.rpc('record_stock_movement',{p_location_id:locA.id,p_inventory_item_id:item.id,p_type:type,p_quantity:qty,p_unit:'unit',p_from_stock_location_id:from,p_to_stock_location_id:to,p_reason:reason,p_note:'UAT',p_booking_id:null,p_task_id:null,p_space_id:null,p_maintenance_issue_id:null});
  await data(move(owner,'stock_in',100,null,stockA.id,'UAT inbound'));
  await data(move(owner,'transfer',30,stockA.id,stockB.id,'UAT transfer'));
  await data(move(staff.HOUSEKEEPING.client,'consumption',5,stockB.id,null,'UAT consumption'));
  await data(move(owner,'adjustment_in',10,null,stockB.id,'UAT adjustment'));
  await expectDenied(move(staff.HOUSEKEEPING.client,'stock_in',1,null,stockB.id,'forbidden inbound'),'housekeeping non-consumption movement');
  const before=await data(owner.from('stock_balances').select('*').eq('inventory_item_id',item.id));
  await expectDenied(move(owner,'stock_out',10000,stockB.id,null,'insufficient'),'insufficient stock');
  const after=await data(owner.from('stock_balances').select('*').eq('inventory_item_id',item.id));
  assert.deepEqual(after.map(x=>[x.stock_location_id,Number(x.quantity)]).sort(),before.map(x=>[x.stock_location_id,Number(x.quantity)]).sort());
  assert.ok((await data(owner.from('stock_movements').select('*').eq('inventory_item_id',item.id))).length>=4);
});

await check('People/access: role reduction and Location removal converge at backend immediately', async () => {
  const target=staff.MULTIROLE;
  await rpc(owner,'save_person_profile',{p_organization_id:org.id,p_person_id:target.person.id,p_name:target.person.name,p_email:target.email,p_phone:target.person.phone,p_avatar_url:target.person.avatar_url,p_status:'active',p_availability_note:'reduced',p_roles:['housekeeping'],p_location_ids:[locA.id]});
  const locs=await data(target.client.from('locations').select('id').in('id',[locA.id,locB.id]));
  assert.deepEqual(locs.map(x=>x.id),[locA.id]);
  await expectDenied(target.client.rpc('create_booking_with_spaces',{p_location_id:locA.id,p_space_ids:[spaceB.id],p_customer_name:'role reduced',p_start_at:'2038-01-01T07:00:00Z',p_end_at:'2038-01-02T04:00:00Z'}),'role reduction booking denial');

  const receptionist=staff.RECEPTION;
  await rpc(owner,'save_person_profile',{p_organization_id:org.id,p_person_id:receptionist.person.id,p_name:receptionist.person.name,p_email:receptionist.email,p_phone:receptionist.person.phone,p_avatar_url:receptionist.person.avatar_url,p_status:'active',p_availability_note:'zero locations',p_roles:['reception'],p_location_ids:[]});
  const none=await data(receptionist.client.from('locations').select('id').in('id',[locA.id,locB.id]));
  assert.equal(none.length,0);
  await expectDenied(receptionist.client.rpc('create_booking_with_spaces',{p_location_id:locA.id,p_space_ids:[spaceB.id],p_customer_name:'revoked',p_start_at:'2038-02-01T07:00:00Z',p_end_at:'2038-02-02T04:00:00Z'}),'last Location removal denial');
});

await check('Realtime: independent session receives canonical Task update', async () => {
  const watcher=staff.HOUSEKEEPING.client;
  await watcher.realtime.setAuth();
  const events=[];
  const channel=watcher.channel(`${tag}-task-rt`).on('postgres_changes',{event:'UPDATE',schema:'public',table:'tasks',filter:`id=eq.${manualTask}`},p=>events.push(p));
  await new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>reject(new Error('Realtime subscribe timeout')),15000);
    channel.subscribe((status)=>{if(status==='SUBSCRIBED'){clearTimeout(timer);resolve();}if(status==='CHANNEL_ERROR'||status==='TIMED_OUT'){clearTimeout(timer);reject(new Error(status));}});
  });
  // Reassign back to housekeeping so the watcher is authorized for the row.
  const current=await data(owner.from('tasks').select('*').eq('id',manualTask).single());
  // Completed tasks reject mutation; use a fresh task.
  const rtTask=await rpc(owner,'create_task_with_checklist',{p_location_id:locA.id,p_space_id:null,p_booking_id:null,p_asset_id:null,p_maintenance_issue_id:null,p_title:`${tag} RT Task`,p_description:'RT',p_type:'housekeeping',p_priority:'normal',p_assigned_to_person_id:staff.HOUSEKEEPING.person.id,p_due_at:'2038-03-01T07:00:00Z',p_status:'todo',p_checklist:[]});
  await watcher.removeChannel(channel);
  const rtEvents=[];
  const rt=watcher.channel(`${tag}-task-rt2`).on('postgres_changes',{event:'UPDATE',schema:'public',table:'tasks',filter:`id=eq.${rtTask}`},p=>rtEvents.push(p));
  await new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(new Error('Realtime resubscribe timeout')),15000);rt.subscribe(status=>{if(status==='SUBSCRIBED'){clearTimeout(timer);resolve();}if(status==='CHANNEL_ERROR'||status==='TIMED_OUT'){clearTimeout(timer);reject(new Error(status));}});});
  const row=await data(owner.from('tasks').select('*').eq('id',rtTask).single());
  await rpc(owner,'update_task_core',{p_task_id:rtTask,p_space_id:null,p_booking_id:null,p_asset_id:null,p_maintenance_issue_id:null,p_title:row.title+' Updated',p_description:row.description,p_type:row.type,p_priority:'high',p_assigned_to_person_id:staff.HOUSEKEEPING.person.id,p_due_at:row.due_at,p_status:'in_progress'});
  const end=Date.now()+15000; while(!rtEvents.length && Date.now()<end) await sleep(100);
  assert.ok(rtEvents.length>0,'Realtime task update was not delivered');
  assert.equal(await watcher.removeChannel(rt),'ok');
});

await check('Activity: canonical mutations produce scoped actor/entity/timestamp entries', async () => {
  const logs=await data(owner.from('activity_logs').select('*').eq('organization_id',org.id).ilike('description',`%${tag}%`).limit(200));
  // Not every trusted description includes the tag; also require known entity logs.
  const entityLogs=await data(owner.from('activity_logs').select('*').eq('organization_id',org.id).in('entity_id',[mainBooking,manualTask,occupiedIssue,asset.id]));
  assert.ok(entityLogs.length>0);
  assert.ok(entityLogs.every(x=>x.created_at && x.actor_user_id));
  const restricted=await data(staff.SECURITY.client.from('activity_logs').select('id').eq('organization_id',org.id));
  assert.equal(restricted.length,0);
});

await check('Reload/persistence: fresh authenticated clients see canonical final state', async () => {
  const fresh=client();
  await data(fresh.auth.signInWithPassword({email:ownerEmail,password:ownerPassword}));
  const b=await data(fresh.from('bookings').select('booking_status').eq('id',mainBooking).single());
  const s=await data(fresh.from('spaces').select('occupancy_status,housekeeping_status').eq('id',spaceA.id).single());
  const t=await data(fresh.from('tasks').select('status').eq('id',manualTask).single());
  assert.equal(b.booking_status,'checked_out'); assert.deepEqual(s,{occupancy_status:'vacant',housekeeping_status:'clean'}); assert.equal(t.status,'completed');
  await fresh.auth.signOut();
});

await check('Auth: logout invalidates local session state', async () => {
  const c=client();
  await data(c.auth.signInWithPassword({email:staff.SECURITY.email,password:staff.SECURITY.password}));
  await data(c.auth.signOut());
  const session=await data(c.auth.getSession());
  assert.equal(session.session,null);
});

await check('Browser matrix setup: restore canonical Reception and Multirole assignments after revocation evidence', async () => {
  const reception=staff.RECEPTION;
  await rpc(owner,'save_person_profile',{p_organization_id:org.id,p_person_id:reception.person.id,p_name:reception.person.name,p_email:reception.email,p_phone:reception.person.phone,p_avatar_url:reception.person.avatar_url,p_status:'active',p_availability_note:'browser matrix',p_roles:['reception'],p_location_ids:[locA.id]});
  const multi=staff.MULTIROLE;
  await rpc(owner,'save_person_profile',{p_organization_id:org.id,p_person_id:multi.person.id,p_name:multi.person.name,p_email:multi.email,p_phone:multi.person.phone,p_avatar_url:multi.person.avatar_url,p_status:'active',p_availability_note:'browser matrix',p_roles:['reception','housekeeping'],p_location_ids:[locA.id,locB.id]});
  const receptionLocations=await data(reception.client.from('locations').select('id').in('id',[locA.id,locB.id]));
  assert.deepEqual(receptionLocations.map(x=>x.id).sort(),[locA.id]);
  const multiLocations=await data(multi.client.from('locations').select('id').in('id',[locA.id,locB.id]));
  assert.deepEqual(multiLocations.map(x=>x.id).sort(),[locA.id,locB.id].sort());
});

console.log('UAT_MANIFEST', JSON.stringify(manifest));
console.log('UAT_RESULTS', JSON.stringify(results));
console.log('FULL_PRODUCT_HOSTED_UAT_PASS', results.length);
for (const c of clients) {
  try { await c.removeAllChannels(); } catch {}
}
