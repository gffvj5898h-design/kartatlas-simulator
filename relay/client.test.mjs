import test from 'node:test';
import assert from 'node:assert/strict';
import {WebSocket} from 'ws';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {createRelay} from './server.mjs';
import '../public/authority-client.js';
const origin='https://e-kart.example.test';
const sockets=[];
class Socket extends WebSocket{constructor(url){super(url,{origin});sockets.push(this)}}
const store=()=>{const m=new Map();return {getItem:k=>m.get(k),setItem:(k,v)=>m.set(k,v),removeItem:k=>m.delete(k)}};
function until(f,timeout=2000){return new Promise((resolve,reject)=>{let started=Date.now();const run=()=>{if(f())return resolve();if(Date.now()-started>timeout)return reject(Error('timeout'));setTimeout(run,10)};run()})}
test('browser transport adapter creates, joins, reads server pose, resumes same slot without queued inputs',async()=>{
 let t=1000;const r=createRelay({origins:[origin],clock:()=>t,tickMs:15}),addr=await r.listen(),url='ws://127.0.0.1:'+addr.port+'/race-v1';
 const cfg={track:'kirov',hp:6,dir:1};
 const storageA=store(),storageB=store(),A=globalThis.EkartAuthorityClient.create(url,{Socket,storage:storageA,now:()=>t}),B=globalThis.EkartAuthorityClient.create(url,{Socket,storage:storageB,now:()=>t});
 try{
  A.create('Roman',cfg);await until(()=>A.connected&&A.room);
  B.join('Friend',A.room.code);await until(()=>B.connected&&A.room.players.length===2);
  assert.notEqual(A.id,B.id);A.start();await until(()=>A.room.startAt&&B.room.startAt);
  t=A.room.startAt+1;
  for(let i=0;i<12;i++){
   A.sendInput({gas:true,steer:0});t+=50;await until(()=>A.room.serverNow===t);
  }
  assert.ok(A.state.v>0);assert.ok(B.positions().length===1);
  const id=B.id,startAt=B.room.startAt,slot=B.room.players.find(p=>p.id===id).slot;
  // Simulate reload by a fresh transport instance with the same tab storage.
  const C=globalThis.EkartAuthorityClient.create(url,{Socket,storage:storageB,now:()=>t});
  assert.equal(C.resume(),true);await until(()=>C.connected&&C.id===id);
  assert.equal(C.room.startAt,startAt);assert.equal(C.room.players.find(p=>p.id===id).slot,slot);
  await until(()=>!B.connected);await new Promise(r=>setTimeout(r,370));assert.ok(C.connected&&!B.connected);
  C.leave();
 }finally{A.leave();B.leave();for(const s of sockets)s.terminate();await r.close()}
});

