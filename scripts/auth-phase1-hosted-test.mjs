import { createClient } from '@supabase/supabase-js';

const url = process.env.VITE_SUPABASE_URL;
const key = process.env.VITE_SUPABASE_PUBLISHABLE_KEY;
const password = process.env.LOM_AUTH_P1_PASSWORD;
if (!url || !key || !password) throw new Error('Hosted Phase 1 test requires Supabase URL/key and LOM_AUTH_P1_PASSWORD.');

const fixture = {
  orgA: '7e0bf439-8f44-440e-b3d7-8b5b141160ec',
  orgB: '21ea71a2-7329-4387-afd9-e48c6656a908',
  locA1: 'cc7b589c-aec7-4f8d-83b2-1b7c99dd40a8',
  locA2: '7d08c71e-6d59-4df0-90eb-53b06edb2e9c',
  locB1: '0a4728bb-646f-49ff-9d5e-c4320b4d0c45',
  spaceA1: '1834606e-adbe-4514-b95f-e0211bf9a3d9',
  bookingA1: '8d722619-2b87-4267-89ec-d195e5339555',
  bookingA2: '7e4b7c99-978b-4c2d-b36a-06da1a7b2797',
  bookingB1: '890f4994-f64b-454a-a580-36d0be944d56',
  assetA1: 'bd0a0a6f-fc45-448b-8551-dc1f772a65d9',
  maintA1: '6f436ecb-6202-46ce-9c32-c97b3e6718e3',
  managerPerson: '40c5b020-addf-45c2-8498-8a74da155a0d',
  housekeepingPerson: '57b3af6c-4e38-4730-af02-42f7ee425971',
  securityPerson: 'f4c47205-d6cb-4659-84d5-d8fd494b3208',
};
const prefix = 'authp1-uat-20260910-12b440';
const specs = {
  owner: { email: `${prefix}-owner@example.com`, personId: '92767742-348c-48f7-93e4-704d269b2f72', roles: ['owner'], locations: [], name: 'P1 Owner A', phone: '0900000001' },
  admin: { email: `${prefix}-admin@example.com`, personId: '20feb461-e178-4675-a068-4a8149e41a23', roles: ['admin'], locations: [], name: 'P1 Admin A', phone: '0900000002' },
  manager: { email: `${prefix}-manager@example.com`, personId: fixture.managerPerson, roles: ['location_manager'], locations: [fixture.locA1], name: 'P1 Manager A1', phone: '0900000003' },
  reception: { email: `${prefix}-reception@example.com`, personId: '1f4aee8e-1ecb-446c-8779-5635896e270f', roles: ['reception'], locations: [fixture.locA1], name: 'P1 Reception A1', phone: '0900000004' },
  housekeeping: { email: `${prefix}-housekeeping@example.com`, personId: fixture.housekeepingPerson, roles: ['housekeeping'], locations: [fixture.locA1], name: 'P1 Housekeeping A1', phone: '0900000005' },
  maintenance: { email: `${prefix}-maintenance@example.com`, personId: 'bd7e4c7b-8460-4373-bf32-b1b0a1d91bfd', roles: ['maintenance'], locations: [fixture.locA1], name: 'P1 Maintenance A1', phone: '0900000006' },
  security: { email: `${prefix}-security@example.com`, personId: fixture.securityPerson, roles: ['security'], locations: [fixture.locA1], name: 'P1 Security A1', phone: '0900000007' },
  accountant: { email: `${prefix}-accountant@example.com`, personId: 'fb8b81c1-847b-4427-aada-4ebdd6e4b269', roles: ['accountant'], locations: [fixture.locA1], name: 'P1 Accountant A1', phone: '0900000008' },
  collaborator: { email: `${prefix}-collaborator@example.com`, personId: '2d0b1e60-250f-450e-a4d8-8b96d4842acf', roles: ['collaborator'], locations: [fixture.locA1], name: 'P1 Collaborator A1', phone: '0900000009' },
  multi: { email: `${prefix}-multi@example.com`, personId: '88164f15-6cd6-42a7-9256-e6485fead597', roles: ['reception', 'accountant'], locations: [fixture.locA1], name: 'P1 Multi A1', phone: '0900000010' },
  ownerB: { email: `${prefix}-ownerb@example.com`, personId: '83986c38-2a74-4dac-bdff-51551ba77f0a', roles: ['owner'], locations: [], name: 'P1 Owner B', phone: '0900000011' },
  receptionA2: { email: `${prefix}-receptiona2@example.com`, personId: '1a75526d-017f-4e2e-a80c-4851a8b073f8', roles: ['reception'], locations: [fixture.locA2], name: 'P1 Reception A2', phone: '0900000012' },
};

