import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync,readdirSync} from 'node:fs';
import {generateKeyPairSync,randomBytes,createHmac} from 'node:crypto';
import {WebSocket} from '../relay/node_modules/ws/wrapper.mjs';
import {AuthorityRoom,PROTOCOL} from '../relay/room-authority.mjs';
import {createRelay} from '../relay/server.mjs';
import {createResultSigner} from '../relay/receipt.mjs';
import {createTicketVerifier} from '../relay/ticket.mjs';
import {getTrack} from '../relay/kirov-physics.mjs';
import worker from '../dist/server/index.js';
const origin='https://e-kart.test';
function env(){
 const sq=new DatabaseSync(':memory:');
 for(const f of readdirSync('drizzle').sort())sq.exec(readFileSync('drizzle/'+f,'utf8'));
 const bind=(sql,args=[])=>({bind:(...v)=>bind(sql,v),all:async()=>({results:sq.prepare(sql).all(...args)}),first:async()=>sq.prepare(sql).get(...args),run:async()=>({meta:{changes:sq.prepare(sql).run(...args).changes}})});
 const pair=generateKeyPairSync('ed25519'),secret=randomBytes(32).toString('hex'),ingest=randomBytes(32).toString('hex');
 return {sq,pair,DB:{prepare:sql=>bind(sql),batch:async xs=>{sq.exec('BEGIN');try{const result=await Promise.all(xs.map(x=>x.run()));sq.exec('COMMIT');return result}catch(e){sq.exec('ROLLBACK');throw e}}},EKART_CONTACT_TICKET_KEY:secret,EKART_CONTACT_INGEST_KEY:ingest,EKART_CONTACT_RESULT_PUBLIC_KEY:pair.publicKey.export({format:'der',type:'spki'}).toString('base64url')};
}
function request(e,path,{cookie,method='GET',data,headers={}}={}){
 return worker.fetch(new Request(origin+path,{method,headers:{...(cookie?{Cookie:cookie}:{}),...(method==='GET'?{}:{Origin:origin}),...(data==null?{}:{'Content-Type':'application/json'}),...headers},body:data==null?undefined:JSON.stringify(data)}),e);
}
const post=(e,path,data,opts={})=>request(e,path,{method:'POST',data,...opts});
async function account(e,nick){const r=await post(e,'/api/register',{nickname:nick,pin:'424242'});assert.equal(r.status,201);return r.headers.get('set-cookie').split(';')[0];}
async function issue(e,cookie,scope,room=null){const r=await post(e,'/api/contact-ticket',{scope,room},{cookie});assert.equal(r.status,200);return await r.json();}
const payload=t=>JSON.parse(Buffer.from(t.split('.')[0],'base64url'));
const ingest=(e,data)=>post(e,'/api/contact-ingest',data,{headers:{Authorization:'Bearer '+e.EKART_CONTACT_INGEST_KEY,Origin:'https://relay.example.test'}});
const standings=async(e,hp=9,physics='stable')=>(await (await request(e,'/api/contact-standings?hp='+hp+'&physics='+physics)).json()).standings;
test('unconfigured bridge is disabled, ticket requires authenticated same-origin cookie; scope and nonce verified',async()=>{
 const e=env(),disabled={DB:e.DB};
 assert.deepEqual(await (await request(disabled,'/api/contact-capabilities')).json(),{verified:false});
 assert.equal((await post(disabled,'/api/contact-ticket',{scope:'create',room:null})).status,503);
 assert.deepEqual(await (await request(e,'/api/contact-capabilities')).json(),{verified:true});
 assert.equal((await post(e,'/api/contact-ticket',{scope:'create',room:null})).status,401);
 const a=await account(e,'Profile A');
 assert.equal((await post(e,'/api/contact-ticket',{scope:'create',room:null},{cookie:a,headers:{Origin:'https://other.invalid'}})).status,403);
 assert.equal((await post(e,'/api/contact-ticket',{scope:'create',room:'12345678'},{cookie:a})).status,400);
 const one=await issue(e,a,'create'),v=createTicketVerifier(e.EKART_CONTACT_TICKET_KEY),p=payload(one.ticket),claim=v.verify(one.ticket,'create',null,p.iat);
 assert.equal(claim.nick,'Profile A');assert.match(claim.subject,/^[a-f0-9]{64}$/);assert.ok(!JSON.stringify(p).includes('pin:'));
 assert.equal(e.sq.prepare('SELECT count(*) n FROM contact_subjects').get().n,1);
 assert.throws(()=>v.verify(one.ticket,'join','12345678',p.iat));
 assert.throws(()=>v.verify(one.ticket,'create',null,p.exp+1));
 assert.throws(()=>v.verify(one.ticket.slice(0,-1)+(one.ticket.endsWith('A')?'B':'A'),'create',null,p.iat));
 v.consume(claim);assert.throws(()=>v.verify(one.ticket,'create',null,p.iat),/replayed/);
});
function client(url){
 const ws=new WebSocket(url,{origin}),queue=[],waiters=[];
 ws.on('message',d=>{const x=JSON.parse(d.toString());const i=waiters.findIndex(q=>q.p(x));if(i>=0){const w=waiters.splice(i,1)[0];clearTimeout(w.timer);w.resolve(x)}else queue.push(x);});
 ws.on('error',()=>{});
 const opened=new Promise((resolve,reject)=>{ws.once('open',resolve);ws.once('error',reject)});
 function wait(p){const i=queue.findIndex(p);if(i>=0)return Promise.resolve(queue.splice(i,1)[0]);return new Promise((resolve,reject)=>{const w={p,resolve,timer:setTimeout(()=>{const j=waiters.indexOf(w);if(j>=0)waiters.splice(j,1);reject(Error('message timeout'))},5000)};waiters.push(w)});}
 return {ws,opened,wait,send:(type,data={})=>ws.send(JSON.stringify({protocol:PROTOCOL,type,...data}))};
}
const clamp=(v,l,h)=>Math.max(l,Math.min(h,v)),diff=a=>Math.atan2(Math.sin(a),Math.cos(a));
function controls(s,track,seq,lane){
 const look=1.9+Math.max(0,s.v)*.18,i=s.progress+Math.round(look/.18),target=track.at(i),theta=track.theta(i),tx=target[0]-lane*Math.sin(theta),tz=target[1]+lane*Math.cos(theta);
 const dist=Math.hypot(tx-s.x,tz-s.z),err=diff(Math.atan2(tz-s.z,tx-s.x)-s.a),turn=Math.atan(2*1.05*Math.sin(err)/Math.max(1,dist)),gain=1/(1+.012*Math.max(0,Math.abs(s.v)-4)**2),command=clamp(turn/(.51*gain),-1,1);
 const steer=Math.sign(command)*(-.68+Math.sqrt(.68**2+1.28*Math.abs(command)))/.64;
 return {seq,steer:clamp(steer,-1,1),gas:s.v<3.7,brake:s.v>4.1,reverse:false};
}
test('real local verified WebSockets + actual two-driver server physics, signed atomic Worker submission and class table',{timeout:45000},async()=>{
 const e=env(),aCookie=await account(e,'Profile A'),bCookie=await account(e,'Profile B'),ta=await issue(e,aCookie,'create'),pa=payload(ta.ticket),signer=createResultSigner(e.pair.privateKey);
 let now=Date.now(),sent=null,attempts=0;
 const relay=createRelay({origins:[origin],clock:()=>now,tickMs:20,ticketKey:e.EKART_CONTACT_TICKET_KEY,resultSigner:signer,resultSink:async report=>{sent=report;attempts++;const r=await ingest(e,report);const saved=r.ok&&(await r.json()).saved===true;return attempts===1?false:saved;}});
 const addr=await relay.listen(),url='ws://127.0.0.1:'+addr.port+'/race-v1',cs=[];
 try{
  const a=client(url),b=client(url),probe=client(url);cs.push(a,b,probe);await Promise.all(cs.map(c=>c.opened));
  probe.send('create',{nick:'Guest',config:{track:'kirov',hp:9,dir:1},verified:true});
  assert.match((await probe.wait(x=>x.type==='error')).message,/ticket/);
  a.send('create',{nick:'Spoofed',verified:true,ticket:ta.ticket,config:{track:'kirov',hp:9,dir:1}});
  const A=await a.wait(x=>x.type==='session');assert.equal(A.room.config.identity,'verified-v1');assert.equal(A.room.players[0].nick,'Profile A');
  assert.ok(!JSON.stringify(A.room).includes(pa.sub));assert.ok(!JSON.stringify(A.room).includes(ta.ticket));
  probe.send('create',{nick:'Replay',verified:true,ticket:ta.ticket,config:{track:'kirov',hp:9,dir:1}});
  assert.match((await probe.wait(x=>x.type==='error')).message,/replayed/);
  b.send('join',{nick:'Guest',code:A.room.code});assert.match((await b.wait(x=>x.type==='error')).message,/ticket/);
  const duplicate=await issue(e,aCookie,'join',A.room.code);probe.send('join',{nick:'Fake',code:A.room.code,ticket:duplicate.ticket});assert.match((await probe.wait(x=>x.type==='error')).message,/already/);
  const tb=await issue(e,bCookie,'join',A.room.code),pb=payload(tb.ticket);b.send('join',{nick:'Spoofed B',code:A.room.code,ticket:tb.ticket});
  const B=await b.wait(x=>x.type==='session');assert.equal(B.room.players[1].nick,'Profile B');assert.ok(!JSON.stringify(B.room).includes(pb.sub));
  a.send('start');const start=await a.wait(x=>x.type==='snapshot'&&x.room.startAt!=null);await b.wait(x=>x.type==='snapshot'&&x.room.startAt===start.room.startAt);
  // Controlled inputs to the actual live room engine, not injected positions
  // or lap times. Advance virtual clock in 50ms increments, two lanes.
  const room=relay.rooms.get(A.room.code).room,q=getTrack('kirov');
  now=start.room.startAt;let snapshot=room.snapshot(),seq=0;
  while(!snapshot.closed&&now-start.room.startAt<260000){
   for(const [sess,lane] of [[A,-.55],[B,.55]]){
    const p=snapshot.players.find(p=>p.id===sess.id);if(p.finishMs===null)room.input(sess.token,sess.lease,controls(p.state,q,seq++,lane),now);
   }
   now+=50;snapshot=room.advance(now);
  }
  assert.ok(snapshot.closed&&snapshot.players.every(p=>p.finishMs>0),JSON.stringify(snapshot.players.map(p=>({p:p.state.progress,f:p.finishMs,imp:p.state.wallImpacts}))));
  await a.wait(x=>x.type==='snapshot'&&x.room.rankingStatus==='pending');
  // Simulate a lost HTTP acknowledgment after the atomic worker write.
  // Advancing the test clock triggers a bounded retry with the same report.
  for(let i=0;i<50&&!relay.rooms.get(A.room.code).reportNextAt;i++)await new Promise(r=>setTimeout(r,10));
  assert.equal(e.sq.prepare('SELECT count(*) n FROM contact_results').get().n,2);
  assert.ok(relay.rooms.get(A.room.code).reportNextAt);now+=2500;
  const final=await a.wait(x=>x.type==='snapshot'&&x.room.rankingStatus==='accepted'),other=await b.wait(x=>x.type==='snapshot'&&x.room.rankingStatus==='accepted');
  assert.deepEqual(final.room.result,other.room.result);assert.equal(attempts,2);assert.ok(sent);assert.ok(!JSON.stringify(final.room).includes(pa.sub)&&!JSON.stringify(final.room).includes(pb.sub)&&!JSON.stringify(final.room).includes('bindings'));
  assert.equal(e.sq.prepare('SELECT count(*) n FROM contact_results').get().n,2);
  const table=await standings(e);assert.equal(table.length,2);assert.equal(table[0].points,10);assert.ok([6,10].includes(table[1].points)); // tie if exact same server tick
  assert.deepEqual(await standings(e,6),[]);assert.deepEqual(await standings(e,9,'fidelity-v1'),[]);
  const reportAgain=await ingest(e,sent);assert.equal(reportAgain.status,200);assert.equal((await reportAgain.json()).duplicate,true);assert.deepEqual(await standings(e),table);
  const wrong=structuredClone(sent);wrong.result.drivers[0].nick='Changed';
  assert.equal((await ingest(e,wrong)).status,400);
  const profile=await (await request(e,'/api/contact-profile',{cookie:aCookie})).json();assert.equal(profile.races.length,1);assert.equal(profile.races[0].track,'kirov');
  assert.ok(!JSON.stringify(profile).includes(pa.sub));
  const removed=await request(e,'/api/profile',{method:'DELETE',cookie:aCookie});assert.equal(removed.status,200);
  assert.equal(e.sq.prepare('SELECT count(*) n FROM contact_subjects').get().n,1);assert.equal(e.sq.prepare('SELECT count(*) n FROM contact_results').get().n,1);
  console.log({final:final.room.result.drivers.map(p=>({nick:p.nick,finishMs:p.finishMs,place:p.position})),points:table});
 }finally{for(const c of cs)c.ws.terminate();await relay.close()}
});
test('all-DNF or sole finisher no points, guest cannot use verified ingest',async()=>{
 const e=env(),a=await account(e,'Driver One'),b=await account(e,'Driver Two'),x=payload((await issue(e,a,'create')).ticket),y=payload((await issue(e,b,'create')).ticket);
 const r=new AuthorityRoom({track:'kirov',hp:6,dir:1,identity:'verified-v1'}),p=r.join(x.nick,1,x.sub),q=r.join(y.nick,2,y.sub),start=r.start(p.token,p.lease,3);r.advance(start.startAt+100);
 r.leave(p.token,p.lease,start.startAt+100);const s=r.leave(q.token,q.lease,start.startAt+100).result;
 const signer=createResultSigner(e.pair.privateKey),report=signer.signVerified(s,r.verifiedBindings());
 assert.equal((await post(e,'/api/contact-ingest',report)).status,401);
 assert.equal((await ingest(e,report)).status,200);const table=await standings(e,6);assert.ok(table.every(v=>v.points===0&&v.dnfs===1));
 assert.equal((await ingest(e,{...report,signature:'A'.repeat(86)})).status,400);
 const altered=signer.signVerified({...s,simulationMs:s.simulationMs+1},r.verifiedBindings());
 assert.equal((await ingest(e,altered)).status,409);
 // Synthetic signed classification only to test the sole-finisher points rule.
 const solo={...s,raceId:randomBytes(16).toString('hex'),simulationMs:60000,closedAt:s.startAt+60000,drivers:s.drivers.map((d,i)=>i===0?{...d,status:'finished',position:1,finishMs:60000,lapTimes:[20000,20000,20000]}:d)};
 const soloReport=signer.signVerified(solo,r.verifiedBindings());
 assert.equal((await ingest(e,soloReport)).status,200);
 assert.ok((await standings(e,6)).every(v=>v.points===0&&v.starts===2));

});
test('durable relay outbox survives an acknowledged-but-lost response and restarts into same Worker without duplicates',async()=>{
 const {createReportOutbox}=await import('../relay/report-outbox.mjs'),fs=await import('node:fs/promises'),os=await import('node:os'),path=await import('node:path');
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'ekart-verified-durable-'));let first,second;
 try{
  const e=env(),a=await account(e,'Durable A'),b=await account(e,'Durable B'),x=payload((await issue(e,a,'create')).ticket),y=payload((await issue(e,b,'create')).ticket);
  const r=new AuthorityRoom({track:'kirov',hp:6,dir:1,identity:'verified-v1'}),p=r.join(x.nick,1,x.sub),q=r.join(y.nick,2,y.sub),start=r.start(p.token,p.lease,3);r.advance(start.startAt+100);
  r.leave(p.token,p.lease,start.startAt+100);const result=r.leave(q.token,q.lease,start.startAt+100).result;
  const report=createResultSigner(e.pair.privateKey).signVerified(result,r.verifiedBindings());
  first=await createReportOutbox({directory:dir,intervalMs:0,send:async x=>{const response=await ingest(e,x);assert.equal(response.status,200);assert.equal((await response.json()).duplicate,false);return false;}});
  assert.equal(await first.submit(report),false);assert.equal(first.state(result.raceId),'pending');assert.equal(e.sq.prepare('SELECT count(*) n FROM contact_results').get().n,2);
  await first.stop();first=null;
  second=await createReportOutbox({directory:dir,intervalMs:0,send:async x=>{const response=await ingest(e,x);assert.equal(response.status,200);assert.equal((await response.json()).duplicate,true);return true;}});
  await second.drainOnce();assert.equal(second.state(result.raceId),'accepted');assert.equal(second.status().pending,0);assert.equal(e.sq.prepare('SELECT count(*) n FROM contact_results').get().n,2);
  const profile=await (await request(e,'/api/contact-profile',{cookie:a})).json();assert.equal(profile.nickname,'Durable A');assert.equal(profile.races.length,1);
 }finally{await first?.stop();await second?.stop();await fs.rm(dir,{recursive:true,force:true})}
});
