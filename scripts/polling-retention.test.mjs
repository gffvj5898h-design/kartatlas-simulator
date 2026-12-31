import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join as path} from 'node:path';
import {pathToFileURL} from 'node:url';
import {DatabaseSync} from 'node:sqlite';
import {buildStatic} from '../relay/polling-prototype/build-static.mjs';
import {SQL,encodeRoom} from '../relay/polling-prototype/sql.mjs';
import {SqliteRoomStore} from '../relay/polling-prototype/store.mjs';
import {D1RoomStore} from '../relay/polling-prototype/d1-store.mjs';
import {PollingDriver,POLLING_PROTOCOL as P} from '../relay/polling-prototype/poll.mjs';
import {newOperationKey} from '../relay/polling-prototype/admission.mjs';
import {AdmissionAttempt} from '../relay/polling-prototype/admission-client.mjs';
import {localHttp} from '../relay/polling-prototype/local-http.mjs';
import {IngressBudget} from '../relay/polling-prototype/ingress.mjs';
import {PollClient} from '../relay/polling-prototype/client.mjs';

const tmp=mkdtempSync(path(tmpdir(),'ekart-retain-')),made=buildStatic(tmp);
const {AuthorityRoom}=await import(pathToFileURL(made.portable).href),{createKart}=await import(pathToFileURL(made.physics).href);
const config={track:'kirov',hp:6,dir:1};
const packet=(type,data)=>({type,protocol:P,...data});
const prep=(nick='Host')=>packet('prepare-create',{operationKey:newOperationKey(),nick,config});
const create=(p,g)=>({...p,type:'create',grant:g.grant});
const cmd=(type,s,data={})=>packet(type,{code:s.room.code,token:s.token,lease:s.lease,...data});
const join=(s,nick='Guest')=>packet('join',{code:s.room.code,operationKey:newOperationKey(),nick});
const re=s=>packet('reconnect',{code:s.room.code,token:s.token,expectedLease:s.lease,operationKey:newOperationKey()});
const limits={grantMs:1000,hardMs:2000,idleMs:600,finalMs:200,deleteMarginMs:20,roomCap:8,activeCap:4,createWindowMs:1000,createCap:4,burst:6,perSecond:8};
const fresh=()=>crypto.getRandomValues(new Uint8Array(32));let i=0;
function fixture(overrides={},sqlite=false,budgetLimits=null){
 const key=fresh(),dbPath=path(tmp,'case-'+i+++'.sqlite'),opts={...limits,...overrides};
 const dbs=sqlite?[]:[new DatabaseSync(dbPath),new DatabaseSync(dbPath)];
 for(const db of dbs)db.exec(SQL.schema);
 const adapters=dbs.map(db=>({prepare:sql=>({bind:(...v)=>({first:async()=>db.prepare(sql).get(...v)??null,run:async()=>({success:true,meta:{changes:db.prepare(sql).run(...v).changes}}),all:async()=>({success:true,results:db.prepare(sql).all(...v)})})})}));
 const stores=sqlite?[new SqliteRoomStore(dbPath),new SqliteRoomStore(dbPath)]:adapters.map(db=>new D1RoomStore(db));
 let now=1000,hook=async()=>{};
 const ds=stores.map(store=>new PollingDriver({store,AuthorityRoom,createKart,admissionRequired:true,freshnessKey:key,retentionLimits:opts,budgetLimits,clock:()=>now,afterRead:ctx=>hook(ctx)}));
 const get=()=>sqlite?stores[0].db:dbs[0];
 return {ds,stores,dbPath,key,opts,clock:t=>now=t,now:()=>now,hook:f=>hook=f,count:()=>get().prepare('SELECT count(*) n FROM contact_poll_prototype').get().n,
  db:get,close:()=>sqlite?stores.forEach(db=>db.close()):dbs.forEach(db=>db.close())};
}
async function open(f,p=prep()){
 const g=await f.ds[0].request(p),c=create(p,g),a=await f.ds[0].request(c);return {p,g,c,a};
}
const same=(a,b)=>{for(const k of ['id','token','lease','revision'])assert.equal(a[k],b[k]);assert.equal(a.room.code,b.room.code)};
test('stateless signed grant binds exact create, concurrent INSERT and lost reply remain idempotent',async()=>{
 const f=fixture();try{
  const p=prep(),g=await f.ds[0].request(p);assert.equal(f.count(),0);assert.equal(g.expiresAt,2000);
  const c=create(p,g);await assert.rejects(f.ds[1].request({...c,nick:'Altered'}),/invalid create grant/);
  await assert.rejects(f.ds[1].request({...c,config:{...config,hp:9}}),/invalid create grant/);
  await assert.rejects(f.ds[1].request({...c,operationKey:newOperationKey()}),/invalid create grant/);
  await assert.rejects(f.ds[1].request({...c,grant:c.grant.replace(/[a-f0-9]$/,v=>v==='a'?'b':'a')}),/invalid create grant/);
  await assert.rejects(f.ds[1].request({...c,grant:undefined}),/invalid create grant/);
  assert.equal(f.count(),0);
  const [a,b]=await Promise.all(f.ds.map(d=>d.request(c)));same(a,b);assert.equal(a.room.code,g.code);assert.equal(f.count(),1);
  const row=await f.stores[0].read(g.code);for(const secret of [c.operationKey,c.grant,a.token])assert.ok(!JSON.stringify(row.state).includes(secret));
  assert.equal(row.state.retention.expiresAt,1600);assert.equal(row.state.retention.purgeAfter,2020);
  f.clock(1300);same(a,await f.ds[1].request(c));assert.deepEqual(await f.stores[1].read(g.code),row);
  const legacy=new PollingDriver({store:f.stores[1],AuthorityRoom,createKart,admissionRequired:true,freshnessKey:f.key,clock:f.now});
  await assert.rejects(legacy.request(cmd('poll',a)),/retention mode mismatch/);
  const mismatched=new PollingDriver({store:f.stores[1],AuthorityRoom,createKart,admissionRequired:true,freshnessKey:f.key,retentionLimits:{...f.opts,burst:7},clock:f.now});
  await assert.rejects(mismatched.request(cmd('poll',a)),/retention mode mismatch/);
 }finally{f.close()}
});
test('idle deadline cannot be renewed by replay or stale credential, purge only after grant/window plus margin',async()=>{
 const f=fixture();try{
  const {p,g,c,a}=await open(f);f.clock(1599);same(a,await f.ds[1].request(c));
  const before=await f.stores[0].read(g.code);await assert.rejects(f.ds[1].request({...cmd('poll',a),token:'0'.repeat(48)}),/unauthorized/);assert.deepEqual(await f.stores[0].read(g.code),before);
  f.clock(1600);await assert.rejects(f.ds[0].request(cmd('poll',a)),/room expired/);await assert.rejects(f.ds[1].request(c),/room expired/);
  assert.deepEqual(await f.ds[0].sweepExpired(),{scanned:0,removed:0});assert.equal(f.count(),1);
  f.clock(2020);assert.deepEqual(await f.ds[1].sweepExpired(),{scanned:1,removed:1});assert.equal(f.count(),0);
  await assert.rejects(f.ds[0].request(c),/grant expired/);await assert.rejects(f.ds[0].request(cmd('poll',a)),/not found/);
  f.clock(1100);await assert.rejects(f.ds[0].request(c),/capacity/);assert.equal(f.count(),0);f.clock(2020);
  const another=await f.ds[1].request(p);assert.notEqual(another.grant,g.grant);assert.notEqual(another.code,g.code);
  const b=await f.ds[0].request(create(p,another));assert.notEqual(b.id,a.id);assert.notEqual(b.token,a.token);
  assert.equal(f.count(),1);
 }finally{f.close()}
});
test('hard deadline despite genuine activity, frozen closed room and short final retention',async()=>{
 const f=fixture({hardMs:2000,idleMs:600});try{
  const {a}=await open(f);
  for(const t of [1500,2000,2500,2999]){f.clock(t);await f.ds[0].request(cmd('poll',a));}
  const before=await f.stores[0].read(a.room.code);assert.equal(before.state.retention.expiresAt,3000);
  f.clock(3000);await assert.rejects(f.ds[1].request(cmd('poll',a)),/room expired/);assert.deepEqual(await f.stores[1].read(a.room.code),before);
  f.clock(3020);assert.equal((await f.ds[0].sweepExpired()).removed,1);
  const {a:b}=await open(f);f.clock(3070);await f.ds[1].request(cmd('leave',b));const closed=await f.stores[0].read(b.room.code);
  assert.equal(closed.state.closed,true);assert.equal(closed.state.retention.closedAt,3070);assert.equal(closed.state.retention.expiresAt,3270);
 }finally{f.close()}
});
test('bounded atomic creation under CAS-concurrent drivers, no deletion before reclaimable grant',async()=>{
 const f=fixture({roomCap:3,activeCap:2,createCap:2});try{
  const prepPackets=Array.from({length:5},(_,i)=>prep('Host '+i)),grants=await Promise.all(prepPackets.map((p,i)=>f.ds[i%2].request(p)));
  const results=await Promise.allSettled(prepPackets.map((p,i)=>f.ds[i%2].request(create(p,grants[i]))));
  assert.equal(results.filter(r=>r.status==='fulfilled').length,2);assert.equal(f.count(),2);
  assert.ok(results.filter(r=>r.status==='rejected').every(r=>/capacity/.test(r.reason.message)));
  f.clock(1600);const p=prep(),g=await f.ds[0].request(p);await assert.rejects(f.ds[1].request(create(p,g)),/capacity/);
  f.clock(2020);assert.deepEqual(await f.ds[0].sweepExpired(1),{scanned:1,removed:1});assert.equal(f.count(),1);
  const first=await f.ds[1].request(create(p,g));assert.equal(first.room.code,g.code);
  assert.deepEqual(await f.ds[1].sweepExpired(1),{scanned:1,removed:1});assert.equal(f.count(),1);
  // Global create limit counts recent admitted rooms until the rolling window
  // ends; expired rows only reclaim after grant/window and margin.
  const second=await open(f);assert.equal(f.count(),2);
  await assert.rejects(open(f),/capacity/);assert.ok(second.a.room.code);
 }finally{f.close()}
});
test('row cap independent of active slot limit and creation rate, then bounded sweep reclaims capacity',async()=>{
 const f=fixture({roomCap:2,activeCap:2,createCap:2,createWindowMs:100,grantMs:1000,idleMs:200});try{
  await open(f);await open(f);f.clock(1200);
  // Both expired and the creation window has elapsed, but the room rows
  // remain quarantined until their original grants expire.
  await assert.rejects(open(f),/capacity/);assert.equal(f.count(),2);
  f.clock(2020);assert.equal((await f.ds[0].sweepExpired(1)).removed,1);
  await open(f);assert.equal(f.count(),2);
 }finally{f.close()}
});
test('active slot cap and creation window independent of retained row maximum',async()=>{
 const f=fixture({roomCap:8,activeCap:1,createCap:2,createWindowMs:1000,idleMs:200});try{
  await open(f);await assert.rejects(open(f),/capacity/);assert.equal(f.count(),1);
  f.clock(1200);await open(f);assert.equal(f.count(),2);
  f.clock(1400);await assert.rejects(open(f),/capacity/);assert.equal(f.count(),2);
  f.clock(2020);await open(f);assert.equal(f.count(),3);
 }finally{f.close()}
});
test('per-member durable rate across independent stores; denial and reconnect rotation never bypass quota',async()=>{
 const f=fixture();try{
  const {a}=await open(f);for(let n=0;n<5;n++)await f.ds[n%2].request(cmd('poll',a));
  const both=await Promise.allSettled(f.ds.map(d=>d.request(cmd('poll',a))));assert.equal(both.filter(x=>x.status==='fulfilled').length,1);assert.ok(both.find(x=>x.status==='rejected').reason.message.includes('rate'));
  const before=await f.stores[0].read(a.room.code);assert.equal(before.state.retention.rates[a.id].balance,0);
  await assert.rejects(f.ds[0].request(re(a)),/rate exceeded/);await assert.rejects(f.ds[1].request(cmd('ready',a,{ready:true})),/rate exceeded/);assert.deepEqual(await f.stores[0].read(a.room.code),before);
  f.clock(1124);await assert.rejects(f.ds[0].request(cmd('poll',a)),/rate exceeded/);
  f.clock(1125);const z=await f.ds[1].request(re(a));assert.notEqual(z.lease,a.lease);
  const row=await f.stores[0].read(a.room.code);assert.equal(row.state.retention.rates[a.id].balance,0);
  await assert.rejects(f.ds[1].request(cmd('poll',z)),/rate exceeded/);
  f.clock(1250);await f.ds[0].request(cmd('poll',z));
 }finally{f.close()}
});
test('exact signed input duplicate is read-only even at exhausted rate; altered duplicate remains rejected',async()=>{
 const f=fixture({hardMs:60000,idleMs:20000,grantMs:10000,burst:3,perSecond:8});try{
  const {a}=await open(f),b=await f.ds[1].request(join(a));
  await f.ds[0].request(cmd('ready',a,{ready:true}));await f.ds[1].request(cmd('ready',b,{ready:true}));const start=await f.ds[0].request(cmd('start',a));
  f.clock(start.room.startAt+20);
  const x=await f.ds[0].request(cmd('poll',a)),p=cmd('poll',a,{input:{seq:0,gas:true,brake:false,steer:0,reverse:false},ticket:x.ticket});
  assert.equal((await f.ds[1].request(p)).ack.accepted,true);
  await f.ds[1].request(cmd('poll',a));const before=await f.stores[0].read(a.room.code);assert.equal(before.state.retention.rates[a.id].balance,0);
  await assert.rejects(f.ds[0].request(cmd('poll',a)),/rate exceeded/);
  const ack=await f.ds[1].request(p);assert.equal(ack.ack.accepted,false);assert.equal(ack.ack.ack,0);
  await assert.rejects(f.ds[0].request({...p,input:{...p.input,gas:false}}),/replay differs/);
  assert.deepEqual(await f.stores[0].read(a.room.code),before);
 }finally{f.close()}
});
test('rate-denied reconnect and new racing-room join are rejected before authority simulation',async()=>{
 const f=fixture({hardMs:60000,idleMs:20000,grantMs:10000,burst:3,perSecond:8});try{
  const {a}=await open(f),b=await f.ds[1].request(join(a));
  await f.ds[0].request(cmd('ready',a,{ready:true}));await f.ds[1].request(cmd('ready',b,{ready:true}));const start=await f.ds[0].request(cmd('start',a));
  f.clock(start.room.startAt+20);for(let n=0;n<3;n++)await f.ds[n%2].request(cmd('poll',a));
  let advances=0;class InstrumentedRoom extends AuthorityRoom{advance(t){advances++;return super.advance(t)}}
  const d=new PollingDriver({store:f.stores[0],AuthorityRoom:InstrumentedRoom,createKart,admissionRequired:true,freshnessKey:f.key,retentionLimits:f.opts,clock:f.now});
  const before=await f.stores[0].read(a.room.code);
  await assert.rejects(d.request(re(a)),/rate exceeded/);await assert.rejects(d.request(join(a,'Stranger')),/cannot join room/);
  assert.equal(advances,0);assert.deepEqual(await f.stores[0].read(a.room.code),before);
 }finally{f.close()}
});
test('expiry while waiting, clock rollback and stale CAS/delete cannot mutate recycled code (generation fence)',async()=>{
 const f=fixture({},true);try{
  const {a}=await open(f),old=await f.stores[0].read(a.room.code);
  f.clock(999);await assert.rejects(f.ds[0].request(cmd('poll',a)),/clock rollback/);
  f.clock(1599);f.hook(async()=>f.clock(1600));await assert.rejects(f.ds[0].request(cmd('poll',a)),/room expired/);f.hook(async()=>{});
  assert.deepEqual(await f.stores[1].read(a.room.code),old);
  f.clock(2020);const policy=old.state.retention.policy;const due=(await f.stores[0].dueRetained(policy,2020,1))[0];assert.equal(due.raceId,old.state.raceId);
  assert.equal((await f.ds[1].sweepExpired()).removed,1);
  const {a:b}=await open(f);const fresh=await f.stores[1].read(b.room.code);
  // Test forced reuse of the exact old code with a distinct race generation.
  const changed={...fresh.state,code:a.room.code};await f.stores[1].createRetained(a.room.code,changed,f.opts,2020);
  assert.equal(await f.stores[0].casRetained(a.room.code,old.rev,old.state,old.state.raceId,policy,1599),false);
  assert.equal(await f.stores[0].deleteRetained(due,policy,2020),false);
  assert.deepEqual((await f.stores[1].read(a.room.code)).state,changed);
 }finally{f.close()}
});
test('cleanup time floor fences pre-cleanup CAS and survives independent connection restart',async()=>{
 const f=fixture({hardMs:5000,idleMs:600,createCap:4},true);try{
  const {a}=await open(f);f.clock(1500);const {a:b}=await open(f);await f.ds[1].request(cmd('poll',b));
  f.clock(2000);await f.ds[1].request(cmd('poll',b));const before=await f.stores[1].read(b.room.code);
  f.clock(2020);assert.equal((await f.ds[0].sweepExpired()).removed,1);
  // A second worker still holding a stale pre-cleanup request cannot commit
  // with an earlier timestamp once the deletion-floor has advanced.
  assert.equal(await f.stores[1].casRetained(b.room.code,before.rev,before.state,before.state.raceId,before.state.retention.policy,2000),false);
  const reopened=new SqliteRoomStore(f.dbPath);try{
   const row=await reopened.read(b.room.code);assert.equal(row.retentionFloor,2020);assert.deepEqual(row.state,before.state);
   f.clock(2000);const d=new PollingDriver({store:reopened,AuthorityRoom,createKart,admissionRequired:true,freshnessKey:f.key,retentionLimits:f.opts,clock:f.now});
   await assert.rejects(d.request(cmd('poll',b)),/clock rollback/);
  }finally{reopened.close()}
 }finally{f.close()}
});
test('actual HTTP retained create client handles lost grant and create response without creating twice',async()=>{
 const f=fixture(),A=localHttp(f.ds[0]),B=localHttp(f.ds[1]);try{
  const urls=[await A.listen(),await B.listen()];let calls=[],prepared=0,created=0,first;
  const request=async p=>{
   calls.push(p);const r=await fetch(urls[(calls.length-1)%2],{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(p)}),data=await r.json();
   if(p.type==='prepare-create'&&++prepared===1)throw Error('lost stateless grant');
   if(p.type==='create'&&++created===1){first=data;throw Error('lost committed response');}
   return {status:r.status,data};
  };
  const flow=new AdmissionAttempt({command:{type:'create',nick:'Host',config},request,clock:f.now,retainedCreate:true});
  assert.equal((await flow.tryOnce()).state,'pending');assert.equal(f.count(),0);
  assert.equal((await flow.tryOnce()).state,'pending');assert.equal(f.count(),1);
  const done=await flow.tryOnce();assert.equal(done.state,'complete');same(done.session,first);assert.equal(f.count(),1);
  const sent=calls.filter(c=>c.type==='create');assert.deepEqual(sent[0],sent[1]);assert.equal(prepared,2);assert.equal(created,2);
 }finally{await A.close();await B.close();f.close()}
});
test('six 5Hz phased clients on retained protected actual HTTP keep rates and exact ack after lost response',async()=>{
 const f=fixture({grantMs:120000,hardMs:1800000,idleMs:120000,finalMs:120000,roomCap:16,activeCap:8,createCap:6,createWindowMs:60000,burst:12}),A=localHttp(f.ds[0]),B=localHttp(f.ds[1]);try{
  const urls=[await A.listen(),await B.listen()],{a}=await open(f),sessions=[a];
  for(let i=1;i<6;i++)sessions.push(await f.ds[i%2].request(join(a,'Driver '+i)));
  for(let i=0;i<6;i++)await f.ds[i%2].request(cmd('ready',sessions[i],{ready:true}));
  const start=await f.ds[0].request(cmd('start',a));let t=start.room.startAt+20;f.clock(t);const clients=[];let losses=0;
  for(let i=0;i<6;i++){
   const sess=sessions[i],refresh=await f.ds[i%2].request(cmd('poll',sess)),client=new PollClient({clock:()=>t,request:async body=>{
    const r=await fetch(urls[i%2],{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)}),data=await r.json();
    if(i===2&&body.input?.seq===2&&!losses++){throw Error('lost committed ack');}return {status:r.status,data};
   }});client.attach({...sess,...refresh},t,t);clients.push(client);
  }
  let requests=0;
  while(clients.some(c=>c.stats.acked<12)){
   const active=clients.filter(c=>c.stats.acked<12).sort((a,b)=>a.nextAt-b.nextAt)[0];t=Math.max(t,active.nextAt)+.001;f.clock(t);
   const res=await active.poll({gas:true,brake:false,steer:0,reverse:false});assert.equal(res.state,'active');if(++requests>100)throw Error('too many retries');
  }
  const row=await f.stores[0].read(a.room.code);assert.deepEqual(row.state.players.map(p=>p.seq),Array(6).fill(11));
  assert.equal(clients.reduce((n,c)=>n+c.stats.duplicates,0),1);assert.equal(requests,73);
  assert.equal(Object.keys(row.state.retention.rates).length,6);
  console.log({clients:6,acknowledged:72,requests,duplicateAcks:1,checkpointBytes:f.stores.reduce((n,s)=>Math.max(n,s.maxBytes),0)});
 }finally{await A.close();await B.close();f.close()}
});
test('single HTTP adapter ingress budget rejects before DB and ignores spoofed forwarding headers',async()=>{
 const f=fixture(),A=localHttp(f.ds[0],{clock:f.now,ingressLimits:{globalBurst:6,globalPerSecond:3,peerBurst:3,peerPerSecond:2}});try{
  const {a}=await open(f),url=await A.listen(),before=f.stores[0].reads;
  async function send(i){return fetch(url,{method:'POST',headers:{'content-type':'application/json','x-forwarded-for':'192.0.2.'+i},body:JSON.stringify(cmd('poll',a))});}
  for(let i=1;i<=3;i++)assert.equal((await send(i)).status,200);
  for(let i=4;i<=9;i++)assert.equal((await send(i)).status,429);
  assert.equal(f.stores[0].reads-before,3);
  f.clock(1499);assert.equal((await send(10)).status,429);
  f.clock(1500);assert.equal((await send(11)).status,200);
  assert.equal(f.stores[0].reads-before,4);
 }finally{await A.close();f.close()}
});
test('bounded peer map, refill, global limit and rollback fail closed',()=>{
 let t=1000;const b=new IngressBudget({clock:()=>t,limits:{globalBurst:2,globalPerSecond:2,peerBurst:2,peerPerSecond:2,peerCap:2,peerIdleMs:1000}});
 assert.equal(b.spend('a'),true);assert.equal(b.spend('b'),true);assert.equal(b.spend('a'),false);assert.equal(b.spend('c'),false);assert.equal(b.peers.size,2);
 t=1499;assert.equal(b.spend('a'),false);t=1500;assert.equal(b.spend('a'),true);t=1499;assert.equal(b.spend('b'),false);
 t=2500;assert.equal(b.spend('c'),true);assert.equal(b.peers.size,1);
});
test.after(()=>rmSync(tmp,{recursive:true,force:true}));

