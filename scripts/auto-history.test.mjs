import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const html=readFileSync('public/index.html','utf8');
const scripts=[...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(x=>x[1]);
for(const [i,s] of scripts.entries())new vm.Script(s,{filename:'index:inline:'+i});
const telemetry=scripts.find(x=>x.includes('const limit=18000'));
const welcome=readFileSync('public/welcome.js','utf8');
const tick=()=>new Promise(r=>setImmediate(r));
function rig(storage=new Map(),initial=null){
 let profile=initial, fail=false, blocked=null, calls=[], events={}, els={};
 const el=id=>{if(els[id])return els[id];const classes=new Set();return els[id]={hidden:id==='welcomeProfileForm',value:'',classList:{add(...names){names.forEach(n=>classes.add(n))},remove(...names){names.forEach(n=>classes.delete(n))},contains(name){return classes.has(name)}},addEventListener(name,fn){this["on"+name]=fn},setAttribute(){},focus(){},querySelectorAll:()=>[]}};
 const win={addEventListener:(name,f)=>events[name]=f,dispatchEvent:e=>events[e.type]?.(e)};
 const ctx={kirovPowerRevision:()=>false,limiterDisabled:()=>false,window:win,CustomEvent:class{constructor(type,{detail}){Object.assign(this,{type,detail})}},
 document:{getElementById:el,body:el('body'),addEventListener(){}},
 URLSearchParams,location:{search:''},setTimeout:f=>f(),
 localStorage:{getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v)},
 fetch:async(path,init)=>{
  if(path==='/api/profile')return Response.json(profile||{signedIn:false});
  if(path==='/api/register'||path==='/api/login'){
   calls.push({path,body:JSON.parse(init.body)});profile={signedIn:true,nickname:'Роман',syncKey:'roman'};return Response.json(profile);
  }
  calls.push({path,owner:init.headers['X-Ekart-Run-Owner'],data:JSON.parse(init.body)});
  const wait=blocked;if(wait)await wait;if(fail)throw Error('offline');return Response.json({ok:true});
 }};
 win.matchMedia=()=>({matches:true});win.EkartAnthem={welcome(){return true}};
 vm.createContext(ctx);vm.runInContext(telemetry,ctx);vm.runInContext(welcome,ctx);
 const t=win.EkartTelemetry;
 return {els,el,calls,events,setProfile:v=>profile=v,fail:v=>fail=v,block:v=>blocked=v,run(finished,start=true){
  if(start){t.begin(6,1,false);t.sample(0,0,0,0,0,0,0,0,1,0)}
  t.sample(finished?2:1,1,1,2,0,1,0,0,1,0,true);t.save(finished);
 }};
}
test('guest can play and saves locally without uploading; PIN form changes the starter to My runs',async()=>{
 const store=new Map(),r=rig(store);await tick();
 r.run(false);await tick();assert.equal(r.calls.length,0);assert.ok(store.has('ek-telemetry-v1'));
 r.el('welcomeProfileToggle').onclick();assert.equal(r.el('welcomeProfileForm').hidden,false);
 r.el('welcomeNick').value='Роман';r.el('welcomePin').value='012345';
 await r.el('welcomeProfileForm').onsubmit({preventDefault(){},submitter:{value:'register'}});
 assert.equal(r.calls[0].path,'/api/register');assert.equal(r.el('welcomePin').value,'');
 assert.equal(r.el('welcomeCabinet').hidden,false);assert.match(r.el('welcomeCabinet').textContent,/Роман/);
 r.el('welcomeGo').onclick();assert.equal(r.el('ekWelcome').hidden,true);
 r.run(false);await tick();r.run(true,false);await tick();
 assert.deepEqual(r.calls.slice(1).map(x=>[x.owner,x.data.finished]),[['roman',false],['roman',true]]);
 assert.equal(r.calls[1].data.stamp,r.calls[2].data.stamp);
});
test('offline run retries after reload only under the same driver',async()=>{
 const store=new Map(),p={signedIn:true,nickname:'Роман',syncKey:'roman'},r=rig(store,p);await tick();
 r.fail(true);r.run(true);await tick();
 assert.equal(JSON.parse(store.get('ek-telemetry-outbox-v1')).length,1);
 const second=rig(store,{...p,syncKey:'another'});await tick();assert.equal(second.calls.length,0);
 const third=rig(store,p);await tick();assert.equal(third.calls[0].owner,'roman');
 assert.equal(JSON.parse(store.get('ek-telemetry-outbox-v1')).length,0);
});

test('a signed-in Kirov run keeps its starting driver in the local archive and not in the server payload',async()=>{
 const store=new Map(),p={signedIn:true,nickname:'Роман',syncKey:'roman'},r=rig(store,p);await tick();
 r.run(true);await tick();
 const data=JSON.parse(store.get('ek-telemetry-v1'));
 assert.equal(data.ownerKey,'roman');
 assert.equal(r.calls[0].owner,'roman');
 assert.equal(Object.hasOwn(r.calls[0].data,'ownerKey'),false);
});

test('online reconnect rechecks profile and flushes the saved run without reloading the page',async()=>{
 const store=new Map(),p={signedIn:true,nickname:'Роман',syncKey:'roman'},r=rig(store,p);await tick();
 r.fail(true);r.run(true);await tick();assert.equal(r.calls.length,1);
 r.fail(false);r.setProfile({...p,syncKey:'another'});r.events.online();await tick();
 assert.equal(r.calls.length,1);assert.equal(JSON.parse(store.get('ek-telemetry-outbox-v1')).length,1);
 r.setProfile(p);r.events.online();await tick();assert.equal(r.calls.length,2);
 assert.equal(r.calls[1].owner,'roman');assert.equal(JSON.parse(store.get('ek-telemetry-outbox-v1')).length,0);
});

test('a reconnect arriving while a failed sync is in flight is not swallowed',async()=>{
 const store=new Map(),p={signedIn:true,nickname:'Роман',syncKey:'roman'},r=rig(store,p);await tick();
 let release;r.block(new Promise(resolve=>release=resolve));r.fail(true);r.run(true);await tick();assert.equal(r.calls.length,1);
 r.events.online();await tick();r.block(null);release();await tick();
 assert.equal(r.calls.length,2);await tick();assert.equal(r.calls.length,2,'no perpetual retries while offline');
 r.fail(false);r.events.online();await tick();assert.equal(r.calls.length,3);
 assert.equal(JSON.parse(store.get('ek-telemetry-outbox-v1')).length,0);
});
