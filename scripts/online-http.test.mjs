import {DatabaseSync} from 'node:sqlite';
import {readFileSync,readdirSync} from 'node:fs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import worker from '../dist/server/index.js';
const origin='https://e-kart.test';
function env(){const sq=new DatabaseSync(':memory:');for(const f of readdirSync('drizzle').sort())sq.exec(readFileSync('drizzle/'+f,'utf8'));const bind=(sql,args=[])=>({bind:(...v)=>bind(sql,v),all:async()=>({results:sq.prepare(sql).all(...args)}),first:async()=>sq.prepare(sql).get(...args),run:async()=>({meta:{changes:sq.prepare(sql).run(...args).changes}})});return {sq,DB:{prepare:sql=>bind(sql),batch:async xs=>{sq.exec('BEGIN');try{let result=await Promise.all(xs.map(x=>x.run()));sq.exec('COMMIT');return result}catch(e){sq.exec('ROLLBACK');throw e}}}}}
async function post(e,m,originHeader=origin){let r=await worker.fetch(new Request(origin+'/api/online',{method:'POST',headers:{Origin:originHeader,'Content-Type':'application/json'},body:JSON.stringify(m)}),e);return {status:r.status,...await r.json()}}
const config={track:'kirov',hp:6,dir:1};
const create=(e,name='Host',conf=config)=>post(e,{action:'create',nick:name,...conf});
const join=(e,r,nick)=>post(e,{action:'join',nick,...config,code:r.room.code});
const act=(e,r,action,state)=>post(e,{action,code:r.room.code,token:r.token,state});
const pose={x:22,z:60,a:1,progress:0,speed:0,height:0,lap:0};
test('online beta: ephemeral authenticated six-user room, cap, synchronized host start, bounded state, expiry & no scores',async()=>{
 let now=Date.now();const original=Date.now;Date.now=()=>now;
 try{
 const e=env();
 assert.equal((await post(e,{action:'create',nick:'Host',...config},'https://other.invalid')).status,403);
 assert.equal((await create(e,'<img/>')).status,400);
 assert.equal((await create(e,'Host',{...config,track:'unknown'})).status,400);
 const a=await create(e);assert.equal(a.status,201);assert.match(a.token,/^[a-f0-9]{48}$/);assert.match(a.room.code,/^[A-F0-9]{8}$/);
 assert.equal(a.room.players.length,1);assert.equal(a.room.config.laps,3);assert.equal(a.room.host,a.id);
 const raw=e.sq.prepare('SELECT * FROM ekart_online_members').get();assert.equal(raw.token_hash.length,64);assert.notEqual(raw.token_hash,a.token);assert.equal(JSON.stringify(a.room).includes('token'),false);
 assert.equal((await act(e,a,'start')).status,409);
 assert.equal((await post(e,{action:'join',nick:'Cross',...config,track:'kazan',code:a.room.code})).status,409);
 const others=await Promise.all(Array.from({length:5},(_,i)=>join(e,a,'Pilot'+i)));assert.deepEqual(others.map(r=>r.status),Array(5).fill(201));
 assert.equal(e.sq.prepare('SELECT COUNT(*) c FROM ekart_online_members').get().c,6);
 assert.deepEqual(e.sq.prepare('SELECT slot FROM ekart_online_members ORDER BY slot').all().map(r=>r.slot),[0,1,2,3,4,5]);
 assert.equal((await join(e,a,'Seventh')).status,409);
 const b=others[0];assert.equal((await act(e,b,'start')).status,409);
 assert.equal((await act(e,{...a,token:'a'.repeat(48)},'poll')).status,401);
 const other=await create(e,'Other');assert.equal(other.status,201);
 assert.equal((await act(e,{...other,token:a.token},'poll')).status,401);
 const started=await act(e,a,'start');assert.equal(started.status,200);assert.equal(started.room.startAt,now+8000);assert.equal(started.room.players.length,6);
 assert.equal((await join(e,a,'Late')).status,409);assert.equal((await act(e,a,'start')).status,409);
 now+=333;assert.equal((await act(e,a,'poll',{...pose,speed:1})).status,422);const snap=await act(e,a,'poll',pose);assert.equal(snap.status,200);assert.equal(snap.room.startAt,started.room.startAt);
 assert.equal((await act(e,a,'poll',pose)).status,429);
 const settled=await act(e,b,'poll',pose);assert.equal(settled.status,200);assert.equal(settled.room.startAt,started.room.startAt);assert.equal(settled.room.players.find(p=>p.id===a.id).state.x,22);
 now+=8000;assert.equal((await act(e,a,'poll',{...pose,speed:999})).status,422);
 assert.equal((await act(e,a,'poll',{...pose,lap:3})).status,422);
 assert.equal((await act(e,a,'poll',{...pose,x:23,speed:8,progress:30})).status,200);
 now+=333;assert.equal((await act(e,a,'poll',{...pose,x:250})).status,422);
 assert.equal((await act(e,a,'poll',{...pose,x:24,speed:8,progress:55})).status,200);
 const serialized=JSON.stringify((await act(e,b,'poll',pose)).room);for(const token of [a.token,b.token,raw.token_hash])assert.equal(serialized.includes(token),false);
 assert.equal((await act(e,b,'leave')).status,200);assert.equal((await act(e,b,'poll')).status,401);
 assert.equal(e.sq.prepare('SELECT COUNT(*) c FROM scores').get().c,0);assert.equal(e.sq.prepare('SELECT COUNT(*) c FROM driver_runs').get().c,0);assert.equal(e.sq.prepare('SELECT COUNT(*) c FROM profiles').get().c,0);
 now+=11*60000;assert.equal((await act(e,a,'poll')).status,401);
 const next=await create(e,'Next',{track:'kazan-v3',hp:9,dir:-1});assert.equal(next.status,201);assert.equal(e.sq.prepare('SELECT COUNT(*) c FROM ekart_online_rooms').get().c,1);assert.equal(e.sq.prepare('SELECT COUNT(*) c FROM ekart_online_members').get().c,1);
 assert.equal((await act(e,next,'leave')).status,200);assert.equal(e.sq.prepare('SELECT COUNT(*) c FROM ekart_online_members').get().c,0);
 }finally{Date.now=original}
});
test('two concurrent rooms and daily six-room quota survive leave and expiry',async()=>{const e=env();const r1=await create(e,'Host1'),r2=await create(e,'Host2');assert.equal(r1.status,201);assert.equal(r2.status,201);assert.equal((await create(e,'Host3')).status,503);assert.equal(e.sq.prepare('SELECT COUNT(*) c FROM ekart_online_rooms').get().c,2);await act(e,r1,'leave');await act(e,r2,'leave');for(let i=0;i<4;i++){const r=await create(e,'NewHost'+i);assert.equal(r.status,201);await act(e,r,'leave')}assert.equal((await create(e,'LimitHost')).status,503);assert.equal(e.sq.prepare('SELECT created FROM ekart_online_daily').get().created,6)});
test('synchronized lamps respect scheduled hold while normal countdown remains random',()=>{const w={};vm.runInNewContext(readFileSync('public/start-lights.js','utf8'),{window:w});const s=w.EkartStartLights.create(()=>0);s.reset(100,5000);assert.equal(s.advance(5099),false);assert.equal(s.advance(5100),true);s.reset(100);assert.equal(s.advance(2500),true)});
test('online browser wiring excludes ranking and archived telemetry, guards replay',()=>{const s=readFileSync('public/index.html','utf8');assert.match(s,/stageRankedLap\(seconds\)\{\s*if\(\(typeof onlineRace[^\n]*&&onlineRace\)\|\|/);assert.match(s,/if\(!onlineRace\)window.EkartTelemetry\?\.save\(finish\)/);assert.match(s,/function ekTLog\(force=false\)\{if\(onlineRace\)return/);assert.match(s,/if\(!onlineRace\)record\(t\)/);assert.match(s,/onlineRace\|\|samples.length<3/);assert.match(s,/onlineTrack\(\).*kazan-v3/);assert.match(readFileSync('public/online.js','utf8'),/credentials:'omit'/)});
test('last racer leaves and releases room even after start, v3 and v2 cannot cross join',async()=>{const e=env();const c=await create(e,'KazanHost',{track:'kazan-v3',hp:9,dir:-1});assert.equal(c.status,201);assert.equal((await post(e,{action:'join',nick:'V2',track:'kazan',hp:9,dir:-1,code:c.room.code})).status,409);const b=await post(e,{action:'join',nick:'V3',track:'kazan-v3',hp:6,dir:1,code:c.room.code});assert.equal(b.status,201);assert.deepEqual(b.room.config,{track:'kazan-v3',layout_revision:'legacy',hp:9,dir:-1,laps:3});assert.equal((await act(e,c,'start')).status,200);await act(e,c,'leave');await act(e,b,'leave');assert.equal(e.sq.prepare('SELECT COUNT(*) c FROM ekart_online_rooms').get().c,0)});
test('bounded lobby membership churn and no leaked credentials',async()=>{const e=env(),a=await create(e);for(let n=0;n<11;n++){const b=await join(e,a,'Guest'+n);assert.equal(b.status,201);await act(e,b,'leave')}assert.equal((await join(e,a,'OneMore')).status,409);assert.equal(e.sq.prepare('SELECT join_reservations c FROM ekart_online_rooms').get().c,12);assert.equal(e.sq.prepare('SELECT COUNT(*) c FROM ekart_online_members').get().c,1)});
test('provider-compatible slot allocation works without UNION or ORDER BY in INSERT; concurrent clients fill unique slots',async()=>{const e=env();const prepare=e.DB.prepare;e.DB.prepare=sql=>{assert.ok(!/INSERT\s+INTO\s+ekart_online_members[\s\S]*UNION\s+ALL/i.test(sql),'compound insert rejected by compatibility test');return prepare(sql)};const a=await create(e);assert.equal(a.status,201);const results=await Promise.all(Array.from({length:6},(_,i)=>join(e,a,'Guest'+i)));assert.equal(results.filter(x=>x.status===201).length,5);assert.equal(results.filter(x=>x.status===409).length,1);assert.deepEqual(e.sq.prepare('SELECT slot FROM ekart_online_members ORDER BY slot').all().map(row=>row.slot),[0,1,2,3,4,5]);});

test('additive D1 revision migration preserves legacy room, client compatibility and narrow/wide isolation',async()=>{
 const old=new DatabaseSync(':memory:');old.exec(readFileSync('drizzle/0005_online_rooms.sql','utf8'));
 old.prepare('INSERT INTO ekart_online_rooms(code,host,track,hp,dir,expires_at,created_at) VALUES(?,?,?,?,?,?,?)').run('ABCD1234','oldhost','kazan-v3',6,1,100000,1000);
 old.prepare('INSERT INTO ekart_online_members(room,id,token_hash,nick,slot,last_seen) VALUES(?,?,?,?,?,?)').run('ABCD1234','oldhost','f'.repeat(64),'OldHost',0,1000);
 old.exec(readFileSync('drizzle/0006_online_layout_revision.sql','utf8'));
 assert.equal(old.prepare('SELECT layout_revision FROM ekart_online_rooms WHERE code=?').get('ABCD1234').layout_revision,'legacy');assert.equal(old.prepare('SELECT COUNT(*) c FROM ekart_online_members').get().c,1);old.close();
 const e=env(),cfg={track:'kazan-v3',hp:9,dir:-1},legacy=await create(e,'LegacyHost',cfg),wide=await create(e,'WideHost',{...cfg,layout_revision:'wide'});
 assert.equal(legacy.status,201);assert.equal(wide.status,201);assert.equal(legacy.room.config.layout_revision,'legacy');assert.equal(wide.room.config.layout_revision,'wide');
 const member=(r,name,rev)=>post(e,{action:'join',nick:name,...cfg,...(rev===undefined?{}:{layout_revision:rev}),code:r.room.code});
 const oldGuest=await member(legacy,'OldGuest',undefined);assert.equal(oldGuest.status,201);assert.equal(oldGuest.room.config.layout_revision,'legacy');
 assert.equal((await member(legacy,'WrongWide','wide')).status,409);
 assert.equal((await member(wide,'WrongOld',undefined)).status,409);
 assert.equal((await member(wide,'WrongLegacy','legacy')).status,409);
 assert.equal((await member(wide,'WrongNull',null)).status,400);
 assert.equal(e.sq.prepare('SELECT join_reservations FROM ekart_online_rooms WHERE code=?').get(wide.room.code).join_reservations,1);
 assert.equal((await create(e,'BadTrack',{track:'kirov',hp:6,dir:1,layout_revision:'wide'})).status,400);
 const wideGuest=await member(wide,'WideGuest','wide');assert.equal(wideGuest.status,201);assert.deepEqual(wideGuest.room.config,{track:'kazan-v3',layout_revision:'wide',hp:9,dir:-1,laps:3});
 assert.equal((await act(e,wideGuest,'start')).status,409);
 let now=Date.now();const previous=Date.now;Date.now=()=>now;
 try{const start=await act(e,wide,'start');assert.equal(start.status,200);assert.equal(start.room.startAt,now+8000);assert.equal(start.room.config.layout_revision,'wide');now+=1100;const g=await act(e,wideGuest,'poll',pose);assert.equal(g.status,200);assert.equal(g.room.startAt,start.room.startAt);assert.equal(g.room.config.layout_revision,'wide');assert.equal(g.room.players.length,2)}finally{Date.now=previous}
 assert.equal(e.sq.prepare('SELECT COUNT(*) c FROM scores').get().c,0);assert.equal(e.sq.prepare('SELECT COUNT(*) c FROM stable_scores').get().c,0);assert.equal(e.sq.prepare('SELECT COUNT(*) c FROM stable_scores_kazan_v2').get().c,0);assert.equal(e.sq.prepare('SELECT COUNT(*) c FROM driver_runs').get().c,0);
});
test('wide online client uses actual width, invite preserves revision, and start refuses mismatched layouts',()=>{
 const html=readFileSync('public/index.html','utf8');const helpers=html.slice(html.indexOf('function onlineTrack()'),html.indexOf('function onlineConfig()'));
 for(const [isKazan,isKazanV3,isKazanV3Wide,track,revision] of [[false,false,false,'kirov','legacy'],[true,false,false,'kazan','legacy'],[true,true,false,'kazan-v3','legacy'],[true,true,true,'kazan-v3','wide']]){
  const ctx=vm.createContext({isKazan,isKazanV3,isKazanV3Wide});vm.runInContext(helpers,ctx);assert.equal(vm.runInContext('onlineTrack()',ctx),track);assert.equal(vm.runInContext('onlineRevision()',ctx),revision);
 }
 assert.match(html,/layout_revision:onlineRevision\(\)/);
 assert.match(html,/u\.searchParams\.set\('width',r\.config\.layout_revision==='wide'\?'wide':'legacy'\)/);
 assert.match(html,/\(r\.config\.layout_revision\?\?'legacy'\)!==onlineRevision\(\)/);
 assert.match(html,/if\(!window.EkartOnline\)\$\('onlinePanel'\)\.hidden=true/);
 assert.doesNotMatch(html,/kazan-v3-wide-local';return isKazan/);
});

test('fresh start requires live guests and finished leavers preserve server finish order',async()=>{
 const real=Date.now;let now=real();Date.now=()=>now;
 try{
  const e=env(),a=await create(e),b=await join(e,a,'Guest');
  now+=6000;assert.equal((await act(e,a,'start')).status,409);
  assert.equal((await act(e,b,'poll')).status,200);
  assert.equal((await act(e,a,'poll')).status,200);
  const started=await act(e,a,'start');assert.equal(started.status,200);assert.equal(started.room.startAt,now+8000);
  now+=9000;
  assert.equal((await act(e,a,'poll',pose)).status,200);
  assert.equal((await act(e,b,'poll',pose)).status,200);
  for(let lap=1;lap<=3;lap++){now+=25000;assert.equal((await act(e,a,'poll',{...pose,lap,progress:1164*lap})).status,200)}
  const finish=e.sq.prepare('SELECT finish_at FROM ekart_online_members WHERE id=?').get(a.id).finish_at;
  assert.ok(finish);assert.equal((await act(e,a,'leave')).status,200);
  assert.equal((await act(e,a,'poll')).status,401);
  now+=1000;
  const alive=await act(e,b,'poll',{...pose,lap:1,progress:1164});assert.equal(alive.status,200);assert.equal(alive.room.players.find(p=>p.id===a.id).finishAt,finish);
  assert.equal((await act(e,b,'leave')).status,200);
  assert.equal(e.sq.prepare('SELECT COUNT(*) c FROM ekart_online_rooms').get().c,0);
 }finally{Date.now=real}
});

test('resume rotates the ephemeral secret, preserves room/slot/host/start and does not consume join reservation',async()=>{
 const real=Date.now;let now=real();Date.now=()=>now;
 try{
  const e=env(),a=await create(e,'Host'),b=await join(e,a,'Guest');
  const next='a'.repeat(48),alt='b'.repeat(48),cfg={action:'resume',code:a.room.code,token:a.token,track:'kirov',layout_revision:'legacy'};
  assert.equal((await post(e,{...cfg,nextToken:next})).status,429);
  now+=1200;
  assert.equal((await post(e,{...cfg,track:'kazan',nextToken:next})).status,409);
  const restored=await post(e,{...cfg,nextToken:next});assert.equal(restored.status,200);assert.equal(restored.id,a.id);assert.equal(restored.room.host,a.id);
  assert.equal(restored.room.players.find(p=>p.id===a.id).slot,0);assert.equal(JSON.stringify(restored).includes(next),false);
  assert.equal((await post(e,{...cfg,nextToken:next})).status,200);
  assert.equal((await post(e,{...cfg,nextToken:alt})).status,401);
  assert.equal((await act(e,a,'poll')).status,401);
  assert.equal(e.sq.prepare('SELECT join_reservations FROM ekart_online_rooms WHERE code=?').get(a.room.code).join_reservations,2);
  const fresh={...a,token:next};
  const started=await act(e,fresh,'start');assert.equal(started.status,200);
  now+=1200;
  const guest=await post(e,{action:'resume',code:a.room.code,token:b.token,nextToken:'c'.repeat(48),track:'kirov',layout_revision:'legacy'});
  assert.equal(guest.status,200);assert.equal(guest.room.startAt,started.room.startAt);assert.equal(guest.room.players.find(p=>p.id===b.id).slot,1);
  assert.equal(e.sq.prepare('SELECT COUNT(*) c FROM ekart_online_members').get().c,2);
  assert.equal((await act(e,{...b,token:'c'.repeat(48)},'leave')).status,200);
  await act(e,fresh,'leave');
  assert.equal(e.sq.prepare('SELECT COUNT(*) c FROM ekart_online_rooms').get().c,0);
 }finally{Date.now=real}
});
