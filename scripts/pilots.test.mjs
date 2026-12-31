import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const html=readFileSync('public/index.html','utf8');
const models=readFileSync('public/pilots.js','utf8');
const source=(x,y)=>html.slice(html.indexOf(x),html.indexOf(y,html.indexOf(x)));
test('all 17 karts generate valid and distinct fitted equipment in both detail levels',()=>{
 const env=vm.createContext({console});
 vm.runInContext(
  `let verts=[];const STRIDE=10,gl={soft:false}; const {PI, sin:S,cos:C,hypot:H,min,max,abs,atan2:A}=Math, TAU=PI*2,clamp=(x,l,h)=>Math.max(l,Math.min(x,h));
   const col=s=>typeof s==='string'?[0,2,4].map(i=>parseInt(s.slice(i,i+2),16)/255):s;\n`
  +source('const norm=(x,y,z)=>','// Partition static triangles')
  +source('function bar3(a,b,r,paint','function neonBar(')
  +source('function tube(x,y,z,r,w,s,n','function shell(')
  +source('function shell(cx,cz,rings','function slick(')
  +source('const garage=[','const digits=')
  +source('function leanPilot(from)','function kart(')
  +models,env);
 const res=vm.runInContext(`
 garage.map(s=>[false,true].map(far=>{
  verts=[];makePilot(s,far);
  const c=[0,0,0];let min=Infinity,max=0;
  for(let i=0;i<verts.length;i+=STRIDE){min=Math.min(min,verts[i+1]);max=Math.max(max,verts[i+1]);for(let k=0;k<3;k++)c[k]+=verts[i+3+k]}
  return {valid:verts.every(Number.isFinite),min,max,c:c.map(Math.round),n:verts.length/(3*STRIDE),gear:pilotSet(s)};
 }))`,env);
 assert.equal(res.length,17);
 const original=res.slice(0,15);
 assert.equal(original.filter(([a])=>a.gear.name!=='Пилот Е-Карт').length,7);
 assert.deepEqual(Array.from(original.filter(([a])=>a.gear.name!=='Пилот Е-Карт'),([a])=>a.gear.no),['63','16','3','1','14','43','23']);
 assert.equal(new Set(res.map(([a])=>a.c.join(':'))).size,17);
 for(const [a,b] of res){
  assert.ok(a.valid&&b.valid&&a.min>.11&&a.max<1.22&&a.max>1.0,JSON.stringify(a));
  // Kirov close art, aero lip and team boot detail stay within the bounded pilot budget.
  // Far ratio unchanged; separate exact full-kart/other-venue tests pin the scope.
  assert.ok(b.n<a.n*.6&&a.n<14600,JSON.stringify([a.n,b.n]));
 }
});
