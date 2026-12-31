import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const html=readFileSync('public/index.html','utf8'),pilots=readFileSync('public/pilots.js','utf8');
const source=(x,y)=>html.slice(html.indexOf(x),html.indexOf(y,html.indexOf(x)));
function fleet(kazan){const env=vm.createContext({console,isKazan:kazan});
 vm.runInContext(`let verts=[],colors={};const gl={soft:false}; const {PI,sin:S,cos:C,hypot:H,min,max,abs,atan2:A}=Math,TAU=PI*2,clamp=(x,l,h)=>Math.max(l,Math.min(x,h));function mesh(){const b=verts.slice();verts=[];return {b,n:b.length/STRIDE};}`
 +source('function col(s)','// Partition static triangles')+source('function bar3(a,b,r,paint','function neonBar(')+source('function tube(x,y,z,r,w,s,n','const farModels=')+pilots,env);return env;}
test('Kazan venue modes and all full-detail/soft Sodi models generate finite mesh geometry',()=>{
 const env=fleet(true);
 const res=vm.runInContext(`garage.map(s=>({id:s.id,hp:s.hp,age:s.age,models:[false,true].map(soft=>{gl.soft=soft;const m=kart(s,true);return [m.n,m.b.every(Number.isFinite)]}),preview:kart(s,true,true).b.every(Number.isFinite)}))`,env);
 assert.equal(res.length,6);assert.deepEqual(Array.from(res,r=>r.hp),[6,6,6,6,9,6]);assert.equal(new Set(res.map(r=>r.id)).size,6);assert.ok(res.every(r=>r.models.every(([n,ok])=>n>300&&ok)&&r.preview));
 assert.ok(res[0].age.includes('3–9'));assert.ok(html.includes("paint.family==='kid'"));
 assert.ok(html.includes('https://ekart.pro/pricing'));
});
test('Kirov F1 and rental collection remains separate and unchanged',()=>{
 const env=fleet(false);assert.equal(vm.runInContext('garage.length',env),17);assert.deepEqual(Array.from(vm.runInContext('garage.slice(15).map(s=>s.id)',env)),['dam','bani']);assert.equal(vm.runInContext('garage[0].id',env),'petronas');assert.equal(vm.runInContext('originalGarageSize',env),11);assert.ok(vm.runInContext('garage.every(s=>!s.family)',env));
});
test('new mechanical detail fits existing kart envelope and keeps low detail lighter',()=>{
 for(const kazan of [true,false]){
  const env=fleet(kazan);
  const a=vm.runInContext(`
   const s=garage[${kazan?'4':'2'}];
   const metrics=(soft)=>{gl.soft=soft;verts=[];frontMechanicalKit(s);const v=verts.slice();verts=[];slick(0,0,false);const tyre=verts.slice();verts=[];const m=kart(s,true,true);
    const bounds=(arr)=>{const a=[Infinity,Infinity,Infinity],b=[-Infinity,-Infinity,-Infinity];for(let i=0;i<arr.length;i+=STRIDE)for(let q=0;q<3;q++){a[q]=Math.min(a[q],arr[i+q]);b[q]=Math.max(b[q],arr[i+q])}return [a,b]};
    return {kit:v.length/STRIDE/3,wheel:tyre.length/STRIDE/3,kart:m.n/3,kitBounds:bounds(v),wheelBounds:bounds(tyre),meshBounds:bounds(m.b)}
   };[metrics(false),metrics(true)]`,env);
  assert.ok(a[0].kit>a[1].kit&&a[0].wheel>a[1].wheel&&a[0].kart>a[1].kart);
  assert.ok(a[0].kit<2000&&a[0].wheel<9000&&a[0].kart<45000);
  for(const p of a){assert.ok(p.kitBounds[0][0]>.1&&p.kitBounds[1][0]<.8&&p.kitBounds[0][2]>-.56&&p.kitBounds[1][2]<.56);assert.ok(p.wheelBounds[0][0]>-.158&&p.wheelBounds[1][0]<.158);assert.ok(p.meshBounds[0][0]>-1.08&&p.meshBounds[1][0]<1.08);}
  console.log(kazan?'Sodi detail':'Kirov detail',a.map(p=>({kit:p.kit,wheel:p.wheel,kart:p.kart})));
 }
});