test('real two-client demo invitation is same-origin and resumes exact slot before common start',async()=>{
 let t=1000;const r=createRelay({origins:[origin],clock:()=>t,tickMs:15}),addr=await r.listen(),url='ws://127.0.0.1:'+addr.port+'/race-v1';
 const storageA=store(),storageB=store(),A=globalThis.EkartAuthorityClient.create(url,{Socket,storage:storageA,now:()=>t}),B=globalThis.EkartAuthorityClient.create(url,{Socket,storage:storageB,now:()=>t});
 let C=null;try{
  A.create('Host',{track:'kirov',layout_revision:'legacy',hp:9,dir:1});await until(()=>A.connected&&A.room);
  B.join('Guest',A.room.code);await until(()=>B.connected&&A.room.players.length===2);
  assert.equal(B.canResume(A.room.code),true);assert.equal(B.canResume('AABBCCDD'),false);
  const oldId=B.id,oldSlot=B.room.players.find(p=>p.id===oldId).slot;
  const calls=[],status={textContent:''},ctx=vm.createContext({URL,client:B,document:{getElementById:()=>status,currentScript:{src:origin+'/authority-game.js?v=105'}},location:{origin,replace:u=>calls.push(u)}});
  vm.runInContext(readFileSync(new URL('../public/authority-game.js',import.meta.url),'utf8')+`
   function onlineTrack(){return 'kirov'}function onlineRevision(){return 'legacy'}
   authorityClient=client;this.same=ensureAuthorityCourse(client.room);this.invite=authorityRoomURL(location.origin,client.room);
   this.invalid=ensureAuthorityCourse({...client.room,config:{track:'kazan-v3',layout_revision:'wide'}});
  `,ctx);
  assert.equal(ctx.same,true);assert.equal(ctx.invalid,false);assert.equal(calls.length,0);
  const u=ctx.invite;assert.equal(u.origin,origin);assert.equal(u.searchParams.get('track'),'kirov');assert.equal(u.searchParams.get('authorityRoom'),A.room.code);assert.equal(u.searchParams.has('layout'),false);
  assert.ok(!u.href.includes(JSON.parse(storageB.getItem('ekart-authority-tab-v1')).token));
  C=globalThis.EkartAuthorityClient.create(url,{Socket,storage:storageB,now:()=>t});assert.equal(C.resume(),true);
  await until(()=>C.connected&&C.id===oldId&&!B.connected);
  assert.equal(C.room.players.length,2);assert.equal(C.room.players.find(p=>p.id===oldId).slot,oldSlot);assert.equal(A.room.players.length,2);
  A.start();await until(()=>A.room.startAt&&C.room.startAt);
  assert.equal(A.room.startAt,C.room.startAt);assert.equal(C.room.config.layout_revision,'legacy');
 }finally{A.leave();B.leave();C?.leave();for(const s of sockets)s.terminate();await r.close()}
});
test('ready-capable real clients block premature start during reconnect and hidden/welcome page, then start on exact restored slot',async()=>{
 let t=1000;const r=createRelay({origins:[origin],clock:()=>t,tickMs:15}),addr=await r.listen(),url='ws://127.0.0.1:'+addr.port+'/race-v1';
 const storageA=store(),storageB=store(),opt={Socket,now:()=>t,requireReady:true},A=globalThis.EkartAuthorityClient.create(url,{...opt,storage:storageA}),B=globalThis.EkartAuthorityClient.create(url,{...opt,storage:storageB});
 let C=null;const errors=[];A.listen({error:m=>errors.push(m)});
 try{
  A.create('Host',{track:'kirov',layout_revision:'legacy',hp:9,dir:1});await until(()=>A.connected&&A.room);
  B.join('Guest',A.room.code);await until(()=>B.connected&&A.room.players.length===2);
  assert.ok(A.room.players.every(p=>p.ready===false));
  A.setReady(true);await until(()=>A.room.players.find(p=>p.id===A.id).ready);
  A.start();await until(()=>errors.includes('drivers are not ready'));assert.equal(A.room.startAt,null);
  const oldId=B.id,oldSlot=B.room.players.find(p=>p.id===oldId).slot;
  // Same tab navigated; reconnect rotates lease and resets readiness.
  C=globalThis.EkartAuthorityClient.create(url,{...opt,storage:storageB});assert.equal(C.resume(),true);
  await until(()=>C.connected&&C.id===oldId&&!B.connected);
  assert.equal(C.room.players.find(p=>p.id===oldId).slot,oldSlot);assert.equal(C.room.players.find(p=>p.id===oldId).ready,false);
  const overlay={hidden:false},doc={hidden:false,getElementById:()=>overlay,currentScript:{src:origin+'/authority-game.js?v=106'}},ctx=vm.createContext({URL,client:C,document:doc});
  vm.runInContext(readFileSync(new URL('../public/authority-game.js',import.meta.url),'utf8')+`
   let state='menu',course='kirov',layout='wide';function onlineTrack(){return course}function onlineRevision(){return layout}
   authorityClient=client;this.tick=()=>updateAuthorityReady(client.room);this.selectCourse=()=>{course='kirov';layout='legacy'};
  `,ctx);
  ctx.tick();assert.equal(C.room.players.find(p=>p.id===oldId).ready,false);
  ctx.selectCourse();ctx.tick();assert.equal(C.room.players.find(p=>p.id===oldId).ready,false);
  overlay.hidden=true;ctx.tick();await until(()=>A.room.players.find(p=>p.id===oldId).ready===true);
  doc.hidden=true;ctx.tick();await until(()=>A.room.players.find(p=>p.id===oldId).ready===false);
  A.start();await until(()=>errors.filter(m=>m==='drivers are not ready').length===2);assert.equal(A.room.startAt,null);
  doc.hidden=false;ctx.tick();await until(()=>A.room.players.every(p=>p.ready===true));
  A.start();await until(()=>A.room.startAt&&C.room.startAt);assert.equal(A.room.startAt,C.room.startAt);assert.equal(A.room.players.length,2);
  assert.equal(C.setReady(false),false);
 }finally{A.leave();B.leave();C?.leave();for(const s of sockets)s.terminate();await r.close()}
});

