import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync as read} from 'node:fs';
const html=read('public/index.html','utf8');
const cut=(a,b)=>{const i=html.indexOf(a),j=html.indexOf(b,i);assert.ok(i>=0&&j>=0);return html.slice(i,j)};
function fixture(){
 const elements=new Map(),storage=new Map();const $=id=>{if(!elements.has(id))elements.set(id,{hidden:true,value:'',textContent:'',firstElementChild:{},dataset:{}});return elements.get(id)};
 $('rollingStartMode').value='rolling';
 const window={EkartOnline:{}};vm.runInNewContext(read('public/start-lights.js','utf8'),{window});
 const env=vm.createContext({window,$,localStorage:{getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,String(v))},Math,performance:{now:()=>0}});
 vm.runInContext(`let isKazan=false,isShikana=false,isParis=false,race=false,contactMode=false,weekendMode=false,weekendSession=null,onlineRace=false,onlineStart=null,gripModel='stable',limited=true,menuTuneEnabled=false,rollingSession=null,state='menu',demo=null,lensEdit=false,v=0,t=0,total=0,progress=0,ready=1,accumulator=12,startTractionLock=0,cut=0,penalty=0,boostUsed=false,motor={hp:6},dir=1,conditions={startHeat:22,trackGrip:100},logged=[],sampled=[];
 const clock=x=>x.toFixed(3),limiterDisabled=()=>!limited,startSequence=window.EkartStartLights.create(()=>0),startPaintDummy=0,startSignal=$('startSignal'),startLampEls=[],startReaction=x=>String(x);let startPaint='';
 function ekTLog(){logged.push([total,v,progress])}function sample(){sampled.push([total,v,progress])}function drawAuthorityStart(){throw Error('offline')}
 `+cut('function rollingStartSpeed(hp,direction){','function record(n){')+cut('function drawStart(now){','function menu(){')+`this.run=code=>eval(code)`,env);
 return {run:code=>env.run(code),$,storage};
}
const plain=x=>JSON.parse(JSON.stringify(x));
test('measured stock rolling speeds select direction and power; invalid choices have no preset',()=>{
 const h=fixture();assert.deepEqual(plain(h.run('[rollingStartSpeed(6,1),rollingStartSpeed(9,1),rollingStartSpeed(6,-1),rollingStartSpeed(9,-1)]')),[37.6,38.1,36,37.6]);
 assert.equal(h.run('rollingStartSpeed(8,1)'),null);assert.equal(h.run('rollingStartSpeed(6,0)'),null);
 for(const row of [[6,1,37.6],[9,1,38.1],[6,-1,36],[9,-1,37.6]]){
  const f=fixture();f.run(`motor.hp=${row[0]};dir=${row[1]};armRollingStart();state='go';startSequence.reset(0,2000);startInput('gas');drawStart(1999)`);
  assert.equal(f.run('ready'),1);assert.equal(f.run('v'),0);assert.equal(f.run('startSequence.result()'),null);
  f.run('drawStart(2000)');assert.equal(f.run('ready'),0);assert.ok(Math.abs(f.run('v')-row[2]/3.6)<1e-10);assert.equal(f.run('total'),0);assert.equal(f.run('progress'),0);assert.equal(f.run('logged.length'),1);assert.deepEqual(plain(f.run('sampled[0]')),[0,row[2]/3.6,0]);
  f.run('v+=1;drawStart(2100);releaseRollingStart()');assert.ok(Math.abs(f.run('v')-(row[2]/3.6+1))<1e-10);assert.equal(f.run('logged.length'),1);
 }
});
test('rolling unavailable in all unsupported formats, courses, settings and network states',()=>{
 for(const condition of ['race=true','contactMode=true','weekendMode=true','weekendSession={}','onlineRace=true','onlineStart={}','window.EkartOnline.room={}','isKazan=true','isParis=true','isShikana=true','gripModel="classic"','gripModel="fidelity"','limited=false','menuTuneEnabled=true']){
  const h=fixture();h.run(condition+';armRollingStart()');assert.equal(h.run('rollingSession'),null,condition);
 }
 const h=fixture();h.$('rollingStartMode').value='standing';h.run('armRollingStart()');assert.equal(h.run('rollingSession'),null);
});
test('local rolling record separated by direction, motor, conditions and clean status',()=>{
 const h=fixture();h.run("armRollingStart();state='go';rollingRecord(22.1)");assert.equal([...h.storage.values()][0],'22.1');assert.match([...h.storage.keys()][0],/^ek-rolling-start-v1:/);
 h.run('cut=1;rollingRecord(20)');assert.equal([...h.storage.values()][0],'22.1');h.run('cut=0;rollingRecord(21.3)');assert.equal([...h.storage.values()][0],'21.3');
 h.run('dir=-1;rollingRecord(22.3)');assert.equal(h.storage.size,2);
});
test('rolling first flying lap counts in timed practice; isolated telemetry, rankings and default standing',()=>{
 const summary=new Function(cut('function timedPracticeSummary(session){','function syncTimedPracticeMenu(){')+'return timedPracticeSummary')();
 const laps=[{lap:1,clean:true,seconds:20},{lap:2,clean:true,seconds:21},{lap:3,clean:false,seconds:18}];
 assert.equal(summary({laps,rolling:true}).cleanFlying,2);assert.equal(summary({laps,rolling:false}).cleanFlying,1);
 assert.match(html,/value="standing">С места<\/option><option value="rolling"/);
 assert.match(html,/function stageRankedLap\(seconds\)\{\s+if\(\(typeof onlineRace[^\n]*return;\s+if\(typeof rollingSession[^\n]*return;/);
 assert.match(html,/startContactGrid\(\);armRollingStart\(\);beginTimedPractice\(\)/);
 assert.match(html,/rollingKey=key\+'-rolling-v1'/);
 assert.match(html,/if\(data\.rollingStart\)return;\n if\(data\.layout/);
 assert.match(html,/driverSave.hidden=remoteShown\|\|\[5,10\].includes\(data.raceDistance\)\|\|!!data.rollingStart/);
 assert.match(read('public/sw.js','utf8'),/rolling-start1/);
});
