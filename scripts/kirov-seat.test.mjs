import {readFileSync as read} from 'node:fs';import vm from 'node:vm';import assert from 'node:assert/strict';import {test} from 'node:test';
const html=read('public/index.html','utf8'),pilots=read('public/pilots.js','utf8');
function context(h,venue,soft){const cut=(a,b)=>h.slice(h.indexOf(a),h.indexOf(b,h.indexOf(a)));const e=vm.createContext({console,isKazan:venue==='kazan',isShikana:venue==='shikana',isParis:false,window:{},atob,Uint8Array,DataView,ArrayBuffer,Float32Array});vm.runInContext(`let verts=[],colors={};const gl={soft:${soft}};const {PI,sin:S,cos:C,hypot:H,min,max,abs,atan2:A}=Math,TAU=PI*2,clamp=(x,l,h)=>Math.max(l,Math.min(x,h));function mesh(){const b=verts.slice();verts=[];return {b,n:b.length/STRIDE};}`+cut('function col(s)','// Partition static triangles')+cut('function bar3(a,b,r,paint','function neonBar(')+cut('function tube(x,y,z,r,w,s,n','const playerModels=')+pilots,e);return e;}
function run(e,s){return vm.runInContext(s,e)}
function bounds(a){const lo=[Infinity,Infinity,Infinity],hi=[-Infinity,-Infinity,-Infinity];for(let i=0;i<a.length;i+=10)for(let k=0;k<3;k++){lo[k]=Math.min(lo[k],a[i+k]);hi[k]=Math.max(hi[k],a[i+k]);}return [...lo,...hi]}
const bytes=a=>Buffer.from(new Float32Array(a).buffer);
test('closed Kirov bucket and padded inserts fit seat envelope, no floating invalid vertices; near and medium both',()=>{
 for(const soft of [true,false])for(const medium of [true,false]){const e=context(html,'kirov',soft);const a=run(e,`verts=[];raceMediumDetail=${medium};seatTub(true,false);mesh().b`);assert.ok(a.every(Number.isFinite));const b=bounds(a);assert.ok(b[0]>-.57&&b[3]<.07&&b[1]>.10&&b[4]<.80&&b[2]>-.28&&b[5]<.28,JSON.stringify(b));const padded=a.filter((v,i)=>i%10===9&&v===.112).length;assert.ok(padded>500&&a.length/30<5000);console.log({soft,medium,triangles:a.length/30,bounds:b,padded});}
});
if(process.env.SEAT_BASE)test('prior source: other venue meshes, pilots, far Kirov and vehicle exterior bounds are preserved',()=>{
 const old=read(process.env.SEAT_BASE,'utf8');for(const soft of [true,false])for(const venue of ['kirov','kazan','shikana']){const a=context(old,venue,soft),b=context(html,venue,soft);for(const i of [0,2]){
  const pilot=`verts=[];makePilot(garage[${i}],false);mesh().b`;assert.ok(bytes(run(a,pilot)).equals(bytes(run(b,pilot))));const far=`farKart(${i}).b`;assert.ok(bytes(run(a,far)).equals(bytes(run(b,far))));
  for(const empty of [false,true]){const expr=`kart(garage[${i}],true,${empty}).b`,x=run(a,expr),y=run(b,expr);if(venue==='kirov'){assert.deepEqual(bounds(y),bounds(x));assert.ok(y.length>x.length&&y.length-x.length<45000);}else assert.ok(bytes(x).equals(bytes(y)));}
 }}
});
