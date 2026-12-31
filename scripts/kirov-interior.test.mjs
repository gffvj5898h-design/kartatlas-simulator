import {readFileSync as read} from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import {test} from 'node:test';
const html=read('public/index.html','utf8');
const bytes=a=>Buffer.from(new Float32Array(a).buffer);
function model(h,soft=false,shadows=true){
 const walls=JSON.parse(h.split('const walls=')[1].split(',kirovRoute=')[0]),route=JSON.parse(h.split(',kirovRoute=')[1].split(';')[0]);
 const cut=(a,b)=>h.slice(h.indexOf(a),h.indexOf(b,h.indexOf(a)));
 const c=vm.createContext({walls,route,gl:{soft}});
 const segment=cut("const tubes=['bd493c'","</script><script src=\"./lap-tv.js\">");
 const wrapped=segment.replace('function banner(x,z,a,y,l){','function originalBanner(x,z,a,y,l){').replace('for(let [x,z,a] of [[-1.6,38,PI/2]', 'function banner(...args){const start=verts.length;originalBanner(...args);bannerRanges.push([start,verts.length]);}\nfor(let [x,z,a] of [[-1.6,38,PI/2]');
 assert.notEqual(wrapped,segment);
 vm.runInContext(`
 const {PI,cos:C,sin:S,atan2:A,hypot:H,min,max,abs,sqrt,floor}=Math,clamp=(n,a,b)=>min(b,max(a,n)),TAU=PI*2;
 let verts=[],colors={},barriers=[],bannerRanges=[];
 const ink='11161d',white='e4e9e9',lime='c2ff30',red='ff4935',blue='34bdff',steel='455164';
 const N=route.length,at=i=>route[(Math.round(i)%N+N)%N],theta=(i,d=1,k=5)=>{let a=at(i-d*k),b=at(i+d*k);return A(b[1]-a[1],b[0]-a[0])},diff=a=>A(S(a),C(a));
 function mesh(){const b={data:new Float32Array(verts)};verts=[];return {b}}
 ${cut('function col(s)','// Partition static triangles')}
 ${wrapped}
 ${cut('// Chamfered light frames.','const seasonGlows=')}
 bake(false,${shadows});
 this.result={hall:hall.b.data,rail:overheadRails.b.data,neonMesh:neonMesh.b.data,barriers,neon,luminaires,pillars,mirrorBars,asphalt,bannerRanges};
 `,c);
 return c.result;
}
const mark=JSON.parse(html.match(/const venueMarkHD=(.*?);/)[1]);
test('vectorized venue logo has bounded continuous trapezoids, retains source area and two colors',()=>{
 assert.equal(mark.length,217);
 let area=[0,0];
 for(const [l,r,R,L,v,V,m] of mark){
  assert.ok([l,r,R,L,v,V].every(x=>Number.isFinite(x)&&x>=-.003&&x<=1.003));assert.ok(v<V&&r>=l-1e-6&&R>=L-1e-6&&[0,1].includes(m));
  area[m]+=(r-l+R-L)*(V-v)/2;
 }
 // Compared against alpha threshold coverage of the supplied 850x133 wordmark.
 assert.ok(Math.abs(area[0]+area[1]-56720/(850*133))<.003);
 assert.ok(area[0]>.10&&area[0]<.12&&area[1]>.38&&area[1]<.41);
 assert.match(html,/if\(gl.soft\)for\(const \[u,v,U,V,mark\] of venueMark\)/);
});
test('static hall finish classes 1.65-1.68 apply only to rendering; GPU tag counts and CPU default',()=>{
 const a=model(html),b=model(html,true);const tag=[1.65,1.66,1.67,1.68].map(Math.fround);let counts=[0,0,0,0];
 for(let i=9;i<a.hall.length;i+=10){const j=tag.indexOf(a.hall[i]);if(j>=0)counts[j]++; }
 assert.ok(counts.every(x=>x>200));assert.equal(b.hall.filter((x,i)=>i%10===9&&tag.includes(x)).length,0);
 assert.ok(a.hall.length/30<49000);assert.equal(a.bannerRanges.length,6);assert.ok(a.bannerRanges.every(([lo,hi])=>(hi-lo)/30>800));
 console.log({counts,triangles:a.hall.length/30,softTriangles:b.hall.length/30});
 // Use the real current hall/light geometry, and validate the bundled cache
 // against exact current shadow ray bake. Future scene edits must regenerate it.
 const raw=model(html,false,false),win={},cacheSrc=read('public/kirov-light-cache.js','utf8');
 new Function('window',cacheSrc)(win);
 const applier=new Function(html.slice(html.indexOf('function kirovLightHash('),html.indexOf('function bake(useCache='))+'return applyKirovLightCache')();
 assert.ok(applier(raw.asphalt,win.EkartKirovLight));assert.ok(Buffer.from(raw.asphalt).equals(Buffer.from(a.asphalt)));

});
if(process.env.INTERIOR_BASE)test('only finish field and vector logos alter GPU hall; software hall, actual rails, floor atlas and light field identical',()=>{
 const h=read(process.env.INTERIOR_BASE,'utf8');
 for(const soft of [true,false]){
  const a=model(h,soft),b=model(html,soft);
  for(const k of ['rail','neonMesh','asphalt'])assert.ok(Buffer.from(a[k].buffer).equals(Buffer.from(b[k].buffer)),k);
  for(const k of ['barriers','luminaires','neon','mirrorBars','pillars'])assert.equal(JSON.stringify(a[k]),JSON.stringify(b[k]),k);
  if(soft){assert.ok(bytes(a.hall).equals(bytes(b.hall)));continue;}
  const spans=(d)=>{let p=0;const out=[];for(const [lo,hi] of d.bannerRanges){out.push(d.hall.slice(p,lo));p=hi;}out.push(d.hall.slice(p));return out;};
  const A=spans(a),B=spans(b);assert.equal(A.length,B.length);
  for(let n=0;n<A.length;n++){assert.equal(A[n].length,B[n].length);for(let i=0;i<A[n].length;i++){if(A[n][i]!==B[n][i])assert.ok(i%10===9&&B[n][i]>=1.64&&B[n][i]<1.69);}}
 }
});
