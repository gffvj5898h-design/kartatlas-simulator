import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync,readdirSync} from 'node:fs';
import {webcrypto} from 'node:crypto';
import vm from 'node:vm';
import worker from '../dist/server/index.js';
const origin='https://e-kart.test',source=readFileSync('public/online.js','utf8');
const config={track:'kirov',layout_revision:'legacy',hp:6,dir:1,nick:'Host'};
const makeEnv=()=>{const sq=new DatabaseSync(':memory:');for(const f of readdirSync('drizzle').sort())sq.exec(readFileSync('drizzle/'+f,'utf8'));const bind=(sql,args=[])=>({bind:(...v)=>bind(sql,v),all:async()=>({results:sq.prepare(sql).all(...args)}),first:async()=>sq.prepare(sql).get(...args),run:async()=>({meta:{changes:sq.prepare(sql).run(...args).changes}})});return {sq,DB:{prepare:sql=>bind(sql),batch:async xs=>{sq.exec('BEGIN');try{let result=await Promise.all(xs.map(x=>x.run()));sq.exec('COMMIT');return result}catch(e){sq.exec('ROLLBACK');throw e}}}}};
const request=(e,m)=>worker.fetch(new Request(origin+'/api/online',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify(m)}),e);
const post=async(e,m)=>{const r=await request(e,m);return {status:r.status,...await r.json()}};
function browser(e,mem,drop){
 const calls=[],events=[],timers=new Map(),handlers={},w={addEventListener:(k,fn)=>handlers[k]=fn};
 let n=0;
 vm.runInContext(source,vm.createContext({window:w,sessionStorage:{getItem:k=>mem.get(k),setItem:(k,v)=>mem.set(k,v),removeItem:k=>mem.delete(k)},crypto:webcrypto,Date,performance,AbortController,setTimeout:(fn,ms)=>{timers.set(++n,{fn,ms});return n},clearTimeout:i=>timers.delete(i),fetch:async(url,opt)=>{
 const m=JSON.parse(opt.body);calls.push(m);if(drop?.(m,'before'))throw new TypeError('network');
 const r=await request(e,m);if(drop?.(m,'after'))throw new TypeError('lost committed response');return r;
 }}));
 w.EkartOnline.listen({room:r=>events.push(['room',r]),recovery:m=>events.push(['recovery',m]),error:m=>events.push(['error',m]),resumeRace:r=>events.push(['resume',r]),disconnect:()=>events.push(['disconnect'])});
 return {api:w.EkartOnline,calls,events,handlers,timers};
}
const count=(e,t)=>e.sq.prepare('SELECT COUNT(*) c FROM '+t).get().c;
const reservations=e=>e.sq.prepare('SELECT join_reservations FROM ekart_online_rooms').get().join_reservations;
const daily=e=>e.sq.prepare('SELECT created FROM ekart_online_daily').get()?.created??0;
const snap=e=>[count(e,'ekart_online_rooms'),count(e,'ekart_online_members'),daily(e)];
async function waitFor(fn){for(let i=0;i<80;i++){if(fn())return;await new Promise(r=>setTimeout(r,10))}assert.fail('Asynchronous keepalive leave did not settle')}
test('create committed but HTTP reply lost: recover exact host, no second create or quota; normal poll then leave',async()=>{
 const e=makeEnv(),mem=new Map(),b=browser(e,mem,(m,phase)=>m.action==='create'&&phase==='after');await b.api.create(config);
 assert.deepEqual(b.calls.map(x=>x.action),['create','recoverConnect']);
 assert.deepEqual(snap(e),[1,1,1]);assert.ok(b.api.room);assert.match(b.calls[0].connectToken,/^[a-f0-9]{48}$/);
 assert.equal(JSON.parse(mem.get('ekart-online-tab-v1')).token,b.calls[0].connectToken);assert.equal(mem.has('ekart-online-initial-v1'),false);
 const p=b.api.room.players[0];assert.equal(p.id,b.api.room.host);assert.equal(p.slot,0);assert.equal(JSON.stringify(b.api.room).includes(b.calls[0].connectToken),false);
 const got=await post(e,{action:'poll',code:b.api.room.code,token:b.calls[0].connectToken});assert.equal(got.status,429); // immediate rate limit, proves valid token
 b.api.leave();await waitFor(()=>count(e,'ekart_online_rooms')===0);assert.equal(count(e,'ekart_online_rooms'),0);assert.equal(daily(e),1);assert.equal(b.api.hasSaved,false);
});
test('join committed but response and first recovery both lost: reload restores same guest and reservation',async()=>{
 const e=makeEnv(),host=await post(e,{action:'create',...config}),mem=new Map();const b=browser(e,mem,(m,phase)=>m.action==='join'&&phase==='after'||m.action==='recoverConnect'&&phase==='before');
 await b.api.join({...config,nick:'Guest',code:host.room.code});assert.equal(b.api.room,null);assert.ok(b.api.hasSaved);assert.deepEqual(snap(e),[1,2,1]);assert.equal(reservations(e),2);
 const pending=JSON.parse(mem.get('ekart-online-initial-v1')),r=browser(e,mem);await r.api.restore({track:'kirov',layout_revision:'legacy',code:host.room.code});
 assert.deepEqual(r.calls.map(x=>x.action),['recoverConnect']);assert.ok(r.api.room);assert.deepEqual(snap(e),[1,2,1]);assert.equal(reservations(e),2);
 assert.equal(r.api.room.players.find(p=>p.nick==='Guest').slot,1);assert.equal(JSON.parse(mem.get('ekart-online-tab-v1')).token,pending.token);
 assert.equal(mem.has('ekart-online-initial-v1'),false);
 r.api.leave();await waitFor(()=>count(e,'ekart_online_members')===1);assert.equal(count(e,'ekart_online_members'),1);assert.equal(reservations(e),2);
});
test('recovery cannot see or join other room; wrong token, role, track, code and expired membership rejected',async()=>{
 const e=makeEnv(),ct='d'.repeat(48),host=await post(e,{action:'create',...config,connectToken:ct});assert.equal(host.status,201);
 const req={action:'recoverConnect',intent:'create',track:'kirov',layout_revision:'legacy',token:ct};
 assert.equal((await post(e,{...req,token:'e'.repeat(48)})).status,404);assert.equal((await post(e,{...req,track:'kazan'})).status,409);
 assert.equal((await post(e,{...req,intent:'join',code:host.room.code})).status,409);
 const retry=await post(e,{action:'create',...config,connectToken:ct});assert.equal(retry.status,200);assert.equal(retry.room.code,host.room.code);assert.deepEqual(snap(e),[1,1,1]);assert.equal(JSON.stringify(retry).includes(ct),false);
 e.sq.prepare('UPDATE ekart_online_rooms SET expires_at=1').run();
 assert.equal((await post(e,req)).status,404);assert.equal(daily(e),1);
});
test('network fails before server receives create: recovery does not allocate and explicit exit clears pending',async()=>{
 const e=makeEnv(),mem=new Map(),b=browser(e,mem,(m,phase)=>m.action==='create'&&phase==='before');await b.api.create(config);
 assert.deepEqual(b.calls.map(x=>x.action),['create','recoverConnect']);assert.deepEqual(snap(e),[0,0,0]);assert.equal(b.api.room,null);assert.ok(b.api.hasSaved);
 await b.api.create(config);assert.equal(b.calls.length,2,'no new create while tentative connection exists');
 b.api.leave();await new Promise(r=>setImmediate(r));assert.equal(b.api.hasSaved,false);assert.deepEqual(snap(e),[0,0,0]);
});
test('explicit cancel after lost join response removes proven member, not the host',async()=>{
 const e=makeEnv(),host=await post(e,{action:'create',...config}),mem=new Map(),b=browser(e,mem,(m,phase)=>m.action==='join'&&phase==='after'||m.action==='recoverConnect'&&phase==='before');
 await b.api.join({...config,code:host.room.code,nick:'Guest'});assert.deepEqual(snap(e),[1,2,1]);assert.ok(b.api.hasSaved);
 const fresh=browser(e,mem);fresh.api.leave();await waitFor(()=>count(e,'ekart_online_members')===1);
 assert.deepEqual(fresh.calls.map(x=>x.action),['recoverConnect','leave']);assert.deepEqual(snap(e),[1,1,1]);assert.equal(fresh.api.hasSaved,false);
});
test('duplicate in-flight create shares one code and consumes exactly one daily quota',async()=>{
 const e=makeEnv(),connectToken='c'.repeat(48),m={action:'create',...config,connectToken};
 const pair=await Promise.all([post(e,m),post(e,m)]);
 assert.ok(pair.some(x=>x.status===201));assert.deepEqual(snap(e),[1,1,1]);
 const recovered=await post(e,{action:'recoverConnect',intent:'create',track:'kirov',layout_revision:'legacy',token:connectToken});assert.equal(recovered.status,200);assert.equal(recovered.room.code,pair.find(x=>x.status===201).room.code);
});
test('definitive cap error preserved; no false recovery or pending state when daily quota is exhausted',async()=>{
 const e=makeEnv();
 for(let i=0;i<6;i++){const a=await post(e,{action:'create',...config,nick:'Host'+i});assert.equal(a.status,201);await post(e,{action:'leave',code:a.room.code,token:a.token});}
 const mem=new Map(),b=browser(e,mem);await b.api.create(config);
 assert.deepEqual(b.calls.map(x=>x.action),['create']);assert.equal(b.api.hasSaved,false);assert.equal(b.api.room,null);assert.match(b.events[0][1],/лимит/);assert.deepEqual(snap(e),[0,0,6]);
});
test('two distinct concurrent creates on last daily quota do not permit seventh room or orphan',async()=>{
 const e=makeEnv();
 for(let i=0;i<5;i++){const a=await post(e,{action:'create',...config,nick:'Host'+i});assert.equal(a.status,201);await post(e,{action:'leave',code:a.room.code,token:a.token});}
 const pair=await Promise.all([post(e,{action:'create',...config,connectToken:'a'.repeat(48)}),post(e,{action:'create',...config,connectToken:'b'.repeat(48)})]);
 assert.equal(pair.filter(x=>x.status===201).length,1);assert.deepEqual(snap(e),[1,1,6]);
});
test('simultaneous duplicate guest requests never allocate another membership or reservation',async()=>{
 const e=makeEnv(),a=await post(e,{action:'create',...config}),token='a'.repeat(48),m={action:'join',...config,nick:'Guest',code:a.room.code,connectToken:token};
 const pair=await Promise.all([post(e,m),post(e,m)]);
 assert.ok(pair.some(x=>x.status===201));assert.deepEqual(snap(e),[1,2,1]);assert.equal(reservations(e),2);
});
