import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync as read} from 'node:fs';
const html=read('public/index.html','utf8');
const code=html.slice(html.indexOf(' const vectorSigns='),html.indexOf(' const face=(x,y,z,angle,l,b,r,t,depth,tone'));
const expected={'ELECTRO KARTING':.473596,'ЭМОЦИИ НАС ОБЪЕДИНЯЮТ':.409311,'КАРТИНГ — НАЧАЛО ПУТИ':.424830,'#WE ♥ KARTING':.458903};
function fixture(){
 const triangles=[];const ctx=vm.createContext({gl:{soft:false},quad:(a,b,c,d,shade)=>triangles.push([a,b,c],[a,c,d])});
 vm.runInContext(code+'\nthis.api={vectorWords,vectorWord,signClip,signPolygon};',ctx);
 return {api:ctx.api,triangles};
}
const area=([a,b,c])=>Math.abs((b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]))*.5;
test('existing four captions use bounded vector outlines with preserved exact outline area and counters',()=>{
 const {api,triangles}=fixture(),total=()=>triangles.reduce((a,t)=>a+area(t),0);
 assert.deepEqual(Object.keys(api.vectorWords),Object.keys(expected));
 for(const [text,shape] of Object.entries(api.vectorWords)){
  assert.ok(shape.length>150&&shape.length<700);
  for(const [b,t,l,r,L,R] of shape){assert.ok([b,t,l,r,L,R].every(x=>Number.isFinite(x)&&x>=0&&x<=1));assert.ok(b<t&&l<=r&&L<=R);}
  triangles.length=0;api.vectorWord(text,(u,v)=>[u,v],'fff');const measured=total();
  assert.ok(Math.abs(measured-expected[text])<.00008,text+' '+measured);
  // Clipping at curved strip sample coordinates must neither fill gaps nor
  // drop ink. Ensure every resulting nondegenerate triangle is in one strip.
  for(const span of [23,27]){
   triangles.length=0;api.vectorWord(text,(u,v)=>[u,v],'fff',.12,span);
   assert.ok(Math.abs(total()-measured)<1e-7,text+' '+span);
   for(const tri of triangles){if(area(tri)<1e-10)continue;const min=Math.min(...tri.map(v=>v[0])),max=Math.max(...tri.map(v=>v[0]));assert.ok(Math.floor((min-.5)*span+1e-7)>=Math.floor((max-.5)*span-1e-7),JSON.stringify({tri,span}));}
  }
 }
});
test('all banner positions and dimensions preserved, only GPU uses vector; curved text retains original panel anchors',()=>{
 assert.match(html,/const vectorSigns=typeof gl!=='undefined'&&!gl.soft/);
 assert.match(html,/const w=Math.min\(width-.28,height\*\.62\*names\[text\]\[0\]\/12\)/);
 assert.match(html,/vectorWord\('ЭМОЦИИ НАС ОБЪЕДИНЯЮТ',\(u,v\)=>fasciaPoint\(u,\.515\+v\*\.17\),'183c47',\.13,27\)/);
 assert.match(html,/vectorWord\('ELECTRO KARTING',\(u,v\)=>brandPoint\(u,-\.136\+v\*\.116\),'dce7e6',\.12,23\)/);
 assert.match(html,/else for\(let j=0;j<fasciaRows.length/);
 assert.match(html,/else for\(let j=0;j<brandRows.length/);
});
