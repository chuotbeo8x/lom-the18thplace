// Explicitly invoked integration harness; never runs as part of the unit suite.
// Uses disposable identities, ordinary user tokens and the publishable key only.
import { createClient } from '@supabase/supabase-js';
import { randomUUID, randomBytes } from 'node:crypto';
import { readFileSync, writeFileSync, existsSync, unlinkSync } from 'node:fs';
import { join } from 'node:path';

declare const Bun: { password: { hash(password: string, options: { algorithm: 'bcrypt'; cost: number }): Promise<string> } };
const tag = 'lom-audit-1194009';
const file = join(process.env.RUNNER_TOOL_CACHE || '.', `${tag}.json`);
const phase = process.env.LOM_AUDIT_PHASE;
if (!['seed', 'verify', 'resume'].includes(phase || '')) throw new Error('Explicit LOM_AUDIT_PHASE required');
if (phase === 'seed') {
  if (existsSync(file)) throw new Error('Refusing to overwrite audit credentials');
  const users = await Promise.all(['owner', 'staff'].map(async role => {
    const password = randomBytes(32).toString('hex');
    return { role, id: randomUUID(), email: `${tag}-${role}@example.test`, password,
      passwordHash: await Bun.password.hash(password, { algorithm: 'bcrypt', cost: 12 }) };
  }));
  writeFileSync(file, JSON.stringify(users), { mode: 0o600 });
  // The salted hashes are setup inputs, never reusable access tokens/passwords.
  console.log('AUDIT_SEED ' + JSON.stringify(users.map(({ password, ...rest }) => rest)));
  process.exit(0);
}
const users = JSON.parse(readFileSync(file, 'utf8'));
const url = process.env.VITE_SUPABASE_URL!;
const key = process.env.VITE_SUPABASE_PUBLISHABLE_KEY!;
if (!url || !key) throw new Error('Publishable configuration missing');
const clients: any[] = [];
const client = (storage?: any) => { const c = createClient(url, key, { auth: { persistSession: !!storage, storage, autoRefreshToken: false, detectSessionInUrl: false } }); clients.push(c); return c; };
const results: any[] = [];
const manifest: any = { tag, users: users.map((u: any) => ({ id: u.id, email: u.email })) };
async function check(name: string, action: () => Promise<void>) {
  try { await action(); results.push({ name, status: 'VERIFIED' }); console.log('VERIFIED ' + name); }
  catch (e: any) { results.push({ name, status: 'FAILED', error: e.message }); throw e; }
}
const assert = (ok: any, message: string) => { if (!ok) throw new Error(message); };
async function data(request: any) { const r = await request; if (r.error) throw new Error(`${r.error.code || ''}: ${r.error.message}`); return r.data; }
async function denied(request: any) { const r = await request; assert(r.error, 'Unauthorized/invalid operation unexpectedly succeeded'); return r.error.code; }
const rpc = (c: any, name: string, args: any = {}) => data(c.rpc(name, args));
const row = (c: any, table: string, values: any) => data(c.from(table).insert(values).select().single());
const store = new Map<string, string>();
const storage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => { store.set(k, v); }, removeItem: (k: string) => { store.delete(k); } };
const owner = client(storage), staff = client(), anon = client();
const signIn = async (c: any, role: string) => { const u = users.find((x: any) => x.role === role); return data(c.auth.signInWithPassword({ email: u.email, password: u.password })); };
let org: any, loc: any, space: any, staffPerson: any, a: any, b: any, item: any;
async function subscribe(c: any, suffix: string, locationId: string) {
  const events: any[] = [];
  await c.realtime.setAuth();
  const channel = c.channel(`${tag}-${suffix}-${randomUUID()}`).on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'locations', filter: `id=eq.${locationId}` }, (p: any) => events.push(p));
  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Realtime subscription timeout')), 20000);
    channel.subscribe((status: string, error: any) => { console.log('REALTIME_STATUS', suffix, status, error?.message || ''); if (status === 'SUBSCRIBED') { clearTimeout(timer); resolve(); } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') { clearTimeout(timer); reject(new Error(status)); } });
  }); return { channel, events };
}
async function eventually(fn: () => boolean) { const end = Date.now() + 15000; while (!fn() && Date.now() < end) await new Promise(r => setTimeout(r, 100)); assert(fn(), 'Expected Realtime event not received'); }
try {
  await check('hosted password sign-in and user identity', async () => { const x = await signIn(owner, 'owner'); assert(x.user.id === users[0].id, 'Wrong identity'); });
  await check('persisted session restore in a new client', async () => { const restored = client(storage); const s = await data(restored.auth.getSession()); assert(s.session.user.id === users[0].id, 'Session not restored'); const u = await data(restored.auth.getUser()); assert(u.user.id === users[0].id, 'Hosted token verification failed'); });
  if (phase !== 'resume') {
  await check('first organization bootstrap through hosted RPC', async () => { org = await rpc(owner, 'bootstrap_first_organization', { p_organization_name: tag, p_organization_code: tag, p_person_name: 'Audit Owner', p_person_email: users[0].email }); manifest.organization = org; });
  await check('second bootstrap denied', async () => { await denied(owner.rpc('bootstrap_first_organization', { p_organization_name: 'Duplicate', p_organization_code: tag + '-duplicate', p_person_name: 'Duplicate' })); });
  await check('anonymous application reads return no data or permission error', async () => { const r = await anon.from('organizations').select('*'); assert(r.error || r.data.length === 0, 'Anonymous data exposure'); });
  await check('Location and Space create/read/update through PostgREST', async () => {
    loc = await row(owner, 'locations', { organization_id: org.organization_id, name: tag, code: tag });
    space = await row(owner, 'spaces', { location_id: loc.id, name: 'Audit Space', code: 'audit-space', type: 'bedroom' });
    await data(owner.from('spaces').update({ name: 'Audit Space Updated' }).eq('id', space.id));
    assert((await data(owner.from('spaces').select('*').eq('id', space.id).single())).name === 'Audit Space Updated', 'Space update not persisted');
    manifest.location = loc.id; manifest.space = space.id;
  });
  await check('People profile plus pending invitation atomic RPC', async () => { staffPerson = await rpc(owner, 'save_person_profile', { p_organization_id: org.organization_id, p_person_id: null, p_name: 'Audit Staff', p_email: users[1].email, p_phone: '', p_avatar_url: null, p_status: 'active', p_availability_note: null, p_roles: ['reception'], p_location_ids: [loc.id] }); manifest.staffPerson = staffPerson; const invitations = await data(owner.from('membership_invitations').select('*').eq('person_id', staffPerson).eq('status', 'pending')); assert(invitations.length === 1, 'Pending invitation not persisted'); });
  await check('hosted staff sign-in and invitation claim', async () => { await signIn(staff, 'staff'); await rpc(staff, 'claim_membership_invitation'); const m = await data(staff.from('organization_memberships').select('*').eq('user_id', users[1].id)); assert(m.length === 1 && m[0].person_id === staffPerson, 'Invitation not claimed'); });
  await check('non-admin unassigned Location read and write rejected', async () => { const other = await row(owner, 'locations', { organization_id: org.organization_id, name: 'Unassigned Audit', code: tag + '-other' }); const rows = await data(staff.from('locations').select('*').eq('id', other.id)); assert(rows.length === 0, 'Unassigned location exposed'); await denied(staff.from('spaces').insert({ location_id: other.id, name: 'Forbidden', code: 'forbidden', type: 'bedroom' })); });
  let booking: string;
  await check('Booking create/update/confirm/check-in/check-out', async () => {
    booking = await rpc(owner, 'create_booking_with_spaces', { p_location_id: loc.id, p_space_ids: [space.id], p_customer_name: 'Audit Guest', p_start_at: '2035-01-01T00:00:00Z', p_end_at: '2035-01-02T00:00:00Z' });
    await rpc(owner, 'update_booking_with_spaces', { p_booking_id: booking, p_space_ids: [space.id], p_customer_name: 'Audit Guest Updated', p_start_at: '2035-01-01T00:00:00Z', p_end_at: '2035-01-02T00:00:00Z', p_type: 'overnight', p_guest_count: 2, p_booking_status: 'pending' });
    for (const status of ['confirmed', 'checked_in', 'checked_out']) await rpc(owner, 'set_booking_status', { p_booking_id: booking, p_status: status });
    const s = await data(owner.from('spaces').select('*').eq('id', space.id).single()); assert(s.housekeeping_status === 'dirty', 'Checkout side effect missing');
    assert((await data(owner.from('space_reservations').select('*').eq('booking_id', booking))).every((r: any) => !r.active), 'Checkout did not release reservation');
  });
  await check('Tasks and checklists trusted create/update/toggle/complete', async () => {
    const t = await rpc(owner, 'create_task_with_checklist', { p_location_id: loc.id, p_title: 'Audit Checklist', p_checklist: [{ text: 'Verify' }] });
    await rpc(owner, 'update_task_core', { p_task_id: t, p_title: 'Audit Checklist Updated' });
    const i = await data(owner.from('task_checklist_items').select('*').eq('task_id', t).single());
    await rpc(owner, 'set_task_checklist_item_completed', { p_item_id: i.id, p_completed: true });
    await rpc(owner, 'complete_task_with_operations', { p_task_id: t });
    await denied(owner.rpc('set_task_checklist_item_completed', { p_item_id: i.id, p_completed: false }));
    const turnover = await data(owner.from('tasks').select('*').eq('booking_id', booking!).eq('system_key', 'booking_post_checkout').single());
    await rpc(owner, 'complete_task_with_operations', { p_task_id: turnover.id });
  });
  await check('Critical maintenance blocks booking and releases on resolution', async () => {
    const id = await rpc(owner, 'create_maintenance_issue', { p_location_id: loc.id, p_space_id: space.id, p_asset_id: null, p_reported_by_label: 'Audit', p_assigned_to_person_id: null, p_severity: 'critical', p_description: 'Audit repair' });
    await denied(owner.rpc('create_booking_with_spaces', { p_location_id: loc.id, p_space_ids: [space.id], p_customer_name: 'Blocked', p_start_at: '2035-02-01T00:00:00Z', p_end_at: '2035-02-02T00:00:00Z' }));
    await rpc(owner, 'set_maintenance_issue_status', { p_issue_id: id, p_status: 'in_progress' });
    await rpc(owner, 'set_maintenance_issue_status', { p_issue_id: id, p_status: 'resolved' });
    assert((await data(owner.from('space_reservations').select('*').eq('maintenance_issue_id', id))).every((r: any) => !r.active), 'Maintenance block remained');
  });
  await check('Inventory stock in/out/transfer and rollback through hosted RPC', async () => {
    const category = await row(owner, 'inventory_categories', { organization_id: org.organization_id, name: 'Audit Category' });
    item = await row(owner, 'inventory_items', { organization_id: org.organization_id, category_id: category.id, name: 'Audit Item', code: tag, base_unit: 'unit' });
    a = await row(owner, 'stock_locations', { location_id: loc.id, name: 'Audit A', code: 'audit-a' });
    b = await row(owner, 'stock_locations', { location_id: loc.id, name: 'Audit B', code: 'audit-b' });
    const move = (type: string, qty: number, from: any, to: any) => owner.rpc('record_stock_movement', { p_location_id: loc.id, p_inventory_item_id: item.id, p_type: type, p_quantity: qty, p_unit: 'unit', p_from_stock_location_id: from, p_to_stock_location_id: to });
    await data(move('stock_in', 100, null, a.id)); await data(move('transfer', 40, a.id, b.id)); await data(move('stock_out', 10, b.id, null)); await denied(move('stock_out', 1000, b.id, null));
    const balances = await data(owner.from('stock_balances').select('*').eq('inventory_item_id', item.id)); assert(balances.reduce((n: number, r: any) => n + Number(r.quantity), 0) === 90, 'Balance/rollback error');
    manifest.inventory = { item: item.id, a: a.id, b: b.id };
  });
  await check('Concurrent hosted booking requests leave one committed booking/reservation', async () => {
    const args = { p_location_id: loc.id, p_space_ids: [space.id], p_customer_name: 'Audit Race', p_start_at: '2035-03-01T00:00:00Z', p_end_at: '2035-03-02T00:00:00Z' };
    const r = await Promise.all([owner.rpc('create_booking_with_spaces', args), staff.rpc('create_booking_with_spaces', args)]);
    assert(r.filter(x => !x.error).length === 1 && r.filter(x => x.error?.code === '23P01').length === 1, 'Expected one winner and exclusion failure');
    const rows = await data(owner.from('bookings').select('*').eq('location_id', loc.id).eq('customer_name', 'Audit Race')); assert(rows.length === 1, 'Partial loser booking persisted');
    const reservations = await data(owner.from('space_reservations').select('*').eq('booking_id', rows[0].id)); assert(reservations.length === 1 && reservations[0].active, 'Wrong race reservations');
  });
  await check('Opposite-direction hosted transfers preserve balances and report failures', async () => {
    const args = { p_location_id: loc.id, p_inventory_item_id: item.id, p_type: 'transfer', p_quantity: 5, p_unit: 'unit' };
    const r = await Promise.all([owner.rpc('record_stock_movement', { ...args, p_from_stock_location_id: a.id, p_to_stock_location_id: b.id }), staff.rpc('record_stock_movement', { ...args, p_from_stock_location_id: b.id, p_to_stock_location_id: a.id })]);
    for (const x of r) assert(!x.error || ['40P01', '40001'].includes(x.error.code), 'Unexpected transfer error');
    const balances = await data(owner.from('stock_balances').select('*').eq('inventory_item_id', item.id));
    const qa = 60 - (r[0].error ? 0 : 5) + (r[1].error ? 0 : 5);
    assert(Number(balances.find((x: any) => x.stock_location_id === a.id).quantity) === qa, 'Source balance mismatches committed outcomes');
    assert(balances.every((x: any) => Number(x.quantity) >= 0) && balances.reduce((n: number, x: any) => n + Number(x.quantity), 0) === 90, 'Stock invariant broken');
    manifest.transferResults = r.map(x => ({ committed: !x.error, code: x.error?.code ?? null }));
  });
  } else {
    loc = { id: '4eb88f8d-6e06-45dc-93dc-084029642a84' };
    staffPerson = 'bab9ce83-2f45-4013-abfb-48e725305629';
    await signIn(staff, 'staff');
    await rpc(owner, 'set_person_access', { p_person_id: staffPerson, p_email: users[1].email, p_roles: ['reception'], p_location_ids: [loc.id] });
    assert((await data(staff.from('locations').select('id').eq('id', loc.id))).length === 1, 'Staff cannot read Realtime fixture');
  }
  await check('Hosted Realtime event, channel removal and resubscribe', async () => {
    const diagnosticOwner = await subscribe(owner, 'owner-diagnostic', loc.id);
    const s = await subscribe(staff, 'staff', loc.id);
    await new Promise(r => setTimeout(r, 3000));
    await data(owner.from('locations').update({ name: tag + '-rt1-' + randomUUID() }).eq('id', loc.id).select('id,name').single()); try { await eventually(() => s.events.length > 0); } finally { console.log('REALTIME_EVENT_COUNTS', { owner: diagnosticOwner.events.length, staff: s.events.length }); }
    assert(await staff.removeChannel(s.channel) === 'ok', 'Channel removal failed'); assert(staff.getChannels().length === 0, 'Channel leaked');
    const re = await subscribe(staff, 'reconnect', loc.id);
    await data(owner.from('locations').update({ name: tag + '-rt2' }).eq('id', loc.id)); await eventually(() => re.events.length > 0);
    manifest.realtime = re;
  }).catch(e => { console.error('REALTIME_DIAGNOSTIC', e.message); process.exitCode = 1; });
  await check('Hosted socket disconnect/reconnect restores event delivery', async () => {
    const re = manifest.realtime;
    assert(re, 'Successful Realtime baseline required');
    await staff.realtime.disconnect();
    assert(staff.realtime.connectionState() === 'closed', 'Socket did not close');
    staff.realtime.connect();
    await eventually(() => staff.realtime.isConnected() && re.channel.state === 'joined');
    const count = re.events.length;
    await data(owner.from('locations').update({ name: tag + '-socket-' + randomUUID() }).eq('id', loc.id).select('id').single());
    await eventually(() => re.events.length > count);
  }).catch(e => { console.error('SOCKET_DIAGNOSTIC', e.message); process.exitCode = 1; });
  await check('Role/location revocation rejects hosted reads and RPCs', async () => {
    await rpc(owner, 'set_person_access', { p_person_id: staffPerson, p_email: users[1].email, p_roles: ['accountant'], p_location_ids: [] });
    const rows = await data(staff.from('locations').select('*').eq('id', loc.id)); assert(rows.length === 0, 'Revoked location still readable');
    await denied(staff.rpc('create_task_with_checklist', { p_location_id: loc.id, p_title: 'Forbidden after revoke' }));
    const events = manifest.realtime?.events; const count = events?.length;
    await data(owner.from('locations').update({ name: tag + '-revoked' }).eq('id', loc.id));
    await new Promise(r => setTimeout(r, 2500)); if (events) assert(events.length === count, 'Revoked row still streamed'); else results.push({ name: 'Realtime revocation suppression', status: 'ENVIRONMENT-BLOCKED', error: 'Baseline event delivery failed; cannot verify suppression' });
    delete manifest.realtime;
  });
  await check('Sign-out clears persisted session; same client switches identity', async () => {
    await data(owner.auth.signOut()); assert(!(await data(owner.auth.getSession())).session, 'Session survived sign-out');
    const x = await signIn(owner, 'staff'); assert(x.user.id === users[1].id, 'Account switch failed');
    assert((await data(owner.from('locations').select('*').eq('id', loc.id))).length === 0, 'Switched identity retained prior access');
    await data(owner.auth.signOut()); await data(staff.auth.signOut());
  });
} catch (e: any) { console.error('AUDIT_FAILURE ' + e.message); process.exitCode = 1; }
finally {
  delete manifest.realtime;
  for (const c of clients) { await c.removeAllChannels(); c.auth.stopAutoRefresh(); }
  if (!process.exitCode && existsSync(file)) unlinkSync(file);
  console.log('AUDIT_RESULTS ' + JSON.stringify({ results, manifest }));
  writeFileSync(join(process.env.RUNNER_TEMP || '.', `${tag}-results.json`), JSON.stringify({ results, manifest }, null, 2));
}
