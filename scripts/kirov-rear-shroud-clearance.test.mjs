import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import vm from 'node:vm';import crypto from 'node:crypto';
const h=fs.readFileSync('public/index.html','utf8'),pilots=fs.readFileSync('public/pilots.js','utf8'),asset=fs.readFileSync('public/kirov-body-asset.js','utf8');
const cut=(a,b)=>h.slice(h.indexOf(a),h.indexOf(b,h.indexOf(a))),sha=s=>crypto.createHash('sha256').update(s).digest('hex');
const bounds=[["function slick(","function raceWheel(","23e1eb88fcbd0e167c981e11c2cbf50453ba3a54e60b349dea359c29dbb5d4d8"],["function kirovRearWheelCenter(","function kirovRearArchLiner(","ba672c03493231d51d5b62d43cabef5cba76022fb8fdab657c2a0723a098237d"],["function kartEnvelope(","// Cross-section is transported continuously","c18e065970cab38850c56ca15bc23bac36d38e45fd51e682a2eb8cf68e2a01ce"],["function rentalLowRim(","function rentalLowBumper(","c9aa42ef2247b846a47e5fa0fcf947d96374b44517a6d39e6f2491936819062d"],["function pedalAngles(","const norm=","46c012cb2a755d0b2ec268dc5c2c23ab5115dcc4dba486b26b092db77f8e480b"],["function kirovRearArchLiner(","function kart(","f92ff7d88c7fa433f0c06deba94475ee9e3024f71608af47c4781d818dd6c7d0"]];
const make=(soft)=>{
 const e=vm.createContext({console,isKazan:false,isShikana:false,isParis:false,window:{},atob,Uint8Array,DataView,ArrayBuffer,Float32Array});
 vm.runInContext(`let verts=[],colors={},damPaintPending=false;const gl={soft:${soft}};const {PI,sin:S,cos:C,hypot:H,min,max,abs,atan2:A}=Math,TAU=PI*2,clamp=(x,l,h)=>Math.max(l,Math.min(x,h));function mesh(){const b=verts.slice();verts=[];return {b,n:b.length/STRIDE};}`+asset+cut('function col(s)','// Partition static triangles')+cut('function bar3(a,b,r,paint','function neonBar(')+cut('function tube(x,y,z,r,w,s,n','const playerModels=')+pilots,e);
 return x=>vm.runInContext(x,e);
};
test('Atlas44 steering, tyres, visual wheel centres, existing liner and all collision envelopes bit-exact',()=>{
 for(const [a,b,s] of bounds)assert.equal(sha(cut(a,b)),s,a);
 assert.equal(sha(pilots),'6e49dab3245486183cd463e97c6fac2ffe594b5c13f9e7b7d536a97c8fca576b');
 assert.equal(sha(asset),'5c82b4d711e4c91326efb5f28a4b7f4580a95e6cf462e10f4e03b69eba251d91');
});
test('Rear wheel swept clearance: all 6 Atlas demo Kirov liveries, GPU/CPU near medium/far/old-far and mirrored sides',()=>{
 const cases=[['near',false],['medium',false],['far',false],['software',true],['softfar',true]];
 for(const [tier,soft] of cases){
  const get=make(soft),names=get('kirovDisplayOrder.map(i=>[i,garage[i].id,!!garage[i].dam])');
  assert.equal(names.length,6);
  for(const [i,id,dam] of names)for(const side of [-1,1]){
   const old=tier==='softfar'&&!dam,far=tier==='far'||tier==='softfar'&&dam,medium=tier==='medium';
   const N=old||far?12:medium||soft?16:20,R=old?.164:.176,z0=old?.412:.370,z1=old?.624:.615,cy=old?.161:.168;
   const a=get(`(()=>{const s=garage[${i}],k=${side};raceMediumDetail=${medium};lowVehicleDetail=${far};${old?'box(-.13,.263,k*.541,.93,.125,.203,s.pods||s.body);box(-.11,.329,k*.55,.85,.009,.089,s.trim);kirovTrimRearShroud(0,k,true);':'sideCover(s,k);'}return mesh().b})()`);
   const w=get(`(()=>{const s=garage[${i}],k=${side};raceMediumDetail=${medium};lowVehicleDetail=false;${old?"ball(-.59,.161,.518*k,.16,.162,.1,'161823',6);":far?"rentalLowRim(-.59,kirovRearWheelCenter(s,k),true,false);":"slick(-.59,kirovRearWheelCenter(s,k),true);"}return mesh().b})()`);
   for(let j=0;j<w.length;j+=10){const p=w.slice(j,j+3),d=Math.hypot(p[0]+.59,p[1]-cy);assert.ok(d<R&&side*p[2]>=z0-1e-6&&side*p[2]<=z1+1e-6,'wheel envelope '+tier+' '+id);}
   const planes=[p=>side*p[2]-z1,p=>z0-side*p[2],...Array.from({length:N},(_,k)=>p=>(p[0]+.59)*Math.cos(k*2*Math.PI/N)+(p[1]-cy)*Math.sin(k*2*Math.PI/N)-R)];
   for(let j=0;j<a.length;j+=30){
    const tri=[a.slice(j,j+10),a.slice(j+10,j+20),a.slice(j+20,j+30)];
    assert.ok(planes.some(p=>tri.every(v=>p(v)>=-1e-7)),JSON.stringify({tier,id,side,tri,error:'triangle inside wheel envelope'}));
    const u=tri[1].slice(0,3).map((v,k)=>v-tri[0][k]),v=tri[2].slice(0,3).map((v,k)=>v-tri[0][k]),area=Math.hypot(u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]);
    for(const p of tri){assert.ok(p.every(Number.isFinite),'finite '+tier+' '+id);if(area>1e-10)assert.ok(Math.abs(Math.hypot(...p.slice(6,9))-1)<.025,JSON.stringify({tier,id,side,p,error:'normal'}));if(p[9]<0||p[9]>=4)assert.ok(Number.isInteger(p[9]),'packed UV '+tier+' '+id);}
   }
  }
 }
});
test('Cut-edge UV interpolation stays on the same packed corporate and F1 atlas pages; scope excludes other models',()=>{
 const g=make(false),f=(a,b,t)=>g(`kirovShroudKeyMix(${a},${b},${t})`);
 for(const [sign,base] of [[-1,2097153],[-1,8388609],[1,4],[1,8388612]]){
  const a=sign*(base+1020+2048*100),b=sign*(base+1022+2048*104);
  assert.equal(f(a,b,.5),sign*(base+1021+2048*102));
  assert.equal(f(a,b,0),a);assert.equal(f(a,b,1),b);
 }
 assert.equal(g('kirovShroudApplicable({family:"duo"})'),false);
 for(const venue of ['kazan','shikana','paris']){
   const c=vm.createContext({isKazan:venue==='kazan',isShikana:venue==='shikana',isParis:venue==='paris'});
   assert.equal(vm.runInContext(cut('function kirovShroudApplicable(','function kirovShroudFacet(')+';kirovShroudApplicable({})',c),false);
 }
});
