import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync as read,writeFileSync as write,mkdirSync as mkdir} from 'node:fs';
const html=read('public/index.html','utf8'),pilots=read('public/pilots.js','utf8');
const legacy=pilots.replace("shikanaAdult=!!s.shikana&&!s.previewOnly&&s.family!=='duo',upright","shikanaAdult=false,upright");
assert.notEqual(legacy,pilots);
function env(h,p,venue,soft){
 const cut=(a,b)=>{const i=h.indexOf(a),j=h.indexOf(b,i);assert.ok(i>=0&&j>=0,a);return h.slice(i,j)};
 const e=vm.createContext({console,isKazan:venue==='kazan',isShikana:venue==='shikana',isParis:false,window:{},atob,Uint8Array,DataView,ArrayBuffer,Float32Array});
 vm.runInContext(`let verts=[],colors={};const gl={soft:${soft}};const {PI,sin:S,cos:C,hypot:H,min,max,abs,atan2:A}=Math,TAU=PI*2,clamp=(x,l,h)=>Math.max(l,Math.min(x,h));function mesh(){const b=verts.slice();verts=[];return {b,n:b.length/STRIDE};}`+
 cut('function col(s)','// Partition static triangles')+cut('function bar3(a,b,r,paint','function neonBar(')+cut('function tube(x,y,z,r,w,s,n','const playerModels=')+p+
 `;let traces=[],headRange=[];const rawLimb=pilotLimb,rawHelmet=pilotHelmet,rawGrip=kirovGripGlove;pilotLimb=function(r,style,k,kind,...args){const start=verts.length;rawLimb(r,style,k,kind,...args);traces.push({kind,k,start,end:verts.length,r});};kirovGripGlove=function(r,style,k,...args){const start=verts.length;rawGrip(r,style,k,...args);traces.push({kind:'glove',k,start,end:verts.length,refined:true});};pilotHelmet=function(...args){const a=verts.length;rawHelmet(...args);headRange=[a,verts.length]};`,e);
 return e;
}
const run=(e,code)=>vm.runInContext(code,e),eq=(a,b)=>Buffer.from(Float32Array.from(a).buffer).equals(Buffer.from(Float32Array.from(b).buffer));
const bounds=(a,stride=10)=>{const lo=[Infinity,Infinity,Infinity],hi=[-Infinity,-Infinity,-Infinity];for(let j=0;j<a.length;j+=stride)for(let k=0;k<3;k++){lo[k]=Math.min(lo[k],a[j+k]);hi[k]=Math.max(hi[k],a[j+k]);}return [...lo,...hi]};
const pose=(e,i,d)=>JSON.parse(run(e,`verts=[];traces=[];headRange=[];makePilot(garage[${i}],${d});JSON.stringify({traces:traces.map(t=>({...t,position:verts.slice(t.start,t.end).filter((_,j)=>j%10<3)})),head:verts.slice(...headRange).filter((_,j)=>j%10<3),all:verts})`));
const headCenter=a=>{const b=bounds(a,3);return b.slice(0,3).map((v,i)=>(v+b[i+3])/2)};
test('four adult PRO pilots: upright back, bent elbows and unchanged wrist/pedal endpoints and fitted GPU glove across LODs',()=>{
 for(const soft of [true,false]){
  const old=env(html,legacy,'shikana',soft),cur=env(html,pilots,'shikana',soft);
  for(const i of [0,1,2,3])for(const d of [false,true]){
   const a=pose(old,i,d),b=pose(cur,i,d),oldHead=headCenter(a.head),head=headCenter(b.head);
   assert.ok(head[0]<-.22&&head[1]>.95&&head[1]<1.04,JSON.stringify(head));
   assert.ok(head[0]<oldHead[0]-.13&&head[1]>oldHead[1]+.025);
   for(const [j,t] of b.traces.entries()){
    if(t.kind==='arm'){assert.ok(t.r[0][0]<-.34);assert.deepEqual(t.r.at(-1).slice(0,3),[.123,.615,.141]);}
    if(t.kind==='glove'&&t.refined){
     assert.ok(!soft&&!d);assert.equal(a.traces[j].kind,'glove');assert.equal(a.traces[j].k,t.k);
     const B=bounds(t.position,3);assert.ok(B[0]>.10&&B[3]<.23&&B[1]>.55&&B[4]<.68&&Math.max(Math.abs(B[2]),Math.abs(B[5]))<.20,JSON.stringify(B));
     assert.ok(t.position.length>a.traces[j].position.length); // Curled glove; actual rim/arm shared-rig parity in cockpit test.
    }else if(t.kind==='glove'||t.kind==='boot')assert.ok(eq(a.traces[j].position,t.position),t.kind);
   }
   assert.ok(b.all.every(Number.isFinite));
   assert.ok(b.all.length>a.all.length,'surface-fitted restraint added');
  }
  for(const i of [4,5])for(const d of [true,false])assert.ok(eq(pose(old,i,d).all,pose(cur,i,d).all),'MINI/TWIN pose unchanged');
 }
});
test('surface-fitted adult PRO shoulder and lap webbing bounded and does not add a duplicate legacy strap',()=>{
 const off=pilots.replace("if(kirovBelt||shikanaBelt)kirovHarness(rings,pt,n,distant,shikanaBelt?'shikana':'kirov');","if(kirovBelt)kirovHarness(rings,pt,n,distant);");
 assert.notEqual(off,pilots);
 for(const soft of [true,false]){
  const a=env(html,off,'shikana',soft),b=env(html,pilots,'shikana',soft);
  for(const i of [0,1,2,3])for(const d of [false,true]){
   const old=pose(a,i,d).all,now=pose(b,i,d).all,B=bounds(now),A=bounds(old),extra=(now.length-old.length)/30;
   assert.ok(extra>20&&extra<260,extra);
   assert.ok(B[0]>=-.61&&B[0]<-.57&&B[0]<=A[0],'strap reaches existing hoop crossbar');
   assert.deepEqual(B.slice(1),A.slice(1),'belt does not expand limb/helmet limits');
  }
 }
 assert.match(html,/if\(!empty&&skin\.shikana&&!shikanaAdult&&skin\.family!=='duo'\)for\(const k of \[-1,1\]\)shikanaHarness\(k\)/);
});
test('adult PRO helmet lacquer and clean accent change only paint, not optical geometry or visor',()=>{
 const oldPaint=pilots.replace("rentalHelmet=s.number==='11'&&!gl.soft&&!distant,shikanaAdult=!!s.shikana&&!s.previewOnly&&s.family!=='duo'","rentalHelmet=s.number==='11'&&!gl.soft&&!distant,shikanaAdult=false");
 assert.notEqual(oldPaint,pilots);
 for(const soft of [true,false]){
  const a=env(html,oldPaint,'shikana',soft),b=env(html,pilots,'shikana',soft);
  for(const i of [0,1,2,3]){
   const expr=`verts=[];pilotHelmet(garage[${i}],pilotSet(garage[${i}]),false);verts.slice()`,x=run(a,expr),y=run(b,expr);
   assert.equal(x.length,y.length);let different=0;
   for(let j=0;j<x.length;j+=10){
    for(const k of [0,1,2,6,7,8])assert.equal(x[j+k],y[j+k]);
    if(x[j+9]===.97)assert.deepEqual(Array.from(x.slice(j,j+10)),Array.from(y.slice(j,j+10)),'visor material and optics unchanged');
    if([3,4,5,9].some(k=>x[j+k]!==y[j+k]))different++;
   }
   assert.ok(different>1000);
  }
  for(const i of [4,5]){
   const expr=`verts=[];pilotHelmet(garage[${i}],pilotSet(garage[${i}]),false);verts.slice()`;
   assert.ok(eq(run(a,expr),run(b,expr)),'preview helmet unchanged');
  }
 }
});
test('actual adult Shikana near/medium rig includes rim, arms, helmet and wheels; far/empty/preview remain unanimated',()=>{
 for(const soft of [true,false]){
  const e=env(html,pilots,'shikana',soft);
  for(const i of [0,1,2,3]){
   for(const expr of [`kart(garage[${i}],true)`,`mediumKart(garage[${i}],true)`]){
    const m=run(e,expr),keys=new Set(m.rigData);
    assert.equal(m.b.length,m.n*10);assert.equal(m.rigData.length,m.n);
    for(const k of [0,1,2,3,5])assert.ok(keys.has(k),expr+' key '+k);assert.ok([...keys].some(k=>k>16));
    assert.ok(m.rigData.filter(x=>x===0).length>m.n*.3);
   }
   assert.equal(run(e,`kart(garage[${i}],true,true).rigData`),undefined);
   assert.equal(run(e,`farKart(${i}).rigData`),undefined);
  }
  for(const i of [4,5])assert.equal(run(e,`kart(garage[${i}],true).rigData`),undefined);
  assert.ok(run(e,'wheel.rigData').every(k=>k===4));
 }
});
if(process.env.SHIKANA_POSE_BASE_HTML&&process.env.SHIKANA_POSE_BASE_PILOTS)test('actual v97 source isolation: fixed hardware, Kirov/Sodi and MINI/TWIN byte-identical',()=>{
 const oldH=read(process.env.SHIKANA_POSE_BASE_HTML,'utf8'),oldP=read(process.env.SHIKANA_POSE_BASE_PILOTS,'utf8');
 for(const venue of ['kirov','kazan','shikana'])for(const soft of [true,false]){
  const a=env(oldH,oldP,venue,soft),b=env(html,pilots,venue,soft),n=run(a,'garage.length');
  for(let i=0;i<n;i++){
   for(const expr of [`kart(garage[${i}],true,true).b`,`kart(garage[${i}],true).b`,`farKart(${i}).b`]){
    const x=run(a,expr),y=run(b,expr);
    if(venue!=='shikana'||i>=4||expr.includes('true,true'))assert.ok(eq(x,y),venue+' '+i+' '+soft+' '+expr);
    else{const X=bounds(x),Y=bounds(y);for(const j of [0,2,3,5])assert.equal(X[j],Y[j]);}
   }
  }
 }
});
if(process.env.SHIKANA_POSE_RENDER&&process.env.SHIKANA_POSE_BASE_HTML&&process.env.SHIKANA_POSE_BASE_PILOTS){
 const dir=process.env.SHIKANA_POSE_RENDER;mkdir(dir,{recursive:true});
 const oldH=read(process.env.SHIKANA_POSE_BASE_HTML,'utf8'),oldP=read(process.env.SHIKANA_POSE_BASE_PILOTS,'utf8');
 const raw=html.slice(html.indexOf('function raster(canvas){'),html.indexOf('</script><script>',html.indexOf('function raster(canvas){')));
 const decal=process.env.SHIKANA_DECAL_RGBA?new Uint8ClampedArray(read(process.env.SHIKANA_DECAL_RGBA)):null;
 const raster=new Function('STRIDE','decalPixels','decalRasterW','decalRasterH','surfacePixels','state','inLens',raw+';return raster')(10,decal,1024,2048,null,'menu',()=>true);
 for(const soft of [false,true]){
  const a=env(oldH,oldP,'shikana',soft),b=env(html,pilots,'shikana',soft);
  for(const [id,e] of [['old',a],['new',b]]){
   const model=run(e,'kart(garage[0],true)'),arr=Float32Array.from(model.b);
   for(const [view,X,Y,Z] of [['front',2.4,1.4,-1.7],['headon',2.35,1.02,0],['side',.15,1,-2.50]]){
    const W=1100,H=760;let out;
    const canvas={width:W,height:H,getContext(){return {createImageData(w,h){return {data:new Uint8ClampedArray(w*h*4)}},putImageData(img){out=Buffer.from(img.data)}}}},g=raster(canvas),buf=g.createBuffer();
    g.bindBuffer(0,buf);g.bufferData(0,arr);const hd=Math.atan2(-Z,-X),pitch=Math.atan2(Y-.65,Math.hypot(X,Z)),c=Math.cos(hd),s=Math.sin(hd);
    g.uniform3f('eye',X,Y,Z);g.uniform3f('obj',0,0,0);g.uniform3f('front',c*Math.cos(pitch),-Math.sin(pitch),s*Math.cos(pitch));g.uniform3f('up',c*Math.sin(pitch),Math.cos(pitch),s*Math.sin(pitch));g.uniform3f('right',-s,0,c);g.uniform2f('rot',1,0);g.uniform2f('res',2.45/(W/H),2.45);
    g.uniform1f('modern',1);g.uniform1f('moving',1);g.uniform1f('photo',1);g.uniform1f('decalFilter',1);g.uniform1f('edgeAA',1);g.uniform4f('light0',1,1,1,.6);g.uniform4f('light1',-1,1,-1,.3);g.uniform3f('tint0',.8,.85,1);g.uniform3f('tint1',1,.9,.8);
    g.clear();g.drawArrays();g.present();write(dir+'/'+(soft?'soft':'dense')+'-'+id+'-'+view+'.rgba',out);
   }
  }
 }
}
