import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync as read} from 'node:fs';
const html=read('public/index.html','utf8'),pilots=read('public/pilots.js','utf8'),baseStart=html.indexOf('function raster(canvas){'),baseEnd=html.indexOf('</script><script>',baseStart),src=html.slice(baseStart,baseEnd);
const cut=(a,b)=>html.slice(html.indexOf(a),html.indexOf(b,html.indexOf(a)));
const lib=new Function('STRIDE',cut('function softwareRigJoint','// One transient cache per renderer')+'return {softwareRigJoint,softwareRigMatrix,softwareRigLayout,buildLightingIndex}')(10);
const {softwareRigJoint:joint,softwareRigMatrix:matrix,softwareRigLayout:layout,buildLightingIndex:index}=lib;
function pos(M,v,n=false){return [0,4,8].map(i=>M[i]*v[0]+M[i+1]*v[1]+M[i+2]*v[2]+(n?0:M[i+3]))}
function shader(v,key,motion,n=false){
 const [px,py,pz,x,y,z,a]=joint(key,motion),p=[px,py,pz],u=n?v:v.map((t,i)=>t-p[i]),c=Math.cos(a),s=Math.sin(a),q=1-c,d=x*u[0]+y*u[1]+z*u[2],ax=[x,y,z],cross=[y*u[2]-z*u[1],z*u[0]-x*u[2],x*u[1]-y*u[0]];
 return u.map((t,i)=>t*c+cross[i]*s+ax[i]*d*q+(n?0:p[i]));
}
test('software matrices match the actual GPU Rodrigues joint transform, zero pose bypasses',()=>{
 const motion=[.86,-.24,-3.9,-1.7];
 for(const key of [1,2,3,4,5,17,128,255]){
  assert.equal(matrix(key,[0,0,0,0]),null);
  const M=matrix(key,motion);assert.ok(M);
  for(const n of [false,true])for(const v of [[.20,.75,-.10],[-.60,.14,.53],[.58,.31,-.54],[.1,.2,.3]]){
   const a=pos(M,v,n),b=shader(v,key,motion,n);
   for(let i=0;i<3;i++)assert.ok(Math.abs(a[i]-b[i])<1e-12);
  }
 }
 assert.equal(matrix(0,motion),null);assert.equal(matrix(16,motion),null);
 assert.match(html,/axis=vec3\(\.946917,-\.321952,0\.\)/);
 assert.match(html,/pivot=vec3\(-\.31,\.865,0\.\)/);
});
test('rig-aware shading cache separates joints; conservative block bounds cover all rotated vertices',()=>{
 const v=[.2,.7,.15,.4,.5,.7,1,0,0,.81];
 const p=Float32Array.from([...v,...v,...v,...v]),keys=Uint8Array.from([0,1,1,2]);
 assert.equal(index(p).count,1);const c=index(p,keys);assert.equal(c.count,3);assert.equal(c.ids[1],c.ids[2]);assert.notEqual(c.ids[0],c.ids[1]);
 const blocks=[[]],l=layout({blocks},p,keys);assert.deepEqual(l.kinds,[1,2]);assert.ok(l.pad[0]>0);const motion=[.95,-.36,3.8,5.1];
 for(let i=1;i<keys.length;i++){const a=pos(matrix(keys[i],motion),v);assert.ok(Math.hypot(...a.map((x,j)=>x-v[j]))<=l.pad[0]);}
});
test('actual software Kirov and Sodi models have correct rig keys; empty and far remain unanimated',()=>{
 for(const [venue,idx] of [['kirov',5],['kazan',4]]){
  const env=vm.createContext({console,isKazan:venue==='kazan',isShikana:false,isParis:false,window:{},atob,Uint8Array,DataView,ArrayBuffer,Float32Array});
  vm.runInContext(`let verts=[],colors={};const gl={soft:true};const {PI,sin:S,cos:C,hypot:H,min,max,abs,atan2:A}=Math,TAU=PI*2,clamp=(x,l,h)=>Math.max(l,Math.min(x,h));function mesh(){const b=verts.slice();verts=[];return {b,n:b.length/STRIDE};}`+
   cut('function col(s)','// Partition static triangles')+cut('function bar3(a,b,r,paint','function neonBar(')+cut('function tube(x,y,z,r,w,s,n','const playerModels=')+pilots,env);
  const m=vm.runInContext(`mediumKart(garage[${idx}],true)`,env),tags=new Set(m.rigData);
  assert.equal(m.b.length,m.n*10);assert.equal(m.rigData.length,m.n);
  for(const t of [0,1,2,3,5])assert.ok(tags.has(t),venue+' key '+t);
  assert.ok([...tags].some(t=>t>16));assert.ok(m.rigData.filter(x=>x===0).length>m.n*.3);
  assert.equal(vm.runInContext(`kart(garage[${idx}],false,true).rigData`,env),undefined);
  assert.equal(vm.runInContext(`farKart(${idx}).rigData`,env),undefined);
  console.log(venue,{vertices:m.n,tagged:m.n-m.rigData.filter(x=>x===0).length});
 }
 assert.match(html,/m\.b\.rigKeys=key/);assert.match(html,/if\(gl\.soft&&m\.b\.rigKeys\).*gl\.uniform4f\('rigMotion',0,0,0,0\)/);
});
function fixture(source){
 const raster=new Function('STRIDE','decalPixels','surfacePixels','state','inLens',source+';return raster')(10,null,null,'go',()=>true),W=257,H=171;
 let image;const canvas={width:W,height:H,getContext(){return {createImageData(w,h){return {data:new Uint8ClampedArray(w*h*4)}},putImageData(img){image=Buffer.from(img.data)}}}},gl=raster(canvas);
 const u=(k,...v)=>gl['uniform'+v.length+'f'](k,...v);
 u('eye',-3,1,0);u('obj',0,0,0);u('front',1,0,0);u('right',0,0,1);u('up',0,1,0);u('rot',1,0);u('res',1,1.5);u('moving',1);u('modern',1);u('photo',1);u('light0',1,2,0,1);u('tint0',.4,.1,.8);u('light1',-1,2,1,1);u('tint1',.2,.9,.4);
 const vert=(x,y,z)=>[x,y,z,.22,.38,.55,-1,0,0,.81],q=[...vert(0,.1,-.8),...vert(.12,1.5,-.7),...vert(.3,1.3,.8),...vert(0,.1,-.8),...vert(.3,1.3,.8),...vert(0,.25,.7)];
 const p=Float32Array.from(q),b=gl.createBuffer();b.rigKeys=Uint8Array.from([1,1,1,1,1,1]);gl.bindBuffer(0,b);gl.bufferData(0,p);
 return {render(motion,tags=true,moving=1){u('moving',moving);b.rigKeys=tags?Uint8Array.from([1,1,1,1,1,1]):null;delete b.lightingIndex;u('rigMotion',...motion);gl.clear();gl.drawArrays();gl.present();return image},p};
}
test('actual raster moves tagged triangle under steering; unchanged zero pose has exact pixels and source array',()=>{
 const f=fixture(src),original=Buffer.from(f.p.buffer.slice(0)),zero=f.render([0,0,0,0]),fixed=f.render([.9,0,0,0],false),turned=f.render([.9,0,0,0]);
 assert.deepEqual(zero,fixed);assert.notDeepEqual(turned,zero);assert.deepEqual(Buffer.from(f.p.buffer),original);assert.deepEqual(f.render([0,0,0,0]),zero);
});

test('shared wheel animation also transforms nonmoving-material vertices, and larger conservative scan stays exact',()=>{
 const f=fixture(src),flat=f.render([0,0,0,0],true,0),flatTurn=f.render([.9,0,0,0],true,0);
 assert.notDeepEqual(flatTurn,flat);
 const ref=fixture(src.replace('(moving&&w*h<=245000?96:12)','12'));
 for(const motion of [[0,0,0,0],[.9,0,0,0],[-.9,.3,2,4]])assert.deepEqual(f.render(motion),ref.render(motion));
});
