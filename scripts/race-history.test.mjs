import test from 'node:test';
import assert from 'node:assert/strict';
import {generateKeyPairSync} from 'node:crypto';
import {AuthorityRoom} from '../relay/room-authority.mjs';
import {createResultSigner} from '../relay/receipt.mjs';
import '../public/race-history.js';
const H=globalThis.EkartRaceHistory;
const storage=()=>{const m=new Map();return {get length(){return m.size},key:i=>[...m.keys()][i]??null,getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,v),removeItem:k=>m.delete(k),snapshot:()=>JSON.stringify([...m])}};
function result(cfg={track:'kirov',hp:6,dir:1}){
 const r=new AuthorityRoom(cfg),a=r.join('Host',10),b=r.join('Guest',11);r.start(a.token,a.lease,12);
 r.leave(a.token,a.lease,13);const x=r.leave(b.token,b.lease,14).result;return {x,a,b};
}
test('real room result saved once per actual participant, unsigned then signed upgrade; not ranked',()=>{
 const {x,a,b}=result(),s=storage(),sig=createResultSigner(generateKeyPairSync('ed25519').privateKey).sign(x);
 assert.deepEqual(H.save(s,x,a.id),{saved:true,error:null});
 assert.deepEqual(H.save(s,x,a.id),{saved:true,error:null});assert.equal(H.load(s).entries.length,1);
 assert.deepEqual(H.save(s,x,a.id,sig),{saved:true,error:null});assert.equal(H.load(s).entries[0].receipt.signature,sig.signature);
 assert.deepEqual(H.save(s,x,b.id,sig),{saved:true,error:null});assert.equal(H.load(s).entries.length,2);
 assert.ok(!s.snapshot().includes(a.token));assert.ok(!s.snapshot().includes(a.lease));
 assert.equal(H.save(s,x,'wrong').saved,false);
});
test('rejects invalid or altered protocol/receipt and preserves stored original',()=>{
 const {x,a}=result(),s=storage(),sig=createResultSigner(generateKeyPairSync('ed25519').privateKey).sign(x);
 H.save(s,x,a.id,sig);const before=s.snapshot();
 for(const bad of [{...x,token:a.token},{...x,config:{...x.config,token:a.token}},{...x,drivers:[{...x.drivers[0],lease:a.lease},x.drivers[1]]},{...x,simulationMs:1},{...x,drivers:[]}])assert.equal(H.save(s,bad,a.id).saved,false);
 assert.equal(H.save(s,x,a.id,{...sig,result:{...x,simulationMs:1}}).saved,false);
 assert.equal(s.snapshot(),before);
});
test('bounded newest 24 results, corrupt or quota-limited storage reports error without overwriting',()=>{
 const {x,a}=result({track:'kazan-v3',layout_revision:'wide',hp:9,dir:-1,kartId:'kazan-sport',physics:'fidelity-v1',initial:{soc:20,remaining:70}}),s=storage();
 for(let i=0;i<30;i++)assert.equal(H.save(s,{...x,raceId:i.toString(16).padStart(32,'0')},a.id).saved,true);
 const entries=H.load(s).entries;assert.equal(entries.length,24);assert.equal(entries[0].result.raceId,(29).toString(16).padStart(32,'0'));assert.equal(s.length,24);
 s.setItem(H.KEY,'broken');assert.ok(H.load(s).error);assert.equal(H.save(s,x,a.id).saved,false);assert.equal(s.getItem(H.KEY),'broken');
 assert.equal(H.save({getItem:()=>null,setItem(){throw Error('quota')}},x,a.id).saved,false);
});
test('fidelity resource metrics survive local history and signed receipt; reject altered resource shape',()=>{
 const r=new AuthorityRoom({track:'kirov',hp:9,dir:1,physics:'fidelity-v1',initial:{soc:50,remaining:70}}),a=r.join('Host',10),b=r.join('Guest',11),start=r.start(a.token,a.lease,12);
 r.advance(start.startAt+100);r.leave(b.token,b.lease,start.startAt+100);
 const x=r.leave(a.token,a.lease,start.startAt+200).result,s=storage(),sig=createResultSigner(generateKeyPairSync('ed25519').privateKey).sign(x);
 assert.equal(H.validResult(x),true);assert.equal(H.save(s,x,a.id,sig).saved,true);
 assert.deepEqual(H.load(s).entries[0].result.drivers[0].resources,x.drivers[0].resources);
 const legacy={...x,drivers:x.drivers.map(({resources,...p})=>p)};assert.equal(H.validResult(legacy),true);
 for(const patch of [{soc:51},{elapsedMs:481000},{batteryWh:500},{lossWh:-1},{secret:a.token}]){
  const bad={...x,drivers:x.drivers.map((p,i)=>i===0?{...p,resources:{...p.resources,terminal:{...p.resources.terminal,...patch}}}:p)};
  assert.equal(H.validResult(bad),false);
 }
});
test('Shikana final protocol uses its own track, not Kazan or Kirov',()=>{
 const {x,a}=result({track:'shikana',hp:9,dir:1,physics:'fidelity-v1',initial:{soc:20,remaining:70}}),s=storage();
 assert.equal(H.save(s,x,a.id).saved,true);assert.equal(H.load(s).entries[0].result.config.track,'shikana');
 assert.equal(x.config.kartId,null);
});
test('Paris beta stays a distinct contact history venue',()=>{
 const {x,a}=result({track:'paris',hp:6,dir:-1}),s=storage();
 assert.equal(H.save(s,x,a.id).saved,true);assert.equal(H.load(s).entries[0].result.config.track,'paris');
});

test('interleaved two-tab writes use distinct participant keys without losing either; legacy stays intact',()=>{
 const {x,a,b}=result({track:'paris',hp:6,dir:1}),s=storage();
 const legacy=result();s.setItem(H.KEY,JSON.stringify({version:1,entries:[{result:legacy.x,meId:legacy.a.id,receipt:null}]}));
 const original=s.setItem;let nested=false;
 s.setItem=(key,val)=>{if(key.startsWith(H.PREFIX)&&!nested){nested=true;assert.equal(H.save(s,x,b.id).saved,true);}original(key,val);};
 assert.equal(H.save(s,x,a.id).saved,true);const all=H.load(s).entries;assert.equal(all.length,3);
 assert.deepEqual(new Set(all.filter(e=>e.result.raceId===x.raceId).map(e=>e.meId)),new Set([a.id,b.id]));
 assert.ok(s.getItem(H.KEY).includes(legacy.x.raceId));assert.equal(s.length,3);
});
