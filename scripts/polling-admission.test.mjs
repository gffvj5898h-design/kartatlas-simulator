import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join as path} from 'node:path';
import {pathToFileURL} from 'node:url';
import {DatabaseSync} from 'node:sqlite';
import {buildStatic} from '../relay/polling-prototype/build-static.mjs';
import {SQL} from '../relay/polling-prototype/sql.mjs';
import {D1RoomStore} from '../relay/polling-prototype/d1-store.mjs';
import {PollingDriver,POLLING_PROTOCOL as P} from '../relay/polling-prototype/poll.mjs';
import {newOperationKey,admissionCode,ADMISSION_TTL,ADMISSION_CAP} from '../relay/polling-prototype/admission.mjs';
import {localHttp} from '../relay/polling-prototype/local-http.mjs';
import {AdmissionAttempt} from '../relay/polling-prototype/admission-client.mjs';
import {INPUT_TTL} from '../relay/polling-prototype/freshness.mjs';
import {PollClient} from '../relay/polling-prototype/client.mjs';
const temp=mkdtempSync(path(tmpdir(),'ekart-admission-')),made=buildStatic(temp);
const {AuthorityRoom}=await import(pathToFileURL(made.portable).href),{createKart}=await import(pathToFileURL(made.physics).href);
const config={track:'kirov',hp:6,dir:1};
const packet=(type,data)=>({type,protocol:P,...data});
const create=(nick='Host')=>packet('create',{operationKey:newOperationKey(),nick,config});
const join=(code,nick='Guest')=>packet('join',{operationKey:newOperationKey(),code,nick});
const re=(s,operationKey=newOperationKey())=>packet('reconnect',{code:s.room.code,token:s.token,expectedLease:s.lease,operationKey});
const cmd=(type,s,data={})=>packet(type,{code:s.room.code,token:s.token,lease:s.lease,...data});
const sameSession=(a,b)=>{for(const k of ['id','token','lease'])assert.equal(a[k],b[k]);assert.equal(a.room.code,b.room.code);};
const noLeak=(r,...secrets)=>{for(const s of secrets)assert.ok(!JSON.stringify(r).includes(s),'private credential disclosed');};
let n=0;
function fixture(freshnessKey=null){
 const dbPath=path(temp,'case-'+n+++'.sqlite'),dbs=[new DatabaseSync(dbPath),new DatabaseSync(dbPath)];
 for(const db of dbs)db.exec(SQL.schema);
 const adapters=dbs.map(db=>({prepare:sql=>({bind:(...v)=>({first:async()=>db.prepare(sql).get(...v)??null,run:async()=>({success:true,meta:{changes:db.prepare(sql).run(...v).changes}})})})}));
 const stores=adapters.map(db=>new D1RoomStore(db)); let now=1000,armed=false,waiter=null;
 const afterRead=async({attempt})=>{if(!armed||attempt)return;if(!waiter)await new Promise(r=>waiter=r);else{armed=false;let r=waiter;waiter=null;r();}};
 const ds=stores.map(store=>new PollingDriver({store,AuthorityRoom,createKart,admissionRequired:true,freshnessKey,clock:()=>now,afterRead}));
 return {dbs,stores,ds,clock:t=>now=t,arm:()=>armed=true,close:()=>dbs.forEach(db=>db.close())};
}
test('concurrent create and lost reply: same code, member, token and lease across independent D1-style SQLite connections',async()=>{
 const f=fixture();try{
  const c=create(),[a,b]=await Promise.all(f.ds.map(d=>d.request(c)));
  sameSession(a,b);assert.equal(a.revision,0);assert.equal(b.revision,0);assert.equal(a.room.players.length,1);
  assert.equal(f.dbs[0].prepare('SELECT count(*) AS n FROM contact_poll_prototype').get().n,1);
  const old=await f.stores[0].read(a.room.code);noLeak(old,c.operationKey,a.token);
  noLeak(a.room,c.operationKey,a.token,a.lease);
  const reordered={...c,config:{dir:1,hp:6,track:'kirov'}};sameSession(a,await f.ds[1].request(reordered));
  await assert.rejects(f.ds[1].request({...c,nick:'Other'}),/differs/);
  await assert.rejects(f.ds[1].request({...c,config:{...config,hp:9}}),/differs/);
  // A colliding existing code with no matching op must not allocate another
  // room or disclose its member. Force the collision by occupying the exact code.
  const alien=create('Different'),code=await admissionCode(alien.operationKey);
  await f.stores[0].create(code,{...old.state,code});
  await assert.rejects(f.ds[1].request(alien),/unavailable/);
 }finally{f.close();}
});
test('join duplicate across forced CAS conflict, retry after race begins, no extra member or private token exposure',async()=>{
 const f=fixture();try{
  const a=await f.ds[0].request(create()),p=join(a.room.code);f.arm();
  const [b,c]=await Promise.all(f.ds.map(d=>d.request(p)));
  sameSession(b,c);assert.equal(b.revision,1);assert.equal(c.revision,1);assert.equal(b.room.players.length,2);
  assert.equal(f.stores.reduce((n,s)=>n+s.conflicts,0),1);
  const row=await f.stores[0].read(a.room.code);noLeak(row,p.operationKey,b.token,a.token);noLeak(b.room,p.operationKey,b.token,a.token,a.lease,b.lease);
  await assert.rejects(f.ds[0].request({...p,nick:'Changed'}),/differs/);
  await f.ds[0].request(cmd('ready',a,{ready:true}));await f.ds[1].request(cmd('ready',b,{ready:true}));const start=await f.ds[0].request(cmd('start',a));
  f.clock(start.room.startAt+20);
  const resumed=await f.ds[1].request(p);sameSession(b,resumed);assert.equal(resumed.room.startAt,start.room.startAt);
  await assert.rejects(f.ds[0].request(join(a.room.code,'Third')),/cannot join/);
  assert.equal((await f.stores[0].read(a.room.code)).state.players.length,2);
 }finally{f.close();}
});
test('reconnect CAS and replay: same new lease, no reset on duplicate, stale and altered keys cannot replace current lease',async()=>{
 const f=fixture();try{
  const a=await f.ds[0].request(create()),b=await f.ds[1].request(join(a.room.code));
  await f.ds[0].request(cmd('ready',a,{ready:true}));await f.ds[1].request(cmd('ready',b,{ready:true}));const start=await f.ds[0].request(cmd('start',a));
  f.clock(start.room.startAt+25);let r=re(b);f.arm();const [x,y]=await Promise.all(f.ds.map(d=>d.request(r)));
  sameSession(x,y);assert.notEqual(x.lease,b.lease);assert.equal(x.revision,y.revision);
  await assert.rejects(f.ds[0].request(cmd('poll',b)),/stale/);
  const p={seq:0,gas:true,brake:false,steer:.1,reverse:false};
  f.clock(start.room.startAt+100);await f.ds[0].request(cmd('poll',x,{input:p}));
  const before=await f.stores[0].read(a.room.code),retry=await f.ds[1].request(r);
  sameSession(x,retry);assert.equal(retry.revision,before.rev);assert.equal(retry.room.players.find(q=>q.id===x.id).ack,0);
  assert.deepEqual(await f.stores[0].read(a.room.code),before,'duplicate reconnect must not reset queued/active inputs');
  await assert.rejects(f.ds[0].request({...r,expectedLease:x.lease}),/superseded/);
  const fresh=re(x),z=await f.ds[1].request(fresh);
  assert.notEqual(z.lease,x.lease);
  await assert.rejects(f.ds[0].request(r),/stale/);
  await assert.rejects(f.ds[0].request({...r,expectedLease:z.lease}),/stale/);
  await assert.rejects(f.ds[0].request({...fresh,token:a.token}),/stale|superseded/);
  const stored=await f.stores[1].read(a.room.code);noLeak(stored,r.operationKey,fresh.operationKey,b.token,a.token);
  await f.ds[1].request(cmd('poll',z));
 }finally{f.close();}
});
test('bounded ledger and expiry; departed admission cannot revive or create another kart; mismatched mode fails closed',async()=>{
 const f=fixture();try{
  const c=create(),a=await f.ds[0].request(c),j=join(a.room.code),b=await f.ds[1].request(j);
  await f.ds[0].request(cmd('leave',b));await assert.rejects(f.ds[1].request(j),/superseded/);
  for(let i=2;i<ADMISSION_CAP;i++){const x=await f.ds[0].request(join(a.room.code,'Guest '+i));await f.ds[1].request(cmd('leave',x));}
  await assert.rejects(f.ds[1].request(join(a.room.code)),/unavailable/);
  f.clock(1000+ADMISSION_TTL+1);await assert.rejects(f.ds[1].request(c),/expired/);
  const legacy=new PollingDriver({store:f.stores[1],AuthorityRoom,createKart});
  await assert.rejects(legacy.request(cmd('poll',a)),/mode mismatch/);
  await assert.rejects(f.ds[0].request({...c,operationKey:'0'}),/invalid operation key/);
  const row=await f.stores[0].read(a.room.code);assert.equal(row.state.admissions.admissions.length,ADMISSION_CAP);assert.equal(row.state.players.length,1);
 }finally{f.close();}
});
test('actual HTTP lost-response simulation: discard create/join/reconnect results, reopen through independent connection without duplicate allocation',async()=>{
 const f=fixture(),A=localHttp(f.ds[0]),B=localHttp(f.ds[1]);
 try{
  const aurl=await A.listen(),burl=await B.listen();
  async function send(url,p){let r=await fetch(url,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(p)});return {status:r.status,data:await r.json()};}
  const createPacket=create(),first=await send(aurl,createPacket);assert.equal(first.status,200);
  const a=(await send(burl,createPacket)).data;sameSession(first.data,a);
  const j=join(a.room.code),lost=await send(aurl,j),b=(await send(burl,j)).data;sameSession(lost.data,b);
  const req=re(b),drop=await send(aurl,req),resumed=(await send(burl,req)).data;sameSession(drop.data,resumed);
  assert.equal((await send(aurl,cmd('poll',b))).status,400);
  assert.equal((await send(burl,cmd('poll',resumed))).status,200);
  assert.equal((await send(aurl,{...req,operationKey:newOperationKey()})).status,400);
  assert.equal((await f.stores[0].read(a.room.code)).state.players.length,2);
  console.log({rooms:f.dbs[0].prepare('SELECT count(*) n FROM contact_poll_prototype').get().n,players:2,writes:f.stores.reduce((n,s)=>n+s.writes,0),reads:f.stores.reduce((n,s)=>n+s.reads,0)});
 }finally{await A.close();await B.close();f.close();}
});
test('client preserves exact operation body across postcommit loss, bounded failure, immutable caller configuration',async()=>{
 const f=fixture(),A=localHttp(f.ds[0]),B=localHttp(f.ds[1]);
 try{
  const aurl=await A.listen(),burl=await B.listen();
  let calls=0,sent=[],first;
  const request=async(body)=>{
   sent.push(JSON.stringify(body));const r=await fetch(calls++===0?aurl:burl,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)});
   const data=await r.json();if(calls===1){first=data;throw Error('simulated response lost after commit');}return {status:r.status,data};
  };
  const conf={...config},candidate={type:'create',nick:'Host',config:conf};
  const attempt=new AdmissionAttempt({request,command:candidate});
  conf.hp=9;assert.equal((await attempt.tryOnce()).state,'pending');
  const done=await attempt.tryOnce();assert.equal(done.state,'complete');sameSession(done.session,first);
  assert.equal(sent[0],sent[1]);assert.equal(done.session.room.config.hp,6);
  assert.equal((await attempt.tryOnce()).state,'complete');assert.equal(calls,2);
  assert.equal(f.dbs[0].prepare('SELECT count(*) n FROM contact_poll_prototype').get().n,1);
  let lost=0,keys=[];const ambiguous=new AdmissionAttempt({command:{type:'join',nick:'Guest',code:done.session.room.code},request:async p=>{lost++;keys.push(p.operationKey);throw Error('transport loss');}});
  assert.equal((await ambiguous.tryOnce()).state,'pending');assert.equal((await ambiguous.tryOnce()).state,'pending');
  assert.equal((await ambiguous.tryOnce()).state,'ambiguous');assert.equal((await ambiguous.tryOnce()).state,'ambiguous');assert.equal(lost,3);assert.equal(new Set(keys).size,1);
  const rec=new AdmissionAttempt({command:{type:'reconnect',code:done.session.room.code,token:done.session.token,expectedLease:done.session.lease},request:async()=>({status:400})});
  assert.equal((await rec.tryOnce()).state,'rejected');assert.equal(rec.attempts,1);
  let count=0;const uncertain=new AdmissionAttempt({command:{type:'join',nick:'Unknown',code:done.session.room.code},request:async()=>++count===1?{status:503}:{status:400}});
  assert.equal((await uncertain.tryOnce()).state,'pending');assert.equal((await uncertain.tryOnce()).state,'ambiguous');
 }finally{await A.close();await B.close();f.close();}
});
test('fresh inputs: server ticket is bound to room, member, lease, sequence, and age; only exact duplicate ack survives expiry',async()=>{
 const secret=crypto.getRandomValues(new Uint8Array(32)),f=fixture(secret);try{
  const a=await f.ds[0].request(create()),b=await f.ds[1].request(join(a.room.code));
  await f.ds[0].request(cmd('ready',a,{ready:true}));await f.ds[1].request(cmd('ready',b,{ready:true}));const start=await f.ds[0].request(cmd('start',a));
  f.clock(start.room.startAt+20);
  const x=await f.ds[0].request(cmd('poll',a)),y=await f.ds[1].request(cmd('poll',b));
  const controls={seq:0,gas:true,brake:false,steer:.1,reverse:false};
  const packet=cmd('poll',a,{input:controls,ticket:x.ticket}),old=await f.stores[0].read(a.room.code);
  await assert.rejects(f.ds[1].request({...packet,ticket:y.ticket}),/invalid freshness/);
  await assert.rejects(f.ds[1].request({...packet,ticket:x.ticket.replace(/^\d+/,String(start.room.startAt+100))}),/invalid freshness/);
  await assert.rejects(f.ds[1].request({...packet,input:{...controls,seq:1}}),/unexpected/);
  await assert.rejects(f.ds[1].request({...packet,ticket:undefined}),/invalid freshness/);
  assert.deepEqual(await f.stores[0].read(a.room.code),old);
  f.clock(start.room.startAt+20+INPUT_TTL);
  const ack=await f.ds[1].request(packet);assert.equal(ack.ack.accepted,true);
  const after=await f.stores[0].read(a.room.code);
  f.clock(start.room.startAt+20+INPUT_TTL+1);
  const duplicate=await f.ds[0].request(packet);assert.equal(duplicate.ack.ack,0);assert.equal(duplicate.ack.accepted,false);
  assert.deepEqual(await f.stores[0].read(a.room.code),after);
  await assert.rejects(f.ds[1].request({...packet,input:{...controls,gas:false}}),/replay differs/);
  f.clock(start.room.startAt+20+2*INPUT_TTL+2);
  const next=cmd('poll',a,{input:{...controls,seq:1},ticket:ack.ticket});
  await assert.rejects(f.ds[1].request(next),/expired input/);
  assert.deepEqual(await f.stores[0].read(a.room.code),after);
  const refreshed=await f.ds[0].request(cmd('poll',a));
  const success=await f.ds[1].request({...next,ticket:refreshed.ticket});assert.equal(success.ack.accepted,true);
  const r=await f.ds[0].request(re(a));assert.notEqual(r.lease,a.lease);
  await assert.rejects(f.ds[1].request(cmd('poll',r,{input:{...controls,seq:2},ticket:success.ticket})),/invalid freshness/);
  const wrong=new PollingDriver({store:f.stores[0],AuthorityRoom,createKart,admissionRequired:true,freshnessKey:crypto.getRandomValues(new Uint8Array(32)),clock:()=>start.room.startAt+3000});
  await assert.rejects(wrong.request(cmd('poll',r)),/freshness mode mismatch/);
  const bypass=new PollingDriver({store:f.stores[0],AuthorityRoom,createKart,admissionRequired:true});
  await assert.rejects(bypass.request(cmd('poll',r)),/freshness mode mismatch/);
  noLeak(await f.stores[0].read(a.room.code),x.ticket,ack.ticket,Buffer.from(secret).toString('hex'));
 }finally{f.close();}
});
test('CAS conflict does not let a new expired gas command enter the physics queue',async()=>{
 const f=fixture(crypto.getRandomValues(new Uint8Array(32)));try{
  const a=await f.ds[0].request(create()),b=await f.ds[1].request(join(a.room.code));
  await f.ds[0].request(cmd('ready',a,{ready:true}));await f.ds[1].request(cmd('ready',b,{ready:true}));const start=await f.ds[0].request(cmd('start',a));
  let now=start.room.startAt+20;f.clock(now);const x=await f.ds[0].request(cmd('poll',a));
  // Force a real CAS conflict by committing a second request between read and CAS.
  // Use the fixture driver (same server key); intercept only CAS once, before the actual database comparison.
  const cas=f.stores[0].cas.bind(f.stores[0]);let hit=false;
  f.stores[0].cas=async(...args)=>{if(!hit){hit=true;now+=INPUT_TTL+1;f.clock(now);await f.ds[1].request(cmd('poll',b));}return cas(...args);};
  await assert.rejects(f.ds[0].request(cmd('poll',a,{input:{seq:0,gas:true,brake:false,steer:0,reverse:false},ticket:x.ticket})),/expired input/);
  const row=await f.stores[0].read(a.room.code),member=row.state.players.find(m=>m.id===a.id);
  assert.equal(member.seq,-1);assert.equal(member.queue.length,0);assert.equal(f.stores[0].conflicts,1);
 }finally{f.close();}
});
test('protected client actual HTTP poll preserves same signed ticket on lost response and advances ticket after exact acknowledged retry',async()=>{
 const f=fixture(crypto.getRandomValues(new Uint8Array(32))),A=localHttp(f.ds[0]),B=localHttp(f.ds[1]);
 try{
  const urls=[await A.listen(),await B.listen()];
  const a=await f.ds[0].request(create()),b=await f.ds[1].request(join(a.room.code));
  await f.ds[0].request(cmd('ready',a,{ready:true}));await f.ds[1].request(cmd('ready',b,{ready:true}));const start=await f.ds[0].request(cmd('start',a));
  let t=start.room.startAt+20;f.clock(t);const refresh=await f.ds[0].request(cmd('poll',a));
  let calls=0,packets=[];const client=new PollClient({clock:()=>t,request:async body=>{
   packets.push(JSON.stringify(body));const response=await fetch(urls[calls%2],{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)}),data=await response.json();
   if(calls++===0)throw Error('postcommit response lost');return {status:response.status,data};
  }});
  client.attach({...a,...refresh},t,t);t=client.nextAt+.01;f.clock(t);
  const ctl={gas:true,brake:false,steer:0,reverse:false};
  assert.equal((await client.poll(ctl)).retry,true);
  t=client.nextAt+.01;f.clock(t);assert.equal((await client.poll(ctl)).state,'active');
  assert.equal(packets[0],packets[1]);assert.equal(client.seq,1);assert.equal(client.stats.duplicates,1);
  t=client.nextAt+.01;f.clock(t);assert.equal((await client.poll(ctl)).state,'active');
  assert.notEqual(JSON.parse(packets[2]).ticket,JSON.parse(packets[0]).ticket);assert.equal(client.seq,2);
 }finally{await A.close();await B.close();f.close();}
});
test('six protected clients with phased local HTTP, a lost reply and server-clock tickets, 72 acknowledged inputs',async()=>{
 const f=fixture(crypto.getRandomValues(new Uint8Array(32))),A=localHttp(f.ds[0]),B=localHttp(f.ds[1]);
 try{
  const urls=[await A.listen(),await B.listen()],sessions=[await f.ds[0].request(create())];
  for(let i=1;i<6;i++)sessions.push(await f.ds[i%2].request(join(sessions[0].room.code,'Driver '+i)));
  for(let i=0;i<6;i++)await f.ds[i%2].request(cmd('ready',sessions[i],{ready:true}));
  const start=await f.ds[0].request(cmd('start',sessions[0]));
  let t=start.room.startAt+20;f.clock(t);let losses=0;
  const clients=[];
  for(let i=0;i<6;i++){
   const sess=sessions[i],fresh=await f.ds[i%2].request(cmd('poll',sess)),client=new PollClient({clock:()=>t,request:async body=>{
    const response=await fetch(urls[i%2],{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)}),data=await response.json();
    if(i===2&&body.input?.seq===2&&!losses++){throw Error('postcommit response lost');}return {status:response.status,data};
   }});client.attach({...sess,...fresh},t,t);clients.push(client);
  }
  let requests=0;
  while(clients.some(c=>c.stats.acked<12)){
   const active=clients.filter(c=>c.stats.acked<12).sort((a,b)=>a.nextAt-b.nextAt)[0];assert.ok(Number.isFinite(active.nextAt));
   t=Math.max(t,active.nextAt)+.001;f.clock(t);
   const res=await active.poll({gas:true,brake:false,steer:0,reverse:false});assert.equal(res.state,'active');
   if(++requests>100)throw Error('too many retries');
  }
  const row=await f.stores[0].read(sessions[0].room.code);
  assert.deepEqual(row.state.players.map(p=>p.seq),Array(6).fill(11));
  assert.equal(clients.reduce((n,c)=>n+c.stats.duplicates,0),1);assert.equal(requests,73);
  console.log({protectedClients:6,acks:72,requests,duplicateAcks:1,checkpointBytes:f.stores.reduce((n,s)=>Math.max(n,s.maxBytes),0)});
 }finally{await A.close();await B.close();f.close();}
});
test.after(()=>rmSync(temp,{recursive:true,force:true}));
