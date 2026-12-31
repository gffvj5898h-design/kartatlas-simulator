import {readFileSync as read} from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import {test} from 'node:test';
const html=read('public/index.html','utf8'),pilots=read('public/pilots.js','utf8');
const env=(h=html,venue='kirov',soft=false)=>{
 const cut=(a,b)=>h.slice(h.indexOf(a),h.indexOf(b,h.indexOf(a)));
 const c=vm.createContext({console,isKazan:venue==='kazan',isShikana:venue==='shikana',isParis:false,window:{},atob,Uint8Array,DataView,ArrayBuffer,Float32Array});
 vm.runInContext(`let verts=[],colors={};const gl={soft:${soft}};const {PI,sin:S,cos:C,hypot:H,min,max,abs,atan2:A}=Math,TAU=PI*2,clamp=(x,l,h)=>Math.max(l,Math.min(x,h));function mesh(){const b=verts.slice();verts=[];return {b,n:b.length/STRIDE};}`+cut('function col(s)','// Partition static triangles')+cut('function bar3(a,b,r,paint','function neonBar(')+cut('function tube(x,y,z,r,w,s,n','const playerModels=')+pilots,c);
 return expr=>vm.runInContext(expr,c);
};
const coords=a=>Array.from({length:a.length/10},(_,i)=>a.slice(i*10,i*10+3));
const bounds=a=>{const b=[Infinity,-Infinity,Infinity,-Infinity,Infinity,-Infinity];for(const v of a)for(let k=0;k<3;k++){b[2*k]=Math.min(b[2*k],v[k]);b[2*k+1]=Math.max(b[2*k+1],v[k]);}return b;};
test('Kirov molded bumper has 13 real section levels with rebated rails, front grip stays within envelope',()=>{
 const get=env(),b=get('(rentalBumper(kartEnvelope().edge,true),mesh().b)');
 const p=coords(b),lev=new Set(p.map(v=>Math.round(v[1]*1000)));
 for(const y of [50,61,76,89,97,108,119,156,166,177,190,202,213]) assert.ok(lev.has(y),String(y));
 const m=y=>Math.max(...p.filter(v=>Math.abs(v[1]-y)<1e-8).map(v=>Math.abs(v[0])));
 assert.ok(m(.097)<m(.089)-.005&&m(.166)<m(.156)-.005);
 assert.ok(bounds(p)[1]<=1.027&&bounds(p)[5]<=.688);
 const grip=get('(kirovFrontGrip(),mesh().b)');assert.ok(new Set(coords(grip).map(p=>p[0])).size>=7);
 assert.ok(bounds(coords(grip))[1]<=1.025);
});
test('new rim retains original slick diameter and exposes a 3-spoke web; other details remain finite',()=>{
 const get=env(),w=get('(slick(0,0),mesh().b)'),points=coords(w),b=bounds(points);
 const tread=[];for(let i=0;i<w.length;i+=10)if(w[i+9]===.068)tread.push(w.slice(i,i+3));
 const t=bounds(tread);
 assert.ok(Math.abs(t[0]+.154*1.009)<1e-8&&Math.abs(t[1]-.154*1.009)<1e-8);
 assert.ok(t[2]>=.001-1e-8&&Math.abs(t[3]-.154*(1+1.009))<1e-8);
 assert.ok(b[4]>=-.100&&b[5]<=.100);
 // Spoke crown samples really occur at three azimuths and at two radial depths.
 const spokes=[];for(let i=0;i<w.length;i+=10)if(w[i+9]===1.44&&Math.abs(w[i+2]-.083*.80)<1e-8)spokes.push(w.slice(i,i+3));
 assert.ok(spokes.length>=18);
 const groups=new Set(spokes.map(([x,y])=>Math.round((Math.atan2(y-.154,x)-.12)/(Math.PI*2/3)+3)%3));
 assert.equal(groups.size,3);
 assert.ok(w.every(Number.isFinite));
});
test('all Kirov liveries and the low LOD stay within the original physical bounds and mesh budgets',()=>{
 const get=env();
 for(const i of [0,5,15,16]){
  const a=get(`kart(garage[${i}],true).b`),b=get(`farKart(${i}).b`);
  for(const [mesh,limit] of [[a,60000],[b,10000]]){
   assert.ok(mesh.every(Number.isFinite));assert.ok(mesh.length/30<limit);
   const p=coords(mesh),box=bounds(p);assert.ok(box[0]>=-1.04&&box[1]<=1.04&&box[4]>=-.70&&box[5]<=.70);
  }
 }
});
