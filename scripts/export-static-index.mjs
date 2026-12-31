/** Apply the production exact spatial ordering and vertex indexer to exported
 * real Kirov scene buffers, preserving a paired baseline for native GLES QA. */
import {readFileSync as read,writeFileSync as write,copyFileSync} from 'node:fs';
import {performance} from 'node:perf_hooks';
const [folder]=process.argv.slice(2);
if(!folder)throw Error('usage: node scripts/export-static-index.mjs EXPORTED_RENDER_FOLDER');
const h=read('public/index.html','utf8'),cut=(a,b)=>h.slice(h.indexOf(a),h.indexOf(b,h.indexOf(a)));
const regions=new Function('isMultilevel','const STRIDE=10,{min,max,floor,hypot:H}=Math;'+cut('function regions(data){','let frustum=null;')+'return regions')(false);
const compact=new Function('STRIDE',cut('function compactStaticVertices(','let staticIndex32=')+'return compactStaticVertices')(10);
const info={};
for(const name of ['hall','neonMesh','rail']){
 const raw=read(folder+'/'+name+'.bin'),data=new Float32Array(Uint8Array.from(raw).buffer),start=performance.now(),{ordered,ranges}=regions(data);
 const t=performance.now(),q=compact(ordered,true),ms=performance.now()-t;if(!q)throw Error(name);
 const source=new Uint32Array(ordered.buffer),v=new Uint32Array(q.vertices.buffer);
 for(let i=0;i<q.indices.length;i++)for(let k=0;k<10;k++)if(v[q.indices[i]*10+k]!==source[i*10+k])throw Error(name+' mismatch');
 copyFileSync(folder+'/'+name+'.bin',folder+'/'+name+'.raw-original.bin');
 write(folder+'/'+name+'.bin',Buffer.from(ordered.buffer));
 write(folder+'/'+name+'.indexed.bin',Buffer.from(q.vertices.buffer));
 write(folder+'/'+name+'.indices.bin',Buffer.from(q.indices.buffer));
 info[name]={vertices:ordered.length/10,unique:q.vertices.length/10,oldBytes:ordered.byteLength,newBytes:q.vertices.byteLength+q.indices.byteLength,indexBytes:q.bytes,regions:ranges,compactMs:ms,orderMs:t-start};
}
write(folder+'/static-index.json',JSON.stringify(info));
console.log(JSON.stringify(Object.fromEntries(Object.entries(info).map(([k,{regions,...v}])=>[k,v])),null,2));
