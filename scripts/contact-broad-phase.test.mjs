import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync as read} from 'node:fs';
import {getTrack} from '../relay/kirov-physics.mjs';
const html=read('public/index.html','utf8'),ai=read('public/contact-ai.js','utf8');
const core=html.slice(html.indexOf('function bumperContact(left,right)'),html.indexOf('function packPlace(){'));
const old=core.replace(/ if\(abs\(\(b\?b\.x:x\)-k\.x\)>2\.45\|\|abs\(\(b\?b\.z:z\)-k\.z\)>2\.45\)return;\n/,'');
assert.notEqual(old,core);
function simulator(code,track){
 return new Function('track','inputs',`
 const window={};`+ai+`
 const {PI,abs,min,max,cos:C,sin:S,hypot:H}=Math;
 const clamp=(n,lo,hi)=>min(hi,max(lo,n));
 const {route,at,theta,levelAt}=track,dir=1,routeStep=.18;
 const isKazan=track.multi,isShikana=false,isParis=false;
 const sodiKart=()=>({mass:251,inertia:93,halfSegment:.53,contactRadius:.70});
 const driverHeight=()=>levelAt(progress);
 let x,z,a,v,yaw,lateralSpeed,progress,pack,bodyCalls=0,impacts=0;
 function kartImpact(){impacts++}
 function refreshBot(b){const pos=at(b.p),head=theta(b.p);b.course=head;b.x=pos[0]-b.lane*S(head);b.z=pos[1]+b.lane*C(head);b.a=head+b.heading;}
 `+code.replace('function body(b){','function body(b){bodyCalls++;')+`
 let result=[];
 for(const frame of inputs){
  ({x,z,a,v,yaw,lateralSpeed,progress}=frame.player);pack=structuredClone(frame.pack);impacts=0;
  packContacts();
  result.push({x,z,a,v,yaw,lateralSpeed,pack,impacts});
 }
 return {result,bodyCalls};`)(track,inputsFor(track));
}
function inputsFor(track){
 const inputs=[];
 const drive=(p,lane,speed,i)=>{const [X,Z]=track.at(p),h=track.theta(p);
  return {x:X-lane*Math.sin(h),z:Z+lane*Math.cos(h),a:h,p,lane,course:h,heading:0,side:0,spin:0,laneMotion:0,speed,index:i,mass:track.multi?251:175,inertia:track.multi?93:63,planAt:1,finish:0,...(track.multi?{profile:{mass:251,inertia:93,halfSegment:.53,contactRadius:.70}}:{})};
 };
 for(let i=0;i<220;i++){
  const p=Math.floor(i*track.N/220),cluster=i%7===0;
  const rider=drive(p,0,9,-1),pack=[];
  for(let j=0;j<5;j++)pack.push(drive(p+(cluster?Math.floor(j/2)*4+2:Math.floor(j*track.N/5)+37),(j%2?-.4:.4),6+j,j));
  if(i%11===0)pack[4].finish=100;
  inputs.push({player:{...rider,v:9,yaw:.1,lateralSpeed:.2,progress:p},pack});
 }
 // Exact broad-phase limits, both axis directions, near collisions, and
 // a chain where pushBot can change a later pair in the same tick.
 for(const delta of [-2.4500001,-2.45,-2,-1.3,0,1.3,2,2.45,2.4500001]){
  const p=30,player=drive(p,0,9,-1),pack=[drive(p,0,3,0),drive(p,0,4,1),drive(p,0,5,2)];
  pack[0].x=player.x+delta;pack[1].z=player.z+delta;
  inputs.push({player:{...player,v:9,yaw:.1,lateralSpeed:.2,progress:p},pack});
 }
 return inputs;
}
test('real demo route positions: exact same contacts, velocities, bot states and impacts despite rejecting distant pairs',()=>{
 for(const t of [getTrack('kirov')]){
  const A=simulator(old,t),B=simulator(core,t);
  assert.deepEqual(B.result,A.result);
  const hits=A.result.filter(r=>r.impacts>0||r.pack.some(p=>p.planAt===0)).length;
  assert.ok(hits>0);assert.ok(B.bodyCalls<A.bodyCalls*.55);
  console.log(t.track,{frames:A.result.length,contactFrames:hits,bodyCallsBefore:A.bodyCalls,bodyCallsAfter:B.bodyCalls});
 }
});
