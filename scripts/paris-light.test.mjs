import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync as read} from 'node:fs';
const html=read('public/index.html','utf8'),source=read('public/paris-scene.js','utf8');
function scene(h,src,soft,tags=true){
 const terrain=h.match(/<script>\nconst isKazan=[\s\S]*?<\/script>/)[0].slice(8,-9);
 const cut=(a,b)=>{const i=h.indexOf(a),j=h.indexOf(b,i);assert.ok(i>=0&&j>=0,a);return h.slice(i,j)};
 const c=vm.createContext({window:{},URLSearchParams,location:{search:'?track=paris'}});
 for(const n of ['kazan.js','kazan-v2.js','kazan-v3.js','kazan-v3-width.js','kazan-pit.js','kazan-look.js','paris-route.js'])vm.runInContext(read('public/'+n,'utf8'),c);
 vm.runInContext(src,c);vm.runInContext(terrain,c);
 return vm.runInContext(`
const {PI,cos:C,sin:S,atan2:A,hypot:H,min,max,abs,sqrt,floor}=Math,TAU=PI*2,clamp=(n,a,b)=>min(b,max(a,n));
const gl={soft:${soft}},neon=[],mirrorBars=[];let verts=[],colors={};
function mesh(){const b={data:new Float32Array(verts)};verts=[];return {b,n:b.data.length/10}}
`+cut('function col(s)','// Partition static triangles')+cut('function bar3(a,b,r,paint','function neonBar(')+cut('const N=route.length,at=',"const tubes=['")+`
 const obj=window.ekartBuildParis({route,widthAt:parisHalfWidthAt,at,theta,levelAt,slopeAt,quad,box,bar3,mesh,barriers,neon,col,look:parisLook,material:${tags?'shikanaMaterial':'undefined'}});
 ({scene:obj.scene.b.data,roof:obj.roof.b.data,barriers,neon,bounds:obj.bounds})
 `,c);
}
const bytes=b=>Buffer.from(b.buffer,b.byteOffset,b.byteLength),js=x=>JSON.parse(JSON.stringify(x));
function shader(h,k,s,p,normals){
 let fragment='';const a=h.indexOf('shader(gl.FRAGMENT_SHADER,'),b=h.indexOf('gl.linkProgram(prog)',a);
 vm.runInNewContext(h.slice(a,b),{isKazan:k,isShikana:s,isParis:p,surfaceNormals:normals,gl:{FRAGMENT_SHADER:0},shader:(_,v)=>fragment=v});return fragment;
}
function compare(a,b,soft){
 assert.deepEqual(js(a.barriers),js(b.barriers));assert.deepEqual(js(a.neon),js(b.neon));assert.deepEqual(js(a.bounds),js(b.bounds));
 const counts=new Map();
 for(const mesh of ['scene','roof']){
  assert.equal(a[mesh].length,b[mesh].length);
  if(soft){assert.ok(bytes(a[mesh]).equals(bytes(b[mesh])));continue}
  for(let i=0;i<a[mesh].length;i++)if(a[mesh][i]!==b[mesh][i]){
   const tag=Math.round(b[mesh][i]*100);assert.equal(i%10,9);assert.ok(tag>=165&&tag<=173);counts.set(tag,(counts.get(tag)||0)+1);
  }
 }
 return counts;
}
test('Paris material tags preserve all geometry, palette, collisions and CPU fallback; actual lamp and skylight coordinates',()=>{
 const gpu=scene(html,source,false),plain=scene(html,source,false,false),cpu=scene(html,source,true),cpuPlain=scene(html,source,true,false);
 assert.equal(gpu.scene.length,26506*30);assert.equal(gpu.roof.length,3444*30);
 const counts=compare(plain,gpu,false);compare(cpuPlain,cpu,true);
 for(let tag=165;tag<=173;tag++)assert.ok(counts.get(tag)>0,tag);
 let lamps=0,sky=0;
 for(let i=0;i<gpu.roof.length;i+=30){
  const tag=Math.round(gpu.roof[i+9]*100);if(tag!==172&&tag!==173)continue;
  const h=tag===172?7.56:7.305,oz=tag===172?6.1:4.4,hx=tag===172?1.30:.9,hz=tag===172?.60:.065;
  const p=[0,10,20].map(j=>[gpu.roof[i+j],gpu.roof[i+j+1],gpu.roof[i+j+2]]);
  if(!p.every(v=>Math.abs(v[1]-h)<.00001))continue;
  for(const [x,,z] of p){
   const X=6.1+8.2*Math.min(10,Math.max(0,Math.round((x-6.1)/8.2))),Z=oz+8.2*Math.min(10,Math.max(0,Math.round((z-oz)/8.2)));
   assert.ok(Math.abs(x-X)<=hx+.00002&&Math.abs(z-Z)<=hz+.00002);
  }
  if(tag===172)sky++;else lamps++;
 }
 assert.equal(lamps,242);assert.equal(sky,242);
 console.log({tags:Object.fromEntries(counts),lamps,sky});
});
test('Paris has modern-only finite fixture and roof passes; other shader variants do not include Paris light',()=>{
 for(const norm of [true,false]){
  const g=shader(html,false,false,true,norm);assert.match(g,/vec2 parisLampDistance/);assert.match(g,/7\.305-w\.y/);assert.match(g,/7\.56-w\.y/);
  assert.match(g,/parisRoof\*\(1\.-step\(.5,modern\)\)/);assert.match(g,/1\.-\.80\*wear\.b/);
  if(!norm)assert.doesNotMatch(g,/fwidth\(phase\)/);
  for(const [k,s,p] of [[true,false,false],[false,true,false],[false,false,false]])assert.doesNotMatch(shader(html,k,s,p,norm),/parisLampDistance/);
 }
});
if(process.env.PARIS_LIGHT_BASE_HTML&&process.env.PARIS_LIGHT_BASE_JS)test('paired exact v149 mesh except GPU tags and other venue shaders',()=>{
 const h=read(process.env.PARIS_LIGHT_BASE_HTML,'utf8'),src=read(process.env.PARIS_LIGHT_BASE_JS,'utf8');
 for(const soft of [true,false])compare(scene(h,src,soft),scene(html,source,soft),soft);
 for(const normals of [true,false])for(const [k,s,p] of [[true,false,false],[false,true,false],[false,false,false]])assert.equal(shader(html,k,s,p,normals).replace(/\s+/g,''),shader(h,k,s,p,normals).replace(/\s+/g,''));
});
