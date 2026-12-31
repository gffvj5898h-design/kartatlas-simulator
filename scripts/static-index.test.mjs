import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync as read} from 'node:fs';
const html=read('public/index.html','utf8'),cut=(a,b)=>html.slice(html.indexOf(a),html.indexOf(b,html.indexOf(a)));
const compact=new Function('STRIDE',cut('function compactStaticVertices(','let staticIndex32=')+'return compactStaticVertices')(10);
const words=a=>new Uint32Array(a.buffer,a.byteOffset,a.length);
function equivalent(data,q){
 const source=words(data),v=words(q.vertices);
 assert.equal(q.indices.length*10,source.length);
 for(let i=0;i<q.indices.length;i++)for(let k=0;k<10;k++)if(v[q.indices[i]*10+k]!==source[i*10+k])throw Error('bit mismatch '+i+'/'+k);
}
test('bit-exact vertex compaction preserves attributes, triangle order and signed-zero distinctions',()=>{
 const a=[0,.2,3,.4,.5,.6,0,1,0,.13],b=[1,.2,3,.4,.5,.6,0,1,0,.13],c=[1,.2,4,.4,.5,.6,0,1,0,.13],d=[0,.2,4,.4,.5,.6,0,1,0,.13];
 const e=[...a];e[0]=-0;const f=[...a];f[9]=.14;
 const src=Float32Array.from([...a,...b,...c,...a,...c,...d,...e,...b,...f,...e,...b,...f]);
 const q=compact(src);assert.equal(q.bytes,2);assert.equal(q.vertices.length/10,6);equivalent(src,q);
 assert.ok(Object.is(q.vertices[q.indices[6]*10],-0));assert.notEqual(q.indices[0],q.indices[6]);assert.notEqual(q.indices[0],q.indices[8]);
 const no=Float32Array.from(Array.from({length:90},(_,i)=>i));assert.equal(compact(no),null);
});
test('wide indices require extension, preserve 65536 boundary, and never truncate',()=>{
 const build=n=>{const a=new Float32Array(n*20);for(let i=0;i<n;i++){a[i*10]=i;a[(n+i)*10]=i;}return a};
 const a=build(65536),b=build(65537),x=compact(a),y=compact(b,true);
 assert.equal(x.bytes,2);assert.equal(y.bytes,4);assert.equal(y.indices[65536],65536);assert.equal(compact(b,false),null);equivalent(a,x);equivalent(b,y);
});
function scene(query){
 const c=vm.createContext({window:{},URLSearchParams,location:{search:query},Float32Array,Uint32Array,Uint16Array});
 for(const n of ['kazan.js','kazan-v2.js','kazan-v3.js','kazan-v3-width.js','kazan-pit.js','kazan-look.js','shikana.js','paris-route.js','paris-scene.js'])vm.runInContext(read('public/'+n,'utf8'),c);
 vm.runInContext(html.match(/<script>\nconst isKazan=[\s\S]*?<\/script>/)[0].slice(8,-9),c);
 vm.runInContext(`
 const {PI,cos:C,sin:S,atan2:A,hypot:H,min,max,abs,sqrt,floor}=Math,TAU=PI*2,clamp=(n,a,b)=>min(b,max(a,n));
 const gl={soft:false},neon=[],mirrorBars=[];let verts=[],colors={};
 function mesh(spatial){const b={data:new Float32Array(verts)};verts=[];return {b,n:b.data.length/10}}
 `+cut('function col(s)','// Partition static triangles')+cut('function bar3(a,b,r,paint','function neonBar(')+cut('function regions(data){','let frustum=null;')+cut('const N=route.length,at=',"const tubes=['")+`
 const result=isParis?window.ekartBuildParis({route,widthAt:parisHalfWidthAt,at,theta,levelAt,slopeAt,quad,box,bar3,mesh,barriers,neon,col,look:parisLook}):isShikana?window.ekartBuildShikana({route,widthAt:shikanaHalfWidthAt,at,theta,levelAt,slopeAt,quad,box,bar3,mesh,barriers,neon,col,look:shikanaLook}):{scene:buildKazan(),roof:kazanRoof};
 this.data={scene:regions(result.scene.b.data),roof:regions(result.roof.b.data)};
 `,c);
 return c.data;
}
test('actual Kazan wide, Shikana and Paris scene and roof meshes reconstruct exact ordered buffers and cell ranges',()=>{
 for(const route of ['?track=kazan&layout=3&width=wide','?track=shikana','?track=paris']){
  const data=scene(route);
  for(const [name,{ordered,ranges}] of Object.entries(data)){
   const q=compact(ordered,true);assert.ok(q,route+' '+name);equivalent(ordered,q);
   assert.equal(ranges.at(-1)[4],q.indices.length);
   for(const a of ranges)assert.equal((a[4]-a[3])%3,0);
   console.log(route,name,{vertices:ordered.length/10,unique:q.vertices.length/10,oldBytes:ordered.byteLength,newBytes:q.vertices.byteLength+q.indices.byteLength,indexBytes:q.bytes});
  }
 }
});
test('actual upload and draw dispatch preserve cell spans, byte offsets and unindexed/software fallback',()=>{
 const calls=[],gl={soft:false,ARRAY_BUFFER:1,ELEMENT_ARRAY_BUFFER:2,STATIC_DRAW:3,UNSIGNED_SHORT:4,UNSIGNED_INT:5,TRIANGLES:6,
 getExtension:()=>({}),createBuffer:()=>({}),bufferData:(...a)=>calls.push(['data',a[0],a[1].length]),bindBuffer:(...a)=>calls.push(['bind',...a]),drawElements:(...a)=>calls.push(['elements',...a]),drawArrays:(...a)=>calls.push(['arrays',...a])};
 const source=cut('function visibleRuns(','function mesh(spatial=false,rigKeys=null,compactVehicle=false){');
 const api=new Function('STRIDE','gl','Float32Array','Uint32Array','Uint16Array',source+';let frustum={},inLens=x=>x!==1;return {uploadSpatialBuffer,drawCells}')(10,gl,Float32Array,Uint32Array,Uint16Array);
 const data=new Float32Array(90),b={cells:[[0,0,1,0,3],[1,0,1,3,6],[2,0,1,6,9]]};
 api.uploadSpatialBuffer(b,data);assert.equal(b.staticIndex.bytes,2);assert.deepEqual(calls.filter(x=>x[0]==='data'),[['data',1,10],['data',2,9]]);
 api.drawCells(b,9);assert.deepEqual(calls.filter(x=>x[0]==='elements'),[['elements',6,3,4,0],['elements',6,3,4,12]]);
 calls.length=0;api.drawCells({cells:b.cells},9);assert.deepEqual(calls,[['arrays',6,0,3],['arrays',6,6,3]]);
 gl.soft=true;calls.length=0;const c={cells:b.cells};api.uploadSpatialBuffer(c,data);api.drawCells(c,9);assert.deepEqual(calls,[['data',1,90],['arrays',6,0,9]]);
});