const clients = new Map();
const checks = [];
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
function assert(condition, message) { if (!condition) throw new Error(message); }
function pass(name, detail = '') { checks.push({ name, detail }); console.log(`PASS ${name}${detail ? ` — ${detail}` : ''}`); }
function clientFor(name = '') {
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    realtime: { params: { eventsPerSecond: 20 } },
    global: { headers: name ? { 'x-client-info': `lom-auth-p1-${name}` } : {} },
  });
}
async function data(promise, label) {
  const result = await promise;
  if (result.error) throw new Error(`${label}: ${result.error.message}`);
  return result.data;
}
async function signInOrSignUp(name) {
  const spec = specs[name];
  const c = clientFor(name);
  let login = await c.auth.signInWithPassword({ email: spec.email, password });
  if (login.error) {
    const signup = await c.auth.signUp({ email: spec.email, password, options: { data: { phase1_fixture: '12b440' } } });
    if (signup.error) throw new Error(`${name} signup: ${signup.error.message}`);
    if (!signup.data.session) throw new Error(`${name} signup created no authenticated session (email confirmation is enabled).`);
  }
  const claim = await c.rpc('claim_membership_invitation');
  if (claim.error && !/no invitation|not found/i.test(claim.error.message)) throw new Error(`${name} invitation claim: ${claim.error.message}`);
  clients.set(name, c);
  return c;
}
async function provisionWithOwner(owner, name) {
  const spec = specs[name];
  const probe = clientFor(`${name}-probe`);
  const existing = await probe.auth.signInWithPassword({ email: spec.email, password });
  if (!existing.error) {
    clients.set(name, probe);
    return probe;
  }
  const response = await owner.functions.invoke('staff-accounts', {
    body: {
      action: 'provision', organizationId: fixture.orgA, personId: spec.personId,
      email: spec.email, password, roles: spec.roles, locationIds: spec.locations,
      profile: { name: spec.name, phone: spec.phone, avatar: '', availabilityNote: `${name}-private` },
    },
  });
  if (response.error) throw new Error(`${name} staff provisioning: ${response.error.message}`);
  const c = clientFor(name);
  const login = await c.auth.signInWithPassword({ email: spec.email, password });
  if (login.error) throw new Error(`${name} login after provisioning: ${login.error.message}`);
  clients.set(name, c);
  return c;
}
async function savePerson(owner, name, roles, locations) {
  const spec = specs[name];
  await data(owner.rpc('save_person_profile', {
    p_organization_id: fixture.orgA, p_person_id: spec.personId, p_name: spec.name,
    p_email: spec.email, p_phone: spec.phone, p_avatar_url: null, p_status: 'active',
    p_availability_note: `${name}-private`, p_roles: roles, p_location_ids: locations,
  }), `save_person_profile ${name}`);
}
async function ids(c, table, select = 'id') {
  const rows = await data(c.from(table).select(select), `${table} SELECT`);
  return rows;
}
async function rpcArray(c, fn, org = fixture.orgA) {
  const value = await data(c.rpc(fn, { p_organization_id: org }), fn);
  assert(Array.isArray(value), `${fn} did not return an array`);
  return value;
}
function expectOnlyLocations(rows, expected, label) {
  const got = rows.map((r) => r.id).sort();
  const want = [...expected].sort();
  assert(JSON.stringify(got) === JSON.stringify(want), `${label}: locations ${JSON.stringify(got)} != ${JSON.stringify(want)}`);
}
async function subscribe(c, name, handlers) {
  const events = [];
  let channel = c.channel(`auth-p1-${name}-${Math.random().toString(36).slice(2)}`);
  for (const h of handlers) {
    channel = channel.on('postgres_changes', h.filter, (payload) => events.push({ tag: h.tag, payload }));
  }
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`Realtime subscribe timeout: ${name}`)), 10000);
    channel.subscribe((status) => {
      if (status === 'SUBSCRIBED') { clearTimeout(timer); resolve(); }
      if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') { clearTimeout(timer); reject(new Error(`Realtime ${name}: ${status}`)); }
    });
  });
  return { channel, events };
}
async function waitFor(predicate, label, timeout = 10000) {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    if (predicate()) return;
    await sleep(150);
  }
  throw new Error(`Timed out waiting for ${label}`);
}

