import {readFileSync as read} from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import {test} from 'node:test';
const html=read('public/index.html','utf8'),pilots=read('public/pilots.js','utf8'),asset=read('public/kirov-body-asset.js','utf8');
const cut=(a,b)=>{const j=html.indexOf(a),k=html.indexOf(b,j);assert.ok(j>=0&&k>j);return html.slice(j,k)};
function env(soft=false,venue='kirov'){
 const e=vm.createContext({console,isKazan:venue==='kazan',isShikana:venue==='shikana',isParis:false,window:{},atob,Uint8Array,DataView,ArrayBuffer,Float32Array});
 vm.runInContext(`let verts=[],colors={},damPaintPending=false;const gl={soft:${soft}};const {PI,sin:S,cos:C,hypot:H,min,max,abs,atan2:A}=Math,TAU=PI*2,clamp=(x,l,h)=>Math.max(l,Math.min(x,h));function mesh(){const b=verts.slice(),damPaint=damPaintPending;damPaintPending=false;verts=[];return {b,n:b.length/STRIDE,damPaint};}`+asset+cut('function col(s)','// Partition static triangles')+cut('function bar3(a,b,r,paint','function neonBar(')+cut('function tube(x,y,z,r,w,s,n','const playerModels=')+pilots,e);
 return expr=>vm.runInContext(expr,e);
}
test('Blender source has seven independently modeled parts, indexed triangle/UV/AO fields are valid',()=>{
 const e=vm.createContext({window:{}});vm.runInContext(asset,e);const data=e.window.EkartKirovBody;
 assert.deepEqual(Object.keys(data),['side','sill','wing','front','nose','deck','bumper']);
 let n=0,allAO=[];
 for(const groups of Object.values(data))for(const group of Object.values(groups)){
  const v=Buffer.from(group.v,'base64'),i=Buffer.from(group.i,'base64');
  assert.equal(v.length%18,0);assert.equal(i.length%6,0);
  for(let j=0;j<i.length;j+=2)assert.ok(i.readUInt16LE(j)<v.length/18);
  for(let j=0;j<v.length;j+=18){const normal=Math.hypot(v.readInt16LE(j+6),v.readInt16LE(j+8),v.readInt16LE(j+10))/32767;assert.ok(normal>.98&&normal<1.02);allAO.push(v.readUInt16LE(j+16)/65535);}
  n+=i.length/6;
 }
 assert.ok(n>10000&&n<23000);assert.ok(Math.min(...allAO)<.68&&Math.max(...allAO)>.98);
});
test('new asset actually replaces near Kirov body and preserves both corporate UVs, no rig/physics change',()=>{
 const get=env();assert.equal(get('hasKirovBodyImport()'),true);
 const aero=get('(kirovImportedPart(garage[15],"side",1),mesh().b)');
 assert.ok(aero.some((n,i)=>i%10===9&&n<=-8388609&&n>=-12582912));
 assert.ok(aero.every(Number.isFinite));
 const bani=get('(kirovImportedPart(garage[16],"side",1),mesh().b)');
 assert.ok(bani.some((n,i)=>i%10===9&&n<=-2097153&&n>=-3145728));
 const totals=get('kirovDisplayOrder.map(i=>{const b=kart(garage[i],true).b;return [garage[i].id,b.length/30,b.every(Number.isFinite)]})');
 console.log('imported runtime triangles',totals);
 for(const [id,n,valid] of totals)assert.ok(valid&&n<75000,JSON.stringify({id,n,valid}));
 assert.equal(get('(raceMediumDetail=true,hasKirovBodyImport())'),false);
 assert.equal(env(true)('hasKirovBodyImport()'),false);
 assert.equal(env(false,'kazan')('hasKirovBodyImport()'),false);
 assert.equal(env(false,'shikana')('hasKirovBodyImport()'),false);
});
test('imported part has actual area, smooth outward normals and carbon finish, including mirrored side',()=>{
 const get=env();
 for(const side of [-1,1]){
  const a=get(`(kirovImportedPart(garage[0],"side",${side}),mesh().b)`);
  let valid=0,bad=0;
  for(let j=0;j<a.length;j+=30){
   const u=a.slice(j+10,j+13).map((v,k)=>v-a[j+k]),v=a.slice(j+20,j+23).map((v,k)=>v-a[j+k]);
   const cross=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]],l=Math.hypot(...cross);
   if(l<1e-10)continue;const dot=cross.reduce((t,v,k)=>t+v*a[j+6+k],0)/l;valid++;if(dot<-.05)bad++;
  }
  assert.ok(valid>1000&&bad/valid<.03,JSON.stringify({side,valid,bad}));
 }
 const front=get('(kirovImportedPart(garage[0],"front"),mesh().b)');
 assert.ok(front.some((v,i)=>i%10===9&&v===1.47));
});
test('Kirov wing paint splits keep the original surface area and flat colours at cut edges',()=>{
 const get=env();
 const mesh=get(`(verts=[],paintWingFace([[0,0,0,0,1,0,1,0],[1,0,0,0,1,0,1,1],[0,0,1,0,1,0,1,.46]],{style:'rosso',trim:'aabbcc'},'880011',.785),verts.slice())`);
 let area=0;
 const inks=new Set();
 for(let i=0;i<mesh.length;i+=30){
  const pt=j=>mesh.slice(i+j,i+j+10);
  const a=pt(0),b=pt(10),c=pt(20);
  area+=Math.abs((b[0]-a[0])*(c[2]-a[2])-(b[2]-a[2])*(c[0]-a[0]))/2;
  for(const p of [a,b,c])assert.deepEqual(p.slice(3,6),a.slice(3,6));
  inks.add(a.slice(3,6).join(','));
 }
 assert.equal(inks.size,4);
 assert.ok(Math.abs(area-.5)<1e-8);
});
