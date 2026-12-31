import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync as read} from 'node:fs';
const html=read('public/index.html','utf8'),pilots=read('public/pilots.js','utf8');
const source=(x,y)=>html.slice(html.indexOf(x),html.indexOf(y,html.indexOf(x)));
function fixture(kazan=false){
 const env=vm.createContext({console,isKazan:kazan});
 vm.runInContext(`let verts=[],colors={};const gl={soft:false}; const {PI,sin:S,cos:C,hypot:H,min,max,abs,atan2:A}=Math,TAU=PI*2,clamp=(x,l,h)=>Math.max(l,Math.min(x,h));function mesh(){const b=verts.slice();verts=[];return {b,n:b.length/STRIDE};}`
 +source('function col(s)','// Partition static triangles')+source('function bar3(a,b,r,paint','function neonBar(')+source('function tube(x,y,z,r,w,s,n','const playerModels=')+pilots,env);return env;
}
test('Only Kirov offers Klepa, unique id, original rental fleet preserved',()=>{
 const env=fixture(),kit=vm.runInContext('garage.find(s=>s.id==="bani")',env);
 assert.ok(kit.bani&&kit.name.includes('Клёпа'));assert.equal(vm.runInContext('garage.filter(s=>s.id==="bani").length',env),1);
 assert.equal(vm.runInContext('garage[0].id',env),'petronas');
 assert.equal(vm.runInContext('originalGarageSize',env),11);
 assert.equal(vm.runInContext('garage.some(s=>s.bani)',fixture(true)),false);
});
test('Klepa seated full and far geometry finite, original headless helmet replacement and dedicated UV ranges',()=>{
 const env=fixture();
 const r=vm.runInContext(`
 const s=garage.find(q=>q.bani),data=[];
 for(const soft of [true,false]){
  gl.soft=soft;
  verts=[];makePilot(s);const pilot=verts.slice();verts=[];makePilot(s,true);const far=verts.slice();verts=[];
  const uv=pilot.filter((v,i)=>i%STRIDE===9&&v<=-2097153&&v>=-3145728);
  const y=pilot.filter((v,i)=>i%STRIDE===1),near=kart(s,true),lod=rentalFar(s);
  data.push({valid:pilot.every(Number.isFinite)&&far.every(Number.isFinite)&&near.b.every(Number.isFinite)&&lod.b.every(Number.isFinite),n:pilot.length/30,f:far.length/30,min:Math.min(...y),max:Math.max(...y),face:uv.length,nearUV:near.b.filter((v,i)=>i%STRIDE===9&&v<=-2097153&&v>=-3145728).length,farUV:lod.b.filter((v,i)=>i%STRIDE===9&&v<=-2097153&&v>=-3145728).length})
 }
 data`,env);
 for(const a of r){assert.ok(a.valid&&a.min>.11&&a.max<1.24&&a.max>1.0,JSON.stringify(a));assert.ok(a.f<a.n*.6&&a.n<14600,JSON.stringify(a));assert.ok(a.face>50&&a.nearUV>a.face&&a.farUV>0,JSON.stringify(a));}
 assert.match(pilots,/if\(s.bani\)klepaHead\(distant\);else pilotHelmet/);
 assert.match(html,/const sponsorFace=p\[i\+9\]<=-2097153/);
});
