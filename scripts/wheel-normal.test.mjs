import {readFileSync as read} from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import {test} from 'node:test';
const html=read('public/index.html','utf8');
function build(h,soft,medium,kirov,rear,low=false){
 const cut=(a,b)=>h.slice(h.indexOf(a),h.indexOf(b,h.indexOf(a)));
 // Actual source, with the same mesh emitter and real wheel helper functions.
 const env=vm.createContext({isKazan:!kirov,isShikana:false,isParis:false,gl:{soft}});
 vm.runInContext(`let verts=[],colors={};const {PI,sin:S,cos:C,hypot:H,min,max,abs,atan2:A}=Math,TAU=PI*2;`+cut('function col(s)','// Partition static triangles')+cut('function bar3(a,b,r,paint','function neonBar(')+cut('function tube(x,y,z,r,w,s,n','\nslick(0,0);')+cut('function rentalLowRim(', 'function rentalLowBumper(')+`raceMediumDetail=${medium};${low?`rentalLowRim(0,.52,${rear},${soft});`:`slick(0,0,${rear});`}this.result=verts;`,env);
 return env.result;
}
const round=v=>Math.round(v*1e8)||0;
function keys(a,select,mirror=false){
 const set=new Map();for(let i=0;i<a.length;i+=10){if(!select(a,i))continue;
 const k=[a[i],a[i+1],a[i+2]*(mirror?-1:1),a[i+6],a[i+7],a[i+8]*(mirror?-1:1),a[i+9]].map(round).join(',');set.set(k,(set.get(k)||0)+1);}
 return set;
}
test('dished rim normals are actual mirror images at every quality and tyre size',()=>{
 for(const soft of [true,false])for(const medium of [true,false])for(const kirov of [true,false])for(const rear of [true,false]){
  const a=build(html,soft,medium,kirov,rear),rim=(a,i)=>[.62,1.44,.095,.58,.083].includes(a[i+9]);
  const pos=keys(a,(a,i)=>rim(a,i)&&a[i+2]>0),neg=keys(a,(a,i)=>rim(a,i)&&a[i+2]<0,true);
  assert.ok(pos.size>100);assert.deepEqual(neg,pos,JSON.stringify({soft,medium,kirov,rear}));
 }
});
test('wheel hub fastener caps face both directions; nondegenerate hardware triangles have outward winding',()=>{
 for(const soft of [true,false])for(const medium of [false,true])for(const low of [false,true]){
  const a=build(html,soft,medium,true,true,low);let plus=0,minus=0,valid=0;
  for(let i=0;i<a.length;i+=30){if(a[i+9]!==.13||a[i+19]!==.13||a[i+29]!==.13)continue;
   const u=[a[i+10]-a[i],a[i+11]-a[i+1],a[i+12]-a[i+2]],v=[a[i+20]-a[i],a[i+21]-a[i+1],a[i+22]-a[i+2]];
   const cross=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]];
   const l=Math.hypot(...cross);if(l<1e-10)continue;
   const dot=cross.reduce((t,x,k)=>t+x*a[i+6+k],0)/l;assert.ok(dot>.5,`bad hardware winding ${dot}`);valid++;
   if(a[i+8]===1)plus++;if(a[i+8]===-1)minus++;
  }
  assert.ok(valid>20&&plus>0&&minus>0);
 }
});
if(process.env.WHEEL_BASE)test('wheel radius, tread/contact and geometry vertex multiset are unchanged from prior source',()=>{
 const old=read(process.env.WHEEL_BASE,'utf8');
 function points(a){const out=new Map();for(let i=0;i<a.length;i+=10){const k=[a[i],a[i+1],a[i+2],a[i+9]].map(round).join(',');out.set(k,(out.get(k)||0)+1);}return out;}
 for(const soft of [true,false])for(const medium of [true,false])for(const kirov of [true,false])for(const rear of [true,false])for(const low of [false,true]){
  const a=build(old,soft,medium,kirov,rear,low),b=build(html,soft,medium,kirov,rear,low);assert.equal(a.length,b.length);assert.deepEqual(points(a),points(b));
 }
});