const owner = await signInOrSignUp('owner');
const ownerB = await signInOrSignUp('ownerB');
for (const name of ['admin','manager','reception','housekeeping','maintenance','security','accountant','collaborator','multi','receptionA2']) {
  await provisionWithOwner(owner, name);
}
// Make reruns deterministic after prior revocation/scope tests.
for (const name of ['admin','manager','reception','housekeeping','maintenance','security','accountant','collaborator','multi','receptionA2']) {
  await savePerson(owner, name, specs[name].roles, specs[name].locations);
}
pass('Auth + invitation/staff provisioning', '12 real hosted Auth sessions established');

const expectedLocations = {
  owner: [fixture.locA1, fixture.locA2], admin: [fixture.locA1, fixture.locA2], manager: [fixture.locA1],
  reception: [fixture.locA1], housekeeping: [fixture.locA1], maintenance: [fixture.locA1], security: [fixture.locA1],
  accountant: [fixture.locA1], collaborator: [fixture.locA1], multi: [fixture.locA1], receptionA2: [fixture.locA2], ownerB: [fixture.locB1],
};
for (const [name, expected] of Object.entries(expectedLocations)) {
  const rows = await ids(clients.get(name), 'locations', 'id,organization_id');
  expectOnlyLocations(rows, expected, name);
}
pass('Organization / Location isolation', 'Owner/Admin A1+A2; non-admin explicit assignment; Org B isolated');

for (const name of ['reception','housekeeping','maintenance','security','accountant','collaborator','multi']) {
  const c = clients.get(name);
  const memberships = await data(c.from('organization_memberships').select('*'), `${name} raw memberships`);
  assert(memberships.length === 1, `${name} recovered coworker memberships`);
  assert(memberships[0].user_id === (await c.auth.getUser()).data.user.id, `${name} did not receive only own membership`);
  const people = await data(c.from('people').select('*'), `${name} raw people`);
  assert(people.length === 1 && people[0].id === specs[name].personId, `${name} recovered coworker raw People`);
}
const receptionDirectory = await rpcArray(clients.get('reception'), 'read_people_for_app');
const receptionSelf = receptionDirectory.find((p) => p.id === specs.reception.personId);
const managerCard = receptionDirectory.find((p) => p.id === specs.manager.personId);
assert(receptionSelf?.email === specs.reception.email && receptionSelf?.phone === specs.reception.phone, 'Reception self hydration lost own profile');
assert(managerCard, 'Reception directory lost shared-Location manager');
assert(managerCard.email == null && managerCard.phone == null && managerCard.availability_note == null, 'Reception directory leaked manager contacts/private note');
assert(managerCard.roles?.includes('location_manager') && managerCard.assigned_location_ids?.includes(fixture.locA1), 'Manager role/location projection no longer supports manager presentation');
assert(!receptionDirectory.some((p) => p.id === specs.receptionA2.personId), 'A1 directory exposed A2 staff');
pass('People / membership minimization', 'self bootstrap intact; coworker contacts/access internals not delivered; manager presentation retained');

