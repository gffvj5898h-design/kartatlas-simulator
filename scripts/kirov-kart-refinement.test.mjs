import {readFileSync as read} from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import {test} from 'node:test';
const html=read('public/index.html','utf8'),pilots=read('public/pilots.js','utf8');
function context(h,venue,soft,pilotSource=pilots){const src=(a,b)=>h.slice(h.indexOf(a),h.indexOf(b,h.indexOf(a)));const env=vm.createContext({console,isKazan:venue==='kazan',isShikana:venue==='shikana',isParis:false,window:{},atob,Uint8Array,DataView,ArrayBuffer,Float32Array});vm.runInContext(`let verts=[],colors={};const gl={soft:${soft}};const {PI,sin:S,cos:C,hypot:H,min,max,abs,atan2:A}=Math,TAU=PI*2,clamp=(x,l,h)=>Math.max(l,Math.min(x,h));function mesh(){const b=verts.slice();verts=[];return {b,n:b.length/STRIDE};}`+src('function col(s)','// Partition static triangles')+src('function bar3(a,b,r,paint','function neonBar(')+src('function tube(x,y,z,r,w,s,n','const playerModels=')+pilotSource,env);return env}
const get=(e,s)=>vm.runInContext(s,e);
function bounds(a){let lo=[Infinity,Infinity,Infinity],hi=[-Infinity,-Infinity,-Infinity];for(let j=0;j<a.length;j+=10)for(let k=0;k<3;k++){lo[k]=Math.min(lo[k],a[j+k]);hi[k]=Math.max(hi[k],a[j+k])}return [...lo,...hi]}
function lights(a){let left=0,right=0;for(let i=0;i<a.length;i+=10)if(a[i]>0.90&&a[i+9]===1.31&&a[i+1]>.19){if(a[i+2]>0)right++;else left++;}return {left,right}}
test('Kirov both front emitters inside unchanged body envelope; GPU near, far and software',()=>{
 for(const soft of [true,false]){
  const e=context(html,'kirov',soft),near=get(e,'kart(garage[5],true).b');
  assert.ok(near.every(Number.isFinite));const b=bounds(near);assert.ok(b[0]>=-1.04&&b[3]<=1.04&&b[2]>=-.70&&b[5]<=.70);
  const a=lights(near);assert.ok(a.left>=18&&a.right>=18);assert.ok(near.length/30<70000);
  if(!soft){const far=get(e,'farKart(5).b');const l=lights(far);assert.ok(l.left>10&&l.right>10);assert.ok(far.length/30<10000);assert.ok(near.some((x,i)=>i%10===9&&x===1.42));}
  else assert.ok(!near.some((x,i)=>i%10===9&&x===1.42));
  console.log({soft,lights:a,bounds:b,triangles:near.length/30});
 }
});
test('reflected vehicles are maximum-only and limited to near player and closest rival, no physics hooks',()=>{
 assert.match(html,/if\(maximumQuality&&!classic\)\{\s*if\(!driver&&\(!menu\|\|withPilot&&!gearFeet\)\)reflected.push/);
 assert.match(html,/if\(other&&H\(other\[0\]-X,other\[1\]-Z\)<15\)/);
 assert.match(html,/for\(const item of reflected\)draw\(item.mesh,item.x,item.z,item.a,item.y\|\|0,null,null,item.bodyPose\?\?null\);\s*gl.bindFramebuffer\(gl.FRAMEBUFFER,null\)/);
 assert.match(html,/if\(!skin.family&&!skin.shikana\)for\(const side/);
});
if(process.env.KART_BASE)test('base visual bounds stay within original envelope and non-Kirov meshes are byte identical',()=>{
 const old=read(process.env.KART_BASE,'utf8'),oldPilots=process.env.KART_BASE_PILOTS?read(process.env.KART_BASE_PILOTS,'utf8'):pilots;
 for(const venue of ['kirov','kazan','shikana'])for(const soft of [true,false]){
  const a=context(old,venue,soft,oldPilots),b=context(html,venue,soft);
  const N=get(a,'garage.length');
  for(let i=0;i<N;i++){
   for(const expr of [`kart(garage[${i}],true).b`,`farKart(${i}).b`]){
    const x=get(a,expr),y=get(b,expr);
    if(venue==='kirov'){
     const by=bounds(y);assert.ok(by[0]>=-1.04&&by[3]<=1.04&&by[2]>=-.7&&by[5]<=.7&&by[1]>=-.005&&by[4]<=1.23,JSON.stringify({by,i,soft,expr}));
     assert.deepEqual(get(a,'JSON.stringify(kartEnvelope())'),get(b,'JSON.stringify(kartEnvelope())'));
    }else{
     assert.deepEqual(bounds(y),bounds(x),venue+' '+i+' '+soft+' '+expr);
     assert.ok(Buffer.from(new Float32Array(x).buffer).equals(Buffer.from(new Float32Array(y).buffer)),venue+' '+i+' '+soft+' '+expr);
    }
   }
  }
 }
});
test('Kirov mechanical finishes are explicit, bounded and do not leak into other venue meshes',()=>{
 for(const venue of ['kirov','kazan','shikana']){
  const e=context(html,venue,false),near=get(e,'kart(garage[0],true).b');
  const material=(tag)=>near.filter((x,i)=>i%10===9&&x===tag).length;
  if(venue==='kirov'){
   assert.ok(material(1.44)>500);assert.ok(material(1.45)>=12);assert.ok(near.length/30<70000);
   const compact=get(e,'(steeringRing(.174,.605,0,true),mesh().b)');
   assert.ok(bounds(compact)[4]<.76);
   const full=get(e,'(steeringRing(.174,.605,0,false),mesh().b)');
   assert.ok(bounds(full)[4]>bounds(compact)[4]+.025);
  }else{assert.equal(material(1.44),0);assert.equal(material(1.45),0);}
 }
 assert.match(html,/float machined=step\(1\.435,coating\)/);
 assert.match(html,/vec2 hit=w\.xz\+rv\.xz\*\(4\.44-w\.y\)/);
});
test('Kirov new molded panels, recessed front grip and actual abrasion map are bounded',()=>{
 const asset=read('public/kirov-bumper-material.png');assert.equal(asset.readUInt32BE(16),1024);assert.equal(asset.readUInt32BE(20),512);
 assert.match(html,/texture2D\(bumperMaterial,wearUV\)/);
 assert.match(html,/vec3 grad=sign\(det\)/);
 assert.match(html,/if\(n%2===1&&m===1\)/);
 const e=context(html,'kirov',false);
 const a=get(e,'(kirovFrontGrip(),mesh().b)');
 assert.ok(a.every(Number.isFinite));
 const b=bounds(a);assert.ok(b[3]<=1.025&&b[0]>=.95&&b[2]>=-.18&&b[5]<=.18&&b[4]<.26);
 const near=get(e,'kart(garage[5],true).b');
 assert.ok(near.length/30<70000);
});
