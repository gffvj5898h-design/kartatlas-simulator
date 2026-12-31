import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join as path} from 'node:path';
import {pathToFileURL} from 'node:url';
import * as vmPhysics from '../relay/kirov-physics.mjs';
import {buildStatic} from '../relay/polling-prototype/build-static.mjs';
import {exportRoom,restoreRoom} from '../relay/polling-prototype/checkpoint.mjs';
import {DatabaseSync} from 'node:sqlite';
import {SQL} from '../relay/polling-prototype/sql.mjs';
import {D1RoomStore} from '../relay/polling-prototype/d1-store.mjs';
import {SqliteRoomStore} from '../relay/polling-prototype/store.mjs';
import {PollingDriver,POLLING_PROTOCOL as P} from '../relay/polling-prototype/poll.mjs';
import {localHttp} from '../relay/polling-prototype/local-http.mjs';
import {newOperationKey} from '../relay/polling-prototype/admission.mjs';
import {PollClient,PollPhase,fetchPoll} from '../relay/polling-prototype/client.mjs';
const temp=mkdtempSync(path(tmpdir(),'ekart-poll-'));
const made=buildStatic(temp),staticPhysics=await import(pathToFileURL(made.physics).href);
const {AuthorityRoom}=await import(pathToFileURL(made.room).href);
const {AuthorityRoom:PortableRoom}=await import(pathToFileURL(made.portable).href);
const json=x=>JSON.stringify(x),clone=x=>JSON.parse(json(x));
const clamp=(v,l,h)=>Math.max(l,Math.min(h,v)),diff=a=>Math.atan2(Math.sin(a),Math.cos(a));
const input=(seq,gas=true,brake=false,steer=0)=>({seq,gas,brake,steer,reverse:false});
test('static physics builds from the checked source without runtime evaluation or Node imports',()=>{
 const code=readFileSync(made.physics,'utf8');
 assert.doesNotMatch(code,/node:|\bnew\s+Function\s*\(|\beval\s*\(|\bvm\.createContext\(/);
 assert.ok(made.bytes<1e6);
 // This is a separate prototype, not a production route/binding or browser.
 const worker=readFileSync('worker/index.js','utf8');
 assert.doesNotMatch(worker,/contact_poll_prototype|ekart-contact-poll-prototype/);
});
test('exact static vs VM model, all actual layouts and directions, both resource modes; JSON state checkpoints resume exactly',()=>{
 const models=[['kirov','legacy',null,6],['kazan','legacy','kazan-rsx',6],['kazan-v3','legacy','kazan-rsx',6],['kazan-v3','wide','kazan-sport',9],['shikana','legacy',null,9],['paris','legacy',null,9]];
 let steps=0;
 for(const [track,layout,model,hp] of models)for(const dir of [1,-1])for(const scenario of [null,{soc:50,remaining:70}]){
  const ta=vmPhysics.getTrack(track,layout),tb=staticPhysics.getTrack(track,layout);
  assert.equal(json(tb.route),json(ta.route));assert.equal(json(tb.barriers),json(ta.barriers));assert.equal(json(staticPhysics.grid(6,dir,tb)),json(vmPhysics.grid(6,dir,ta)));
  const spawn={...vmPhysics.grid(6,dir,ta)[0],dir},a=vmPhysics.createKart(spawn,hp,ta,model,scenario),b=staticPhysics.createKart(spawn,hp,tb,model,scenario);
  for(let i=0;i<720;i++){
   const packet=input(i,i<520,i>=520&&i<640,Math.sin(i*.012)*.38);
   a.step(packet);b.step(packet);a.locate();b.locate();steps++;
   if(i%30===0){const cp=clone(b.checkpoint());b.restore(cp);assert.equal(json(b.checkpoint()),json(a.checkpoint()));}
   assert.equal(json(b.snapshot()),json(a.snapshot()),`${track} ${layout} ${dir} ${!!scenario} ${i}`);
  }
  assert.equal(json(b.resourceMetrics()),json(a.resourceMetrics()));
  const cp=b.checkpoint();assert.throws(()=>b.restore({...cp,dynamic:[...cp.dynamic.slice(0,13),NaN]}));assert.equal(json(b.checkpoint()),json(cp));
 }
 console.log({exactPhysicsTicks:steps,staticBytes:made.bytes});
});
test('static collision and room restoration preserve true physics, auth, inputs, readiness and finite time',()=>{
 const room=new AuthorityRoom({hp:9,dir:1,track:'kirov',physics:'fidelity-v1',initial:{soc:50,remaining:70}}),h=room.join('Driver A',100,null,true),g=room.join('Driver B',101,null,true);
 room.setReady(h.token,h.lease,true,102);room.setReady(g.token,g.lease,true,103);
 const start=room.start(h.token,h.lease,105),green=start.startAt;
 room.input(g.token,g.lease,input(0),green-100); // false start
 let restored=restoreRoom(clone(exportRoom(room)),AuthorityRoom,staticPhysics.createKart);
 assert.equal(json(restored.snapshot()),json(room.snapshot()));
 for(let i=0;i<160;i++){
  const now=green+i*50;
  for(const [j,who] of [h,g].entries()){
   const p=input(i+1,i<120,i>=120,j===0?.34:-.34);
   room.input(who.token,who.lease,p,now);restored.input(who.token,who.lease,p,now);
  }
  room.advance(now+50);restored.advance(now+50);
  // Recreate every request burst from a serialized private checkpoint.
  restored=restoreRoom(clone(exportRoom(restored)),AuthorityRoom,staticPhysics.createKart);
  assert.equal(json(restored.snapshot()),json(room.snapshot()));
 }
 const rec=restored.reconnect(g.token,restored.now+1,true);
 assert.throws(()=>restored.input(g.token,g.lease,input(999),restored.now+1));assert.notEqual(rec.lease,g.lease);
 assert.ok(restored.players[1].penaltyMs===2000);
 // A controlled same-deck collision consumes exact impulses in static and VM variants.
 const ta=vmPhysics.getTrack('kirov'),tb=staticPhysics.getTrack('kirov'),s=ta.at(20),spawn1={x:s[0],z:s[1],a:ta.theta(20),p:20,dir:1},spawn2={...spawn1,x:spawn1.x+.4};
 const a=vmPhysics.createKart(spawn1,6,ta),b=vmPhysics.createKart(spawn2,6,ta),c=staticPhysics.createKart(spawn1,6,tb),d=staticPhysics.createKart(spawn2,6,tb);
 a.step(input(1));c.step(input(1));assert.equal(vmPhysics.collide(a,b),true);assert.equal(staticPhysics.collide(c,d),true);assert.equal(json(a.snapshot()),json(c.snapshot()));assert.equal(json(b.snapshot()),json(d.snapshot()));
});
test('portable WebCrypto room gives identical restored snapshots and credential checks',async()=>{
 const code=readFileSync(made.portable,'utf8');
 assert.doesNotMatch(code,/node:|\bBuffer\b|\bvm\./);
 let a=new AuthorityRoom({hp:9,dir:1,track:'kirov',physics:'fidelity-v1',initial:{soc:50,remaining:70}});
 const h=a.join('Portable A',100,null,true),g=a.join('Portable B',101,null,true);
 let b=restoreRoom(clone(exportRoom(a)),PortableRoom,staticPhysics.createKart);
 for(const p of [h,g]){
  a.setReady(p.token,p.lease,true,102);
  await b.setReady(p.token,p.lease,true,102);
 }
 const green=a.start(h.token,h.lease,105).startAt;
 assert.equal((await b.start(h.token,h.lease,105)).startAt,green);
 for(let i=0;i<120;i++){
  const now=green+i*50;
  for(const [j,p] of [h,g].entries()){
   const q=input(i,i<90,i>=90,j===0?.12:-.12);
   a.input(p.token,p.lease,q,now);await b.input(p.token,p.lease,q,now);
  }
  a.advance(now+50);b.advance(now+50);
  b=restoreRoom(clone(exportRoom(b)),PortableRoom,staticPhysics.createKart);
  assert.equal(json(exportRoom(a)),json(exportRoom(b)));
 }
 const rec=await b.reconnect(g.token,b.now+1,true);
 await assert.rejects(b.input(g.token,g.lease,input(999),b.now+1));
 assert.notEqual(rec.lease,g.lease);
});
test('SQLite CAS rejects stale revision without loss',async()=>{
 const dbpath=path(temp,'cas.sqlite'),a=new SqliteRoomStore(dbpath),b=new SqliteRoomStore(dbpath);
 try{assert.equal(a.create('ABCDEF12',{value:1}),0);assert.equal((await b.read('ABCDEF12')).rev,0);
 assert.equal(await a.cas('ABCDEF12',0,{value:2}),true);assert.equal(await b.cas('ABCDEF12',0,{value:3}),false);
 assert.deepEqual(await b.read('ABCDEF12'),{rev:1,state:{value:2}});}finally{a.close();b.close();}
});
class LocalD1{
 constructor(path){this.db=new DatabaseSync(path);this.db.exec(SQL.schema);}
 prepare(sql){return {bind:(...v)=>({first:async()=>this.db.prepare(sql).get(...v)??null,run:async()=>({success:true,meta:{changes:this.db.prepare(sql).run(...v).changes}}),all:async()=>({success:true,results:this.db.prepare(sql).all(...v)})})};}
 close(){this.db.close();}
}
test('two actual HTTP clients with portable room and D1-shaped stores on separate SQLite connections, forced CAS conflict, no lost input, reconnect and honest finish/DNF', {timeout:60000},async()=>{
 const dbpath=path(temp,'rooms.sqlite'),db1=new LocalD1(dbpath),db2=new LocalD1(dbpath),s1=new D1RoomStore(db1),s2=new D1RoomStore(db2);let now=1000,armed=false,waiter=null;
 const afterRead=async({attempt})=>{
  if(!armed||attempt)return;
  if(!waiter){await new Promise(r=>waiter=r);}
  else{armed=false;const release=waiter;waiter=null;release();}
 };
 const options={AuthorityRoom:PortableRoom,createKart:staticPhysics.createKart,clock:()=>now,afterRead},A=localHttp(new PollingDriver({...options,store:s1})),B=localHttp(new PollingDriver({...options,store:s2}));
 const u=await A.listen(),v=await B.listen();
 const req=async(url,p,status=200)=>{
  const response=await fetch(url,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({protocol:P,...p})}),data=await response.json();
  assert.equal(response.status,status,JSON.stringify(data));return data;
 };
 try{
 const h=await req(u,{type:'create',nick:'Pilot one',config:{hp:6,dir:1,track:'kirov'}}),code=h.room.code;
 const g=await req(v,{type:'join',nick:'Pilot two',code});
 const who=(p)=>({code,token:p.token,lease:p.lease});
 await req(u,{type:'start',...who(h)},400);
 await req(u,{type:'ready',...who(h),ready:true});await req(v,{type:'ready',...who(g),ready:true});
 const started=await req(u,{type:'start',...who(h)});const green=started.room.startAt;assert.equal(green,now+5000);
 now=green;armed=true;
 const [r1,r2]=await Promise.all([req(u,{type:'poll',...who(h),input:input(1)}),req(v,{type:'poll',...who(g),input:input(1)})]);
 assert.ok(s1.conflicts+s2.conflicts>=1);const latest=r1.revision>r2.revision?r1:r2;
 assert.deepEqual(latest.room.players.map(p=>p.ack),[1,1]);
 assert.ok(!json(latest.room).includes('"lease"')&&!json(latest.room).includes('"hash"')&&!json(latest.room).includes('"token"'));
 now+=100;
 await req(u,{type:'poll',...who(h),input:{...input(2),progress:999999}},400);
 let state=await req(v,{type:'poll',...who(g)});assert.equal(state.room.players[0].ack,1);
 let prev=state.room.players[0].state.progress;
 for(let i=0;i<60;i++){
  now+=100;state=await req(i%2?u:v,{type:'poll',...who(h),input:input(i+2)});
  await req(i%2?v:u,{type:'poll',...who(g),input:input(i+2,true,false,0)});
 }
 assert.ok(state.room.players[0].state.progress>prev);
 const rec=await req(u,{type:'reconnect',code,token:g.token});assert.notEqual(rec.lease,g.lease);
 await req(v,{type:'poll',...who(g),input:input(999)},400);
 assert.equal(rec.room.players[1].ack,61);
 // Explicit exit is genuine DNF, not a fabricated finish. Reconnect did
 // not reset speed, laps, start or the other player's input.
 now+=100;state=await req(v,{type:'leave',...who(rec)});assert.ok(state.room.players[1].withdrawn);
 const track=staticPhysics.getTrack('kirov');
 function controls(s,seq){
  const target=track.at(s.progress+Math.round((1.9+Math.max(0,s.v)*.18)/.18)),dist=Math.hypot(target[0]-s.x,target[1]-s.z),err=diff(Math.atan2(target[1]-s.z,target[0]-s.x)-s.a);
  const turn=Math.atan(2*1.05*Math.sin(err)/Math.max(1,dist)),gain=1/(1+.012*Math.max(0,Math.abs(s.v)-4)**2),command=clamp(turn/(.51*gain),-1,1);
  return input(seq,s.v<3.7,s.v>4.1,clamp(Math.sign(command)*(-.68+Math.sqrt(.68**2+1.28*Math.abs(command)))/.64,-1,1));
 }
 let seq=62,iterations=0;const startRun=performance.now();
 // Use real track dynamics and controller, every HTTP packet is processed
 // against a fresh room from durable SQL, not in-memory room state.
 while(!state.room.closed&&now-green<240000){
  now+=100;state=await req(iterations%2?u:v,{type:'poll',...who(h),input:controls(state.room.players[0].state,seq++)});iterations++;
 }
 console.log({final:state.room.result,iterations,wallMs:performance.now()-startRun,writes:s1.writes+s2.writes,reads:s1.reads+s2.reads,conflicts:s1.conflicts+s2.conflicts,maxCheckpointBytes:Math.max(s1.maxBytes,s2.maxBytes)});
 assert.ok(state.room.closed&&state.room.players[0].finishMs>0,JSON.stringify(state.room.players[0]));
 assert.equal(state.room.players[0].lapTimes.length,3);assert.equal(state.room.players[0].lapTimes.reduce((a,b)=>a+b,0),state.room.players[0].finishMs);
 assert.equal(state.room.result.drivers[1].status,'withdrawn');assert.equal(state.room.result.drivers[1].position,null);
 // A later poll reloads an identical stored final receipt, no recomputation.
 now+=100;const last=await req(v,{type:'poll',...who(h)});assert.equal(json(last.room.result),json(state.room.result));
 }finally{await A.close();await B.close();db1.close();db2.close();}
});
test('ordered spatial wall query includes every legacy candidate and preserves exact wall/deck corrections across cell boundaries',{timeout:60000},async()=>{
 const slow=buildStatic(path(temp,'wall-baseline'),{optimized:false}),baseline=await import(pathToFileURL(slow.physics).href);
 let checks=0,probes=0,impacts=0,cellCrossings=0,maxCandidates=0,sum=0;
 for(const [track,layout,hp,id] of [['kirov','legacy',6,null],['kazan','legacy',6,'kazan-rsx'],['kazan-v3','legacy',6,'kazan-rsx'],['kazan-v3','wide',9,'kazan-sport'],['shikana','legacy',9,null],['paris','legacy',9,null]]){
  const t=staticPhysics.getTrack(track,layout),ref=baseline.getTrack(track,layout);
  assert.deepEqual(t.barrierCandidates(0,0,4.01),t.barriers.map((_,j)=>j));
  // Probe short start points around all neighboring cells; include each
  // long segment whose four-metre expanded AABB contains the position.
  for(const [index,b] of t.barriers.entries()){
   for(const [dx,dz] of [[0,0],[Math.sqrt(5),0],[-Math.sqrt(5),0],[0,Math.sqrt(5)],[0,-Math.sqrt(5)],[1.5,-1.5],[-1.5,1.5]]){
    const x=b[0]+dx,z=b[1]+dz,ids=t.barrierCandidates(x,z),set=new Set(ids);
    assert.ok(set.has(index)||dx*dx+dz*dz>5);
    assert.equal(set.size,ids.length);
    assert.ok(ids.every((v,i)=>!i||ids[i-1]<v));
    for(const [j,q] of t.barriers.entries()){
     const long=q[4]>=1.5,x1=q[0]+q[2],z1=q[1]+q[3],inside=x>=Math.min(q[0],x1)-4&&x<=Math.max(q[0],x1)+4&&z>=Math.min(q[1],z1)-4&&z<=Math.max(q[1],z1)+4;
     if(long?inside:(x-q[0])**2+(z-q[1])**2<=5)assert.ok(set.has(j),track+' '+index+' '+j);
    }
    checks++;maxCandidates=Math.max(maxCandidates,ids.length);sum+=ids.length;
   }
  }
  // Controlled wall interactions near the 4m grid edges; use the actual
  // track level, points and dynamics, not a synthetic wall implementation.
  const edge=b=>{const x=b[0],z=b[1];return Math.min(Math.abs(x-4*Math.round(x/4)),Math.abs(z-4*Math.round(z/4)))<.18;};
  const walls=t.barriers.filter(b=>edge(b)&&b[4]>.04).filter((_,i)=>i%Math.max(1,Math.floor(t.barriers.filter(b=>edge(b)&&b[4]>.04).length/12))===0).slice(0,12);
  for(const wall of walls)for(const dir of [1,-1]){
   const len=Math.sqrt(wall[4]),nx=-wall[3]/len,nz=wall[2]/len;
   const x=wall[0]+wall[2]*.5+nx*.22,z=wall[1]+wall[3]*.5+nz*.22;
   let closest=Infinity,at=0;
   for(let j=0;j<t.N;j++){
    const q=t.route[j],dz=t.multi?Math.abs(t.levelAt(j)-wall[5]):0;
    if(dz>.7)continue;const d=(q[0]-x)**2+(q[1]-z)**2;if(d<closest){closest=d;at=j;}
   }
   if(!Number.isFinite(closest))continue;
   const spawn={x,z,a:Math.atan2(-nz,-nx),p:at*dir,dir};
   let cells=[];
   const instrumented={...t,barrierCandidates(x,z,reach){cells.push([Math.floor(x/4),Math.floor(z/4)].join(','));return t.barrierCandidates(x,z,reach);}};
   const a=baseline.createKart(spawn,hp,ref,id,{soc:50,remaining:70}),b=staticPhysics.createKart(spawn,hp,instrumented,id,{soc:50,remaining:70});
   let cp=clone(a.checkpoint());cp.dynamic[3]=3.5;a.restore(cp);b.restore(clone(cp));
   for(let j=0;j<20;j++){
    cells=[];const packet=input(j,true,false,j<10?.1:-.15);
    a.step(packet);b.step(packet);
    if(new Set(cells).size>1)cellCrossings++;
    a.locate();b.locate();assert.equal(json(a.checkpoint()),json(b.checkpoint()));
    assert.equal(json(a.snapshot()),json(b.snapshot()));
   }
   impacts+=b.snapshot().wallImpacts;probes++;
  }
 }
 console.log({conservativeCandidateChecks:checks,wallProbes:probes,cellCrossings,wallImpacts:impacts,maxCandidates,averageCandidates:sum/checks});
 assert.ok(cellCrossings>0&&impacts>0&&probes>=100);
});
test('six-kart fast portable contacts remain exact against unoptimized generated baseline', {timeout:60000},async()=>{
 const slow=buildStatic(path(temp,'baseline'),{optimized:false}),slowPhysics=await import(pathToFileURL(slow.physics).href);
 const {AuthorityRoom:SlowRoom}=await import(pathToFileURL(slow.portable).href);
 let bursts=0;
 for(const config of [{hp:9,dir:1,track:'kirov',physics:'fidelity-v1',initial:{soc:50,remaining:70}},
  {hp:6,dir:-1,track:'kazan-v3',layout_revision:'wide',kartId:'kazan-rsx'},
  {hp:9,dir:-1,track:'kazan-v3',layout_revision:'wide',kartId:'kazan-sport',physics:'fidelity-v1',initial:{soc:20,remaining:40}}]){
  let a=new SlowRoom(config);const ps=[];
  for(let i=0;i<6;i++)ps.push(await a.join('Driver '+i,100+i,null,true));
  for(const p of ps)await a.setReady(p.token,p.lease,true,110);
  const green=(await a.start(ps[0].token,ps[0].lease,120)).startAt;
  // Controlled overlapping initial positions force genuine contact impulses.
  // This is a private test checkpoint, never a permitted client input.
  const data=clone(exportRoom(a));
  for(const p of data.players){
   p.kart.dynamic[0]=data.players[0].kart.dynamic[0]+p.slot*.22;
   p.kart.dynamic[1]=data.players[0].kart.dynamic[1]+p.slot*.12;
   p.kart.dynamic[2]=data.players[0].kart.dynamic[2];
   p.kart.dynamic[13]=data.players[0].kart.dynamic[13];
   p.kart.dynamic[3]=p.slot*.35;
  }
  a=restoreRoom(data,SlowRoom,slowPhysics.createKart);
  let b=restoreRoom(clone(data),PortableRoom,staticPhysics.createKart);
  const initial=b.players.map(q=>q.kart.snapshot());
  // A full contact pose is equal to the exact subset of presentation state;
  // cached values are invalidated by an actual pair correction.
  for(const p of b.players){
   const full=p.kart.snapshot(),lite=p.kart.contactPose();
   for(const k of Object.keys(lite))assert.equal(lite[k],full[k]);
  }
  assert.equal(slowPhysics.collide(a.players[0].kart,a.players[1].kart),true);
  assert.equal(staticPhysics.collide(b.players[0].kart,b.players[1].kart),true);
  assert.notEqual(b.players[0].kart.snapshot().x,initial[0].x);
  assert.equal(json(exportRoom(a)),json(exportRoom(b)));
  for(let i=0;i<40;i++){
   const now=green+i*100;
   for(const [j,p] of ps.entries()){
    const k=input(i,i<25,i>=25,Math.sin(i*.07+j)*.5);
    await a.input(p.token,p.lease,k,now);await b.input(p.token,p.lease,k,now);
   }
   a.advance(now+100);b.advance(now+100);bursts++;
   assert.equal(json(a.snapshot()),json(b.snapshot()));
   assert.equal(json(exportRoom(a)),json(exportRoom(b)));
   // Restore every 100ms to exercise cache reconstruction.
   a=restoreRoom(clone(exportRoom(a)),SlowRoom,slowPhysics.createKart);
   b=restoreRoom(clone(exportRoom(b)),PortableRoom,staticPhysics.createKart);
  }
  const now=b.now+1;
  for(const p of ps){
   await a.leave(p.token,p.lease,now);await b.leave(p.token,p.lease,now);
  }
  assert.ok(a.closed&&b.closed);
  assert.equal(json(a.finalResult),json(b.finalResult));
 }
 console.log({exactSixKartBursts:bursts});
});
test('six independent local HTTP clients, staggered load and forced concurrent CAS retries preserve every acknowledged input',{timeout:60000},async()=>{
 const dbpath=path(temp,'six.sqlite'),dbs=Array.from({length:6},()=>new LocalD1(dbpath)),stores=dbs.map(db=>new D1RoomStore(db));
 let now=1000,barrier=null;const servers=stores.map(store=>localHttp(new PollingDriver({store,AuthorityRoom:PortableRoom,createKart:staticPhysics.createKart,clock:()=>now,afterRead:async({attempt})=>{
  if(attempt!==0||!barrier)return;const b=barrier;
  await new Promise(resolve=>{b.push(resolve);if(b.length===6){barrier=null;b.forEach(release=>release());}});
 }})));
 const urls=await Promise.all(servers.map(s=>s.listen())),ps=[];
 const req=async(i,p)=>{
  const start=performance.now();const res=await fetch(urls[i],{method:'POST',headers:{'content-type':'application/json'},body:json({protocol:P,...p})});
  return {status:res.status,data:await res.json(),ms:performance.now()-start};
 };
 let busy=0,staggered=[],concurrent=[];
 try{
  const c=await req(0,{type:'create',nick:'Six 0',config:{hp:9,dir:1,track:'kirov',physics:'fidelity-v1',initial:{soc:50,remaining:70}}});
  assert.equal(c.status,200);ps.push(c.data);const code=c.data.room.code;
  for(let i=1;i<6;i++){const j=await req(i,{type:'join',nick:'Six '+i,code});assert.equal(j.status,200);ps.push(j.data);}
  const who=i=>({code,token:ps[i].token,lease:ps[i].lease});
  for(let i=0;i<6;i++)assert.equal((await req(i,{type:'ready',...who(i),ready:true})).status,200);
  const green=(await req(0,{type:'start',...who(0)})).data.room.startAt;now=green;
  for(let round=0;round<12;round++){
   for(let i=0;i<6;i++){now+=i%3===0?16:17;
    const r=await req(i,{type:'poll',...who(i),input:input(round,true,false,.05*i)});
    assert.equal(r.status,200);assert.equal(r.data.ack.ack,round);assert.equal(r.data.ack.accepted,true);staggered.push(r.ms);
   }
   assert.deepEqual((await stores[0].read(code)).state.players.map(p=>p.seq),Array(6).fill(round));
  }
  for(let round=12;round<22;round++){
   now+=100;barrier=[];
   const payload=i=>({type:'poll',...who(i),input:input(round,true,false,-.05*i)});
   const results=await Promise.all(ps.map((_,i)=>req(i,payload(i))));
   for(const [i,r] of results.entries()){
    concurrent.push(r.ms);
    if(r.status===409){busy++;const retried=await req(i,payload(i));assert.equal(retried.status,200);assert.equal(retried.data.ack.ack,round);}
    else{assert.equal(r.status,200);assert.equal(r.data.ack.ack,round);}
   }
   const state=(await stores[0].read(code)).state;
   assert.deepEqual(state.players.map(p=>p.seq),Array(6).fill(round));
   assert.ok(state.players.every(p=>p.kart.dynamic.every(Number.isFinite)));
  }
  const state=(await stores[0].read(code)).state;
  assert.equal(state.players.length,6);assert.ok(state.tick>0);assert.ok(state.players.some(p=>p.kart.dynamic[13]!==0));
  const stats=a=>{a.sort((x,y)=>x-y);return {p50:a[Math.floor(a.length*.5)],p95:a[Math.floor(a.length*.95)],max:a.at(-1)}};
  assert.ok(stores.reduce((n,s)=>n+s.conflicts,0)>=10);
  console.log({sixHttpRequests:132,busy,staggeredWallMs:stats(staggered),burstWallMs:stats(concurrent),writes:stores.reduce((n,s)=>n+s.writes,0),reads:stores.reduce((n,s)=>n+s.reads,0),conflicts:stores.reduce((n,s)=>n+s.conflicts,0),maxCheckpointBytes:Math.max(...stores.map(s=>s.maxBytes))});
 }finally{await Promise.all(servers.map(s=>s.close()));dbs.forEach(db=>db.close());}
});
test('poll phase bounds clock offset under asymmetrical RTT, clock jumps and slot distribution',()=>{
 const p=new PollPhase();
 assert.ok(p.observe(100,160,{received:1010,sent:1020}));
 assert.ok(Math.abs(p.offset-900)<=p.uncertainty);
 assert.ok(p.observe(300,336,{received:1204,sent:1208}));
 assert.ok(Math.abs(p.offset-900)<=p.uncertainty);assert.ok(p.uncertainty<=16);
 const times=Array.from({length:6},(_,i)=>p.next(400,i,1000));
 const slots=times.map(t=>((t+p.offset-1000)%200+200)%200).sort((a,b)=>a-b);
 for(let i=1;i<6;i++)assert.ok(Math.abs(slots[i]-slots[i-1]-200/6)<.00001);
 assert.ok(times.every(t=>t>400&&t<=600.01));
 assert.equal(p.observe(900,920,{received:2000,sent:2030}),false);
 assert.ok(p.observe(920,950,{received:4000,sent:4005}));assert.ok(p.offset>3000);
});
test('lost response and 409 replay exact input/lease, duplicate ack, bounded retries and stale lease fail closed',async()=>{
 let t=1000;const observations=[],code='ABCDEF01',id='A',token='d'.repeat(48),lease='e'.repeat(48);
 let ack=-1,revision=0,mode='lost',calls=0;
 function room(){return {code,startAt:1000,serverNow:t+100000,closed:false,players:[{id,slot:0,connected:true,ack,finishMs:null}]};}
 const client=new PollClient({clock:()=>t,request:async(packet)=>{
  observations.push(JSON.stringify(packet));calls++;t+=15;
  if(mode==='blocked')return {status:409};if(mode==='stale')return {status:400};
  if(calls===2)return {status:409};const accepted=packet.input.seq>ack;
  if(accepted){ack=packet.input.seq;revision++;}
  if(calls===1)throw Error('response lost after commit');
  return {status:200,data:{room:room(),revision,ack:{ack,accepted},timing:{received:t+99988,sent:t+99989}}};
 }});
 client.attach({id,token,lease,room:room(),revision,timing:{received:100990,sent:100990}},980,1000);
 const a={gas:true,brake:false,steer:.6,reverse:false},b={gas:false,brake:true,steer:0,reverse:false};
 t=client.nextAt;assert.ok((await client.poll(a)).retry);
 t=client.nextAt;assert.ok((await client.poll(b)).retry);
 t=client.nextAt;assert.equal((await client.poll(b)).state,'active');
 assert.equal(new Set(observations).size,1);assert.equal(client.seq,1);assert.equal(client.stats.duplicates,1);assert.equal(ack,0);
 t=client.nextAt;await client.poll(b);assert.equal(JSON.parse(observations.at(-1)).input.seq,1);assert.equal(JSON.parse(observations.at(-1)).input.brake,true);
 mode='blocked';for(let i=0;i<3;i++){t=client.nextAt;await client.poll(a);}
 assert.equal(client.state,'reconnect_required');assert.equal(client.due(),false);assert.equal(client.pending,null);
 const previous=calls;await client.poll(a);assert.equal(calls,previous);
 client.attach({id,token,lease:'f'.repeat(48),room:room(),revision,timing:{received:t+100000,sent:t+100000}},t,t);
 assert.equal(client.seq,2);mode='stale';t=client.nextAt;await client.poll(a);assert.equal(client.state,'reconnect_required');assert.equal(JSON.parse(observations.at(-1)).lease,'f'.repeat(48));
});
// A real wall-clock latency experiment must not compete with CPU-heavy
// physics/replay regression workers. The deterministic phase, lost-response
// and six-client CAS correctness tests above always run in the default suite.
// Run this separately: EKART_LIVE_PHASE=1 node --test --test-name-pattern='six phased local HTTP' scripts/polling-authority-prototype.test.mjs
test('six phased local HTTP clients with independent clocks, asymmetric jitter, post-commit losses and explicit reconnect',{timeout:30000,skip:process.env.EKART_LIVE_PHASE!=='1'?'Run separately to measure wall-clock load without parallel regression workers':false},async()=>{
 const dbpath=path(temp,'client-phase.sqlite'),dbs=Array.from({length:6},()=>new LocalD1(dbpath)),stores=dbs.map(db=>new D1RoomStore(db));
 const epoch=1000000,serverClock=()=>epoch+performance.now(),budgetMode=process.env.EKART_BUDGET_PHASE==='1',retainedMode=budgetMode||process.env.EKART_RETAINED_PHASE==='1',protectedMode=retainedMode||process.env.EKART_FRESH_PHASE==='1';
 const freshnessKey=protectedMode?crypto.getRandomValues(new Uint8Array(32)):null;
 const servers=stores.map(store=>localHttp(new PollingDriver({store,AuthorityRoom:PortableRoom,createKart:staticPhysics.createKart,clock:serverClock,admissionRequired:protectedMode,freshnessKey,...(retainedMode?{retentionLimits:{}}:{}),...(budgetMode?{budgetLimits:{}}:{})}),retainedMode?{ingressLimits:{},clock:serverClock}:{}));
 const urls=await Promise.all(servers.map(s=>s.listen())),offsets=[-93,51,930,-411,802,7],sessions=[],clients=[],lost=new Set();
 const sleep=ms=>new Promise(r=>setTimeout(r,ms));
 const clock=i=>performance.now()+offsets[i]+1000;
 const packet=async(i,p)=>{
  if(protectedMode&&['create','join','reconnect'].includes(p.type))p={...p,operationKey:newOperationKey(),...(p.type==='reconnect'?{expectedLease:sessions[i].lease}:{})};
  if(retainedMode&&p.type==='create'){const g=await fetchPoll(urls[i])({protocol:P,...p,type:'prepare-create'},1000);assert.equal(g.status,200);p={...p,grant:g.data.grant};}
  // A 409 explicitly means CAS did not commit. The test harness may retry
  // only that known-safe failure on explicit reconnect, never ambiguous loss.
  for(let n=0;n<4;n++){
   const t0=clock(i),r=await fetchPoll(urls[i])({protocol:P,...p},1000),t1=clock(i);
   if(p.type==='reconnect'&&r.status===409&&n<3){await sleep(35+11*i+20*n);continue;}
   assert.equal(r.status,200);return {data:r.data,t0,t1};
  }
 };
 try{
  const h=await packet(0,{type:'create',nick:'Phase 0',config:{hp:9,dir:1,track:'kirov',physics:'fidelity-v1',initial:{soc:50,remaining:70}}}),code=h.data.room.code;sessions.push(h.data);
  for(let i=1;i<6;i++)sessions.push((await packet(i,{type:'join',nick:'Phase '+i,code})).data);
  const who=i=>({code,token:sessions[i].token,lease:sessions[i].lease});
  for(let i=0;i<6;i++)await packet(i,{type:'ready',...who(i),ready:true});
  const started=await packet(0,{type:'start',...who(0)});const green=started.data.room.startAt;
  // Reconnect all callers to capture fresh start/phase and different device offsets.
  for(let i=0;i<6;i++){
   const rec=await packet(i,{type:'reconnect',code,token:sessions[i].token});sessions[i]=rec.data;
   const request=async(body,timeout)=>{
    const n=body.input?.seq??0;
    await sleep(2+((i*5+n*3)%11)); // local test injecting asymmetric one-way delay
    const r=await fetchPoll(urls[i])(body,Math.max(1,timeout-13));
    if(r.status===200&&n===2&&(i===1||i===4)&&!lost.has(i)){lost.add(i);throw Error('lost committed response');}
    await sleep(1+((i+n*7)%7));return r;
   };
   const c=new PollClient({request,clock:()=>clock(i)});c.attach(rec.data,rec.t0,rec.t1);clients.push(c);
  }
  // Run after green with live real monotonic timing, no synthetic advance.
  await sleep(Math.max(0,green-serverClock()+20));
  if(protectedMode)for(let i=0;i<6;i++){
   // Admission ticket issued before the five-second countdown is expired.
   // An authenticated no-input poll refreshes it without any gas.
   const r=await packet(i,{type:'poll',...who(i)});
   clients[i].attach({...sessions[i],...r.data},r.t0,r.t1);
  }
  for(const [i,c] of clients.entries())c.nextAt=c.phase.next(clock(i),i,green);
  const firstSlotTimes=clients.map((c,i)=>c.nextAt+c.phase.offset); // server-domain planned phases
  const startedAt=performance.now(),duration=4400,recoveries=Array(6).fill(0);
  await Promise.all(clients.map(async(c,i)=>{
   const deadline=startedAt+duration;while(performance.now()<deadline){
    if(c.state==='reconnect_required'){const rec=await packet(i,{type:'reconnect',code,token:sessions[i].token});sessions[i]=rec.data;c.attach(rec.data,rec.t0,rec.t1);recoveries[i]++;continue;}
    if(c.state!=='active')break;
    if(!c.due()){await sleep(Math.max(1,Math.min(20,c.nextAt-clock(i))));continue;}
    await c.poll({gas:true,brake:false,steer:Math.sin(i)*.1,reverse:false});
   }
  }));
  assert.equal(lost.size,2);
  // Reconcile after last potentially ambiguous response. Reconnection clears
  // queued inputs and returns the persisted ack rather than inventing one.
  for(let i=0;i<6;i++){const rec=await packet(i,{type:'reconnect',code,token:sessions[i].token});sessions[i]=rec.data;clients[i].attach(rec.data,rec.t0,rec.t1);}
  assert.ok(clients.every(c=>c.stats.acked>=3&&c.seq>=c.stats.acked));
  const stored=(await stores[0].read(code)).state;
  assert.deepEqual(stored.players.map(p=>p.seq),clients.map(c=>c.seq-1));assert.ok(stored.tick>0);
  assert.ok(stored.players.every(p=>p.kart.dynamic.every(Number.isFinite)));
  // Reconnect a live client and reject a poll using its prior lease. Remaining
  // drivers and persisted lap/sequence state must not be reset.
  const prior=sessions[1],rec=await packet(1,{type:'reconnect',code,token:prior.token});
  clients[1].attach(rec.data,rec.t0,rec.t1);assert.equal(clients[1].seq,stored.players[1].seq+1);
  assert.notEqual(prior.lease,rec.data.lease);const rejected=await fetchPoll(urls[1])({protocol:P,type:'poll',code,token:prior.token,lease:prior.lease,input:input(999)},500);assert.equal(rejected.status,400);
  const currentRow=await stores[0].read(code),current=currentRow.state;if(budgetMode){assert.equal(current.retention.budget.units,18016);assert.equal(currentRow.rev+clients[1].budget.remainingMutations,18000);}
  assert.deepEqual(current.players.map(p=>p.seq),stored.players.map(p=>p.seq));
  if(retainedMode)assert.equal(Object.keys(current.retention.rates).length,6);
  console.log({phaseClients:6,protectedMode,retainedMode,budgetMode,elapsedMs:performance.now()-startedAt,acknowledged:clients.map(c=>c.stats.acked),duplicates:clients.reduce((n,c)=>n+c.stats.duplicates,0),requests:clients.reduce((n,c)=>n+c.stats.requests,0),retryCount:clients.reduce((n,c)=>n+c.stats.retries,0),recoveries,offsetUncertainty:clients.map(c=>c.phase.uncertainty),conflicts:stores.reduce((n,s)=>n+s.conflicts,0),plannedPhases:firstSlotTimes.map(t=>Math.round((t-green)%200))});
 }finally{await Promise.all(servers.map(s=>s.close()));dbs.forEach(db=>db.close());}
});
test.after(()=>rmSync(temp,{recursive:true,force:true}));
