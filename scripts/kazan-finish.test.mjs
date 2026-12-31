import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync as read} from 'node:fs';
const html=read('public/index.html','utf8'),terrain=html.match(/<script>\nconst isKazan=[\s\S]*?<\/script>/)[0].slice(8,-9);
const cut=(a,b)=>{const i=html.indexOf(a),j=html.indexOf(b,i);assert.ok(i>=0&&j>=0,a);return html.slice(i,j)};
function scene(soft,query){
 const ctx=vm.createContext({window:{},URLSearchParams,location:{search:query}});
 for(const n of ['kazan.js','kazan-v2.js','kazan-v3.js','kazan-v3-width.js','kazan-pit.js','kazan-look.js'])vm.runInContext(read('public/'+n,'utf8'),ctx);
 vm.runInContext(terrain,ctx);
 return vm.runInContext(`
const {PI,cos:C,sin:S,atan2:A,hypot:H,min,max,abs,sqrt,floor}=Math,TAU=PI*2,clamp=(n,a,b)=>min(b,max(a,n));
const gl={soft:${soft}},neon=[],mirrorBars=[];let verts=[],colors={};
function mesh(){const b={data:new Float32Array(verts)};verts=[];return {b,n:b.data.length/10}}
`+cut('function col(s)','// Partition static triangles')+cut('function bar3(a,b,r,paint','function neonBar(')+cut('const N=route.length,at=',"const tubes=['")+`
const scene=buildKazan();({scene:scene.b.data,roof:kazanRoof.b.data,barriers,neon})`,ctx);
}
function emitted(k,shin,paris,normals){
 let fragment='';
 vm.runInNewContext(cut('shader(gl.FRAGMENT_SHADER,','gl.linkProgram(prog)'),{isKazan:k,isShikana:shin,isParis:paris,surfaceNormals:normals,gl:{FRAGMENT_SHADER:0},shader:(_,s)=>{fragment=s}});
 return fragment;
}
test('Kazan modern finishes isolated to original architectural classes; no shader branch in other venues or unguarded derivatives',()=>{
 for(const norm of [true,false]){
  const g=emitted(true,false,false,norm);assert.match(g,/Actual PSD hall/);assert.match(g,/modern>.5&&\(roof>.5\|\|\(coat>1.645/);assert.match(g,/Painted load-bearing columns are smooth concrete/);
  assert.match(g,/lightX=9\.\+8\./);assert.match(g,/lightZ=8\.\+10\./);
  if(norm)assert.match(g,/fwidth\(phase\)/);else assert.doesNotMatch(g,/fwidth\(phase\)/);
  for(const [k,s,p] of [[false,false,false],[false,true,false],[false,false,true]])assert.doesNotMatch(emitted(k,s,p,norm),/Actual PSD hall|Painted load-bearing columns/);
 }
});
test('all three Kazan actual layouts tag only outer walls, concrete columns, industrial steel and blue sleeves; CPU untagged',()=>{
 for(const q of ['?track=kazan&layout=2','?track=kazan&layout=3&width=legacy','?track=kazan&layout=3&width=wide']){
  const gpu=scene(false,q),cpu=scene(true,q),counts=new Map();
  for(const [name,b] of [['scene',gpu.scene],['roof',gpu.roof]])for(let i=0;i<b.length;i+=10){
    const type=Math.round(b[i+9]*100);if(type<165||type>168)continue;
    counts.set(type,(counts.get(type)||0)+1);
    if(type===167){assert.equal(name,'roof');assert.ok(b[i+1]>5.8);}
    if(type===165){assert.equal(name,'scene');assert.ok(Math.min(Math.abs(b[i]-3),Math.abs(b[i]-119),Math.abs(b[i+2]-3),Math.abs(b[i+2]-88))<.13);}
    if(type===168){assert.equal(name,'scene');assert.ok(b[i+1]>=0&&b[i+1]<=1.5);assert.ok(b[i+5]>b[i+3]);}
    if(type===166){assert.equal(name,'scene');assert.ok(b[i+1]>=0&&b[i+1]<=7.08+1e-5);}
  }
  for(const t of [165,166,167,168])assert.ok(counts.get(t)>0,q+' '+t);
  for(const b of [cpu.scene,cpu.roof])for(let i=9;i<b.length;i+=10){const t=Math.round(b[i]*100);assert.ok(t<165||t>168);}
  assert.deepEqual(JSON.parse(JSON.stringify(gpu.barriers)),JSON.parse(JSON.stringify(cpu.barriers)));
 }
});