const fullBookingRoles = ['owner','admin','manager','reception','multi','receptionA2'];
for (const name of fullBookingRoles) {
  const raw = await data(clients.get(name).from('bookings').select('*'), `${name} raw bookings`);
  if (name === 'owner' || name === 'admin') assert(raw.some((b) => b.id === fixture.bookingA1) && raw.some((b) => b.id === fixture.bookingA2) && !raw.some((b) => b.id === fixture.bookingB1), `${name} full Booking org scope incorrect`);
  else if (name === 'receptionA2') assert(raw.length === 1 && raw[0].id === fixture.bookingA2, 'Reception A2 Booking scope incorrect');
  else assert(raw.length === 1 && raw[0].id === fixture.bookingA1, `${name} A1 Booking scope incorrect`);
}
for (const name of ['housekeeping','maintenance','security','accountant','collaborator']) {
  const raw = await data(clients.get(name).from('bookings').select('*'), `${name} raw bookings`);
  assert(raw.length === 0, `${name} can recover raw Booking row`);
}
for (const name of ['housekeeping','maintenance','security']) {
  const projected = await rpcArray(clients.get(name), 'read_bookings_for_app');
  assert(projected.length === 1 && projected[0].id === fixture.bookingA1, `${name} operational Booking projection missing/wrong scope`);
  const b = projected[0];
  for (const field of ['customer_email','customer_phone','customer_identification','source','payment_status','base_amount','cleaning_fee','tax_amount','discount_amount','total_amount','currency','deposit_amount','notes','special_requests','created_by_person_id']) {
    assert(b[field] == null, `${name} projection leaked Booking ${field}`);
  }
  if (name === 'security') assert(b.customer_name === 'Guest A1 Secret', 'Security legitimate presence identity was not retained');
  else assert(b.customer_name == null, `${name} unexpectedly received customer name`);
}
for (const name of ['accountant','collaborator']) assert((await rpcArray(clients.get(name), 'read_bookings_for_app')).length === 0, `${name} received Booking projection`);
const receptionProjected = await rpcArray(clients.get('reception'), 'read_bookings_for_app');
assert(receptionProjected[0]?.customer_email === 'guest-a1-secret@example.test' && Number(receptionProjected[0]?.total_amount) === 1150, 'Reception legitimate Booking details were redacted');
const multiProjected = await rpcArray(clients.get('multi'), 'read_bookings_for_app');
assert(multiProjected.length === 1 && multiProjected[0].id === fixture.bookingA1 && multiProjected[0].customer_email === 'guest-a1-secret@example.test', 'Multi-role union failed');
pass('Booking PII/finance boundary', 'restricted roles cannot recover raw/sensitive fields; Reception/Manager/full union preserved');

const managerActivity = await data(clients.get('manager').from('activity_logs').select('action,previous_data,new_data').like('action','FIXTURE_%'), 'manager Activity');
assert(managerActivity.length === 1 && managerActivity[0].action === 'FIXTURE_A1', 'Location Manager Activity escaped A1 scope or lost A1');
for (const name of ['reception','housekeeping','maintenance','security','accountant','collaborator']) {
  assert((await data(clients.get(name).from('activity_logs').select('id').like('action','FIXTURE_%'), `${name} Activity`)).length === 0, `${name} recovered Activity snapshots`);
}
const ownerActivity = await data(owner.from('activity_logs').select('action').like('action','FIXTURE_%'), 'owner Activity');
assert(ownerActivity.length === 3, 'Owner lost legitimate Organization Activity');

for (const name of ['reception','housekeeping','security']) {
  assert((await data(clients.get(name).from('assets').select('*'), `${name} raw assets`)).length === 0, `${name} recovered raw Asset procurement`);
  const a = await rpcArray(clients.get(name), 'read_assets_for_app');
  assert(a.length === 1 && a[0].id === fixture.assetA1 && a[0].purchase_price == null && a[0].supplier == null && a[0].notes == null, `${name} Asset projection leaked procurement/private fields`);
  assert((await data(clients.get(name).from('maintenance_issues').select('*'), `${name} raw maintenance`)).length === 0, `${name} recovered raw Maintenance cost`);
  const m = await rpcArray(clients.get(name), 'read_maintenance_for_app');
  assert(m.length === 1 && m[0].id === fixture.maintA1 && m[0].cost == null, `${name} Maintenance projection leaked cost`);
}
const maintRawAssets = await data(clients.get('maintenance').from('assets').select('*'), 'maintenance raw assets');
assert(maintRawAssets.length === 1 && Number(maintRawAssets[0].purchase_price) === 999999, 'Maintenance supported full Asset workflow regressed');
const maintRawIssues = await data(clients.get('maintenance').from('maintenance_issues').select('*'), 'maintenance raw issues');
assert(maintRawIssues.length === 1 && Number(maintRawIssues[0].cost) === 777777, 'Maintenance supported issue detail regressed');
for (const name of ['reception','housekeeping','maintenance','security','accountant','collaborator']) {
  assert((await data(clients.get(name).from('stock_movements').select('*'), `${name} raw stock movement`)).length === 0, `${name} recovered raw Stock Movement internals`);
  const movements = await rpcArray(clients.get(name), 'read_stock_movements_for_app');
  assert(movements.length === 1 && movements[0].location_id === fixture.locA1, `${name} stock projection scope incorrect`);
  const sm = movements[0];
  for (const field of ['note','booking_id','task_id','space_id','maintenance_issue_id','performed_by_person_id']) assert(sm[field] == null, `${name} stock projection leaked ${field}`);
}
pass('Other sensitive domains', 'Activity snapshots, Asset procurement, Maintenance cost and stock internals constrained');

