import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync as read} from 'node:fs';
const html=read('public/index.html','utf8'),pilots=read('public/pilots.js','utf8');
function context(h,venue='kirov',soft=false){
 const cut=(a,b)=>h.slice(h.indexOf(a),h.indexOf(b,h.indexOf(a)));
 const e=vm.createContext({console,isKazan:venue==='kazan',isShikana:venue==='shikana',isParis:false,window:{},atob,Uint8Array,DataView,ArrayBuffer,Float32Array});
 vm.runInContext(`let verts=[],colors={};const gl={soft:${soft}};const {PI,sin:S,cos:C,hypot:H,min,max,abs,atan2:A}=Math,TAU=PI*2,clamp=(x,l,h)=>Math.max(l,Math.min(x,h));function mesh(){const b=verts.slice();verts=[];return {b,n:b.length/STRIDE};}`+cut('function col(s)','// Partition static triangles')+cut('function bar3(a,b,r,paint','function neonBar(')+cut('function tube(x,y,z,r,w,s,n','const playerModels=')+pilots,e);return e;
}
const get=(e,s)=>vm.runInContext(s,e);
const near=(a,b,tol=1e-8)=>Math.hypot(...a.map((v,i)=>v-b[i]))<tol;
function fixture(soft=false,side=1){
 const e=context(html,'kirov',soft);
 const b=get(e,`(panelLoft([[0,.3,0,.60,.05,.08],[.3,.33,0,.61,.05,.08],[.6,.30,0,.60,.05,.08]],${side},Array(9).fill('252830'),()=>[[.02,1],[0,.70],[0,.10],[.12],[.4],[.6],[.88],[1,.10],[1,.70],[.98,1]],.78,null,true),mesh().b)`);
 return b;
}
test('Kirov GPU shallow crown shares normals on both sides of seam; molded vertical-to-crown shoulder keeps a crease',()=>{
 for(const side of [1,-1]){
  const b=fixture(false,side);
  const nv=(quad,index)=>b.slice((quad*6+index)*10+6,(quad*6+index)*10+9);
  // Quad receives [A_j,B_j,B_{j+1},A_{j+1},...] so B_j is vertex1
  // and B_{j+1} is vertex2. At their shared boundary both must agree.
  for(const col of [4,5,6]){
   const left=nv(col-1,2),right=nv(col,1);
   assert.ok(near(left,right),JSON.stringify({side,col,left,right}));
   assert.ok(Math.abs(Math.hypot(...left)-1)<1e-7);
  }
  const corner=nv(1,2),top=nv(2,1);
  assert.ok(Math.hypot(...corner.map((x,i)=>x-top[i]))>.10,JSON.stringify({side,corner,top}));
 }
});
if(process.env.PANEL_BASE)test('actual kart: same vertex positions/paint/UV/rig; Kirov near and medium only; software, far and other venues exact',()=>{
 const base=read(process.env.PANEL_BASE,'utf8');
 let total=0,changed=0;
 for(const venue of ['kirov','kazan','shikana'])for(const soft of [true,false]){
  const a=context(base,venue,soft),b=context(html,venue,soft);
  const garage=venue==='kirov'?[0,5]:[0,Math.min(3,get(a,'garage.length')-1)];
  for(const idx of garage){
   for(const [name,expr] of [['near',`kart(garage[${idx}],true)`],['empty',`kart(garage[${idx}],true,true)`],['medium',`mediumKart(garage[${idx}],true)`],['far',`farKart(${idx})`]]){
    const x=get(a,expr),y=get(b,expr);
    assert.equal(x.b.length,y.b.length);
    assert.equal(!!x.rigData,!!y.rigData);
    if(x.rigData)assert.deepEqual(Buffer.from(x.rigData),Buffer.from(y.rigData));
    let diff=0;
    for(let i=0;i<x.b.length;i+=10){
     for(const k of [0,1,2,3,4,5,9])assert.equal(Math.fround(y.b[i+k]),Math.fround(x.b[i+k]),`${venue} ${soft} ${name} ${i+k}`);
     const old=x.b.slice(i+6,i+9),next=y.b.slice(i+6,i+9);
     if(!near(old,next,1e-7)){
      assert.ok(Math.abs(Math.hypot(...next)-1)<1e-7);
      assert.ok(old.reduce((s,n,i)=>s+n*next[i],0)>.55);
      diff++;
     }
    }
    if(venue==='kirov'&&!soft&&name!=='far'){assert.ok(diff>0);changed+=diff;total+=x.b.length/10;}
    else assert.equal(diff,0,`${venue} ${soft} ${name}`);
   }
  }
 }
 console.log({total,changed});
});
test('Kirov dielectric shell material, soft highlight shoulder and linear fixture lobe are explicitly scoped',()=>{
 assert.match(html,/metal\*=1\.-step\(\.73,coating\)\*step\(coating,\.90\)/);
 assert.match(html,/float shellDielectric=step\(\.73,coat\)\*step\(coat,\.90\)/);
 assert.match(html,/if\(shellDielectric>\.5\)lin\+=pow\(max\(shellLobe,vec3\(0\.\)\),vec3\(2\.2\)\)\*1\.18/);
 assert.match(html,/mapped=radiance\/\(1\.\+radiance\*\.22\+\.53\*max\(0\.,peak-\.56\)\)/);
 assert.match(read('public/sw.js','utf8'),/panel-finish1/);
});
