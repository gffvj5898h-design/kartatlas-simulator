import {readFileSync as read, writeFileSync as write} from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import {test} from 'node:test';
const html=read('public/index.html','utf8'),pilots=read('public/pilots.js','utf8');
function context(h,venue,soft,p=pilots){const src=(a,b)=>h.slice(h.indexOf(a),h.indexOf(b,h.indexOf(a)));const env=vm.createContext({console,isKazan:venue==='kazan',isShikana:venue==='shikana',isParis:false,window:{},atob,Uint8Array,DataView,ArrayBuffer,Float32Array});vm.runInContext(`let verts=[],colors={};const gl={soft:${soft}};const {PI,sin:S,cos:C,hypot:H,min,max,abs,atan2:A}=Math,TAU=PI*2,clamp=(x,l,h)=>Math.max(l,Math.min(x,h));function mesh(){const b=verts.slice();verts=[];return {b,n:b.length/STRIDE};}`+src('function col(s)','// Partition static triangles')+src('function bar3(a,b,r,paint','function neonBar(')+src('function tube(x,y,z,r,w,s,n','const playerModels=')+p,env);return env}
const get=(e,s)=>vm.runInContext(s,e);
function bounds(a){let lo=[Infinity,Infinity,Infinity],hi=[-Infinity,-Infinity,-Infinity];for(let j=0;j<a.length;j+=10)for(let k=0;k<3;k++){lo[k]=Math.min(lo[k],a[j+k]);hi[k]=Math.max(hi[k],a[j+k])}return [...lo,...hi]}
function upperGroups(a){let count=[0,0,0];for(let i=0;i<a.length;i+=10)if(a[i+1]>1.05){const z=a[i+2];count[z<-.06?0:z>.06?2:1]++}return count}
test('duo non-uniform transform keeps position and inverse-transpose unit normals',()=>{
 const e=context(html,'kazan',false);const a=get(e,`verts=[1,2,.4,0,0,0,Math.SQRT1_2,0,Math.SQRT1_2,0];shiftDuoMesh(0,.63,.235);verts.slice()`);
 assert.equal(a[0],1);assert.equal(a[1],2);assert.ok(Math.abs(a[2]-(.4*.63+.235))<1e-10);
 assert.ok(Math.abs(Math.hypot(a[6],a[7],a[8])-1)<1e-10);assert.ok(Math.abs(a[8]/a[6]-1/.63)<1e-10);
 assert.ok(Math.abs(a[6]*.63-a[8]*.63*.63)<1e-10);
});
test('2DRIVE CPU far model has two separated helmet/hoop groups within bounded geometry',()=>{
 const e=context(html,'kazan',true);const a=get(e,"farKart(garage.findIndex(s=>s.family==='duo')).b");
 assert.ok(a.every(Number.isFinite));const groups=upperGroups(a),b=bounds(a);
 assert.ok(groups[0]>100&&groups[2]>100&&groups[1]===0,JSON.stringify(groups));
 assert.ok(a.length/30<4900,JSON.stringify({tris:a.length/30,b,groups}));
 assert.ok(b[2]>-.75&&b[5]<.75);
 console.log({tris:a.length/30,b,groups});
});
if(process.env.DUO_BASE){
 const previous=read(process.env.DUO_BASE+'/public/index.html','utf8'),previousPilots=read(process.env.DUO_BASE+'/public/pilots.js','utf8');
 test('non-duo near and far model meshes unchanged: Kirov, Kazan, Shikana, both rendering backends',()=>{
  let checked=0;for(const venue of ['kirov','kazan','shikana'])for(const soft of [true,false]){
   const a=context(previous,venue,soft,previousPilots),b=context(html,venue,soft),ids=get(a,'garage.map(s=>s.family)');
   for(let i=0;i<ids.length;i++)if(ids[i]!=='duo')for(const expr of [`kart(garage[${i}],true).b`,`farKart(${i}).b`]){
    const x=Buffer.from(new Float32Array(get(a,expr)).buffer),y=Buffer.from(new Float32Array(get(b,expr)).buffer);assert.ok(x.equals(y),venue+' '+soft+' '+i+' '+expr);checked++;
   }
  } console.log({unchangedMeshes:checked});
 });
 test('duo bounds unchanged and far CPU budget below 1.5x; GPU far byte identical',()=>{
  for(const soft of [true,false]){const a=context(previous,'kazan',soft,previousPilots),b=context(html,'kazan',soft),expr="kart(garage.find(s=>s.family==='duo'),true).b",far="farKart(garage.findIndex(s=>s.family==='duo')).b";
   const old=get(a,expr),next=get(b,expr);assert.deepEqual(bounds(next),bounds(old));
   const x=get(a,far),y=get(b,far);if(!soft){assert.ok(Buffer.from(new Float32Array(x).buffer).equals(Buffer.from(new Float32Array(y).buffer)));}else{assert.ok(y.length/x.length<1.5);console.log({old:x.length/30,new:y.length/30,ratio:y.length/x.length,groups:upperGroups(y)});}
  }
 });
}
