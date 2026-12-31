import test from 'node:test';import assert from 'node:assert/strict';import vm from 'node:vm';
import {readFileSync as read} from 'node:fs';import {createHash} from 'node:crypto';
const html=read('public/index.html','utf8'),sw=read('public/sw.js','utf8'),pilots=read('public/pilots.js','utf8');
const cut=(a,b)=>{const i=html.indexOf(a),j=html.indexOf(b,i);assert.ok(i>=0&&j>=0,a);return html.slice(i,j)};
const assign=new Function(cut('function shikanaRivalModel','function packModelIndex')+';return shikanaRivalModel')();
test('six different adult PRO entries fill every six-kart local grid; all local/remote slots avoid duplicates and preview models',()=>{
 const e=vm.createContext({console,isKazan:false,isShikana:true,isParis:false,window:{},atob,Uint8Array,DataView,ArrayBuffer,Float32Array});
 vm.runInContext(`let verts=[],colors={};const gl={soft:true};const {PI,sin:S,cos:C,hypot:H,min,max,abs,atan2:A}=Math,TAU=PI*2,clamp=(x,l,h)=>Math.max(l,Math.min(h,x));function mesh(){const b=verts.slice();verts=[];return {b,n:b.length/STRIDE};}`+
 cut('function col(s)','// Partition static triangles')+cut('function bar3(a,b,r,paint','function neonBar(')+cut('function tube(x,y,z,r,w,s,n','const playerModels=')+pilots,e);
 const r=JSON.parse(vm.runInContext('JSON.stringify({adults:shikanaAdultIndices,display:shikanaDisplayOrder,fleet:garage.map(({id,label,decal,previewOnly})=>({id,label,decal,preview:!!previewOnly}))})',e));
 assert.deepEqual(r.adults,[0,1,2,3,6,7]);assert.deepEqual(r.display,[0,1,2,3,6,7,4,5]);
 assert.deepEqual(r.fleet.map(x=>x.id),['shikana-1','shikana-2','shikana-3','shikana-4','shikana-5','shikana-6','shikana-pro-05','shikana-pro-06']);
 assert.deepEqual(r.adults.map(i=>r.fleet[i].decal),[0,1,2,3,4,5]);assert.ok(r.fleet[4].preview&&r.fleet[5].preview);
 for(const own of r.adults){
  const local=[own,...Array.from({length:5},(_,i)=>assign(r.adults,own,i))];
  assert.equal(new Set(local).size,6);assert.ok(local.every(i=>r.adults.includes(i)));
  for(let me=0;me<6;me++){
   const remote=Array.from({length:6},(_,i)=>i).filter(i=>i!==me).map(i=>assign(r.adults,own,i,me));
   assert.equal(new Set([own,...remote]).size,6);assert.ok(remote.every(i=>r.adults.includes(i)&&i!==own));
   for(const i of [1,3,5].filter(i=>i!==me))assert.equal(assign(r.adults,own,i,me),remote[i-(i>me?1:0)]);
  }
 }
 for(const i of [6,7]){
  const m=vm.runInContext(`kart(garage[${i}],true)`,e);assert.ok(m.b.every(Number.isFinite)&&m.rigData.length===m.n);
  assert.ok(m.b.filter((v,j)=>j%10===9&&v>=4).length>1000);
 }
 assert.match(html,/if\(shikanaGarageActive\)for\(const i of shikanaDisplayOrder\)\$\('skins'\)\.append\(skinButtons\[i\]\)/);
 assert.match(html,/return shikanaRivalModel\(shikanaAdultIndices,selectedKart,onlineRace&&localSlot==null\?fallbackIndex:i,localSlot\)/);
 assert.match(html,/packModelIndex\(\(onlineRace\|\|isShikana\)\?\(p\[5\]\?\?i\):i,i\)/);
 assert.match(read('public/online.js','utf8'),/get slot\(\)\{return room\?\.players\?\.find\(p=>p\.id===id\)\?\.slot\?\?null\}/);
});
function fixture(soft){
 const images=[],calls=[];let current=null;
 class Image{constructor(){images.push(this);this.naturalWidth=2048;this.naturalHeight=4096;this.complete=false}set src(v){this.path=v}get src(){return this.path}finish(){this.complete=true;this.onload?.()}fail(){this.complete=true;this.onerror?.()}}
 const gl={soft,TEXTURE0:0,TEXTURE_2D:1,RGBA:2,UNSIGNED_BYTE:3,TEXTURE_MIN_FILTER:4,LINEAR:5,LINEAR_MIPMAP_LINEAR:6,UNPACK_PREMULTIPLY_ALPHA_WEBGL:7,MAX_TEXTURE_SIZE:8,
  getParameter:()=>4096,activeTexture:v=>calls.push(['active',v]),bindTexture:(...v)=>calls.push(['bind',...v]),texImage2D:(...v)=>calls.push(['upload',...v]),texParameteri:(...v)=>calls.push(['filter',...v]),pixelStorei(){},generateMipmap(){},};
 const document={createElement(){return {width:0,height:0,getContext(){return {drawImage(img){current=img},getImageData(){return {data:{path:current.path}}}}}}}};
 const cv={dataset:{}},decalTex={tag:'single texture'},applyAnisotropy=()=>{};
 const e=vm.createContext({Image,gl,document,cv,decalTex,applyAnisotropy,isShikana:true,Uint8Array});
 vm.runInContext("let decalNative={old:true},decalNativeFailed=true,decalNativeFailedModel={},decalPixels={old:true},decalRasterW=1024,decalRasterH=2048;"+cut('let vinylAsset=null','function ensureNativeDecals'),e);
 const request=preview=>vm.runInContext(`requestVinyl(shikanaAtlasPath(${preview}))`,e);
 const get=()=>vm.runInContext('({vinylRequested,vinylReady,decalPixels,decalNative,decalNativeFailed,decalNativeFailedModel,screen:{...cv.dataset}})',e);
 return {images,calls,request,get,decalTex};
}
test('race/preview atlas single-buffer transitions ignore every late response, clear wrong decal data and preserve old preview',()=>{
 for(const soft of [true,false]){
  const f=fixture(soft);
  f.request(false);const race=f.images[0];f.request(false);assert.equal(f.images.length,1);
  f.request(true);const preview=f.images[1];assert.equal(f.get().decalPixels,null);assert.equal(f.get().screen.shikanaAtlas,'loading-preview');
  race.finish();assert.equal(f.get().vinylReady,'');assert.equal(f.get().screen.shikanaAtlas,'loading-preview');
  preview.finish();assert.equal(f.get().screen.shikanaAtlas,'preview');assert.equal(f.get().vinylReady,'./shikana-atlas.png');
  if(soft)assert.equal(f.get().decalPixels.path,'./shikana-atlas.png');
  f.request(false);const actual=f.images[2];assert.equal(f.get().decalNative,null);assert.equal(f.get().decalNativeFailed,false);assert.equal(f.get().decalPixels,null);
  preview.finish();assert.equal(f.get().vinylReady,'');
  actual.finish();assert.equal(f.get().screen.shikanaAtlas,'race');assert.equal(f.get().vinylReady,'./shikana-race-atlas.png');
  if(soft)assert.equal(f.get().decalPixels.path,'./shikana-race-atlas.png');
  else{assert.ok(f.calls.filter(c=>c[0]==='bind').every(c=>c[2]===f.decalTex));assert.ok(f.calls.some(c=>c[0]==='upload'&&c.includes(actual)));}
  f.request(true);const failed=f.images[3];failed.fail();assert.equal(f.get().screen.shikanaAtlas,'fallback');assert.equal(f.get().vinylReady,'');assert.equal(f.get().decalPixels,null);
  f.request(false);f.images[4].finish();assert.equal(f.get().screen.shikanaAtlas,'race');
 }
 assert.match(html,/requestVinyl\(shikanaAtlasPath\(!!paint\.previewOnly\)\)/);
 assert.match(html,/vinylReady!==vinylRequested/);
});
test('both native-resolution atlas assets remain cached offline; race images generated only by replacing original preview rows',()=>{
 const a=read('public/shikana-atlas.png'),b=read('public/shikana-race-atlas.png');
 for(const f of [a,b]){assert.equal(f.readUInt32BE(16),2048);assert.equal(f.readUInt32BE(20),4096);}
 assert.notEqual(createHash('sha256').update(a).digest('hex'),createHash('sha256').update(b).digest('hex'));
 assert.match(sw,/'\.\/shikana-atlas\.png','\.\/shikana-race-atlas\.png'/);
 assert.match(read('scripts/generate-shikana-atlas.py','utf8'),/entries=\[\(4,\('PRO','05'[\s\S]*?\(5,\('PRO','06'/);
 assert.match(read('public/weekend.js','utf8'),/shikana-pro-0\[56\]/);
});