// Realtime: reception is authorized for Booking row; Housekeeping/Security receive only safe reservation invalidation;
// Accountant and cross-Organization owner must receive no Booking payload.
const rtReception = await subscribe(clients.get('reception'), 'reception-booking', [{ tag: 'booking', filter: { event: 'UPDATE', schema: 'public', table: 'bookings' } }]);
const rtHousekeeping = await subscribe(clients.get('housekeeping'), 'housekeeping-booking', [
  { tag: 'booking', filter: { event: 'UPDATE', schema: 'public', table: 'bookings' } },
  { tag: 'reservation', filter: { event: 'UPDATE', schema: 'public', table: 'space_reservations' } },
]);
const rtSecurity = await subscribe(clients.get('security'), 'security-booking', [
  { tag: 'booking', filter: { event: 'UPDATE', schema: 'public', table: 'bookings' } },
  { tag: 'reservation', filter: { event: 'UPDATE', schema: 'public', table: 'space_reservations' } },
]);
const rtAccountant = await subscribe(clients.get('accountant'), 'accountant-booking', [{ tag: 'booking', filter: { event: 'UPDATE', schema: 'public', table: 'bookings' } }]);
const rtOwnerB = await subscribe(ownerB, 'ownerb-booking', [{ tag: 'booking', filter: { event: 'UPDATE', schema: 'public', table: 'bookings' } }]);
await data(owner.rpc('set_booking_status', { p_booking_id: fixture.bookingA1, p_status: 'checked_in' }), 'set Booking checked_in');
await waitFor(() => rtReception.events.some((e) => e.tag === 'booking') && rtHousekeeping.events.some((e) => e.tag === 'reservation') && rtSecurity.events.some((e) => e.tag === 'reservation'), 'authorized Realtime events');
await sleep(1200);
const receptionEvent = rtReception.events.find((e) => e.tag === 'booking');
assert(receptionEvent.payload.new.customer_email === 'guest-a1-secret@example.test', 'Reception authorized Realtime Booking row missing legitimate fields');
assert(!rtHousekeeping.events.some((e) => e.tag === 'booking'), 'Housekeeping received sensitive Booking Realtime payload');
assert(!rtSecurity.events.some((e) => e.tag === 'booking'), 'Security received sensitive Booking Realtime payload');
assert(!rtAccountant.events.some((e) => e.tag === 'booking'), 'Accountant received Booking Realtime payload');
assert(!rtOwnerB.events.some((e) => e.tag === 'booking'), 'Organization B received Organization A Booking Realtime payload');
for (const rt of [rtHousekeeping, rtSecurity]) {
  const safe = rt.events.find((e) => e.tag === 'reservation')?.payload?.new ?? {};
  assert(!('customer_email' in safe) && !('customer_phone' in safe) && !('total_amount' in safe), 'Reservation invalidation contained Booking-sensitive fields');
}
pass('Realtime field/data isolation', 'authorized event delivered; restricted and cross-org Booking payloads suppressed; safe reservation invalidation delivered');

