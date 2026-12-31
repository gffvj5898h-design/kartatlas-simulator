import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {getTrack} from '../relay/kirov-physics.mjs';
const html=readFileSync('public/index.html','utf8');
const helper=html.slice(html.indexOf('let barrierBlockSource='),html.indexOf('let ekTGas='));
const start=html.indexOf(' const wallPad=wallRadius+abs(halfSegment)');
const end=html.indexOf('\n}\n\n</script><script src="./authority-config.js',start);
const optimized=html.slice(start,end);
const innerStart=optimized.indexOf('   if((isKazan');
const innerEnd=optimized.lastIndexOf('\n  }\n }');
const inner=optimized.slice(innerStart,innerEnd);
const baseline='for(let b of barriers){\n'+inner+'\n}';
const instrument=s=>s.replace('   if((isKazan','   examined++;if((isKazan');
function setup(barriers,multilevel,body){
 const ctx=vm.createContext({barriers,isKazan:multilevel});
 vm.runInContext(`
 const {hypot:H,min,max,abs,cos:C,sin:S}=Math;
 const clamp=(n,lo,hi)=>min(hi,max(lo,n));
 let examined=0,impacts=[];function kartImpact(v){impacts.push(v)}
 ${helper}
 function solve(s){
  const {a,alt,wallRadius,halfSegment,m,Iz}=s;
  let {x,z,v,lateralSpeed,yaw}=s;const co=C(a),si=S(a);
  examined=0;impacts=[];
  ${instrument(body)}
  return {x,z,v,lateralSpeed,yaw,impacts,examined};
 }
 `,ctx);return s=>{ctx.input=s;return vm.runInContext('solve(input)',ctx)};
}
function shape(points,y=0){return points.slice(1).map((b,i)=>{const a=points[i],dx=b[0]-a[0],dz=b[1]-a[1];return [a[0],a[1],dx,dz,dx*dx+dz*dz,y]})}
function compare(barriers,route,multi=false){
 const a=setup(barriers,multi,baseline),b=setup(barriers,multi,optimized);
 let visited=0,old=0,collisions=0,seed=421;
 const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
 for(let i=0;i<1800;i++){
  const p=route[i%route.length],bar=barriers[i%barriers.length],wall=i%3===0;
  let x=wall?bar[0]+bar[2]*random():p[0],z=wall?bar[1]+bar[3]*random():p[1];
  x+=(random()-.5)*(wall?.8:5);z+=(random()-.5)*(wall?.8:5);
  const input={x,z,a:random()*Math.PI*2,v:random()*15,lateralSpeed:(random()-.5)*8,yaw:(random()-.5)*3,alt:multi&&i%2?1.5:0,wallRadius:i%2?.86:.72,halfSegment:i%2?.29:.48,m:190,Iz:63};
  const r=a(input),n=b(input);old+=r.examined;visited+=n.examined;collisions+=r.impacts.length;
  assert.deepEqual(JSON.stringify({...r,examined:0}),JSON.stringify({...n,examined:0}),`scenario ${i}`);
 }
 assert.ok(collisions>0);return {old,visited,collisions,reduction:1-visited/old};
}
test('conservative wall blocks preserve collision impulses, traversal and corrected positions',()=>{
 const points=Array.from({length:400},(_,i)=>[Math.cos(i*Math.PI/199.5)*22,Math.sin(i*Math.PI/199.5)*31]);
 const bars=[...shape(points),...shape(points.map(([x,z])=>[x+1,z+1]),1.5)];
 const r=compare(bars,points,true);console.log('synthetic two-level',r);assert.ok(r.reduction>.5);
});
test('actual demo route and solid barriers: exact reference solver outcomes',()=>{
 const scene=getTrack('kirov','legacy');
 const r=compare(scene.barriers,scene.route);console.log('Kirov',r);assert.ok(r.reduction>.65);
});
