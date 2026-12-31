import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const html=readFileSync('public/index.html','utf8'),spec=html.split('// Planar rigid body.')[1].split('</script>')[0];
function rig(hp,online=false){
 const c=vm.createContext({window:{},hp,online});
 vm.runInContext(`
 const {PI,cos:C,sin:S,atan2:A,hypot:H,min,max,abs,sqrt}=Math;
 const clamp=(n,lo,hi)=>min(hi,max(lo,n)),isKazan=false,barriers=[];
 function slopeAt(){return 0}function driverHeight(){return 0}function steeringInput(){return cmd}function touchPedal(){return false}function $(){return {value:100}}
 let keys={gas:true},controlMode='wheel',x=0,z=100,a=0,v=0,steer=0,cmd=0,onlineRace=online;
 // Planar rigid body.`+spec+`
 motor=motors[hp];conditions.startHeat=55;resetTyres();`,c);
 return code=>vm.runInContext(code,c);
}
function bench(hp,online=false){
 return rig(hp,online)(`let t30=null,t40=null,at20=null,peak=0,t=0;
 for(let i=0;i<180*45;i++){drive(1/180);t+=1/180;peak=max(peak,motorWatts);
 if(t30===null&&v>=30/3.6)t30=t;if(t40===null&&v>=40/3.6)t40=t;
 if(at20===null&&x>=20)at20=[t,v*3.6];}
 ({t30,t40,at20,top:v*3.6,peak})`);
}
test('Kirov new rental/sport controller: stronger distinction on launch and top speed, old online protocol unchanged',()=>{
 const old6=bench(6,true),old9=bench(9,true),r=bench(6),s=bench(9);
 console.log({old6,old9,r,s});
 assert.ok(Math.abs(old6.top-old9.top)<.4);
 assert.ok(r.top>=44&&r.top<45&&s.top>=55&&s.top<56);
 assert.ok(s.t30<r.t30*.60&&s.at20[0]<r.at20[0]*.78);
 assert.ok(Math.abs(s.peak/r.peak-1.5)<.001);
 assert.ok(s.t30<=old9.t30+.01);
 assert.ok(r.t30>old6.t30);
 for(const hp of [6,9]){
  const run=rig(hp);
  assert.equal(run('motorForce(16)'),0);assert.ok(run('speedLimiter=false;motorForce(16)')>0);
  assert.equal(run('onlineRace=true;motorForce(16)'),0);
  assert.equal(run('onlineRace=false;gripModel="classic";motorForce(10)'),3870*hp/60);
 }
});
test('same brake and tire parameters, faster exit even before reaching either limiter',()=>{
 for(const temp of [22,55]){
  const out=[6,9].map(hp=>rig(hp)(`conditions.startHeat=${temp};resetTyres();v=15/3.6;let start=v;cmd=.35;keys={gas:true};
   for(let i=0;i<360;i++){cmd=.35*max(0,1-i/90);drive(1/180)}
   const exit=v*3.6,peakSlip=slip;
   resetForces();resetTyres();v=30/3.6;cmd=0;keys={brake:true};let t=0,startX=x;
   while(v>.12&&t<5){drive(1/180);t+=1/180}
   ({exit,peakSlip,t})`));
  console.log({temp,out});assert.ok(out[1].exit>out[0].exit+4);assert.ok(out[1].peakSlip<.1);
  assert.ok(Math.abs(out[0].t-out[1].t)<.001);
 }
});
test('new clean ranking segregates all play formats and rejects false start, reset, unlimited and online',()=>{
 const script=html.slice(html.indexOf('function stageRankedLap'),html.indexOf('function recentLapData'));
 const calls=[],button={},ctx=vm.createContext({URLSearchParams,$:()=>button,window:{EkartTelemetry:{rankLap:d=>calls.push(JSON.parse(JSON.stringify(d)))}}});
 vm.runInContext(script+`
 let state='go',demo=null,lensEdit=false,onlineRace=false,cut=0,penalty=0,gripModel='stable',motor={hp:6},dir=1,isKazan=false,contactMode=false,race=false,unlimited=false,boostUsed=false,conditions={startHeat:55,trackGrip:100},falseStart=false;
 function kirovPowerRevision(){return !isKazan&&gripModel==='stable'&&!onlineRace}
 function limiterDisabled(){return unlimited}
 const startSequence={result:()=>falseStart?{kind:'false'}:null};
 stageRankedLap(29);race=true;stageRankedLap(28);contactMode=true;motor.hp=9;stageRankedLap(22);
 cut=1;stageRankedLap(20);cut=0;penalty=1;stageRankedLap(20);penalty=0;falseStart=true;stageRankedLap(20);falseStart=false;unlimited=true;stageRankedLap(20);unlimited=false;onlineRace=true;stageRankedLap(20);
 `,ctx);
 assert.deepEqual(calls.map(x=>[x.kind,x.track,x.mode,x.time_ms]),[['solo','kirov-v2','rental',29000],['race','kirov-v2','rental',28000],['contact','kirov-v2','sport',22000]]);
 assert.ok(calls.every(x=>x.clean===true&&x.play==='offline'&&x.physics_revision==='kirov-power-v2'));
});
test('analog gamepad trigger scales actual longitudinal force and brake capacity while legacy digital results stay identical',()=>{
 const compare=fraction=>rig(6)(`controlMode='gamepad';function pedalFraction(){return ${fraction}};for(let i=0;i<180;i++)drive(1/180);const launch=v;resetForces();v=30/3.6;keys={brake:true};let elapsed=0;while(v>.12&&elapsed<10){drive(1/180);elapsed+=1/180};({launch,elapsed,brake:ekTBrake})`);
 const half=compare(.5),full=compare(1);console.log({half,full});assert.ok(half.launch<full.launch*.8&&half.launch>0);assert.ok(half.elapsed>full.elapsed*1.2);assert.equal(half.brake,.5);
});
