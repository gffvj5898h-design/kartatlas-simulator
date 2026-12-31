import {readFileSync as read} from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import {test} from 'node:test';
const html=read('public/index.html','utf8'),cut=(h,a,b)=>h.slice(h.indexOf(a),h.indexOf(b,h.indexOf(a)));
function geometry(h,soft){
 const walls=JSON.parse(h.split('const walls=')[1].split(',kirovRoute=')[0]),route=JSON.parse(h.split(',kirovRoute=')[1].split(';')[0]);
 const env=vm.createContext({walls,route,gl:{soft}});
 vm.runInContext(`const {PI,sin:S,cos:C,hypot:H,min,max,abs,atan2:A}=Math;let verts=[],colors={},barriers=[];`+cut(h,'function col(s)','// Partition static triangles')+cut(h,'function rail(a,b,i','const railSlice=verts.slice(railBegin);')+';this.result={barriers,verts};',env);return env;
}
const gpu=geometry(html,false),soft=geometry(html,true);
const tagCount=(verts,tag)=>verts.filter((v,i)=>i%10===9&&v===tag).length;
test('moulded rails use bounded common miter cross-sections and nondegenerate, normalized shoulder normals',()=>{
 const join=vm.runInContext('kirovRailJoin',gpu);
 assert.equal(join(undefined,[0,0],[1,0]),null);
 assert.equal(join([0,0],[1,0],[1,1]),null);
 const a=join([0,0],[1,0],[2,.36]);assert.ok(Math.hypot(...a)<=1.08);assert.ok(Math.abs(a[1]-1)<1e-10);
 const v=gpu.result.verts;let count=0;
 for(let i=0;i<v.length;i+=30){if(v[i+9]!==1.69)continue;count++;
  const a=v.slice(i,i+3),b=v.slice(i+10,i+13).map((x,j)=>x-a[j]),c=v.slice(i+20,i+23).map((x,j)=>x-a[j]);
  assert.ok(Math.hypot(b[1]*c[2]-b[2]*c[1],b[2]*c[0]-b[0]*c[2],b[0]*c[1]-b[1]*c[0])>1e-9);
  for(let j=0;j<3;j++){const k=i+10*j;assert.ok(Math.abs(Math.hypot(...v.slice(k+6,k+9))-1)<.001);assert.ok(v[k+1]>=.2964&&v[k+1]<=.4496);}
 }
 assert.ok(count>4000);assert.ok(tagCount(v,1.70)>5000);assert.equal(tagCount(soft.result.verts,1.69),0);assert.equal(JSON.stringify(gpu.result.barriers),JSON.stringify(soft.result.barriers));
 assert.ok(v.length/30<22000);
});
test('start stripe keeps exact original location and pixel area with anti-aliased checker integral',()=>{
 const shader=cut(html,'float kirovOddIntegral','`:');
 const fn=shader.replace(/float /g,'let ').replace('let kirovOddIntegral(let x)','function kirovOddIntegral(x)').replace('vec2 kirovPaintCoverage(let p,let fp,let extent)','function kirovPaintCoverage(p,fp,extent)').replace(/vec2\(/g,'array(');
 const coverage=new Function('floor','max','min','clamp','array',fn+'\nreturn kirovPaintCoverage')(Math.floor,Math.max,Math.min,(x,a,b)=>Math.max(a,Math.min(b,x)),(...x)=>x.length===1?[x[0],x[0]]:x);
 for(let x=-3;x<=3;x+=.011)for(const fp of [.005,.15,.65,1.1,4]){
  const [even,odd]=coverage(x,fp,1.5);assert.ok(even>=0&&odd>=0&&even+odd<=1+1e-9);
  let a=0,b=0;for(let i=0;i<1000;i++){const p=x+fp*((i+.5)/1000-.5);if(Math.abs(p)<1.5){if(Math.floor(p+.5)&1)b++;else a++;}}
  assert.ok(Math.abs(even-a/1000)<.003&&Math.abs(odd-b/1000)<.003);
 }
 assert.match(html,/gl\.soft&&abs\(row\)<=1&&abs\(square\)<=9/);
 assert.match(html,/gl\.uniform2f\(gl\.getUniformLocation\(prog,'startMark'\),sx,sz\)/);
 assert.match(html,/vec2 mark=\(v-startMark\)\/vec2\(\.29,\.37\)/);
});
if(process.env.RAIL_BASE_HTML)test('GPU rail optimization retains exact collision, software remains byte-identical',()=>{
 const base=read(process.env.RAIL_BASE_HTML,'utf8'),a=geometry(base,false),b=geometry(base,true);
 assert.equal(JSON.stringify(a.result.barriers),JSON.stringify(gpu.result.barriers));
 assert.deepEqual(new Float32Array(b.result.verts),new Float32Array(soft.result.verts));
 assert.ok(gpu.result.verts.length<a.result.verts.length*.86);
});
