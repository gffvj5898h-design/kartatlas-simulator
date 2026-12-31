import {readFileSync as read} from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import {test} from 'node:test';
const h=read('public/index.html','utf8'),p=read('public/pilots.js','utf8');
function context(html,pilots,venue,soft=false){
 const cut=(a,b)=>html.slice(html.indexOf(a),html.indexOf(b,html.indexOf(a)));
 const e=vm.createContext({console,isKazan:venue==='kazan',isShikana:venue==='shikana',isParis:false,window:{},atob,Uint8Array,DataView,ArrayBuffer,Float32Array});
 vm.runInContext(`let verts=[],colors={};const gl={soft:${soft}};const {PI,sin:S,cos:C,hypot:H,min,max,abs,atan2:A}=Math,TAU=PI*2,clamp=(x,l,h)=>Math.max(l,Math.min(x,h));function mesh(){const b=verts.slice();verts=[];return {b,n:b.length/STRIDE};}`+cut('function col(s)','// Partition static triangles')+cut('function bar3(a,b,r,paint','function neonBar(')+cut('function tube(x,y,z,r,w,s,n','const playerModels=')+pilots+
 `;let traces=[],helmetRange=[];const rawLimb=pilotLimb,rawHelmet=pilotHelmet;pilotLimb=function(r,style,k,kind,...args){const start=verts.length;rawLimb(r,style,k,kind,...args);traces.push({kind,k,start,end:verts.length,r});};pilotHelmet=function(...args){const a=verts.length;rawHelmet(...args);helmetRange=[a,verts.length]};`,e);
 return e;
}
function pose(e,i,far){return JSON.parse(vm.runInContext(`verts=[];traces=[];helmetRange=[];makePilot(garage[${i}],${far});JSON.stringify({traces:traces.map(t=>({...t,position:verts.slice(t.start,t.end).filter((_,j)=>j%10<3)})),head:verts.slice(...helmetRange).filter((_,j)=>j%10<3),all:verts})`,e))}
function center(a){let low=[Infinity,Infinity,Infinity],high=[-Infinity,-Infinity,-Infinity];for(let i=0;i<a.length;i+=3)for(let k=0;k<3;k++){low[k]=Math.min(low[k],a[i+k]);high[k]=Math.max(high[k],a[i+k])}return low.map((x,k)=>(x+high[k])/2)}
function angle(a,b,c){const x=a.slice(0,3).map((v,k)=>v-b[k]),y=c.slice(0,3).map((v,k)=>v-b[k]);return Math.acos(x.reduce((s,v,k)=>s+v*y[k],0)/(Math.hypot(...x)*Math.hypot(...y)))*180/Math.PI}
test('Kirov pilot upright, supported shoulders, naturally bent elbows; hands and feet remain at fixed controls',()=>{
 for(const soft of [true,false]){
  const e=context(h,p,'kirov',soft);
  for(const i of [0,5,11])for(const far of [false,true]){
   const d=pose(e,i,far),head=center(d.head);assert.ok(head[0]<-.22&&head[1]>.95&&head[1]<1.04,JSON.stringify(head));
   for(const t of d.traces.filter(t=>t.kind==='arm')){
    assert.ok(t.r[0][0]<-.34);const elbow=angle(t.r[0],t.r[5],t.r.at(-1));assert.ok(elbow>90&&elbow<125,elbow);
    assert.deepEqual(t.r.at(-1).slice(0,3),[.123,.615,.141]);
   }
   for(const t of d.traces.filter(t=>t.kind==='boot'))assert.deepEqual(t.r.at(-1).slice(0,3),[.575,.175,.21]);
   assert.ok(d.all.every(Number.isFinite));
  }
 }
});
if(process.env.POSE_BASE&&process.env.POSE_BASE_PILOTS)test('same wrist vertices and original pedal landmarks as v63; non-Kirov pilots byte-identical',()=>{
 const oldH=read(process.env.POSE_BASE,'utf8'),oldP=read(process.env.POSE_BASE_PILOTS,'utf8');
 const eq=(x,y)=>Buffer.from(new Float32Array(x).buffer).equals(Buffer.from(new Float32Array(y).buffer));
 for(const venue of ['kirov','kazan','shikana'])for(const soft of [true,false]){
  const a=context(oldH,oldP,venue,soft),b=context(h,p,venue,soft);
  for(const far of [false,true])for(const i of venue==='kirov'?[0,5,11]:[0,2,4,5]){
   const x=pose(a,i,far),y=pose(b,i,far);
   if(venue!=='kirov')assert.ok(eq(x.all,y.all),venue);
   else for(const [j,t] of x.traces.entries()){
    if(t.kind==='glove'||t.kind==='boot'&&far)assert.ok(eq(t.position,y.traces[j].position),t.kind);
    // Close/medium shoe surface was intentionally remodeled in v115;
    // exact original landmarks and distant boot remain fixed.
    if(t.kind==='boot')assert.deepEqual(t.r,y.traces[j].r);
   }
  }
 }
});
test('RSX Sport/adult/teen shoulders sit back; wrists and pedals stay at the original controls',()=>{
 for(const soft of [true,false]){
  const e=context(h,p,'kazan',soft);
  for(const i of [2,3,4])for(const far of [false,true]){
   const d=pose(e,i,far),head=center(d.head);assert.ok(head[0]<-.22&&head[1]>.95&&head[1]<1.04,JSON.stringify(head));
   for(const t of d.traces.filter(t=>t.kind==='arm')){
    assert.ok(t.r[0][0]<-.34);assert.deepEqual(t.r.at(-1).slice(0,3),[.123,.615,.141]);
   }
   for(const t of d.traces.filter(t=>t.kind==='boot'))assert.deepEqual(t.r.at(-1).slice(0,3),[.575,.175,.21]);
  }
 }
});
