import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs';
const html=fs.readFileSync('public/index.html','utf8'),js=fs.readFileSync('public/pilots.js','utf8');
const src=(a,b)=>html.slice(html.indexOf(a),html.indexOf(b,html.indexOf(a)));
function env(){
 let c=vm.createContext({console});
 vm.runInContext(`let verts=[];const STRIDE=10,gl={soft:false}; const {PI,sin:S,cos:C,hypot:H,min,max,abs,atan2:A}=Math, TAU=PI*2,clamp=(x,l,h)=>Math.max(l,Math.min(x,h)); const col=s=>typeof s==='string'?[0,2,4].map(i=>parseInt(s.slice(i,i+2),16)/255):s;\n`
 +src('const norm=(x,y,z)=>','// Partition static triangles')
 +src('function bar3(a,b,r,paint','function neonBar(')
 +src('function tube(x,y,z,r,w,s,n','function ball(')
 +src('function shell(cx,cz,rings','function slick(')
 +src('const garage=[','const digits=')
 +src('function leanPilot(from)','// Geometry-only mechanical kit')
 +js,c);return c;
}
test('seven distinct teams get exact packed cloth UVs in reserved atlas rows, zero extra polygons per logo',()=>{
 const c=env();
 const r=vm.runInContext(`Object.values(ekPilotSets).map((s,i)=>['front','back','left','right'].map(zone=>[pilotGearKey(s,zone,0,0),pilotGearKey(s,zone,1,1)]))`,c);
 const all=new Set();
 for(let i=0;i<7;i++)for(let j=0;j<4;j++)for(const key of r[i][j]){
  assert.equal(Math.fround(key),key);assert.ok(key>=7340036&&key<8388612);assert.ok((key-4)%2048>=i*292&& (key-4)%2048<(i+1)*292);assert.ok(!all.has(key));all.add(key);
 }
 const mesh=vm.runInContext(`garage.filter(s=>s.style).map(s=>[false,true].map(far=>{verts=[];makePilot(s,far);let n=0;for(let i=0;i<verts.length;i+=30){const keys=[verts[i+9],verts[i+19],verts[i+29]];if(keys.some(k=>k>=7340036)){if(keys.some(k=>k<7340036||k>=8388612))throw Error('mixed face');n++;}}return n;}))`,c);
 for(const [near,far] of mesh){assert.ok(near>400);assert.equal(far,0);}
 assert.match(html,/texel>=7340032/);assert.match(html,/7340036\?\.115/);
});
test('neutral torso and fixed wrist pivot: forward shoulder offset is reduced, feet and helmet identity preserved',()=>{
 const c=env(),angles=vm.runInContext(`[[-.233,.302],[-.250,.712],[.163,.614]].map(([x,y])=>{verts=[x,y,0,0,0,0,1,0,0,0];leanPilot(0);return verts.slice(0,2)})`,c);
 const tilt=Math.atan2(angles[1][0]-angles[0][0],angles[1][1]-angles[0][1])*180/Math.PI;
 assert.ok(Math.abs(tilt)<3,tilt);
 assert.ok(Math.abs(angles[2][0]-.163)<1e-8&&Math.abs(angles[2][1]-.614)<1e-8);
 assert.match(js,/pilotHelmet\(s,style,distant\)/);
 assert.match(js,/\[\.575,\.175,\.21,\.012,\.033\]/);
});
test('original rear islands remain reserved, new team helmet wrap is native 1024×512 and far LOD stays untextured',()=>{
 const c=env();
 const r=vm.runInContext(`Object.values(ekPilotSets).map((s,i)=>['number','surname'].map(zone=>[pilotHelmetKey(s,zone,0,0),pilotHelmetKey(s,zone,1,1)]))`,c);
 for(let i=0;i<7;i++)for(let j=0;j<2;j++)for(const key of r[i][j]){
  const texel=key-4,x=texel%2048,y=Math.floor(texel/2048);
  assert.equal(Math.fround(key),key);assert.ok(x>=1490&&x<=1593);
  assert.ok(y>=i*512+(j?270:8)&&y<=i*512+(j?487:225));
 }
 const result=vm.runInContext(`garage.filter(s=>s.style).map(s=>[false,true].map(far=>{
  verts=[];pilotHelmet(s,pilotSet(s),far);let n=0;
  for(let i=0;i<verts.length;i+=30){const keys=[verts[i+9],verts[i+19],verts[i+29]];if(keys.some(k=>k<=-4194305)){if(keys.some(k=>k>-4194305||k<-8388608||Math.fround(k)!==k))throw Error('mixed helmet face');n++;}}
  return {n,total:verts.length/30,valid:verts.every(Number.isFinite)};
 }))`,c);
 for(const [near,far] of result){assert.ok(near.valid&&far.valid);assert.ok(near.n>2500&&near.n<5000);assert.equal(far.n,0);assert.ok(far.total<near.total*.45);}
 assert.match(js,/const seal=\(a,v\)=>visor\(a,v,\.0055\)/);
 assert.match(js,/vent\(k\*1\.51/);
});