// Existing and new subscriptions must lose access after a canonical Location assignment removal.
const rtHousekeepingSpace = await subscribe(clients.get('housekeeping'), 'housekeeping-space-before-revoke', [{ tag: 'space', filter: { event: 'UPDATE', schema: 'public', table: 'spaces', filter: `id=eq.${fixture.spaceA1}` } }]);
await data(owner.from('spaces').update({ description: 'rt-before-revoke' }).eq('id', fixture.spaceA1).select('id'), 'space update before revoke');
await waitFor(() => rtHousekeepingSpace.events.length > 0, 'Housekeeping pre-revocation space event');
rtHousekeepingSpace.events.length = 0;
await savePerson(owner, 'housekeeping', ['housekeeping'], []);
assert((await data(clients.get('housekeeping').from('locations').select('id'), 'Housekeeping locations after removal')).length === 0, 'Housekeeping retained Location after assignment removal');
assert((await rpcArray(clients.get('housekeeping'), 'read_bookings_for_app')).length === 0, 'Housekeeping retained Booking projection after assignment removal');
await data(owner.from('spaces').update({ description: 'rt-after-revoke-existing-channel' }).eq('id', fixture.spaceA1).select('id'), 'space update after revoke');
await sleep(1800);
assert(rtHousekeepingSpace.events.length === 0, 'Existing Realtime channel continued after Location removal');
await clients.get('housekeeping').removeChannel(rtHousekeepingSpace.channel);
const rtHousekeepingReconnect = await subscribe(clients.get('housekeeping'), 'housekeeping-space-after-reconnect', [{ tag: 'space', filter: { event: 'UPDATE', schema: 'public', table: 'spaces', filter: `id=eq.${fixture.spaceA1}` } }]);
await data(owner.from('spaces').update({ description: 'rt-after-revoke-reconnected' }).eq('id', fixture.spaceA1).select('id'), 'space update after reconnect');
await sleep(1800);
assert(rtHousekeepingReconnect.events.length === 0, 'Reconnect restored revoked Location Realtime access');
pass('Realtime revocation / reconnect', 'existing and reconnected channel stopped receiving A1 after assignment removal');

// Role removal must also revoke role-gated Booking/reservation projections without changing the JWT.
await savePerson(owner, 'security', [], [fixture.locA1]);
assert((await rpcArray(clients.get('security'), 'read_bookings_for_app')).length === 0, 'Security retained Booking projection after role removal');
pass('Role revocation', 'canonical role change took effect with the existing Auth session');

// Same browser-style SDK client: sign out then switch Organization identity; old A scope must not survive.
const switchClient = clientFor('switch');
let sw = await switchClient.auth.signInWithPassword({ email: specs.reception.email, password });
if (sw.error) throw sw.error;
expectOnlyLocations(await data(switchClient.from('locations').select('id'), 'switch A locations'), [fixture.locA1], 'switch A');
await switchClient.auth.signOut();
const afterSignOut = await switchClient.from('locations').select('id');
assert(afterSignOut.error || (afterSignOut.data ?? []).length === 0, 'Sign-out retained authenticated Location data access');
sw = await switchClient.auth.signInWithPassword({ email: specs.ownerB.email, password });
if (sw.error) throw sw.error;
expectOnlyLocations(await data(switchClient.from('locations').select('id'), 'switch B locations'), [fixture.locB1], 'switch B');
assert((await data(switchClient.from('bookings').select('id'), 'switch B bookings')).every((b) => b.id === fixture.bookingB1), 'Account switch retained Organization A Booking data');
pass('Session/account switch backend scope', 'sign-out drops Auth access; same SDK client switches from A1 to Org B/B1 without old rows');

// Complete the second lifecycle transition after role/location revocation: revoked users must receive no reservation update.
rtHousekeeping.events.length = 0;
rtSecurity.events.length = 0;
await data(owner.rpc('set_booking_status', { p_booking_id: fixture.bookingA1, p_status: 'checked_out' }), 'set Booking checked_out');
await sleep(1800);
assert(!rtHousekeeping.events.some((e) => e.tag === 'reservation' || e.tag === 'booking'), 'Location-revoked Housekeeping received later Booking/reservation event');
assert(!rtSecurity.events.some((e) => e.tag === 'reservation' || e.tag === 'booking'), 'Role-revoked Security received later Booking/reservation event');
pass('Realtime post-revocation silence', 'later canonical Booking transition was not exposed to revoked sessions');

for (const { channel } of [rtReception, rtHousekeeping, rtSecurity, rtAccountant, rtOwnerB, rtHousekeepingReconnect]) {
  try { await clients.get('reception')?.removeChannel(channel); } catch { /* per-client cleanup is best-effort below */ }
}
for (const c of new Set([...clients.values(), switchClient])) {
  try { c.removeAllChannels(); } catch {}
  try { await c.auth.signOut(); } catch {}
}

const result = {
  fixture: '12b440', authSessions: clients.size,
  checks: checks.map((c) => c.name),
  realtime: { authorizedBookingPayload: true, restrictedBookingPayloadSuppressed: true, safeReservationInvalidation: true, revocationExistingChannel: true, revocationReconnect: true },
  directPostgrest: true, multiRole: true, accountSwitch: true,
};
console.log(`AUTH_PHASE1_HOSTED_RESULT=${JSON.stringify(result)}`);
