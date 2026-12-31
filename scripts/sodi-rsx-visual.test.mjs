import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync as read} from 'node:fs';
const html=read('public/index.html','utf8'),pilots=read('public/pilots.js','utf8');
function env(h,venue,soft,ps=pilots){
 const cut=(a,b)=>{const i=h.indexOf(a),j=h.indexOf(b,i);assert.ok(i>=0&&j>=0,a);return h.slice(i,j)};
 const e=vm.createContext({console,isKazan:venue==='kazan',isShikana:venue==='shikana',isParis:false,window:{},atob,Uint8Array,DataView,ArrayBuffer,Float32Array});
 vm.runInContext(`let verts=[],colors={};const gl={soft:${soft}};const {PI,sin:S,cos:C,hypot:H,min,max,abs,atan2:A}=Math,TAU=PI*2,clamp=(x,l,h)=>Math.max(l,Math.min(x,h));function mesh(){const b=verts.slice();verts=[];return {b,n:b.length/STRIDE};}`+cut('function col(s)','// Partition static triangles')+cut('function bar3(a,b,r,paint','function neonBar(')+cut('function tube(x,y,z,r,w,s,n','const playerModels=')+ps,e);
 return e;
}
const get=(e,s)=>vm.runInContext(s,e);
function bounds(a){
 const lo=[Infinity,Infinity,Infinity],hi=[-Infinity,-Infinity,-Infinity];for(let i=0;i<a.length;i+=10)for(let k=0;k<3;k++){lo[k]=Math.min(lo[k],a[i+k]);hi[k]=Math.max(hi[k],a[i+k]);}return [...lo,...hi];
}
test('catalog RSX adult, junior and Sport have crisp model decals, low empty bucket, unchanged XY envelope and actual rig',()=>{
 const asset=read('public/sodi-rsx-decal-atlas.png');assert.equal(asset.readUInt32BE(16),2048);assert.equal(asset.readUInt32BE(20),4096);
 assert.match(html,/isKazan\?'\.\/sodi-rsx-decal-atlas\.png'/);assert.match(read('public/sw.js','utf8'),/sodi-rsx-decal-atlas\.png/);
 for(const soft of [true,false]){
  const e=env(html,'kazan',soft);
  for(const i of [2,3,4]){
   const k=get(e,`kart(garage[${i}],true)`),empty=get(e,`kart(garage[${i}],true,true)`),far=get(e,`farKart(${i})`);
   assert.ok(k.b.every(Number.isFinite)&&empty.b.every(Number.isFinite)&&far.b.every(Number.isFinite));
   const b=bounds(k.b),be=bounds(empty.b);
   assert.ok(b[0]>=-1.04&&b[3]<=1.04&&b[2]>=-.7&&b[5]<=.7);assert.ok(be[4]<.83);
   assert.ok(k.b.filter((x,j)=>j%10===9&&x>=4).length>1000);
   assert.ok(far.b.filter((x,j)=>j%10===9&&x>=4).length>500);
   assert.ok(k.b.length/30<(soft?25000:40000));assert.ok(far.b.length/30<(soft?3400:4800));
   assert.equal(k.rigData.length,k.b.length/10);const tags=new Set(k.rigData);for(const t of [0,1,2,3,5])assert.ok(tags.has(t));assert.ok([...tags].some(v=>v>16));assert.equal(empty.rigData,undefined);assert.equal(far.rigData,undefined);
  }
  assert.ok(get(e,'wheel.rigData')?.some(t=>t===4));
 }
});
test('Kazan reflections use the neutral hall ceiling and compress white highlight clipping; other venue shader unchanged',()=>{
 assert.match(html,/isKazan\?'6\.43':'4\.44'/);
 assert.match(html,/isKazan\?'vec2\(abs\(mod\(source\.x-5\.,8\.\)-4\.\),abs\(mod\(source\.y-3\.,10\.\)-5\.\)\)'/);
 assert.match(html,/isKazan\?\x60\/\/ Retain highlight detail/);
});
if(process.env.SODI_BASE)test('exact v76 isolation: all other venue/model geometry byte-identical; RSX horizontal envelope exact',()=>{
 const old=read(process.env.SODI_BASE,'utf8'),oldPilots=read(process.env.SODI_BASE_PILOTS,'utf8');
 for(const venue of ['kirov','kazan','shikana'])for(const soft of [true,false]){
  const a=env(old,venue,soft,oldPilots),b=env(html,venue,soft),N=get(a,'garage.length');
  for(let i=0;i<N;i++){
   for(const expr of [`kart(garage[${i}],true).b`,`farKart(${i}).b`]){
    const x=get(a,expr),y=get(b,expr);
    if(venue==='kazan'&&[2,3,4].includes(i)){
     if(expr.startsWith('kart')){const A=bounds(x),B=bounds(y);for(const j of [0,2,3,5])assert.equal(A[j],B[j]);}
    }else assert.ok(Buffer.from(new Float32Array(x).buffer).equals(Buffer.from(new Float32Array(y).buffer)),venue+' '+i+' '+soft+' '+expr);
   }
  }
 }
});
