import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {webcrypto} from 'node:crypto';
import {readFileSync} from 'node:fs';
const js=readFileSync('public/online.js','utf8'),html=readFileSync('public/index.html','utf8');
test('saved tab session rotates, restores lobby/slot, and explicit leave erases it',async()=>{
 const mem=new Map(),storage={getItem:k=>mem.get(k),setItem:(k,v)=>mem.set(k,v),removeItem:k=>mem.delete(k)};
 const old='d'.repeat(48),room={code:'ABCD1234',config:{track:'kirov',layout_revision:'legacy'},host:'me',startAt:null,expiresAt:Date.now()+60000,players:[{id:'me',slot:0}]};
 storage.setItem('ekart-online-tab-v1',JSON.stringify({code:room.code,token:old,track:'kirov',revision:'legacy'}));
 const calls=[],events=[],timers=new Map(),handlers={},w={addEventListener:(k,fn)=>handlers[k]=fn};
 const ctx=vm.createContext({window:w,sessionStorage:storage,crypto:webcrypto,Date,performance,AbortController,setTimeout:(fn,ms)=>{let i=timers.size+1;timers.set(i,{fn,ms});return i},clearTimeout:i=>timers.delete(i),fetch:async(url,opt)=>{
  const body=JSON.parse(opt.body);calls.push(body);
  return new Response(JSON.stringify(body.action==='leave'?{ok:true}:{id:'me',room,server:Date.now()}),{headers:{'Content-Type':'application/json'}});
 }});
 vm.runInContext(js,ctx);w.EkartOnline.listen({room:r=>events.push(r),resumeRace:()=>assert.fail('Lobby must not be race')});
 await w.EkartOnline.restore({track:'kirov',layout_revision:'legacy'});
 assert.equal(calls[0].action,'resume');assert.equal(calls[0].token,old);assert.match(calls[0].nextToken,/^[a-f0-9]{48}$/);
 assert.equal(JSON.parse(storage.getItem('ekart-online-tab-v1')).token,calls[0].nextToken);
 assert.equal(events[0].players[0].slot,0);
 handlers.pagehide();assert.equal(calls.length,1);assert.ok(w.EkartOnline.hasSaved);
 w.EkartOnline.leave();await new Promise(r=>setImmediate(r));assert.equal(calls[1].action,'leave');assert.equal(w.EkartOnline.hasSaved,false);
});
test('network failure retry does not duplicate membership; reload after green explicitly cannot resume driving',()=>{
 assert.match(js,/failures=Math.min\(20,failures\+1\)/);
 assert.match(js,/resumeOnly=!!response.room.startAt/);
 assert.match(js,/if\(resumeOnly\)emit\('resumeRace'/);
 assert.match(js,/if\(room\|\|connecting\|\|saved\(\)\|\|initialSaved\(\)\)/);
 assert.match(html,/state==='go'&&!onlineHidden&&!onlineConnectionFrozen/);
 assert.match(html,/после полной перезагрузки возобновление движения пока не поддерживается/);
 assert.match(html,/if\(!onlineRace\)stop\(\)/);
});

test('five failed polls keep the same session and recovery uses poll, not create/join',async()=>{
 const mem=new Map(),storage={getItem:k=>mem.get(k),setItem:(k,v)=>mem.set(k,v),removeItem:k=>mem.delete(k)};
 const token='e'.repeat(48),room={code:'ABCD1234',config:{track:'kirov',layout_revision:'legacy'},host:'me',startAt:null,expiresAt:Date.now()+60000,players:[{id:'me',slot:0}]};
 const calls=[],status=[],timers=new Map(),w={addEventListener(){}};
 let seq=0,broken=5,disconnected=0;
 vm.runInContext(js,vm.createContext({window:w,sessionStorage:storage,crypto:webcrypto,Date,performance,AbortController,setTimeout:(fn,ms)=>{timers.set(++seq,{fn,ms});return seq},clearTimeout:i=>timers.delete(i),fetch:async(url,opt)=>{
  const body=JSON.parse(opt.body);calls.push(body);
  if(body.action==='poll'&&broken-->0)throw Error('offline');
  return new Response(JSON.stringify(body.action==='create'?{id:'me',token,room,server:Date.now()}:{room,server:Date.now()}),{headers:{'Content-Type':'application/json'}});
 }}));
 w.EkartOnline.listen({connection:n=>status.push(n.failures),disconnect:()=>disconnected++});
 await w.EkartOnline.create({track:'kirov',layout_revision:'legacy',nick:'Host',hp:6,dir:1});
 for(let i=0;i<6;i++){const [key,x]=[...timers.entries()].at(-1);timers.delete(key);await x.fn();}
 assert.deepEqual(status,[0,1,2,3,4,5,0]);assert.equal(disconnected,0);
 assert.equal(calls.filter(c=>c.action==='create').length,1);assert.equal(calls.filter(c=>c.action==='poll'&&c.token===token).length,6);
 assert.equal(w.EkartOnline.room.code,room.code);assert.ok(w.EkartOnline.hasSaved);
});
