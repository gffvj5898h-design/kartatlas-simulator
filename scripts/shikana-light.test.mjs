import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync as read} from 'node:fs';
const html=read('public/index.html','utf8'),source=read('public/shikana.js','utf8');
function scene(h,src,soft,tags=true){
 const terrain=h.match(/<script>\nconst isKazan=[\s\S]*?<\/script>/)[0].slice(8,-9);
 const cut=(a,b)=>{const i=h.indexOf(a),j=h.indexOf(b,i);assert.ok(i>=0&&j>=0,a);return h.slice(i,j)};
 const c=vm.createContext({window:{},URLSearchParams,location:{search:'?track=shikana'}});
 for(const n of ['kazan.js','kazan-v2.js','kazan-v3.js','kazan-v3-width.js','kazan-pit.js','kazan-look.js'])vm.runInContext(read('public/'+n,'utf8'),c);
 vm.runInContext(src,c);vm.runInContext(terrain,c);
 return vm.runInContext(`
const {PI,cos:C,sin:S,atan2:A,hypot:H,min,max,abs,sqrt,floor}=Math,TAU=PI*2,clamp=(n,a,b)=>min(b,max(a,n));
const gl={soft:${soft}},neon=[],mirrorBars=[];let verts=[],colors={};
function mesh(){const b={data:new Float32Array(verts)};verts=[];return {b,n:b.data.length/10}}
`+cut('function col(s)','// Partition static triangles')+cut('function bar3(a,b,r,paint','function neonBar(')+cut('const N=route.length,at=',"const tubes=['")+`
const obj=window.ekartBuildShikana({route,widthAt:shikanaHalfWidthAt,at,theta,levelAt,slopeAt,quad,box,bar3,mesh,barriers,neon,col,look:shikanaLook,material:${tags?"typeof shikanaMaterial==='function'?shikanaMaterial:undefined":'undefined'}});
({scene:obj.scene.b.data,roof:obj.roof.b.data,barriers,neon})`,c);
}
const bytes=b=>Buffer.from(b.buffer,b.byteOffset,b.byteLength),js=x=>JSON.parse(JSON.stringify(x));
function shader(h,k,s,p,normals){
 let fragment='';
 const a=h.indexOf('shader(gl.FRAGMENT_SHADER,'),b=h.indexOf('gl.linkProgram(prog)',a);
 vm.runInNewContext(h.slice(a,b),{isKazan:k,isShikana:s,isParis:p,surfaceNormals:normals,gl:{FRAGMENT_SHADER:0},shader:(_,v)=>fragment=v});
 return fragment;
}
test('Shikana modern architectural tags do not change any positions, normals, colors, collisions or fixtures; software remains byte identical',()=>{
 const gpu=scene(html,source,false),plain=scene(html,source,false,false),cpu=scene(html,source,true),cpuPlain=scene(html,source,true,false),counts=new Map();
 assert.equal(gpu.scene.length,24656*30);assert.equal(gpu.roof.length,2386*30);
 assert.deepEqual(js(gpu.barriers),js(plain.barriers));assert.deepEqual(js(gpu.neon),js(plain.neon));
 assert.ok(bytes(gpu.roof).equals(bytes(plain.roof)));assert.ok(bytes(cpu.scene).equals(bytes(cpuPlain.scene)));assert.ok(bytes(cpu.roof).equals(bytes(cpuPlain.roof)));
 for(let i=0;i<gpu.scene.length;i++){
  const n=gpu.scene[i],old=plain.scene[i];if(n===old)continue;
  const tag=Math.round(n*100);assert.equal(i%10,9);assert.ok(tag>=165&&tag<=170);counts.set(tag,(counts.get(tag)||0)+1);
  if(tag===165){const x=gpu.scene[i-9],z=gpu.scene[i-7];assert.ok(Math.min(Math.abs(x-5),Math.abs(x-103),Math.abs(z-5),Math.abs(z-48))<.13);}
  if(tag===166){assert.ok(gpu.scene[i-9]<8.6);}
 }
 for(let tag=165;tag<=170;tag++)assert.ok(counts.get(tag)>0,tag);
 // The actual emitted light-lens rectangles match the shader's positions.
 let tube=0,amber=0;
 for(let i=0;i<gpu.roof.length;i+=30){
  const coat=gpu.roof[i+9];if(Math.abs(coat-1.31)>.001)continue;
  const p=[0,10,20].map(j=>[gpu.roof[i+j],gpu.roof[i+j+1],gpu.roof[i+j+2]]);
  if(p.every(q=>Math.abs(q[1]-7.09)<.001)){
   tube++;for(const q of p){const X=Math.min(102,Math.max(32,32+10*Math.round((q[0]-32)/10))),Z=Math.min(41,Math.max(6,6+7*Math.round((q[2]-6)/7)));assert.ok(Math.abs(q[0]-X)<=1.00001&&Math.abs(q[2]-Z)<=.06001);}
  }else if(p.every(q=>Math.abs(q[1]-6.735)<.001)){
   amber++;for(const q of p)assert.ok(q[0]>=45.04999&&q[0]<=74.95001&&q[2]>=36.59999&&q[2]<=38.40001);
  }
 }
 assert.equal(tube,96);assert.equal(amber,10);
 console.log({tags:Object.fromEntries(counts),tube,amber});
});
test('Shikana actual finite violet and amber lenses replace Kazan grids only in modern pass; classic, shader fallback and other venues remain isolated',()=>{
 for(const norm of [true,false]){
  const g=shader(html,false,true,false,norm);assert.match(g,/Shikana fixtures match/);
  assert.match(g,/32\.\+10\.\*floor/);assert.match(g,/6\.\+7\.\*floor/);assert.match(g,/7\.09-w\.y/);assert.match(g,/6\.735-w\.y/);
  assert.match(g,/if\(modern>.5\)\{\s*vec2 tubeD=/);assert.match(g,/if\(modern>.5&&\(roof>.5\|\|\(coat>1.645/);assert.match(g,/1\.-\.78\*wear\.b/);
  if(norm)assert.match(g,/fwidth\(phase\)/);else assert.doesNotMatch(g,/fwidth\(phase\)/);
  for(const [k,s,p] of [[true,false,false],[false,false,false],[false,false,true]])assert.doesNotMatch(shader(html,k,s,p,norm),/shikanaTubeDistance|Dark modular wall panels/);
 }
});
if(process.env.SHIKANA_LIGHT_BASE_HTML&&process.env.SHIKANA_LIGHT_BASE_JS)test('paired exact v147 static CPU, lighting/collisions, GPU except six tags and all non-Shikana shaders',()=>{
 const bhtml=read(process.env.SHIKANA_LIGHT_BASE_HTML,'utf8'),bsource=read(process.env.SHIKANA_LIGHT_BASE_JS,'utf8');
 for(const soft of [true,false]){
  const a=scene(bhtml,bsource,soft),b=scene(html,source,soft);
  assert.deepEqual(js(a.barriers),js(b.barriers));assert.deepEqual(js(a.neon),js(b.neon));assert.ok(bytes(a.roof).equals(bytes(b.roof)));
  if(soft)assert.ok(bytes(a.scene).equals(bytes(b.scene)));
  else for(let i=0;i<a.scene.length;i++)if(a.scene[i]!==b.scene[i])assert.ok(i%10===9&&Math.round(b.scene[i]*100)>=165&&Math.round(b.scene[i]*100)<=170);
 }
 for(const norm of [true,false])for(const [k,s,p] of [[true,false,false],[false,false,false],[false,false,true]])assert.equal(shader(html,k,s,p,norm).replace(/\s+/g,''),shader(bhtml,k,s,p,norm).replace(/\s+/g,''));
});
