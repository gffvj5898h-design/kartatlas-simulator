import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync as read} from 'node:fs';
const ctx=vm.createContext({});
vm.runInContext(read('public/fidelity.js','utf8'),ctx);
const F=ctx.EkartFidelity,html=read('public/index.html','utf8');
const close=(a,b,tol=.0021)=>assert.ok(Math.abs(a-b)<=tol,`${a} vs ${b}`);
const plain=x=>JSON.parse(JSON.stringify(x));
function actual(){
 const pack=F.pack(),log=F.energyLog();
 F.energySample(log,0,pack);
 for(let i=1;i<=360;i++){
  // 12 s traction, 12 s mixed braking/holding, 12 s auxiliary only.
  F.advance(pack,.1,i<=120?2800:i<=240?(i%2?1000:-4000):0);
  if(i%10===0||i===123||i===247)F.energySample(log,i/10,pack);
  if(i===123||i===247)assert.equal(F.energyMarkLap(log,i===123?1:2,i/10),true);
 }
 return {pack,log};
}
test('real pack counters and exact noninteger lap marks reconcile without inferring charge from SOC',()=>{
 const {pack,log}=actual(),full=F.energyView(log),one=F.energyView(log,'1'),two=F.energyView(log,'2'),partial=F.energyView(log,'3');
 assert.equal(F.validEnergyLog(log),true);
 assert.equal(one.duration,12.3);assert.equal(two.duration,12.4);assert.equal(partial.duration,11.3);
 assert.equal(one.complete,true);assert.equal(two.complete,true);assert.equal(partial.complete,false);
 close(full.draw,pack.drawWh,.00051);close(full.traction,pack.mechanicalWh,.00051);close(full.loss,pack.lossWh,.00051);close(full.aux,pack.auxWh,.00051);
 for(const k of ['draw','traction','loss','aux'])close(full[k],one[k]+two[k]+partial[k],.000001);
 assert.equal(partial.traction,0);assert.ok(partial.aux>.1);
 assert.equal(F.energyView(log,'4'),null);
 console.log('actual 36 s resource counter',plain({one,two,partial,full}));
});
test('samples are causal, repeat pause cannot move exact lap mark; corrupted optional data is not invented',()=>{
 const {pack,log}=actual();
 const before=plain(log.laps);
 F.energySample(log,36,pack);assert.deepEqual(plain(log.laps),before);
 assert.equal(F.energyMarkLap(log,3,36.001),false);
 assert.equal(F.energyMarkLap(log,3,36),true);
 assert.equal(F.energyMarkLap(log,3,36),false);
 assert.equal(F.energyAt(log.samples,12.29)[0],12);
 assert.equal(F.energyAt(log.samples,12.3)[0],12.3);
 assert.equal(F.energyAt(log.samples,-.1),null);
 assert.equal(F.validEnergyLog(undefined),false);
 for(const mutate of [x=>x.samples[2][1]+=1,x=>x.samples[3][0]=x.samples[2][0],x=>x.laps[1][1]+=.001,x=>x.laps[0][0]=4,x=>x.samples[0][1]=.003,x=>x.samples[4][3]=-.01]){
  const corrupt=structuredClone(log);mutate(corrupt);assert.equal(F.validEnergyLog(corrupt),false);assert.equal(F.energyView(corrupt),null);
 }
});
test('actual telemetry records boundary before saving/pushing the lap, local-only and old entries lack energy',()=>{
 assert.match(html,/ekTLog\(true\);if\(!onlineRace\)\{\s*window\.EkartTelemetry\?\.completeResourceLap\?\.\(laps\.length\+1,total\);[\s\S]*?EkartTelemetry\?\.save\(false\)[\s\S]*?laps\.push\(lapTime\)/);
 assert.match(html,/current\.fidelityEnergy=fidelityApi\.energyLog\(\)/);
 assert.match(html,/fidelityApi\.energySample\(current\.fidelityEnergy,p\[0\],fidelityPack\)/);
 assert.match(html,/current\?\.fidelityEnergy&&!current\.truncated/);
 assert.match(html,/fidelityEnergy:\{version:1,samples:current\.fidelityEnergy\.samples\.slice\(\),laps:current\.fidelityEnergy\.laps\.slice\(\)\}/);
 assert.match(html,/shownEnergy=data\.physics_revision==='fidelity-v1'&&fidelityApi\.validEnergyLog\(data\.fidelityEnergy\)\?data\.fidelityEnergy:null/);
 assert.match(html,/if\(data.chassisRevision==='contact3d-v2'\|\|data\.physics_revision==='fidelity-v1'\)return;\s*if\(data\.track==='paris-beta'\)return;/);
 assert.match(html,/energy_sample_time_s;pack_draw_wh;traction_wh;pack_loss_wh;aux_wh/);
 assert.match(html,/fidelityApi\.energyAt\(shownEnergy\.samples,p\[0\]\)/);
 assert.match(html,/id="ekTEnergy" hidden/);
});
