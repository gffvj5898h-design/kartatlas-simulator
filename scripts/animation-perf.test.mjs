import {readFileSync as read} from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import {test} from 'node:test';
const html=read('public/index.html','utf8'),pilots=read('public/pilots.js','utf8');
const cut=(a,b)=>html.slice(html.indexOf(a),html.indexOf(b,html.indexOf(a)));
test('Kirov GPU rig marks control surfaces and pilot joints without changing mesh stride or software models',()=>{
 const env=vm.createContext({console,isKazan:false,isShikana:false,isParis:false,window:{},atob,Uint8Array,DataView,ArrayBuffer,Float32Array});
 vm.runInContext(`let verts=[],colors={};const gl={soft:false};const {PI,sin:S,cos:C,hypot:H,min,max,abs,atan2:A}=Math,TAU=PI*2,clamp=(x,l,h)=>Math.max(l,Math.min(x,h));function mesh(){const b=verts.slice();verts=[];return {b,n:b.length/STRIDE};}`+
 cut('function col(s)','// Partition static triangles')+cut('function bar3(a,b,r,paint','function neonBar(')+cut('function tube(x,y,z,r,w,s,n','const playerModels=')+pilots,env);
 const m=vm.runInContext('kart(garage[5],true)',env);
 assert.equal(m.rigData.length,m.n);assert.equal(m.b.length,m.n*10);
 const hist=new Map();let fixed=0,arm=0,torso=0,hand=0,head=0,rear=0,front=0;
 for(let j=0;j<m.n;j++){
  const key=m.rigData[j],x=m.b[j*10],y=m.b[j*10+1];hist.set(key,(hist.get(key)??0)+1);
  if(!key)fixed++;
  else if(key===1)hand++;
  else if(key===2){head++;assert.ok(y>.78&&x<-.07);}
  else if(key===3){rear++;assert.ok(y<.36&&x<-.40);}
  else if(key===5){front++;assert.ok(y<.35&&x>.35);}
  else if(key===16){torso++;assert.ok(y>.19&&y<.93&&x<.16);}
  else if(key===6||key===7){assert.ok(x>.35&&x<.61);}
  else if(key>=18&&key<=31){assert.ok(x>-.30&&x<.51&&y<.51);}
  else if(key>=32){arm++;assert.ok(x>-.46&&x<.19);}
  else assert.fail('Unexpected rig key '+key);
 }
 assert.ok(fixed>m.n*.35&&torso>1000&&arm>1000&&hand>1000&&head>1000&&rear>1000&&front>1000);
 assert.equal(vm.runInContext('kart(garage[5],false,true).rigData',env),undefined);
 assert.equal(vm.runInContext('farKart(5).rigData',env),undefined);
 const a=vm.runInContext('rigMotionFor(0,0)',env),b=vm.runInContext('rigMotionFor(.51,1.5)',env);
 assert.equal(a.every(v=>v===0),true);assert.ok(b[0]>.8&&b[0]<.85&&b[1]<0&&b[2]<0&&b[3]<0);
 assert.match(html,/vec3 q=p,n=normalIn/);assert.match(html,/vertexAttribPointer\(rigLoc,1,gl.UNSIGNED_BYTE,false,0,0\)/);
 assert.match(html,/visualTravel\+=v\*dt/);
 console.log({vertices:m.n,tagBytes:m.rigData.length,staticVertices:fixed,torso,arm,hand,head,rear,front});
});
test('light candidate pruning is exact across cell boundaries and depth levels',()=>{
 let seed=12345678;const rnd=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
 const colors=[[1,0,0],[0,1,0],[0,0,1]];
 const neon=Array.from({length:400},(_,i)=>[rnd()*42,rnd()*6,rnd()*75,colors[i%3],1]);
 const mirrorBars=Array.from({length:250},()=>{const a=[rnd()*42,rnd()*5,rnd()*75],b=[a[0]+(rnd()-.5)*8,a[1]+(rnd()-.5)*2,a[2]+(rnd()-.5)*7];return [a,b,'rgb(1,2,3)']});
 const c=vm.createContext({neon,mirrorBars,Math});vm.runInContext('const max=Math.max,clamp=(n,a,b)=>Math.max(a,Math.min(b,n));'+cut('const neonTiles=new Map()','function draw(m,'),c);
 function bruteNeon(x,z){let first=null,second=null,f=49,b=49;for(const L of neon){const u=(L[0]-x)**2+(L[2]-z)**2+(L[1]>3?5:1);if(u<f){if(first&&first[3]!==L[3]){second=first;b=f;}first=L;f=u;}else if((!first||L[3]!==first[3])&&u<b){second=L;b=u;}}return [first,second]}
 function bruteStrip(x,z,y){let first=null,second=null,f=1e9,b=1e9;for(const bar of mirrorBars){const [a,c]=bar,dx=c[0]-a[0],dy=c[1]-a[1],dz=c[2]-a[2],t=Math.max(0,Math.min(1,((x-a[0])*dx+(y+.45-a[1])*dy+(z-a[2])*dz)/Math.max(.0001,dx*dx+dy*dy+dz*dz))),d=(x-a[0]-t*dx)**2+(y+.45-a[1]-t*dy)**2+(z-a[2]-t*dz)**2;if(d<f){second=first;b=f;first=bar;f=d}else if(d<b){second=bar;b=d}}return [first,second]}
 const fn=vm.runInContext('localNeon',c),fs=vm.runInContext('closestKartStrips',c),nc=vm.runInContext('neonCandidates',c),sc=vm.runInContext('stripCandidates',c);
 let n=0,s=0;
 for(let i=0;i<2000;i++){
  const x=rnd()*55-6,z=rnd()*86-5,y=rnd()*3-1;
  assert.ok(fn(x,z).every((v,k)=>v===bruteNeon(x,z)[k]));assert.ok(fs(x,z,y).every((v,k)=>v===bruteStrip(x,z,y)[k]));
  n+=nc(x,z).length;s+=sc(x,z,y).length;
 }
 assert.ok(n/2000<neon.length*.3);assert.ok(s/2000<mirrorBars.length*.6);
 console.log({meanNeonCandidates:n/2000,meanStripCandidates:s/2000});
});
test('exact contiguous draw spans and reflection-first adaptation preserve maximum at rest',()=>{
 const c=vm.createContext({max:Math.max,min:Math.min});
 vm.runInContext(cut('function visibleRuns(','let frameDraws=')+cut('function adaptGraphics(','let lastStill=null;')+cut('function reflectionResolution(','function reflectScene('),c);
 const runs=c.visibleRuns([[0,0,1,0,9],[1,0,1,9,18],[2,0,1,18,30],[3,0,1,30,42]],42,x=>x!==2);
 assert.deepEqual(JSON.parse(JSON.stringify(runs)),[[0,18],[30,12]]);
 let scales=[1,1];for(let i=0;i<3;i++)scales=Array.from(c.adaptGraphics(55,true,true,true,...scales));
 assert.equal(scales[0],1);assert.equal(scales[1],.55);
 scales=Array.from(c.adaptGraphics(55,true,true,true,...scales));assert.ok(scales[0]<1);
 const restored=c.adaptGraphics(20,true,true,true,...scales);assert.ok(restored[0]>scales[0]);assert.equal(restored[1],scales[1]);
 const full=c.reflectionResolution(3545,1638,true,8192,1),reduced=c.reflectionResolution(3545,1638,true,8192,.55);
 assert.ok(reduced.w*reduced.h<full.w*full.h*.32);
 assert.ok(c.adaptGraphics(55,true,true,false,1,1)[0]<1);
});
