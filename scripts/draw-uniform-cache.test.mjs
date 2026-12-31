import {readFileSync as read} from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import {test} from 'node:test';
const html=read('public/index.html','utf8');
const prior=process.env.DRAW_BASE?read(process.env.DRAW_BASE,'utf8'):html;
const cut=(h,a,b)=>{const i=h.indexOf(a),j=h.indexOf(b,i);assert.ok(i>=0&&j>i,a);return h.slice(i,j)};
const route=JSON.parse(html.split(',kirovRoute=')[1].split(';')[0]);
const scene=process.env.DRAW_SCENE?JSON.parse(read(process.env.DRAW_SCENE,'utf8')):{
 route,neon:route.filter((_,i)=>!(i%17)).map(([x,z],i)=>[x,2.4,z,[[.8,.5,.3],[.2,.6,.8],[.8,.2,.3]][i%3],1]),
 mirrorBars:route.filter((_,i)=>!(i%24)).map(([x,z],i)=>[[x-1,4.2,z],[x+1,4.2,z],i%2?'rgb(230,235,255)':'rgb(255,230,200)'])
};
const keys=['rigMotion','pedalMotion','moving','vehicleAO','vehicleDetail','barA0','barB0','barRGB0','barA1','barB1','barRGB1','light0','light1','tint0','tint1','obj','rot','eye','film','shadowPass','ghostMode'];
function harness(source,soft=false,resetEveryDraw=false){
 const trace=[],writes=[],queries={neon:0,strips:0};let active='',animated=false,material={},program='main';
 const gl={soft,BLEND:1,SRC_ALPHA:2,ONE_MINUS_SRC_ALPHA:3,ONE:4,enable(){},disable(){},blendFuncSeparate(){}};
 for(let n=1;n<=4;n++)gl['uniform'+n+'f']=(key,...v)=>{if(key==null)return;assert.equal(program,'main');material[key]=v;writes.push(key)};
 const U=Object.fromEntries(keys.map(k=>[k,k]));
 const env=vm.createContext({console,gl,U,neon:scene.neon,mirrorBars:scene.mirrorBars,queries,route:scene.route,
  bindVertexLayout(m,a){active=m.name;animated=a;return false},
  drawCells(b,n){trace.push({active,animated,n,state:JSON.parse(JSON.stringify(material))})}});
 vm.runInContext(`const {max,min,sin:S,cos:C}=Math,clamp=(n,a,b)=>Math.max(a,Math.min(b,n));let rigLoc=${soft?-1:5},maximumQuality=true,kartAOReady=true,kirovGarageActive=true,ultra=false,inspectKart=false,isMultilevel=false,isKazan=false,softKartAOActive=true;
 `+cut(source,'const neonTiles=new Map()','const ink=')+`
 const oldN=localNeon,oldS=closestKartStrips;
 localNeon=function(...a){queries.neon++;return oldN(...a)};
 closestKartStrips=function(...a){queries.strips++;return oldS(...a)};
 const rawDraw=draw;
 if(${resetEveryDraw})draw=function(...args){if(typeof beginDrawState==='function')beginDrawState();return rawDraw(...args)};
 this.reset=()=>{if(typeof beginDrawState==='function')beginDrawState()};
 this.mode=(m)=>{maximumQuality=m!==1;kirovGarageActive=m!==2;isMultilevel=m===2;isKazan=m===2;softKartAOActive=m!==1;kartAOReady=m!==3};
 `,env);
 return {trace,writes,queries,gl,env,reset:env.reset,mode:env.mode,draw:env.draw,
  switchProgram(){program='backdrop';program='main';},invalidate(){material={};env.reset()}};
}
const mesh=(name,vehicle=false,rig=false,pedals=false)=>({name,vehicle,rig:rig?{}:null,pedals,kartAO:vehicle?1:0,n:300,b:{rigKeys:rig?[1]:null}});
const staticMeshes=['hall','fittings','neon','arrows','season','ground','grid','tv','guide'].map(n=>mesh(n));
const [hall,fittings,neon,arrows,season,ground,grid,tv,guide]=staticMeshes;
const kart=mesh('kart',true,true,true),far=mesh('far',true),wheel=mesh('wheel',true,true),nose=mesh('nose',true),seat=mesh('seat',true,true,true);
const pos=i=>{const [x,z]=route[i%route.length],a=route[(i+5)%route.length],b=route[(i-5+route.length)%route.length];return [x,z,Math.atan2(a[1]-b[1],a[0]-b[0]),0]};
function frame(h,i,mode){
 h.reset();h.mode(mode);
 const p=pos(i),r=pos(i+20),k=[.24,-.12,-.7,-.9],ped=[-.03,-.2];
 // Exact production-shaped transitions: reflected far vehicles, static
 // scene, player rig/cockpit and separate steering wheels, then ghost.
 // Menu depth pass and camera/program changes do not mutate draw uniforms.
 if(mode===3){h.gl.uniform1f('shadowPass',1);h.draw(kart,...p,k,ped);h.draw(wheel,...p,k);h.gl.uniform1f('shadowPass',0);}
 h.gl.uniform3f('eye',p[0],-1.6,p[1]);h.gl.uniform1f('film',1);
 for(const m of [hall,fittings,neon,arrows,season])h.draw(m);
 h.draw(far,...p);h.draw(far,...r);
 h.gl.uniform3f('eye',p[0],1.6,p[1]);h.draw(ground);
 for(const m of [hall,fittings,neon,arrows,season,grid,tv,tv,guide])h.draw(m);
 h.switchProgram();
 h.draw(kart,...r,k,[0,0]);if(i%2){h.draw(nose,...p);h.draw(seat,...p,k,ped)}else h.draw(kart,...p,k,ped);
 const [x,z,a,y]=p;
 for(const side of [-1,1])h.draw(wheel,x+.54*Math.cos(a)-side*.52*Math.sin(a),z+.54*Math.sin(a)+side*.52*Math.cos(a),a+.24,y,k);
 h.gl.uniform1f('ghostMode',1);h.draw(far,...p);h.gl.uniform1f('ghostMode',0);
}
test('exact draw uniforms, pass order, rig and light values match unoptimized state on every draw; software setter stream unchanged',()=>{
 for(const soft of [false,true]){
  const old=harness(prior,soft,!process.env.DRAW_BASE),next=harness(html,soft);
  for(let mode=0;mode<4;mode++)for(const p of [0,190,425,721,1010,1011]){frame(old,p,mode);frame(next,p,mode)}
  assert.deepEqual(next.trace,old.trace);
  if(soft){assert.deepEqual(next.writes,old.writes);assert.deepEqual(next.queries,old.queries)}
  else{
   assert.ok(next.writes.length<old.writes.length*.68,JSON.stringify({before:old.writes.length,after:next.writes.length}));
   assert.ok(next.queries.neon<old.queries.neon);assert.ok(next.queries.strips<old.queries.strips);
  }
  console.log({soft,frames:24,draws:old.trace.length,uniformCalls:[old.writes.length,next.writes.length],lights:[old.queries,next.queries],actualScene:!!process.env.DRAW_SCENE,exactPrior:!!process.env.DRAW_BASE});
  // A fresh rendered callback must not assume uniform values survived a
  // context reset; verify a different sequence after the reset.
  old.invalidate();next.invalidate();frame(old,200,0);frame(next,200,0);assert.deepEqual(next.trace,old.trace);
 }
});
test('cache is frame-bounded and only draw() owns those uniform locations',()=>{
 const keys=['rigMotion','pedalMotion','moving','vehicleAO','vehicleDetail','barA0','barB0','barRGB0','barA1','barB1','barRGB1','light0','light1','tint0','tint1','obj','rot'];
 const outside=html.replace(cut(html,'const drawUniformValues=','const ink='),'');
 for(const k of keys)assert.doesNotMatch(outside,new RegExp('gl\\.uniform\\w+\\(U\\.'+k+'(?:,|\\))'));
 assert.match(html,/frameTriangles=0;if\(!gl.soft\)beginDrawState\(\)/);
 assert.match(html,/drawLightSamples\.size>=96/);
});
