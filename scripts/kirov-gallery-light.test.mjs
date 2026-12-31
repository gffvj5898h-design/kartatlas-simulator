import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync as read} from 'node:fs';
const html=read('public/index.html','utf8');
const cut=(a,b)=>html.slice(html.indexOf(a),html.indexOf(b,html.indexOf(a)));
const core=cut('function col(s)','// Partition static triangles');
function context(soft){
 const ctx=vm.createContext({console,gl:{soft}});
 vm.runInContext(`
 const {PI,cos:C,sin:S,atan2:A,hypot:H,min,max,abs,sqrt,floor}=Math,TAU=PI*2,clamp=(n,a,b)=>min(b,max(a,n));
 let verts=[],colors={};const luminaires=[],neon=[],mirrorBars=[],ink='11161d',steel='455164';
 `+core+cut('function bar3(a,b,r,paint','// Round the cast concrete')+`
 this.drawNeon=()=>{verts=[];neonBar([3,1,7],[3,4,7],'00dfff',1);return {vertices:verts.slice(),sources:neon.slice(),mirrors:mirrorBars.slice()}}
 this.drawGallery=()=>{verts=[];luminaires.length=0;`+cut('// The viewing area beyond the lower guardrail.','box(19,3.95,75,29')+`return {vertices:verts.slice(),sources:luminaires.slice()}}
 `,ctx);return ctx;
}
test('emissive tube stays exactly at original position, geometry, mirror and light samples, CPU material unchanged',()=>{
 const s=context(true).drawNeon(),g=context(false).drawNeon();
 assert.deepEqual(JSON.parse(JSON.stringify(s.sources)),JSON.parse(JSON.stringify(g.sources)));
 assert.deepEqual(JSON.parse(JSON.stringify(s.mirrors)),JSON.parse(JSON.stringify(g.mirrors)));
 assert.equal(g.vertices.length,s.vertices.length);
 for(let i=0;i<g.vertices.length;i++){if(i%10===9){assert.equal(s.vertices[i],.24);assert.equal(g.vertices[i],1.31)}else assert.equal(g.vertices[i],s.vertices[i]);}
});
test('viewing area real geometry stays outside racing area, same lamp locations and GPU-only materials',()=>{
 const s=context(true).drawGallery(),g=context(false).drawGallery();
 assert.deepEqual(JSON.parse(JSON.stringify(s.sources)),JSON.parse(JSON.stringify(g.sources)));assert.equal(g.sources.length,7);
 assert.ok(g.vertices.length>s.vertices.length);
 const newVerts=[];for(let i=0;i<g.vertices.length;i+=10){const c=g.vertices[i+9];if(c>=1.71&&c<=1.73||c===1.31)newVerts.push(g.vertices.slice(i,i+10));}
 assert.ok(newVerts.length>1000);
 assert.ok(newVerts.every(v=>v.every(Number.isFinite)&&v[2]>=73.65&&v[1]>=0&&v[1]<=4.14+1e-8));
 assert.ok(s.vertices.every((v,i)=>i%10!==9||v<1.705));
 assert.ok(g.vertices.length-s.vertices.length<13000*10,'bounded material geometry');
});
test('modern specular lobe reuses actual planar reflection centre tap, with bounded energy and unchanged shader gates',()=>{
 assert.match(html,/vec3 core=texture2D\(mirror,uv\+wobble\).rgb/);
 assert.match(html,/reflectivity=min\(\.40,reflectivity\+\.065\*grazing/);
 assert.match(html,/reflected=mix\(reflected,pow\(max\(core,vec3\(0\.\)\),vec3\(2\.2\)\),smoother\)/);
 assert.match(html,/float smoother=smoothstep\(\.48,\.93,buff\)/);
 assert.match(html,/coat>1\.705&&coat<1\.735/);
 assert.match(html,/hallBox\(1\.31,x,4\.326,z,2\.38,.023,.158,'fff8ee'\)/);
 assert.match(read('public/sw.js','utf8'),/gallery-light1/);
});
