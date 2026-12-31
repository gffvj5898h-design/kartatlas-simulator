import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const window={};
vm.runInNewContext(readFileSync('public/tires.js','utf8'),{window});
const {driveTargets,mixTargets,axle,create}=window.EkartRubber;
const sum=a=>a.reduce((x,y)=>x+y,0);
test('electric pitch follows speed, level follows pull, and it has no idle',()=>{
 const launch=driveTargets({wheel:0,force:700}), low=driveTargets({wheel:3,force:350}),
  coast=driveTargets({wheel:11,force:0}), pull=driveTargets({wheel:11,force:450});
 assert.equal(sum(launch.gain),0);
 assert.ok(low.pitch[0]<coast.pitch[0]&&coast.pitch[0]===pull.pitch[0]);
 assert.ok(sum(pull.gain)>4*sum(coast.gain));
 assert.ok(driveTargets({wheel:11,force:450,sport:true}).pitch[0]>pull.pitch[0]);
 assert.ok(sum(driveTargets({wheel:-2.5,force:-300}).gain)>0);
});
test('rubber rolls on a straight; squeal comes from slip, not speed or steering alone',()=>{
 const straight=mixTargets(12,[0,0,0],[0,0,0],100);
 assert.ok(straight.roll>0&&straight.edge===0&&straight.brush===0);
 const mild=axle(.50,800,.12,.8,0,0+1200,0,false,12),
  skid=axle(.50,1100,.29,3.6,0,1200,0,false,12);
 const quiet=mixTargets(12,mild,mild,100), loud=mixTargets(12,skid,skid,100);
 assert.ok(loud.edge>.15&&loud.edge>quiet.edge&&loud.texture>quiet.texture);
});
test('audio graph mutes three motor harmonic layers along with all four tire layers',()=>{
 const param=()=>({value:0,events:[],setTargetAtTime(v){this.events.push(v)},cancelScheduledValues(){}});
 const gains=[],oscillators=[];
 const simple=()=>({connect(){},start(){}});
 const ac={sampleRate:4000,currentTime:1,state:'running',destination:{},
  createBuffer:(n,size)=>({getChannelData:()=>new Float32Array(size)}),
  createBufferSource:simple,
  createBiquadFilter:()=>({...simple(),frequency:param(),Q:param()}),
  createGain:()=>{const n={...simple(),gain:param()};gains.push(n);return n},
  createOscillator:()=>{const n={...simple(),frequency:param()};oscillators.push(n);return n},
  createDynamicsCompressor:()=>({...simple(),threshold:param(),knee:param(),ratio:param(),attack:param(),release:param()})};
 const s=create(ac);
 s.update(100,11,[.88,.75,0],[.54,.28,0],100,{wheel:11,force:450});
 assert.equal(oscillators.length,3); assert.ok(gains.slice(0,7).every(n=>n.gain.events.at(-1)>0));
 s.silence(); assert.ok(gains.slice(0,7).every(n=>n.gain.events.at(-1)===0));
 const html=readFileSync('public/index.html','utf8');
 assert.match(html,/state!=='go'\|\|ready>0\|\|document.hidden/);
 assert.match(html,/function interruptDriveInput\(recalibrate=false\)\{\s*keys=\{\};clearTouch\(\);boostSource=null;cancelBoost\(\);showAxis\(0\)/);
 assert.match(html,/interruptDriveInput\(\);slip=0;silenceTires\(\)/);
});

test('bumper impact rejects tiny rubs, throttles repeats, and reuses the race effects volume',()=>{
 const param=()=>({value:0,setTargetAtTime(){},cancelScheduledValues(){}});
 let starts=0,stops=0;
 const simple=()=>({connect(){},disconnect(){}});
 const ac={sampleRate:4000,currentTime:1,state:'running',destination:{},
  createBuffer:(n,size)=>({getChannelData:()=>new Float32Array(size)}),
  createBufferSource:()=>({...simple(),playbackRate:param(),start(){starts++},stop(){stops++}}),
  createBiquadFilter:()=>({...simple(),frequency:param(),Q:param()}),
  createGain:()=>({...simple(),gain:param()}),
  createOscillator:()=>({...simple(),frequency:param(),start(){}}),
  createDynamicsCompressor:()=>({...simple(),threshold:param(),knee:param(),ratio:param(),attack:param(),release:param()})};
 const s=create(ac);assert.equal(starts,4);
 assert.equal(s.impact(.4),false);
 assert.equal(s.impact(5),true);
 assert.equal(s.impact(4),false);
 ac.currentTime+=.12;assert.equal(s.impact(4,3),true);
 assert.equal(starts,6);s.silence();assert.equal(stops,2);
});

test('Kirov: speed and steering modulate an identical contact patch, not a free squeal',()=>{
 const tyre=[.34,.35,.2], quiet=[0,0,0];
 const at=(v,a)=>mixTargets(v,tyre,tyre,100,a);
 const bend=at(11,.16);
 for(const key of ['edge','brush','rubberRate','edgeHz']){
  assert.ok(bend[key]>at(6,.16)[key]);
  assert.ok(bend[key]>at(11,.03)[key]);
  assert.equal(bend[key],at(11,-.16)[key]);
 }
 assert.equal(at(0,.5).edge,0);
 assert.equal(mixTargets(12,quiet,quiet,100,.5).edge,0);
 assert.ok(at(11,0).edge>0 && at(11,0).edge<bend.edge*.6);
});
test('squeal gains are progressive with road speed and actual independent axle temperatures',()=>{
 const front=[.34,.35,.2],rear=[.29,.21,-.1],none=[0,0,0];
 const warm={frontTemp:55,rearTemp:55},cold={frontTemp:22,rearTemp:22},hot={frontTemp:96,rearTemp:96};
 for(const angle of [undefined,0,.16]){
  const at=(speed,temp,f=front,r=rear)=>mixTargets(speed,f,r,100,angle,temp);
  const [a,b,c]=[6,11,15].map(v=>at(v,warm).edge);assert.ok(a<b&&b<c,`${angle}: ${a},${b},${c}`);
  assert.ok(at(11,cold).edge>at(11,warm).edge);assert.ok(at(11,hot).edge>at(11,warm).edge);
  assert.ok(at(12,{frontTemp:22,rearTemp:55},front,none).edge>at(12,warm,front,none).edge);
  assert.equal(at(12,{frontTemp:55,rearTemp:22},front,none).edge,at(12,warm,front,none).edge);
  assert.equal(at(12,hot,none,none).edge,0);assert.equal(at(0,cold).edge,0);
  for(const temp of [warm,cold,hot,{}])assert.ok(at(18,temp,[1,1,1],[1,1,1]).edge<=.98);
  console.log({angle,gainAt22:a,gainAt40:b,gainAt54:c,cold40:at(11,cold).edge,warm40:b,hot40:at(11,hot).edge});
 }
});