test('actual relay lobby expires: client abandons dead token without retries and can create again',async()=>{
 let time=100000;
 const r=createRelay({origins:[origin],tickMs:20,clock:()=>time}),addr=await r.listen(),url='ws://127.0.0.1:'+addr.port+'/race-v1';
 const storage=store(),timers=[],messages=[],client=globalThis.EkartAuthorityClient.create(url,{Socket,storage,schedule:(fn,ms)=>{timers.push({fn,ms});return timers.length},cancel:()=>{}});
 client.listen({error:m=>messages.push(m)});
 try{
  client.create('Host',{hp:6,dir:1,track:'kirov',layout_revision:'legacy'});
  await until(()=>client.connected);const old=client.room.code;assert.equal(client.hasSaved,true);
  time+=5*60e3+1;
  await until(()=>!client.hasSaved&&!client.connected&&client.room===null);
  assert.equal(timers.length,0);assert.match(messages.at(-1),/Комната закрыта/);
  client.create('Host',{hp:6,dir:1,track:'kirov',layout_revision:'legacy'});
  await until(()=>client.connected);assert.notEqual(client.room.code,old);
 }finally{client.leave();for(const s of sockets)s.terminate();await r.close()}
});

test('actual two clients: a silent but open transport recovers its exact seat without a duplicate',async()=>{
 const r=createRelay({origins:[origin],tickMs:20}),addr=await r.listen(),url='ws://127.0.0.1:'+addr.port+'/race-v1';
 let mute=false,offset=0;const transports=[];
 class MutedSocket extends WebSocket{
  constructor(u){super(u,{origin});transports.push(this)}
  addEventListener(type,fn,...args){if(type==='message'){const thisSocket=this;return super.addEventListener(type,e=>{if(!(mute&&thisSocket===transports[0]))fn(e)},...args)}return super.addEventListener(type,fn,...args)}
 }
 const a=globalThis.EkartAuthorityClient.create(url,{Socket:MutedSocket,storage:store(),now:()=>Date.now()+offset});
 const b=globalThis.EkartAuthorityClient.create(url,{Socket,storage:store()});
 try{
  a.create('Host',{hp:6,dir:1,track:'kirov',layout_revision:'legacy'});await until(()=>a.connected);
  b.join('Guest',a.room.code);await until(()=>b.connected&&a.room.players.length===2);
  const old=a.id,slot=a.room.players.find(p=>p.id===old).slot;
  mute=true;offset=4700;assert.equal(transports[0].readyState,1);assert.equal(a.healthCheck(),true);
  assert.equal(a.connected,false);await until(()=>a.connected&&transports.length===2);
  await until(()=>b.room.players.every(p=>p.connected));
  assert.equal(a.id,old);assert.equal(a.room.players.find(p=>p.id===old).slot,slot);assert.equal(a.room.players.length,2);
  assert.equal(a.start(),true);await until(()=>a.room.startAt&&b.room.startAt);assert.equal(a.room.startAt,b.room.startAt);
 }finally{a.leave();b.leave();for(const s of [...sockets,...transports])s.terminate();await r.close()}
});
