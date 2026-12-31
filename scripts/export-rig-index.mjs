/** Native GPU QA: apply the same rig-aware compaction to actual exported models. */
import {readFileSync as read, writeFileSync as write} from 'node:fs';
const [folder]=process.argv.slice(2);
if(!folder)throw Error('usage: node scripts/export-rig-index.mjs EXPORT_FOLDER');
const h=read('public/index.html','utf8');
const compact=new Function('STRIDE',h.slice(h.indexOf('function compactStaticVertices('),h.indexOf('let staticIndex32='))+'return compactStaticVertices')(10);
const info={};
for(const name of ['kart11','kartAMG']){
 const data=new Float32Array(Uint8Array.from(read(folder+'/'+name+'.bin')).buffer),keys=Uint8Array.from(read(folder+'/'+name+'.rig')),q=compact(data,true,keys);
 if(!q)throw Error(name);
 const source=new Uint32Array(data.buffer),v=new Uint32Array(q.vertices.buffer);
 for(let i=0;i<q.indices.length;i++){
  for(let k=0;k<10;k++)if(v[q.indices[i]*10+k]!==source[i*10+k])throw Error(name+' vertex mismatch');
  if(q.rigKeys[q.indices[i]]!==keys[i])throw Error(name+' joint mismatch');
 }
 write(folder+'/'+name+'.indexed.bin',Buffer.from(q.vertices.buffer));write(folder+'/'+name+'.indices.bin',Buffer.from(q.indices.buffer));write(folder+'/'+name+'.indexed.rig',Buffer.from(q.rigKeys));
 info[name]={vertices:keys.length,unique:q.rigKeys.length,oldBytes:data.byteLength+keys.byteLength,newBytes:q.vertices.byteLength+q.indices.byteLength+q.rigKeys.byteLength,indexBytes:q.bytes};
}
write(folder+'/static-index.json',JSON.stringify(info));console.log(info);