const budgetRows=f=>f.db().prepare('SELECT utc_day,reserved FROM contact_poll_daily_reservations ORDER BY utc_day').all().map(r=>[r.utc_day,r.reserved]);
const budgetLock=f=>f.db().prepare('SELECT * FROM contact_poll_budget_lock WHERE id=1').get();
const DAY=86400000;
test('daily write reservation is atomic across independent D1-shaped stores, lost response and purge never refund; next day resets',async()=>{
 const b={maxMutations:8,minStartRemaining:4,dailyUnits:48},f=fixture({roomCap:8,activeCap:6,createCap:6},false,b);try{
  const p=prep(),g=await f.ds[0].request(p);assert.deepEqual(budgetRows(f),[]);
  // One pinned grant issued twice at once; no double reservation.
  const [a,a2]=await Promise.all(f.ds.map(d=>d.request(create(p,g))));same(a,a2);assert.deepEqual(a.budget,{remainingMutations:8,minimumStartRemaining:4});
  assert.deepEqual(budgetRows(f),[[0,24]]);
  const ps=Array.from({length:4},(_,i)=>prep('Race '+i)),gs=await Promise.all(ps.map((p,i)=>f.ds[i%2].request(p)));
  const results=await Promise.allSettled(ps.map((p,i)=>f.ds[i%2].request(create(p,gs[i]))));
  assert.equal(results.filter(r=>r.status==='fulfilled').length,1);assert.ok(results.filter(r=>r.status==='rejected').every(r=>/daily room budget exceeded/.test(r.reason.message)));
  assert.equal(f.count(),2);assert.deepEqual(budgetRows(f),[[0,48]]);
  const before=budgetRows(f);for(let n=0;n<3;n++)await f.ds[n%2].request(cmd('poll',a));assert.deepEqual(budgetRows(f),before);assert.equal((await f.stores[0].read(g.code)).rev,3);
  f.clock(2020);assert.equal((await f.ds[1].sweepExpired(8)).removed,2);assert.equal(f.count(),0);assert.deepEqual(budgetRows(f),before);
  await assert.rejects(open(f),/daily room budget exceeded/);
  f.clock(DAY+1000);let z=await open(f);assert.deepEqual(z.a.budget,{remainingMutations:8,minimumStartRemaining:4});assert.deepEqual(budgetRows(f),[[0,48],[1,24]]);assert.equal(budgetLock(f).utc_day,1);
  // A new grant minted under a regressed clock cannot reserve yesterday's allowance.
  f.clock(DAY-200);await assert.rejects(open(f),/clock|capacity/);assert.deepEqual(budgetRows(f),[[0,48],[1,24]]);
 }finally{f.close()}
});
test('cross-midnight room reserves its entire write allowance on both UTC days, no per-tick counter or refund',async()=>{
 const f=fixture({hardMs:3000,idleMs:1500,grantMs:1000,createWindowMs:1000,deleteMarginMs:20,roomCap:8,activeCap:6,createCap:6},true,{maxMutations:8,minStartRemaining:3,dailyUnits:48});try{
  f.clock(DAY-500);const {a,c}=await open(f);
  assert.deepEqual(budgetRows(f),[[0,24],[1,24]]);assert.equal(budgetLock(f).utc_day,0);
  f.clock(DAY-150);const first=await f.ds[1].request(cmd('poll',a));assert.equal(first.budget.remainingMutations,7);
  f.clock(DAY+100);let second=await f.ds[0].request(cmd('poll',a));assert.equal(second.budget.remainingMutations,6);assert.deepEqual(budgetRows(f),[[0,24],[1,24]]);assert.equal(budgetLock(f).utc_day,1);
  // Old-day admissions after the next day was really used are rejected;
  // retained old exact operations cannot reopen the prior day.
  f.clock(DAY-100);await assert.rejects(f.ds[1].request(c),/clock|expired/);await assert.rejects(open(f),/clock|capacity/);
  f.clock(DAY+200);await open(f);assert.deepEqual(budgetRows(f),[[0,24],[1,48]]);await assert.rejects(open(f),/daily room budget exceeded/);
  f.clock(DAY+4000);assert.ok((await f.ds[0].sweepExpired(8)).removed>=1);assert.deepEqual(budgetRows(f),[[0,24],[1,48]]);
 }finally{f.close()}
});
test('locked budget store refuses unbudgeted or changed deployment configuration, even after purge; no mutation when budget is exhausted',async()=>{
 const f=fixture({},false,{dailyUnits:64,maxMutations:8,minStartRemaining:4});try{
  const {a}=await open(f);const generic=new PollingDriver({store:f.stores[1],AuthorityRoom,createKart,admissionRequired:false,clock:f.now});
  await assert.rejects(generic.request(packet('create',{config,nick:'Unbudgeted'})),/budget mode mismatch/);
  const oldMode=new PollingDriver({store:f.stores[1],AuthorityRoom,createKart,admissionRequired:true,freshnessKey:f.key,retentionLimits:f.opts,clock:f.now});
  await assert.rejects(oldMode.request(cmd('poll',a)),/retention mode mismatch/);
  let p=prep('Unbudgeted'),g=await oldMode.request(p);await assert.rejects(oldMode.request(create(p,g)),/budget mode mismatch/);
  const mismatch=new PollingDriver({store:f.stores[1],AuthorityRoom,createKart,admissionRequired:true,freshnessKey:f.key,retentionLimits:f.opts,budgetLimits:{dailyUnits:65,maxMutations:8,minStartRemaining:4},clock:f.now});
  p=prep('Policy');g=await mismatch.request(p);await assert.rejects(mismatch.request(create(p,g)),/clock or policy mismatch/);
  const original=await f.stores[0].read(a.room.code);let hacked=structuredClone(original.state);delete hacked.retention.budget;
  await assert.rejects(f.stores[1].cas(a.room.code,original.rev,hacked),/budget mode mismatch/);assert.deepEqual(await f.stores[1].read(a.room.code),original);
  f.clock(2020);await f.ds[1].sweepExpired(8);assert.equal(f.count(),0);assert.deepEqual(budgetRows(f),[[0,24]]);
  await assert.rejects(generic.request(packet('create',{config,nick:'After purge'})),/budget mode mismatch/);
 }finally{f.close()}
});
test('a budgeted room cannot be inserted into a populated legacy store; no partial lock or reservation',async()=>{
 const f=fixture();try{
  await open(f);
  const d=new PollingDriver({store:f.stores[1],AuthorityRoom,createKart,admissionRequired:true,freshnessKey:f.key,retentionLimits:f.opts,budgetLimits:{dailyUnits:64,maxMutations:8,minStartRemaining:4},clock:f.now});
  const p=prep('Daily'),g=await d.request(p);await assert.rejects(d.request(create(p,g)),/budget mode mismatch/);
  assert.equal(f.count(),1);assert.deepEqual(budgetRows(f),[]);assert.equal(budgetLock(f),undefined);
 }finally{f.close()}
});
test('start reserve is checked before starting; final mutation exhaustion rejects fresh input, reconnect and raw CAS while replay remains read-only',async()=>{
 const f=fixture({hardMs:60000,idleMs:20000,grantMs:10000,burst:12},false,{dailyUnits:44,maxMutations:6,minStartRemaining:2});try{
  const {a}=await open(f),j=join(a),b=await f.ds[1].request(j);
  assert.equal(b.budget.remainingMutations,5);
  await f.ds[0].request(cmd('ready',a,{ready:true}));await f.ds[1].request(cmd('ready',b,{ready:true}));const start=await f.ds[0].request(cmd('start',a));assert.equal(start.budget.remainingMutations,2);
  f.clock(start.room.startAt+20);const x=await f.ds[0].request(cmd('poll',a)),p=cmd('poll',a,{input:{seq:0,gas:true,brake:false,steer:0,reverse:false},ticket:x.ticket});
  assert.equal(x.budget.remainingMutations,1);const done=await f.ds[1].request(p);assert.equal(done.ack.accepted,true);assert.equal(done.budget.remainingMutations,0);
  const before=await f.stores[0].read(a.room.code);assert.equal(before.rev,6);
  let advanced=0;const orig=AuthorityRoom.prototype.advance;AuthorityRoom.prototype.advance=function(...args){advanced++;return orig.apply(this,args)};
  try{
   await assert.rejects(f.ds[0].request(cmd('poll',a)),/budget exhausted/);
   await assert.rejects(f.ds[1].request(re(a)),/budget exhausted/);
   await assert.rejects(f.ds[1].request(cmd('poll',a,{input:{...p.input,seq:1},ticket:done.ticket})),/budget exhausted/);
   const replay=await f.ds[0].request(p);assert.equal(replay.ack.accepted,false);assert.equal(replay.budget.remainingMutations,0);
   const jr=await f.ds[1].request(j);for(const k of ['id','token','lease'])assert.equal(jr[k],b[k]);assert.equal(jr.revision,before.rev);assert.equal(jr.budget.remainingMutations,0);
  }finally{AuthorityRoom.prototype.advance=orig}
  assert.equal(advanced,0);assert.deepEqual(await f.stores[1].read(a.room.code),before);assert.deepEqual(budgetRows(f),[[0,22]]);
  await assert.rejects(f.stores[1].cas(a.room.code,before.rev,before.state),/budget exhausted/);assert.deepEqual(await f.stores[1].read(a.room.code),before);
  const {a:z}=await open(f);const y=await f.ds[1].request(join(z));
  await f.ds[0].request(cmd('ready',z,{ready:true}));await f.ds[1].request(cmd('ready',y,{ready:true}));await f.ds[0].request(cmd('poll',z));await f.ds[1].request(cmd('poll',y));
  const pending=await f.stores[0].read(z.room.code);assert.equal(pending.rev,5);
  await assert.rejects(f.ds[1].request(cmd('start',z)),/start budget insufficient/);assert.deepEqual(await f.stores[1].read(z.room.code),pending);
 }finally{f.close()}
});
test('actual two HTTP workers reserve once across lost creation reply; terminal 429 and client stop at visible budget exhaustion',async()=>{
 const f=fixture({hardMs:60000,idleMs:20000,grantMs:10000,burst:12},false,{dailyUnits:22,maxMutations:6,minStartRemaining:2}),A=localHttp(f.ds[0]),B=localHttp(f.ds[1]);try{
  const urls=[await A.listen(),await B.listen()];
  const request=async(i,p)=>{const r=await fetch(urls[i],{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(p)});return {status:r.status,data:await r.json()}};
  const p=prep(),g=(await request(0,p)).data,c=create(p,g);
  const a=(await request(0,c)).data; // simulate lost response, retry exact grant on another worker
  const ack=await request(1,c);assert.equal(ack.status,200);same(a,ack.data);assert.deepEqual(budgetRows(f),[[0,22]]);
  const another=prep('Other'),ga=(await request(1,another)).data;const denied=await request(0,create(another,ga));assert.equal(denied.status,429);assert.equal(f.count(),1);
  const b=(await request(1,join(a))).data;
  for(const [i,s] of [[0,a],[1,b]])assert.equal((await request(i,cmd('ready',s,{ready:true}))).status,200);
  const start=(await request(0,cmd('start',a))).data;f.clock(start.room.startAt+20);
  let t=f.now();const refresh=(await request(0,cmd('poll',a))).data;assert.equal(refresh.budget.remainingMutations,1);
  let count=0;const client=new PollClient({clock:()=>t,request:async body=>{count++;return request(1,body);}});client.attach({...a,...refresh},t,t);
  t=client.nextAt+.001;f.clock(t);const result=await client.poll({gas:true,brake:false,steer:0,reverse:false});
  assert.equal(result.state,'budget_exhausted');assert.equal(client.stats.acked,1);assert.equal(client.budget.remainingMutations,0);assert.equal(count,1);
  const before=await f.stores[0].read(a.room.code);t+=1000;f.clock(t);assert.equal((await client.poll({gas:true,brake:false,steer:0,reverse:false})).skipped,true);assert.equal(count,1);
  const terminal=await request(0,cmd('poll',b));assert.equal(terminal.status,429);assert.equal(terminal.data.code,'room_budget_exhausted');
  // Another device with cached budget can receive the explicit terminal 429.
  const stale=new PollClient({clock:()=>t,request:body=>request(0,body)});stale.attach(b,t,t);t=stale.nextAt+.001;f.clock(t);
  const blocked=await stale.poll({gas:true,brake:false,steer:0,reverse:false});assert.equal(blocked.state,'budget_exhausted');assert.equal(stale.stats.requests,1);
  assert.deepEqual(await f.stores[1].read(a.room.code),before);assert.deepEqual(budgetRows(f),[[0,22]]);
 }finally{await A.close();await B.close();f.close()}
});
test('ordinary budgeted transition changes only one logical SQLite row; operator sweep advances UTC floor even without a race',async()=>{
 const f=fixture({},true,{dailyUnits:48,maxMutations:8,minStartRemaining:4});try{
  const changes=()=>f.db().prepare('SELECT total_changes() n').get().n;
  const before=changes(),{a}=await open(f);assert.equal(changes()-before,3); // room, lock, reservation
  const created=changes();await f.ds[0].request(cmd('poll',a));assert.equal(changes()-created,1);assert.deepEqual(budgetRows(f),[[0,24]]);
  f.clock(DAY+1000);assert.equal((await f.ds[0].sweepExpired()).removed,1);assert.equal(budgetLock(f).utc_day,1);
  const x=changes();assert.deepEqual(await f.ds[0].sweepExpired(),{scanned:0,removed:0});assert.equal(changes(),x);
  f.clock(DAY-100);await assert.rejects(f.ds[0].sweepExpired(),/budget clock rollback/);await assert.rejects(open(f),/clock|capacity/);assert.deepEqual(budgetRows(f),[[0,24]]);
 }finally{f.close()}
});
test('budget-aware client rejects missing or inflated quota before acknowledging a pending command',async()=>{
 const token='a'.repeat(48),lease='b'.repeat(48),code='ABCDEF01',room={code,startAt:1000,closed:false,players:[{id:'p',slot:0,connected:true,ack:-1,finishMs:null}]};
 for(const malformed of [undefined,{remainingMutations:8,minimumStartRemaining:4},{remainingMutations:4,minimumStartRemaining:3}]){
  let t=1000;
  // Valid room at rev=1 with max six reserved mutations, expected next reply at rev=2 rem=4.
  const c=new PollClient({clock:()=>t,request:async()=>({status:200,data:{room:{...room,players:[{...room.players[0],ack:0}]},revision:2,ack:{ack:0,accepted:true},timing:{received:t,sent:t},...(malformed===undefined?{}:{budget:malformed})}})});
  c.attach({id:'p',token,lease,room,revision:1,budget:{remainingMutations:5,minimumStartRemaining:4},timing:{received:t,sent:t}},t,t);
  t=c.nextAt+.001;assert.equal((await c.poll({gas:true,brake:false,steer:0,reverse:false})).state,'reconnect_required');assert.equal(c.seq,0);assert.equal(c.stats.acked,0);
 }
});
