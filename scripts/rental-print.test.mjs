import {readFileSync as read} from 'node:fs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
const h=read('public/index.html','utf8'),p=read('public/pilots.js','utf8');
test('rental suit uses the same native venue art as the menu and isolated texture material',()=>{
 const png=read('public/rental-suit-print.png');assert.equal(png.readUInt32BE(16),1024);assert.equal(png.readUInt32BE(20),512);assert.equal(png[25],6);
 assert.match(h,/coatIn<=-1048577\./);assert.match(h,/rentalPrintTex=sampler\(5,'rentalPrint'/);assert.match(h,/texture2D\(rentalPrint,signUV\)/);
 assert.match(read('public/sw.js','utf8'),/rental-suit-print\.png/);
 assert.match(p,/kirovBelt&&!team&&!outfit\.bani&&!distant&&!gl\.soft/);assert.match(p,/if\(team\|\|rentalPrint\|\|outfit\.bani\)return/);
 const cut=(a,b)=>h.slice(h.indexOf(a),h.indexOf(b,h.indexOf(a)));
 for(const soft of [true,false]){
  const e=vm.createContext({console,isKazan:false,isShikana:false,isParis:false,window:{},atob,Uint8Array,DataView,ArrayBuffer,Float32Array});
  vm.runInContext(`let verts=[],colors={};const gl={soft:${soft}};const {PI,sin:S,cos:C,hypot:H,min,max,abs,atan2:A}=Math,TAU=PI*2,clamp=(x,l,h)=>Math.max(l,Math.min(x,h));function mesh(){const b=verts.slice();verts=[];return {b,n:b.length/STRIDE};}`+cut('function col(s)','// Partition static triangles')+cut('function bar3(a,b,r,paint','function neonBar(')+cut('function tube(x,y,z,r,w,s,n','const playerModels=')+p,e);
  const a=vm.runInContext('kart(garage[5],true).b',e),b=vm.runInContext('kart(garage[0],true).b',e);
  const get=arr=>arr.filter((x,i)=>i%10===9&&x<=-1048577&&x>=-1572864);
  assert.equal(get(b).length,0);
  if(soft)assert.equal(get(a).length,0);
  else{assert.ok(get(a).length>100);assert.ok(get(a).every(x=>x>=-1572864));}
 }
});
