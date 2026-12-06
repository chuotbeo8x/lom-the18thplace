// Explicit standalone native-PostgreSQL verification. Dependencies live only in runner temp.
import EmbeddedPostgres from 'embedded-postgres';
import { readFileSync, readdirSync, mkdtempSync, rmSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { randomBytes } from 'node:crypto';
import assert from 'node:assert/strict';
const root = process.env.LOM_AUDIT_REPO;
if (!root) throw new Error('Explicit LOM_AUDIT_REPO required');
const dir = mkdtempSync(join(tmpdir(), 'lom-native-audit-'));
const server = new EmbeddedPostgres({ databaseDir: join(dir, 'db'), user: 'postgres', password: randomBytes(32).toString('hex'), port: 15439, persistent: false, createPostgresUser: false, initdbFlags: ['--encoding=UTF8', '--locale=C'], postgresFlags: ['-h', '127.0.0.1'], onLog: () => {}, onError: message => console.error(String(message)) });
const clients = [];
const connect = async () => { const c = server.getPgClient(); await c.connect(); clients.push(c); return c; };
const id = n => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`;
const q = n => `'${id(n)}'`;
const auth = c => c.query(`begin; set local statement_timeout='20s'; set local request.jwt.claim.sub=${q(1)}; set local role authenticated;`);
const move = (c,type,from,to,qty,reason) => c.query(`select public.record_stock_movement(${q(21)},${q(51)},$1,$2,'unit',${from?q(from):'null'},${to?q(to):'null'},$3) id`,[type,qty,reason]);
let started = false;
try {
 await server.initialise(); await server.start(); started = true;
 const admin = await connect();
 console.log('NATIVE_VERSION', (await admin.query('select version()')).rows[0]);
 await admin.query(`create schema extensions; create schema auth; create role anon; create role authenticated;
 create table auth.users(id uuid primary key,email text);
 create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
 grant usage on schema auth to authenticated,anon; create publication supabase_realtime;`);
 const migrationDir = join(root,'supabase','migrations');
 const files = readdirSync(migrationDir).filter(f=>f.endsWith('.sql')).sort();
 for (const f of files) await admin.query(readFileSync(join(migrationDir,f),'utf8'));
 console.log('NATIVE_MIGRATIONS',files.length);
 await admin.query(`insert into auth.users values(${q(1)},'owner@example.test'),(${q(2)},'staff@example.test'),(${q(3)},'outsider@example.test');
    insert into public.organizations(id,name,code) values(${q(11)},'A','a'),(${q(12)},'B','b');
    insert into public.people(id,organization_id,name,email) values(${q(61)},${q(11)},'Owner','owner@example.test'),(${q(62)},${q(12)},'Other','other@example.test');
    insert into public.organization_memberships(id,organization_id,user_id,person_id,roles) values(${q(71)},${q(11)},${q(1)},${q(61)},array['owner']),(${q(72)},${q(11)},${q(2)},null,array['reception']);
    insert into public.locations(id,organization_id,name,code) values(${q(21)},${q(11)},'L1','l1'),(${q(22)},${q(11)},'L2','l2'),(${q(23)},${q(12)},'L3','l3');
    insert into public.membership_locations values(${q(72)},${q(21)},now());
    insert into public.spaces(id,location_id,name,code,type) values(${q(31)},${q(21)},'S1','s1','bedroom'),(${q(32)},${q(21)},'S2','s2','bedroom'),(${q(33)},${q(22)},'S3','s3','bedroom');
    insert into public.inventory_categories(id,organization_id,name) values(${q(41)},${q(11)},'Category'),(${q(42)},${q(12)},'Other');
    insert into public.inventory_items(id,organization_id,category_id,name,code,base_unit) values(${q(51)},${q(11)},${q(41)},'Item','item','unit');
    insert into public.stock_locations(id,location_id,name,code) values(${q(81)},${q(21)},'From','from'),(${q(82)},${q(21)},'To','to'),(${q(83)},${q(22)},'Other','other');`);
 const a=await connect(), b=await connect();
 const pa=(await a.query('select pg_backend_pid() pid')).rows[0].pid;
 const pb=(await b.query('select pg_backend_pid() pid')).rows[0].pid;
 assert.notEqual(pa,pb); console.log('NATIVE_PIDS',{a:pa,b:pb});
 await auth(a); await auth(b);
 await a.query(`select public.create_booking_with_spaces(${q(21)},array[${q(31)}::uuid],'Native Winner','2039-01-01','2039-01-02')`);
 const loser=b.query(`select public.create_booking_with_spaces(${q(21)},array[${q(31)}::uuid],'Native Loser','2039-01-01','2039-01-02')`).then(()=>({committed:true}),e=>({committed:false,code:e.code}));
 let blocked=false;
 for(let i=0;i<50;i++) { const r=await admin.query('select $1::int=any(pg_blocking_pids($2)) blocked',[pa,pb]); if(r.rows[0].blocked){blocked=true;break;} await new Promise(r=>setTimeout(r,100)); }
 assert(blocked,'Loser did not overlap and wait on winner lock');
 await a.query('commit'); const bookingResult=await loser; assert.deepEqual(bookingResult,{committed:false,code:'23P01'}); await b.query('rollback');
 assert.equal((await admin.query('select count(*)::int n from bookings')).rows[0].n,1);
 assert.equal((await admin.query('select count(*)::int n from space_reservations')).rows[0].n,1);
 assert.equal((await admin.query('select count(*)::int n from tasks')).rows[0].n,2);
 console.log('VERIFIED_NATIVE_BOOKING',{winner:pa,loser:pb,blocked, ...bookingResult,bookings:1,reservations:1,tasks:2});
 // Final acceptance: concurrent preparation completion must produce one effect.
 const bookingId=(await admin.query('select id from bookings')).rows[0].id;
 const prepId=(await admin.query("select id from tasks where system_key='booking_pre_arrival'")).rows[0].id;
 await auth(a); await a.query('select public.set_booking_status($1,\'confirmed\')',[bookingId]); await a.query('commit');
 const requireBlocked=async(waiter,holder)=>{
   for(let i=0;i<50;i++) {
     if((await admin.query('select $1::int=any(pg_blocking_pids($2)) blocked',[holder,waiter])).rows[0].blocked)return;
     await new Promise(r=>setTimeout(r,100));
   }
   assert.fail('Expected native transaction lock contention');
 };
 await auth(a); await auth(b);
 await a.query('select public.complete_task_with_operations($1,\'Prepared\')',[prepId]);
 const repeatedCompletion=b.query('select public.complete_task_with_operations($1,\'Retry\')',[prepId]);
 await requireBlocked(pb,pa); await a.query('commit'); await repeatedCompletion; await b.query('commit');
 assert.equal((await admin.query("select count(*)::int n from activity_logs where entity_id=$1 and action='TASK_COMPLETED'",[prepId])).rows[0].n,1);
 console.log('VERIFIED_NATIVE_TASK_IDEMPOTENCY',{taskId:prepId,concurrentCalls:2,completionEffects:1});

 // Booking wins the Space lock; a later critical report still records the real issue.
 await auth(a); await auth(b);
 const duringIncidentBooking=(await a.query(`select public.create_booking_with_spaces(${q(21)},array[${q(32)}::uuid],'Incident Booking',now()-interval '1 hour',now()+interval '1 day') id`)).rows[0].id;
 const incidentWaiting=b.query(`select public.create_maintenance_issue(${q(21)},${q(32)},null,'Native reporter',null,'critical','Critical issue during reservation') id`);
 await requireBlocked(pb,pa); await a.query('commit'); const incidentId=(await incidentWaiting).rows[0].id; await b.query('commit');
 assert.equal((await admin.query('select count(*)::int n from space_reservations where booking_id=$1 and active',[duringIncidentBooking])).rows[0].n,1);
 assert.equal((await admin.query('select count(*)::int n from tasks where maintenance_issue_id=$1',[incidentId])).rows[0].n,1);
 assert.equal((await admin.query("select count(*)::int n from space_reservations a join space_reservations b on a.id<b.id and a.space_id=b.space_id and a.active and b.active and a.during&&b.during")).rows[0].n,0);
 console.log('VERIFIED_NATIVE_BOOKING_THEN_INCIDENT',{bookingId:duringIncidentBooking,incidentId,bookingReservations:1,repairTasks:1,overlappingActiveReservations:0});

 // Critical report wins; a waiting new Booking must fail with no partial rows.
 await auth(a); await auth(b);
 await a.query(`select public.create_maintenance_issue(${q(22)},${q(33)},null,'Native reporter',null,'critical','Critical issue before booking')`);
 const blockedBooking=b.query(`select public.create_booking_with_spaces(${q(22)},array[${q(33)}::uuid],'Critical Block Loser',now(),now()+interval '1 day')`).then(()=>({committed:true}),e=>({committed:false,code:e.code}));
 await requireBlocked(pb,pa); await a.query('commit'); const incidentLoser=await blockedBooking; await b.query('rollback');
 assert.deepEqual(incidentLoser,{committed:false,code:'23P01'});
 assert.equal((await admin.query("select count(*)::int n from bookings where customer_name='Critical Block Loser'")).rows[0].n,0);
 assert.equal((await admin.query(`select count(*)::int n from tasks where location_id=${q(22)} and booking_id is not null`)).rows[0].n,0);
 console.log('VERIFIED_NATIVE_INCIDENT_THEN_BOOKING',{...incidentLoser,partialBookings:0,partialGeneratedTasks:0});
 await auth(a); await move(a,'stock_in',null,81,100,'baseline A'); await move(a,'stock_in',null,82,100,'baseline B'); await a.query('commit');
 await auth(a); await auth(b);
 await Promise.all([move(a,'stock_out',81,null,1,'deadlock A debit'),move(b,'stock_out',82,null,1,'deadlock B debit')]);
 const transfer=async(c,from,to,name)=>{try{await move(c,'transfer',from,to,5,`deadlock ${name} transfer`);await c.query('commit');return {name,committed:true};}catch(e){await c.query('rollback');return {name,committed:false,code:e.code};}};
 const outcomes=await Promise.all([transfer(a,81,82,'A'),transfer(b,82,81,'B')]);
 assert.equal(outcomes.filter(x=>x.committed).length,1); assert.equal(outcomes.filter(x=>x.code==='40P01').length,1);
 const balances=(await admin.query('select stock_location_id,quantity from stock_balances order by stock_location_id')).rows.map(x=>Number(x.quantity));
 const winner=outcomes.find(x=>x.committed).name;
 assert.deepEqual(balances,winner==='A'?[94,105]:[105,94]);
 const movements=(await admin.query("select reason from stock_movements where reason like 'deadlock %' order by reason")).rows;
 assert.equal(movements.length,2);assert(movements.every(x=>x.reason.startsWith(`deadlock ${winner} `)));
 assert.equal(balances.reduce((x,y)=>x+y,0),199);assert(balances.every(x=>x>=0));
 console.log('VERIFIED_NATIVE_INVENTORY',{outcomes,balances,total:199,committedMovements:movements.length,loserPartialRows:0});

 // TC-CONC-02: Public booking, voucher, idempotency, and payment refund concurrency.
 await admin.query(`
   update public.locations set public_bookable = true, weekend_days = array[5,6]::smallint[] where id = ${q(21)};
   insert into public.spaces(id,location_id,name,code,type) values(${q(34)},${q(21)},'S4','s4','bedroom');
   update public.spaces set public_bookable = true, capacity = 4, included_guests = 2, nightly_rate = 1000000, weekend_rate = 1400000, cleaning_fee = 100000, extra_guest_fee = 200000, currency = 'VND' where id in (${q(31)}, ${q(34)});
   insert into public.booking_vouchers(id, location_id, code, name, discount_type, discount_value, max_uses, active)
   values
     (${q(91)}, ${q(21)}, 'ONCE10', 'Once 10%', 'percent', 10, 1, true),
     (${q(92)}, ${q(21)}, 'LAST1', 'Last voucher 10%', 'percent', 10, 1, true);
 `);
 const vnToday = (await admin.query("select (now() at time zone 'Asia/Ho_Chi_Minh')::date as d")).rows[0].d;
 const addDays = (base, days) => {
   const dt = new Date(base);
   dt.setUTCDate(dt.getUTCDate() + days);
   return dt.toISOString().slice(0, 10);
 };
 const pubTx = (c) => c.query(`begin; set local statement_timeout='20s';`);
 const callPublicBooking = (c, idemKey, reqHash, spaceId, checkIn, checkOut, phone, voucherCode) =>
   c.query(
     `select private.public_create_booking($1,$2,$3::uuid,array[$4::uuid],$5::date,$6::date,2,'Concurrent Public Guest',$7,'guest@example.test',null,$8,3) as res`,
     [idemKey, reqHash, id(21), spaceId, checkIn, checkOut, phone, voucherCode],
   );

 // Scenario 6: Two concurrent public bookings race for the same space (A uses ONCE10, B uses no voucher so lock tests space serialization cleanly).
 const d6In = addDays(vnToday, 30), d6Out = addDays(vnToday, 32);
 await pubTx(a); await pubTx(b);
 await callPublicBooking(a, 'idem-race-a-0001', 'hash-race-a-0001', id(31), d6In, d6Out, '0901000001', 'ONCE10');
 const raceSpaceLoser = callPublicBooking(b, 'idem-race-b-0001', 'hash-race-b-0001', id(31), d6In, d6Out, '0901000002', null)
   .then(() => ({ committed: true }), (e) => ({ committed: false, message: e.message }));
 await requireBlocked(pb, pa);
 await a.query('commit');
 const raceSpaceResult = await raceSpaceLoser;
 await b.query('rollback');
 assert.equal(raceSpaceResult.committed, false);
 assert.equal(raceSpaceResult.message, 'space_not_available');
 assert.equal((await admin.query(`select used_count::int n from public.booking_vouchers where id=${q(91)}`)).rows[0].n, 1);
 assert.equal((await admin.query(`select count(*)::int n from public.bookings where voucher_id=${q(91)}`)).rows[0].n, 1);
 console.log('VERIFIED_NATIVE_PUBLIC_BOOKING_RACE', { ...raceSpaceResult, voucherUsed: 1, bookings: 1 });

 // Scenario 7: Two concurrent public bookings on different spaces race for the last voucher use.
 const d7In = addDays(vnToday, 40), d7Out = addDays(vnToday, 42);
 await pubTx(a); await pubTx(b);
 await callPublicBooking(a, 'idem-vouch-a-0001', 'hash-vouch-a-0001', id(31), d7In, d7Out, '0901000003', 'LAST1');
 const raceVoucherLoser = callPublicBooking(b, 'idem-vouch-b-0001', 'hash-vouch-b-0001', id(34), d7In, d7Out, '0901000004', 'LAST1')
   .then(() => ({ committed: true }), (e) => ({ committed: false, message: e.message }));
 await requireBlocked(pb, pa);
 await a.query('commit');
 const raceVoucherResult = await raceVoucherLoser;
 await b.query('rollback');
 assert.equal(raceVoucherResult.committed, false);
 assert.equal(raceVoucherResult.message, 'voucher_exhausted');
 assert.equal((await admin.query(`select used_count::int n from public.booking_vouchers where id=${q(92)}`)).rows[0].n, 1);
 assert.equal((await admin.query(`select count(*)::int n from public.bookings where voucher_id=${q(92)}`)).rows[0].n, 1);
 console.log('VERIFIED_NATIVE_PUBLIC_VOUCHER_RACE', { ...raceVoucherResult, voucherUsed: 1, bookings: 1 });

 // Scenario 8: Two concurrent requests with the exact same Idempotency-Key return one booking, and mismatching payload raises conflict.
 const d8In = addDays(vnToday, 50), d8Out = addDays(vnToday, 52);
 await pubTx(a); await pubTx(b);
 const idemFirstRes = (await callPublicBooking(a, 'idem-same-key-0001', 'hash-same-0001', id(34), d8In, d8Out, '0901000005', null)).rows[0].res;
 const idemSecondPromise = callPublicBooking(b, 'idem-same-key-0001', 'hash-same-0001', id(34), d8In, d8Out, '0901000005', null);
 await requireBlocked(pb, pa);
 await a.query('commit');
 const idemSecondRes = (await idemSecondPromise).rows[0].res;
 await b.query('commit');
 assert.equal(idemSecondRes.bookingId, idemFirstRes.bookingId);
 assert.equal(idemSecondRes.bookingCode, idemFirstRes.bookingCode);
 assert.equal((await admin.query(`select count(*)::int n from public.bookings where id=$1`, [idemFirstRes.bookingId])).rows[0].n, 1);
 await pubTx(a);
 const idemConflict = await callPublicBooking(a, 'idem-same-key-0001', 'hash-different-9999', id(34), d8In, d8Out, '0901000005', null)
   .then(() => ({ ok: true }), (e) => ({ ok: false, message: e.message }));
 await a.query('rollback');
 assert.deepEqual(idemConflict, { ok: false, message: 'idempotency_conflict' });
 console.log('VERIFIED_NATIVE_PUBLIC_IDEMPOTENCY', { bookingId: idemFirstRes.bookingId, bookingCode: idemFirstRes.bookingCode, conflict: idemConflict.message });

 // Scenario 9: Concurrent refunds on the same booking serialize on bookings FOR UPDATE and never over-refund.
 await auth(a);
 const payBookingId = (await a.query(
   `select public.create_booking_with_spaces(p_location_id => ${q(21)}, p_space_ids => array[${q(34)}::uuid], p_customer_name => 'Refund Race Guest', p_start_at => '2039-06-01T07:00:00Z', p_end_at => '2039-06-02T04:00:00Z', p_base_amount => 1000000, p_total_amount => 1000000) as id`,
 )).rows[0].id;
 await a.query(`select public.record_booking_payment($1, 'payment', 1000000, 'bank_transfer', 'PAY-1', 'full payment')`, [payBookingId]);
 await a.query('commit');
 await auth(a); await auth(b);
 await a.query(`select public.record_booking_payment($1, 'refund', 700000, 'bank_transfer', 'REF-1', 'race refund')`, [payBookingId]);
 const refundLoser = b.query(`select public.record_booking_payment($1, 'refund', 700000, 'bank_transfer', 'REF-2', 'race refund')`, [payBookingId])
   .then(() => ({ committed: true }), (e) => ({ committed: false, message: e.message }));
 await requireBlocked(pb, pa);
 await a.query('commit');
 const refundResult = await refundLoser;
 await b.query('rollback');
 assert.equal(refundResult.committed, false);
 assert.equal(refundResult.message, 'refund exceeds net paid amount');
 assert.equal((await admin.query(`select count(*)::int n from public.booking_payments where booking_id=$1 and type='refund'`, [payBookingId])).rows[0].n, 1);
 assert.equal((await admin.query(`select payment_status from public.bookings where id=$1`, [payBookingId])).rows[0].payment_status, 'partial');
 console.log('VERIFIED_NATIVE_PAYMENT_REFUND_RACE', { bookingId: payBookingId, ...refundResult, refundsCommitted: 1, finalPaymentStatus: 'partial' });

 console.log('NATIVE_AUDIT_PASS');
} finally {
 await Promise.allSettled(clients.map(c=>c.end()));
 if(started) await server.stop();
 rmSync(dir, { recursive: true, force: true });
 assert(!existsSync(dir), 'Native audit directory survived cleanup');
 console.log('NATIVE_AUDIT_STOPPED');
 console.log('NATIVE_AUDIT_CLEANUP_VERIFIED');
}
