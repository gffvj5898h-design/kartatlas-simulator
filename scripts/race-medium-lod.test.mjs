import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync as read} from 'node:fs';
const html=read('public/index.html','utf8'),pilots=read('public/pilots.js','utf8');
const ranges=(a)=>{const lo=[Infinity,Infinity,Infinity],hi=[-Infinity,-Infinity,-Infinity];for(let i=0;i<a.length;i+=10)for(let k=0;k<3;k++){lo[k]=Math.min(lo[k],a[i+k]);hi[k]=Math.max(hi[k],a[i+k]);}return [...lo,...hi]};
function env(venue,soft) {
 const cut=(a,b)=>{const i=html.indexOf(a),j=html.indexOf(b,i);assert.ok(i>=0&&j>=0,a);return html.slice(i,j)};
 const e=vm.createContext({console,isKazan:venue==='kazan',isShikana:venue==='shikana',isParis:false,window:{},atob,Uint8Array,DataView,ArrayBuffer,Float32Array});
 vm.runInContext(`let verts=[],colors={};const gl={soft:${soft}};const {PI,sin:S,cos:C,hypot:H,min,max,abs,atan2:A}=Math,TAU=PI*2,clamp=(x,l,h)=>Math.max(l,Math.min(x,h));function mesh(){const b=verts.slice();verts=[];return {b,n:b.length/STRIDE};}`+cut('function col(s)','// Partition static triangles')+cut('function bar3(a,b,r,paint','function neonBar(')+cut('function tube(x,y,z,r,w,s,n','const playerModels=')+pilots,e);
 return e;
}
const get=(e,s)=>vm.runInContext(s,e);
test('screen-footprint hysteresis avoids rapid detail swaps; unsupported Paris keeps its original scanned mesh',()=>{
 const h=html.slice(html.indexOf('function raceDetailTier('),html.indexOf('function mediumForKart('));
 const c=vm.createContext({});vm.runInContext(h,c);
 assert.equal(c.raceDetailTier(204,false,true),true);
 assert.equal(c.raceDetailTier(220,false,true),false);
 assert.equal(c.raceDetailTier(220,true,true),true);
 assert.equal(c.raceDetailTier(260,true,true),false);
 assert.equal(c.raceDetailTier(149,false,false),true);
 assert.equal(c.raceDetailTier(200,true,false),false);
 assert.match(html,/playerMedium=!menu&&!driver&&mediumForKart/);
 assert.match(html,/if\(typeof isParis!=='undefined'&&isParis\)return false;\n const d=/);
});
test('medium kart retains envelope, controls, decal and GPU rig at a substantially lower triangle budget',()=>{
 const results=[];
 for(const venue of ['kirov','kazan','shikana'])for(const soft of [true,false]){
  const e=env(venue,soft),i=venue==='kirov'?0:venue==='kazan'?4:0;
  const near=get(e,`kart(garage[${i}],true)`),medium=get(e,`mediumKart(garage[${i}],true)`),after=get(e,`kart(garage[${i}],true)`);
  // Building medium is scoped: a subsequent showroom build cannot inherit it.
  assert.ok(Buffer.from(new Float32Array(near.b).buffer).equals(Buffer.from(new Float32Array(after.b).buffer)));
  assert.ok(medium.b.every(Number.isFinite));
  const A=ranges(near.b),B=ranges(medium.b);
  for(const j of [0,2,3,5])assert.ok(Math.abs(A[j]-B[j])<.009,[venue,soft,A,B]);
  assert.ok(Math.abs(A[4]-B[4])<.025,[venue,soft,A,B]);
  assert.ok(medium.b.length<near.b.length*.73,[venue,soft,near.b.length/30,medium.b.length/30]);
  if(venue==='kazan')assert.ok(medium.b.filter((x,j)=>j%10===9&&x>=4).length>1000);
  if(!soft&&venue!=='shikana'){const tags=new Set(medium.rigData);for(const t of [0,1,2,3,5])assert.ok(tags.has(t));}
  results.push({venue,soft,near:near.b.length/30,medium:medium.b.length/30,ratio:medium.b.length/near.b.length});
 }
 console.log(results);
});
