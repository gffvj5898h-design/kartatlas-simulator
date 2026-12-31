import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync as read} from 'node:fs';
const html=read('public/index.html','utf8'),pilots=read('public/pilots.js','utf8');
const cut=(a,b)=>{const i=html.indexOf(a),j=html.indexOf(b,i);assert.ok(i>=0&&j>i,a);return html.slice(i,j)};
const core=cut('function visibleRuns(','const loc='),rig=cut('function col(s)','// Partition static triangles');
function context(venue,mode='gpu',wide=true){
 const calls=[],bound={};
 const gl={soft:mode==='cpu',ARRAY_BUFFER:1,ELEMENT_ARRAY_BUFFER:2,STATIC_DRAW:3,UNSIGNED_SHORT:4,UNSIGNED_INT:5,TRIANGLES:6,
  createBuffer:()=>({}),getExtension:()=>wide?{}:null,bindBuffer:(target,b)=>bound[target]=b,
  bufferData:(target,data)=>{bound[target].data=data.slice()},
  drawArrays:(...a)=>calls.push(['arrays',...a]),drawElements:(...a)=>calls.push(['elements',...a,bound[2]]),deleteBuffer:b=>calls.push(['delete',b])};
 if(mode==='raw')delete gl.drawElements;
 const env=vm.createContext({console,isKazan:venue==='kazan',isShikana:venue==='shikana',isParis:false,window:{},atob,Uint8Array,Uint16Array,Uint32Array,DataView,ArrayBuffer,Float32Array,gl});
 vm.runInContext(`let verts=[],colors={};let damPaintPending=false;const {PI,sin:S,cos:C,hypot:H,min,max,abs,atan2:A}=Math,TAU=PI*2,clamp=(x,l,h)=>Math.max(l,Math.min(x,h));`+rig+core+cut('function bar3(a,b,r,paint','function neonBar(')+cut('function tube(x,y,z,r,w,s,n','const playerModels=')+cut('let overlayNose=null,overlayNoseIndex=-1;','for(const m of [wheel,stopLights]')+pilots,env);
 return {env,calls,model:expr=>vm.runInContext(expr,env)};
}
function compare(raw,q){
 const source=new Uint32Array(raw.b.data.buffer),v=new Uint32Array(q.b.data.buffer),idx=q.b.staticIndex.buffer.data;
 assert.equal(raw.n,q.n);assert.equal(idx.length,q.n);assert.equal(q.rig.data.length,v.length/10);
 for(let i=0;i<idx.length;i++){
  for(let k=0;k<10;k++)if(v[idx[i]*10+k]!==source[i*10+k])throw Error('vertex '+i+'/'+k);
  if(raw.rig.data[i]!==q.rig.data[idx[i]])throw Error('joint '+i);
 }
 const old=raw.b.data.byteLength+raw.rig.data.byteLength,newBytes=q.b.data.byteLength+q.rig.data.byteLength+idx.byteLength;
 assert.ok(newBytes<old*.8,JSON.stringify({old,newBytes}));return {old,newBytes,unique:q.rig.data.length,vertices:raw.n,indexBytes:idx.BYTES_PER_ELEMENT};
}
test('exact rig index distinguishes identical geometries controlled by different joints',()=>{
 const compact=new Function('STRIDE',cut('function compactStaticVertices(','let staticIndex32=')+'return compactStaticVertices')(10);
 const data=new Float32Array(120),keys=Uint8Array.from([0,1,1,0,2,2,0,1,1,0,2,2]),q=compact(data,true,keys);
 assert.ok(q);assert.equal(q.vertices.length/10,3);assert.equal(q.indices.length,12);assert.deepEqual([...q.indices].map(i=>q.rigKeys[i]),[...keys]);assert.equal(compact(data,true,new Uint8Array(1)),null);
});
test('real demo rigs and shared wheels reconstruct bit-exact attributes and joint tags',()=>{
 for(const [venue,i] of [['kirov',5]]){
  const raw=context(venue,'raw'),gpu=context(venue);
  for(const [tag,expr] of [['near',`kart(garage[${i}],true)`],['mid',`mediumKart(garage[${i}],true)`],['wheel','wheel'],['mid-wheel','raceWheel()']]){
   const a=raw.model(expr),b=gpu.model(expr),stat=compare(a,b);console.log(venue,tag,stat);
   gpu.env.q=b;gpu.model('drawCells(q.b,q.n)');const call=gpu.calls.at(-1);assert.deepEqual(call.slice(0,5),['elements',6,b.n,b.b.staticIndex.type,0]);assert.equal(call[5],b.b.staticIndex.buffer);
   gpu.model('disposeKartMesh(q)');assert.deepEqual(gpu.calls.slice(-3).map(x=>x[1]),[b.b,b.rig,b.b.staticIndex.buffer]);
  }
 }
});
test('software, empty showroom and no uint32 extension preserve correct fallback',()=>{
 const cpu=context('kirov','cpu'),raw=context('kirov','raw'),gpu=context('kirov','gpu',false);
 const a=cpu.model('kart(garage[5],true)');assert.equal(a.b.data.length,a.n*10);assert.equal(a.b.rigKeys.length,a.n);assert.equal(a.b.staticIndex,undefined);
 const b=gpu.model('kart(garage[5],true)'),c=raw.model('kart(garage[5],true)');
 if(b.b.staticIndex){assert.equal(b.b.staticIndex.bytes,2);compare(c,b)}
 else{assert.deepEqual(b.b.data,c.b.data);assert.deepEqual(b.rig.data,c.rig.data)}
 const e=gpu.model('kart(garage[5],false,true)');assert.equal(e.b.staticIndex,undefined);assert.equal(e.rig,undefined);
 gpu.env.q=e;gpu.model('drawCells(q.b,q.n)');assert.deepEqual(gpu.calls.at(-1),['arrays',6,0,e.n]);
});
function compareUnrigged(raw,q){
 const source=new Uint32Array(raw.b.data.buffer),v=new Uint32Array(q.b.data.buffer),idx=q.b.staticIndex?.buffer.data;
 assert.equal(raw.n,q.n);assert.equal(q.rig,undefined);
 if(!idx){assert.deepEqual(source,v);return {vertices:raw.n,oldBytes:source.byteLength,newBytes:v.byteLength};}
 assert.equal(idx.length,q.n);for(let i=0;i<idx.length;i++)for(let k=0;k<10;k++)assert.equal(v[idx[i]*10+k],source[i*10+k]);
 const oldBytes=source.byteLength,newBytes=v.byteLength+idx.byteLength;assert.ok(newBytes<oldBytes);
 return {vertices:raw.n,unique:v.length/10,oldBytes,newBytes,indexBytes:idx.BYTES_PER_ELEMENT};
}
test('real immutable race LODs, first-person nose geometry, and compact paths reconstruct all bits',()=>{
 for(const [venue,i] of [['kirov',5]]){
  const raw=context(venue,'raw'),gpu=context(venue),restricted=context(venue,'gpu',false);
  for(const [name,expr] of [['far',`farKart(${i})`],['nose',`kirovPhysicalNose(garage[${i}],false)`],['nose-medium',`kirovPhysicalNose(garage[${i}],true)`],['overlay',`buildOverlayNose(garage[${i}])`]]){
   const a=raw.model(expr),b=gpu.model(expr),c=restricted.model(expr),stat=compareUnrigged(a,b);
   assert.ok(stat.indexBytes,name);compareUnrigged(a,c);console.log(venue,name,stat);gpu.env.q=b;gpu.model('drawCells(q.b,q.n)');
   const call=gpu.calls.at(-1);assert.deepEqual(call.slice(0,5),['elements',6,b.n,b.b.staticIndex.type,0]);
   gpu.model('disposeKartMesh(q)');assert.deepEqual(gpu.calls.slice(-2).map(x=>x[1]),[b.b,b.b.staticIndex.buffer]);
  }
 }
 const cpu=context('kirov','cpu'),a=cpu.model('farKart(5)'),b=cpu.model('overlayNoseFor(5)');assert.equal(a.b.staticIndex,undefined);assert.equal(b.b.staticIndex,undefined);
 assert.ok(a.b.data.length===a.n*10&&b.b.data.length===b.n*10);assert.equal(cpu.model('overlayNoseFor(5)'),b);
});
test('overlay nose is allocated only on demand, reuses selection, and releases both previous GPU buffers',()=>{
 const raw=context('kirov','raw'),gpu=context('kirov');
 assert.equal(gpu.model('overlayNose'),null);assert.equal(gpu.model('overlayNoseIndex'),-1);
 const oldBytes=raw.model('garage.reduce((total,s)=>total+buildOverlayNose(s).b.data.byteLength,0)'),n=raw.model('garage.length');
 const a=gpu.model('overlayNoseFor(5)'),stat=compareUnrigged(raw.model('buildOverlayNose(garage[5])'),a);
 assert.equal(gpu.model('overlayNoseFor(5)'),a);
 const b=gpu.model('overlayNoseFor(0)');assert.notEqual(b,a);assert.equal(gpu.model('overlayNoseIndex'),0);
 assert.deepEqual(gpu.calls.slice(-2).map(x=>x[1]),[a.b,a.b.staticIndex.buffer]);
 assert.equal(gpu.model('overlayNoseFor(0)'),b);
 const c=gpu.model('overlayNoseFor(5)');assert.notEqual(c,a);compareUnrigged(raw.model('buildOverlayNose(garage[5])'),c);
 console.log('Kirov startup overlay noses',{modelsPreviously:n,oldBytes,newBytesAtStartup:0,oneSelectedBytes:stat.newBytes});
 assert.ok(stat.newBytes<oldBytes*.2);
});
