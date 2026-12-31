import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync as read} from 'node:fs';
const html=read('public/index.html','utf8'),pilots=read('public/pilots.js','utf8');
const env=(h,venue,soft,ps=pilots)=>{
 const cut=(a,b)=>{const i=h.indexOf(a),j=h.indexOf(b,i);assert.ok(i>=0&&j>=0,a);return h.slice(i,j)};
 const e=vm.createContext({console,isKazan:venue==='kazan',isShikana:venue==='shikana',isParis:false,window:{},atob,Uint8Array,DataView,ArrayBuffer,Float32Array});
 vm.runInContext(`let verts=[],colors={};const gl={soft:${soft}};const {PI,sin:S,cos:C,hypot:H,min,max,abs,atan2:A}=Math,TAU=PI*2,clamp=(x,l,h)=>Math.max(l,Math.min(x,h));function mesh(){const b=verts.slice();verts=[];return {b,n:b.length/STRIDE};}`+cut('function col(s)','// Partition static triangles')+cut('function bar3(a,b,r,paint','function neonBar(')+cut('function tube(x,y,z,r,w,s,n','const playerModels=')+ps,e);
 return e;
};
const R=(e,s)=>vm.runInContext(s,e);
const bytes=a=>Buffer.from(new Float32Array(a).buffer);
test('RSX maximum quality uses independent real occupied/empty atlas pages and same sampler, only RSX gets Kazan volume',()=>{
 const png=read('public/rsx-kart-ao.png');assert.equal(png.readUInt32BE(16),1024);assert.equal(png.readUInt32BE(20),1024);
 assert.match(html,/aoAsset\.src=isKazan\?'\.\/rsx-kart-ao\.png\?v=125-rsx2'/);
 assert.match(html,/maximumQuality&&kartAOReady\?\(m\.kartAO\|\|0\):0/);
 assert.match(html,/pixelStorei\(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL,gl.NONE\)/);
 assert.match(read('public/sw.js','utf8'),/rsx-kart-ao\.png/);
 assert.match(read('scripts/bake-rsx-ao.py','utf8'),/assert iou>\.95/);
 for(const soft of [true,false]){
  const e=env(html,'kazan',soft);
  for(let i=0;i<6;i++){
   const k=R(e,`kart(garage[${i}],true)`),empty=R(e,`kart(garage[${i}],true,true)`);
   assert.equal(k.kartAO,[2,3,4].includes(i)?1:0);assert.equal(empty.kartAO,[2,3,4].includes(i)?2:0);
   assert.ok(k.b.every(Number.isFinite)&&empty.b.every(Number.isFinite));
   assert.ok(!R(e,`farKart(${i})`).kartAO);
  }
 }
});
test('RSX max-only material terms compiled exclusively for Kazan, reuse existing ambient visibility',()=>{
 const code=html.slice(html.indexOf('shader(gl.FRAGMENT_SHADER,'),html.indexOf('gl.linkProgram(prog)'));
 for(const [k,s,p] of [[true,false,false],[false,false,false],[false,true,false],[false,false,true]])for(const surfaceNormals of [false,true]){
  let f='';vm.runInNewContext(code,{isKazan:k,isShikana:s,isParis:p,surfaceNormals,gl:{FRAGMENT_SHADER:0},shader:(_,src)=>f=src});
  if(k){assert.match(f,/RSX physical finishes/);assert.match(f,/if\(vehicleAO>\.5\)mapped=1\.-exp/);assert.match(f,/Actual neutral ceiling fixture reflection/);}
  else assert.doesNotMatch(f,/RSX physical finishes|Actual neutral ceiling fixture reflection/);
 }
});
if(process.env.RSX_BASE)test('RSX close-only mesh changes preserve every far mesh, other venues and rig pivot landmarks',()=>{
 const base=read(process.env.RSX_BASE,'utf8'),bp=read(process.env.RSX_BASE_PILOTS,'utf8');
 for(const venue of ['kirov','kazan','shikana'])for(const soft of [false,true]){
  const a=env(base,venue,soft,bp),b=env(html,venue,soft);
  for(let i=0;i<R(a,'garage.length');i++){
   assert.ok(bytes(R(a,`farKart(${i}).b`)).equals(bytes(R(b,`farKart(${i}).b`))),venue+' far '+i);
   if(venue!=='kazan'||soft||![2,3,4].includes(i)){
    assert.ok(bytes(R(a,`kart(garage[${i}],true).b`)).equals(bytes(R(b,`kart(garage[${i}],true).b`))),venue+' near '+i);
   }
  }
  if(venue==='kazan'){
   const old=R(a,'kart(garage[4],true)'),next=R(b,'kart(garage[4],true)');
   for(const tag of [1,3,5]){
    const get=k=>Array.from(k.rigData).flatMap((t,i)=>t===tag?k.b.slice(i*10,i*10+10):[]);
    const x=get(old),y=get(next);assert.ok(x.length>0&&bytes(x).equals(bytes(y)),'unchanged rig '+tag);
   }
  }
 }
});
test('RSX compact fixed instrument has finite non-degenerate face normals and reduced height, unique polymer finish',()=>{
 const e=env(html,'kazan',false);
 const a=R(e,'verts=[];rsxInstrument(.174,.605,0);Array.from(verts)');
 assert.ok(a.length>0&&a.length%30===0&&a.every(Number.isFinite));
 let maxY=0,maxZ=0,glass=0;
 for(let i=0;i<a.length;i+=30){
  const pos=[0,10,20].map(j=>a.slice(i+j,i+j+3));
  const A=pos[1].map((x,k)=>x-pos[0][k]),B=pos[2].map((x,k)=>x-pos[0][k]);
  const cross=[A[1]*B[2]-A[2]*B[1],A[2]*B[0]-A[0]*B[2],A[0]*B[1]-A[1]*B[0]];
  assert.ok(Math.hypot(...cross)>1e-10,'non-degenerate instrument triangle');
  for(const p of pos){maxY=Math.max(maxY,p[1]);maxZ=Math.max(maxZ,Math.abs(p[2]));}
  if(Math.abs(a[i+9]-.97)<.00001)glass++;
 }
 assert.ok(maxY<.76&&maxZ<.10&&glass>0);
 const count=k=>{let n=0;for(let i=9;i<k.b.length;i+=10)if(Math.abs(k.b[i]-1.46)<.0001)n++;return n};
 for(const soft of [true,false]){
  const m=env(html,'kazan',soft);
  for(let i=0;i<6;i++)assert.equal(count(R(m,`kart(garage[${i}],true)`))>0,!soft&&[2,3,4].includes(i));
 }
});
test('RSX optics and scuff shading are isolated from other venue GLSL',()=>{
 const code=html.slice(html.indexOf('shader(gl.FRAGMENT_SHADER,'),html.indexOf('gl.linkProgram(prog)'));
 for(const [k,s,p] of [[true,false,false],[false,false,false],[false,true,false],[false,false,true]])for(const surfaceNormals of [false,true]){
  let f='';vm.runInNewContext(code,{isKazan:k,isShikana:s,isParis:p,surfaceNormals,gl:{FRAGMENT_SHADER:0},shader:(_,src)=>f=src});
  assert.equal(f.includes('RSX impact band'),k);
 }
 assert.match(html,/if\(rsx&&!gl\.soft\)\{rsxInstrument/);
});
