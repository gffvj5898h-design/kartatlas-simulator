import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync as read,writeFileSync as write} from 'node:fs';
import {getTrack} from '../relay/kirov-physics.mjs';
const html=read('public/index.html','utf8'),js=read('public/contact-ai.js','utf8');
const window={};vm.runInNewContext(js,{window});const AI=window.EkartContactAI;
const plain=x=>JSON.parse(JSON.stringify(x));
const spec={bot:{lane:-.8,p:300,index:2,speed:9,attack:null},rivals:[{gap:4,lane:-.80,speed:7}],lo:-1.16,hi:1.16,turn:.05,t:7,level:'hard',pace:11};
test('traffic wraps across lap boundaries without mutating actual race distance or observing another bot after it moved',()=>{
 const N=1164,step=.18,b={p:2*N+2,lane:0,speed:8,laneMotion:.2,side:.3,attack:null},a={p:4,lane:.2,speed:7,lateral:-.4},c={p:N-2,lane:-.1,speed:10,attack:{lane:.8}},d={p:1,lane:0,speed:0,finish:1};
 const s=AI.snapshotTraffic([b,a,c,d]);a.p=800;c.lane=1.1;c.attack.lane=-1;
 const r=AI.trafficFor(s,b,N,step);assert.equal(r.length,2);assert.ok(Math.abs(r[0].gap-.36)<1e-10);assert.ok(Math.abs(r[1].gap+.72)<1e-10);assert.equal(r[0].lane,.2);assert.equal(r[1].intent,.8);assert.equal(r[0].lateral,-.4);assert.equal(b.p,2*N+2);
 assert.ok(Math.abs(AI.trafficGap(N-1,2,N,step)+.54)<1e-9);assert.ok(Math.abs(AI.trafficGap(2,N-1,N,step)-.54)<1e-9);
 assert.match(html,/snapshotTraffic\(typeof weekendTail/);assert.match(html,/const qualifying=.*phase==='qualifying'/);assert.match(html,/traffic\?window\.EkartContactAI\.trafficFor\(traffic,b,N,routeStep\):\[\]/);
});
test('closing rear rival, drifting rival, and planned lane reservation prevent a blind pass; clear lane still allows it',()=>{
 assert.ok(AI.strategy(spec).attack);
 for(const q of [{gap:-7,lane:1.0,speed:15},{gap:-1.8,lane:-.5,speed:9,lateral:2.5},{gap:1.5,lane:-.5,speed:9,intent:1.0}]){
  const r=AI.strategy({...spec,rivals:[...spec.rivals,q]});assert.equal(r.attack,null,JSON.stringify(q));assert.ok(r.lane<.6,JSON.stringify(r));
 }
 const receding=AI.strategy({...spec,rivals:[...spec.rivals,{gap:-8,lane:1,speed:3}]});assert.ok(receding.attack);
 const abort=AI.strategy({...spec,bot:{...spec.bot,attack:{lane:1.10,until:10}},rivals:[...spec.rivals,{gap:-5,lane:1.1,speed:16}]});assert.equal(abort.attack,null);
});
test('braking preview responds to grip, closing distance and planning latency',()=>{
 const q={gap:16,lane:0,speed:0},bot={lane:0,p:100,index:1,speed:12,attack:null};
 const args={bot,rivals:[q],lo:-.4,hi:.4,turn:.8,t:1,level:'hard',pace:14};
 const wet=AI.strategy({...args,brake:2}),dry=AI.strategy({...args,brake:6});assert.ok(wet.speed<8&&wet.speed<dry.speed);assert.equal(wet.attack,null);
 assert.ok(AI.safeSpeed(8,0,3,.4)<AI.safeSpeed(8,0,6,.4));assert.ok(AI.safeSpeed(8,5,3,.4)>AI.safeSpeed(8,0,3,.4));assert.ok(AI.safeSpeed(8,0,3,.8)<AI.safeSpeed(8,0,3,.1));
 assert.equal(AI.safeSpeed(1,0,3,.4),0);assert.equal(AI.strategy({...args,rivals:[]}).speed,args.pace);
});
// Uses exact production lane bounds, curvature pace, advancePack, bumper test
// and contact solver on the actual 1164-point/621-wall Kirov track. A parked
// human is a deliberately controlled traffic input, not a real phone race.
function fixture(h,ai,dir,park,lapOffset,grip=.65,moving=false,trace=false){
 const track=getTrack('kirov'),cut=(a,b)=>h.slice(h.indexOf(a),h.indexOf(b,h.indexOf(a))),c=vm.createContext({window:{},...track,dir,park,lapOffset,grip,moving,trace});vm.runInContext(ai,c);
 vm.runInContext(`const {PI,cos:C,sin:S,atan2:A,hypot:H,min,max,abs,sqrt,floor}=Math;
 const clamp=(n,lo,hi)=>max(lo,min(hi,n)),diff=v=>A(S(v),C(v));
 const isKazan=false,isShikana=false,isParis=false;
 const bend=route.map((p,i)=>abs(diff(theta(i+9)-theta(i-9)))/3.24);
 const tune={pace:1.1,accel:1.17,brake:1.09},botTune=()=>tune,botLevel='hard';
 const available=()=>grip,conditions={startHeat:55},motor={hp:6};
 const driveController=()=>({thrust:604,watts:3870,governor:14.7}),raceTune=null;
 let progress=park+lapOffset*N,total=0,x=0,z=0,a=0,v=0,yaw=0,lateralSpeed=0;
 let pack=[],sounds=0;const kartImpact=()=>sounds++,driverHeight=()=>0;
 `+cut('function kirovMotor(profile','let speedLimiter=true')+cut('function pose(p){','function fidelityBotGrip')+cut('const laneCache=new Map();','const kartMass=')+cut('function advancePack(dt){','function packPlace(){')+`
 const initialLane=moving?-.8:0,p=gridPose(progress,initialLane);({x,z,a}=p);if(moving)v=3;
 const start=park-(moving?25:75),initial=gridPose(start,initialLane);
 const b={...initial,p:start,lane:initialLane,heading:0,course:initial.a,side:0,spin:0,laneMotion:0,speed:7,index:0,mass:175,inertia:63,planAt:0,plan:null,attack:null,finish:0};pack=[b];
 let hitAt=null,minGap=Infinity,maxLane=0,minSpeed=b.speed,steps=0,passedAt=null,attackCount=0;const samples=trace?[[0,b.speed,H(b.x-x,b.z-z),b.x,b.z,x,z,b.lane]]:null;
 for(;steps<180*10;steps++){
  total+=1/180;if(moving){progress+=v*routeStep**-1/180;const pose=gridPose(progress,initialLane);({x,z,a}=pose);}
  advancePack(1/180);if(b.attack)attackCount++;if(moving&&b.p>progress+12&&passedAt===null)passedAt=total;
  maxLane=max(maxLane,abs(b.lane));minSpeed=min(minSpeed,b.speed);
  minGap=min(minGap,H(b.x-x,b.z-z));
  const hit=bumperContact(body(null),body(b));if(trace&&(steps%18===17||hit))samples.push([total,b.speed,H(b.x-x,b.z-z),b.x,b.z,x,z,b.lane]);if(hit){hitAt=total;packContacts();break;}
 }
 this.result={hitAt,minGap,maxLane,minSpeed,end:b.p,steps,sounds,dir,park,lapOffset,passedAt,attackCount,...(trace?{samples}:{})};`,c);return plain(c.result);
}
test('real route traffic: a stationary lapped kart is recognized and braking/avoidance prevents contact in both directions',()=>{
 for(const dir of [1,-1]){
  const r=fixture(html,js,dir,400,1);console.log('actual Kirov parked',r);assert.equal(r.hitAt,null,JSON.stringify(r));assert.ok(r.minGap>1.3);assert.ok(r.minSpeed<7||r.maxLane>.7);
 }
});
if(process.env.AI_BASE_HTML&&process.env.AI_BASE_JS)test('same exact traffic scenario compared to prior production code',()=>{
 const prior=read(process.env.AI_BASE_HTML,'utf8'),code=read(process.env.AI_BASE_JS,'utf8');
 for(const dir of [1,-1]){
  const a=fixture(prior,code,dir,400,1),b=fixture(html,js,dir,400,1);console.log('same scenario before/after',JSON.stringify({a,b}));assert.notEqual(a.hitAt,null);assert.equal(b.hitAt,null);
 }
});

test('six distinct actual Kirov clear-lane scenarios still produce contact-free passes',()=>{
 for(const p of [140,187,334,585,654,982]){
  const r=fixture(html,js,1,p,0,.95,true);console.log('clear lane fixture',r);
  assert.equal(r.hitAt,null);assert.ok(r.passedAt>0&&r.passedAt<4&&r.attackCount>0,JSON.stringify(r));assert.ok(r.minGap>1.3);
 }
});

if(process.env.AI_TRACE_DIR&&process.env.AI_BASE_HTML&&process.env.AI_BASE_JS)test('export paired measured traces for QA',()=>{
 const prior=read(process.env.AI_BASE_HTML,'utf8'),code=read(process.env.AI_BASE_JS,'utf8');
 const old=fixture(prior,code,1,400,1,.65,false,true),current=fixture(html,js,1,400,1,.65,false,true),pass=fixture(html,js,1,140,0,.95,true,true);
 write(process.env.AI_TRACE_DIR+'/traffic-traces.json',JSON.stringify({old,current,pass,route:getTrack('kirov').route}));
 assert.ok(old.hitAt&&current.hitAt===null&&pass.passedAt);
});
