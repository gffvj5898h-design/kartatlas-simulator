import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync as read} from 'node:fs';
const html=read('public/index.html','utf8');
const cut=(a,b)=>{const i=html.indexOf(a),j=html.indexOf(b,i);assert.ok(i>=0&&j>=0,a);return html.slice(i,j)};
const options=cut('function selectedRaceLaps(', 'function longRaceResult(');
const result=cut('function longRaceResult(', 'function recentLapData(');
const pure=new Function(options+'return selectedRaceLaps')();
test('race distance is latched only for offline regular races; invalid values and other modes retain 3',()=>{
 for(const n of [3,5,10])assert.equal(pure(String(n),{race:true,weekend:false,online:false}),n);
 for(const flags of [{race:false},{weekend:true},{online:true},{preview:true}])
  assert.equal(pure('10',{race:true,weekend:false,online:false,...flags}),3);
 for(const n of [0,4,11,'bad',null])assert.equal(pure(n,{race:true,weekend:false,online:false}),3);
 assert.match(html,/init\(\);activeRaceLaps=selectedRaceLaps\(\$\('raceDistance'\).value/);
 assert.match(html,/function init\(\).*activeRaceLaps=3;/);
});
function fixture(distance,online=false,contact=false){
 const c=vm.createContext({distance,online,contact,window:{EkartTelemetry:{save(){}}},Math});
 vm.runInContext(`
 let race=true,contactMode=contact,onlineRace=online,weekendSession=null,activeRaceLaps=distance,state='go',ready=0,dir=1,N=100,t=0,total=0,progress=0,op=0,recTick=0,startTractionLock=0,x=0,z=0,a=0,camA=0,laps=[],onlineLapWallStart=0,onlineFinishText='',onlineInterrupted=false,stops=0,pack=[],opTicks=0,finishTime=null;
 const min=Math.min,max=Math.max,clock=t=>t.toFixed(3);
 const $=()=>({textContent:'result'});
 function at(p){return [p,0]}function drive(dt){x+=dt*5}function diff(a){return a}
 function advancePack(){throw Error('not in fixture')}function driveRival(dt){op+=dt*5.2;opTicks++}function packContacts(){}function ekTLog(){}function sample(){}function record(){}function stageRankedLap(){}function renderRecentLaps(){}function msg(){}function finalRaceActive(){return false}
 function stop(){stops++;state='finish';finishTime=total;}function paintOnlineFinish(){}function onlinePublish(){}
 `+cut('function physics(dt){','const map=$')+'\n'+result+'\n'+cut('function packPlace(){','// A spline-following rival')+`
 this.run=(code)=>eval(code);
 `,c);
 return {run:code=>c.run(code)};
}
test('real controller finish boundary: no premature player or solo rival stopping at third lap',()=>{
 for(const distance of [3,5,10]){
  const h=fixture(distance);
  h.run('for(let i=0;i<180*(20*distance+1)&&state==="go";i++)physics(1/180)');
  assert.equal(h.run('laps.length'),distance);assert.equal(h.run('stops'),1);assert.ok(Math.abs(h.run('finishTime')-20*distance)<.101);
  assert.ok(h.run('op>=distance*N'));
  assert.ok(Math.abs(h.run('opTicks/180')-distance*100/5.2)<.01);
 }
});
test('online finish explicitly remains three even if a stale local selection is present',()=>{
 const h=fixture(10,true);
 h.run('for(let i=0;i<180*61&&state==="go";i++)physics(1/180)');
 assert.equal(h.run('laps.length'),3);assert.equal(h.run('stops'),1);
});
test('contact classification reports actual finish times and unfinished rivals, not fabricated finishes',()=>{
 const h=fixture(10,false,true);
 h.run('laps=Array(10).fill(20);progress=1000;total=200;pack=[{index:0,p:1000,finish:195},{index:1,p:1000,finish:191},{index:2,p:934,finish:0},{index:3,p:845,finish:0}]');
 assert.equal(h.run('packPlace()'),3);
 const r=h.run('longRaceResult()');
 assert.match(r,/1\. Бот 2 · 191\.000\n2\. Бот 1 · 195\.000\n3\. Вы · 200\.000 · 10 кругов\n4\. Бот 3 · 9 \/ 10 · ещё на трассе\n5\. Бот 4 · 8 \/ 10 · ещё на трассе/);
});
test('long races are excluded from existing records and upload; archive key and HUD explicitly scoped',()=>{
 assert.match(html,/function record\(n\)\{\s+if\(n&&typeof activeRaceLaps==='number'&&activeRaceLaps>3\)return/);
 assert.match(html,/if\(typeof activeRaceLaps==='number'&&activeRaceLaps>3\).*Длинная гонка.*return;/);
 assert.match(html,/function queueRun\(data,owner\)\{\s+if\(\[5,10\].includes\(data.raceDistance\)\|\|data.tuning\)return/);
 assert.match(html,/longRaceKey=key\+'-long-race-v1'/);
 assert.match(html,/driverSave.hidden=remoteShown\|\|\[5,10\].includes\(data.raceDistance\)/);
 assert.match(html,/race\?min\(activeRaceLaps,laps.length\+1\)\+' \/ '\+activeRaceLaps/);
 assert.match(read('public/sw.js','utf8'),/race-distance1/);
});
