import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const html=readFileSync('public/index.html','utf8');
const section=(a,b)=>{const i=html.indexOf(a),j=html.indexOf(b,i);assert.ok(i>=0&&j>i);return html.slice(i,j)};
const assignment=section('driverSave.hidden=remoteShown',';driverStatus.textContent=remoteShown');
const funcs=section('function localStatusFor(data,owner){','async function flushQueue(){')+section('async function saveToDriver(data){','function stats(r){');
const base={stamp:1,finished:true,rows:[[0],[1]],track:'kirov',physics_revision:'stable',play:'offline'};
const denied=[
 {chassisRevision:'contact3d-v2',physics_revision:'kirov-contact3d-v2'},
 {physics_revision:'fidelity-v1'},
 {track:'paris-beta'},
 {raceDistance:10},
 {rollingStart:true},
 {tuning:{}},
 {boosted:true},
 {layout:3,ownerKey:'p',width:'wide',kart_id:'x',play:'online'},
 {layout:3,ownerKey:'p',width:'wide'},
 {layout:3,ownerKey:'other',width:'wide',kart_id:'x'},
 {track:'shikana',ownerKey:'other'}
];
function context(data,driver={syncKey:'p'},remoteShown=false){
 const c=vm.createContext({data,driver,remoteShown,driverSave:{hidden:false},driverStatus:{},syncErrors:new Map(),outbox:new Map(),synced:new Map(),shown:null,persistQueue(){},flushQueue(){c.flushed++},flushed:0});
 vm.runInContext(funcs+'\n'+assignment,c);return c;
}
test('local-only telemetry cannot display misleading save button or enqueue a remote upload',async()=>{
 for(const delta of denied){
  const c=context({...base,...delta});
  assert.equal(c.driverSave.hidden,true,JSON.stringify(delta));
  vm.runInContext('queueRun(data,driver.syncKey)',c);
  assert.equal(c.outbox.size,0);
  await vm.runInContext('saveToDriver(data)',c);
  assert.equal(c.outbox.size,0);
  assert.equal(c.flushed,0);
  assert.ok(c.driverStatus.textContent,JSON.stringify(delta));
 }
});
test('local record remains local even while signed out; normal and eligible Kazan runs still save',async()=>{
 const c=context({...base,...denied[0]},null);
 await vm.runInContext('saveToDriver(data)',c);
 assert.match(c.driverStatus.textContent,/на устройстве/);
 assert.equal(c.flushed,0);
 for(const data of [base,{...base,layout:3,ownerKey:'p',width:'wide',kart_id:'sport',boosted:true}]){
  const c=context(data);
  assert.equal(c.driverSave.hidden,false);
  await vm.runInContext('saveToDriver(data)',c);assert.equal(c.outbox.size,1);
 }
 assert.equal(context(base,{syncKey:'p'},true).driverSave.hidden,true);
});

test('ordinary signed run cannot be assigned to a different profile, including queued older archives',async()=>{
 const c=context({...base,ownerKey:'first'},{syncKey:'second'});
 assert.equal(c.driverSave.hidden,true);
 await vm.runInContext('saveToDriver(data)',c);assert.equal(c.outbox.size,0);assert.equal(c.flushed,0);
 vm.runInContext('queueRun(data,driver.syncKey)',c);assert.equal(c.outbox.size,0);
 const d=context(base,{syncKey:'second'});
 const old={data:base,owner:'first',revision:'true:1:0'};
 d.outbox.set(base.stamp,old);
 await vm.runInContext('saveToDriver(data)',d);
 assert.equal(d.outbox.get(base.stamp),old);assert.equal(d.flushed,0);
});
