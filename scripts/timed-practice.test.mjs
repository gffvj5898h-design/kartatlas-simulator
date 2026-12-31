import test from 'node:test';import assert from 'node:assert/strict';import vm from 'node:vm';import {readFileSync as read} from 'node:fs';
const html=read('public/index.html','utf8');
const cut=(a,b)=>html.slice(html.indexOf(a),html.indexOf(b,html.indexOf(a)));
function harness(duration='540'){
 const elements=new Map(),$=id=>{if(!elements.has(id))elements.set(id,{hidden:true,value:'',textContent:'',style:{}});return elements.get(id)};
 $('timedPracticeDuration').value=duration;
 const ctx=vm.createContext({$,window:{EkartOnline:{},EkartTelemetry:{save(){}}},Math});
 vm.runInContext(`
 let timedPractice=null,race=false,contactMode=false,weekendSession=null,weekendMode=false,onlineRace=false,onlineStart=null,demo=false,lensEdit=false,state='go',ready=0,cut=0,penalty=0,boostUsed=false,limited=true,falseStart=false;
 let t=0,total=0,progress=0,dir=1,N=100,x=0,z=0,a=0,camA=0,op=0,recTick=0,startTractionLock=0,laps=[],charge=87.5,stops=0,logs=0,finished=false;
 const min=Math.min,max=Math.max,clock=n=>n.toFixed(3),startSequence={result:()=>({kind:falseStart?'false':'valid'})},limiterDisabled=()=>!limited;
 let v=0,steer=0,ekTGas=0,ekTBrake=0;function cancelBoost(){}function resetRig(){}function resetForces(){}function theta(){return 0}function fidelityOn(){return false}
 function at(p){return [p,0]} function drive(dt){x+=dt*5}function diff(a){return a}function sample(){}function ekTLog(){logs++}function advancePack(){throw Error('no bots')}function driveRival(){throw Error('no rivals')}function packContacts(){}function record(){}function finalRaceActive(){return false}function stageRankedLap(){}function renderRecentLaps(){}function msg(){}function comparisonContext(){return {}}function stop(finish){stops++;finished=finish;state='finish'}function onlinePublish(){throw Error('offline')}
 `+cut('function timedPracticeSummary(session){','function recentLapData(times){')+cut('function physics(dt){','const map=$')+cut('function recover(){','function selectSettingsSection(index){')+`
 this.run=(code)=>eval(code);beginTimedPractice();
 `,ctx);return {run:x=>ctx.run(x),$};
}
test('9-minute practice countdown excludes prestart, stops exactly on model clock; no extra completed lap or victory',()=>{
 const h=harness();h.run('ready=1;for(let i=0;i<180;i++)physics(1/180)');assert.equal(h.run('total'),0);
 h.run('ready=0;for(let i=0;i<180*541&&state==="go";i++)physics(1/180)');
 assert.ok(Math.abs(h.run('total')-540)<1e-8);assert.equal(h.run('stops'),1);assert.equal(h.run('finished'),true);
 assert.equal(h.$('title').textContent,'Тренировка завершена · 9 мин');assert.match(h.$('result').textContent,/Полных кругов: 27/);assert.match(h.$('result').textContent,/Заряд на финише: 87.5%/);assert.equal(h.$('timedPracticeLeft').textContent,'ОСТАЛОСЬ 0:00');
});
test('summary excludes standing start and invalid laps; median and spread only clean flying',()=>{
 const h=harness('300');h.run('timedPracticeLap(22);timedPracticeLap(20);cut++;timedPracticeLap(18);timedPracticeLap(21);timedPracticeLap(19);boostUsed=true;timedPracticeLap(17)');
 assert.deepEqual(JSON.parse(h.run('JSON.stringify(timedPracticeSummary(timedPractice))')),{completed:6,cleanFlying:3,best:19,median:20,spread:2,dirty:2});
 h.run('resetTimedPractice()');assert.equal(h.run('timedPractice'),null);assert.equal(h.$('timedPracticeHUD').hidden,true);
});
test('off, invalid duration and other modes never start timer',()=>{
 for(const duration of ['0','123','NaN'])assert.equal(harness(duration).run('timedPractice'),null);
 for(const cmd of ['race=true','contactMode=true','weekendMode=true','weekendSession={} ','onlineRace=true','onlineStart={} ','window.EkartOnline.room={} ','demo={} ','lensEdit={} ']){
  const h=harness('180');h.run('resetTimedPractice();'+cmd+';beginTimedPractice()');assert.equal(h.run('timedPractice'),null,cmd)
 }
 assert.match(html,/recoveryTime=typeof timedPractice!==.undefined.&&timedPractice\?Math.min\(2,Math.max\(0,timedPractice.duration-total\)\):2/);
});
test('menu exposure, cache change and existing online finish condition retained',()=>{
 assert.match(html,/id="timedPracticeDuration"/);assert.match(html,/id="timedPracticeHUD" hidden/);
 assert.match(html,/race=k!==1;[^}]*syncTimedPracticeMenu\(\)/);
 assert.match(html,/if\(weekendSession\?laps.length===weekendApi.stageLength\(weekendState\):\(race\|\|onlineRace\)&&laps.length===\(onlineRace\?3:typeof activeRaceLaps==='number'\?activeRaceLaps:3\)\)/);
 assert.match(read('public/sw.js','utf8'),/kartatlas-apex75-v3/);
});

test('recovery in final second clamps actual clock; preserves incurred penalty, no extra lap',()=>{
 const h=harness('300');h.run('total=299.5;t=17;progress=70;recover()');
 assert.equal(h.run('total'),300);assert.equal(h.run('t'),17.5);assert.equal(h.run('penalty'),2);assert.equal(h.run('cut'),1);assert.equal(h.run('stops'),1);assert.equal(h.run('laps.length'),0);
 assert.match(h.$('result').textContent,/Незавершённый круг не засчитывается/);
});
