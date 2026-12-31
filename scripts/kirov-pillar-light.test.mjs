import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync as read} from 'node:fs';
const html=read('public/index.html','utf8'),cut=(a,b)=>{const i=html.indexOf(a),j=html.indexOf(b,i);assert.ok(i>=0&&j>i,a);return html.slice(i,j)};
const {kirovLampOccluders:make,kirovLampVisibility:visibility}=new Function('const {hypot:H,min,max,abs,sqrt}=Math,clamp=(n,a,b)=>min(b,max(a,n));'+cut('function kirovLampOccluders(','function kirovLightHash(')+'return {kirovLampOccluders,kirovLampVisibility}')();
test('actual strip geometry casts bounded directional soft shadows behind pillars, retaining ambient light',()=>{
 const empty=make(0,0,6.6,[]),post=make(0,0,6.6,[[0,2]]),remote=make(0,0,6.6,[[0,50]]);
 for(const [x,z] of [[0,0],[0,1.30],[2,4],[-3,5],[0,-4]])assert.equal(visibility(post,x,z),1);
 for(const [x,z] of [[0,4],[-2,5],[2,2]]){assert.equal(visibility(empty,x,z),1);assert.equal(visibility(remote,x,z),1)}
 assert.ok(visibility(post,0,2.4)<.20);
 assert.ok(visibility(post,0,4)>.1&&visibility(post,0,4)<.9);
 for(let z=0;z<7;z+=.125)for(let x=-3;x<=3;x+=.0625){
  const v=visibility(post,x,z),mirror=visibility(post,-x,z);
  assert.ok(v>=.099999999&&v<=1);assert.ok(Math.abs(v-mirror)<1e-10);
  assert.ok(Math.abs(v-visibility(post,x+.003,z))<.09);
 }
 const both=make(0,0,6.6,[[0,2],[0,4]]);
 assert.ok(visibility(both,0,5)<=visibility(post,0,5));
 assert.match(html,/trace\?kirovLampOccluders\(x,z,6\.6,pillars\)/);
});
test('rounded concrete and padded column shell stays within original bounds, finite normals and material identity',()=>{
 const skin=new Function('const {PI,sin:S,cos:C,hypot:H,min,max,abs}=Math;const gl={soft:false};let verts=[],colors={};'+cut('function col(s)','// Partition static triangles')+cut('function kirovColumnSkin(','function pillar(')+'return (rows,steps,paint,finish)=>{kirovColumnSkin(12,21,rows,steps,paint,finish);const a=verts;verts=[];return a} ')();
 for(const [rows,steps,tone,tag,limit,height] of [
  [[[0,.29,.020,0],[4.8,.29,.020,0]],1,'616162',1.65,.29,4.8],
  [[[0,.314,.048,-.65],[.055,.335,.052,0],[1.365,.335,.052,0],[1.48,.299,.044,.85]],2,'25272b',1.68,.335,1.48]
 ]){
  const a=skin(rows,steps,tone,tag);assert.ok(a.length%30===0&&a.length>360);
  let minY=Infinity,maxY=-Infinity,diagonal=0;
  for(let i=0;i<a.length;i+=10){
   assert.ok(a.slice(i,i+10).every(Number.isFinite));
   assert.ok(Math.abs(a[i]-12)<=limit+1e-10&&Math.abs(a[i+2]-21)<=limit+1e-10);
   minY=Math.min(minY,a[i+1]);maxY=Math.max(maxY,a[i+1]);
   assert.ok(Math.abs(Math.hypot(...a.slice(i+6,i+9))-1)<1e-12);assert.equal(a[i+9],tag);
   if(Math.abs(a[i+6])>.25&&Math.abs(a[i+8])>.25)diagonal++;
  }
  assert.equal(minY,0);assert.equal(maxY,height);
  if(steps>1)assert.ok(diagonal>0);
 }
});


test('light delta validates original and reconstructed atlas hashes, rejects mismatches, preserves alpha',()=>{
 const {kirovLightHash:hash,applyKirovLightCache:apply}=new Function(cut('function kirovLightHash(','function bake(useCache=')+'return {kirovLightHash,applyKirovLightCache}')();
 const a=Uint8Array.from([20,30,40,255,41,42,43,78,99,88,77,66]),b=a.slice();b[4]-=3;b[5]-=4;b[6]-=5;
 const code=3|(4<<5)|(5<<10),table={version:1,length:a.length,baseHash:hash(a),resultHash:hash(b),runs:Buffer.from([1,1,code&255,code>>8]).toString('base64')};
 assert.equal(apply(a.slice(),table),true);const out=a.slice();assert.equal(apply(out,table),true);assert.deepEqual(out,b);assert.equal(apply(b.slice(),table),false);
 assert.equal(apply(a.slice(),{...table,runs:'//8='}),false);
 assert.equal(apply(a.slice(),{...table,resultHash:0}),false);
 assert.equal(apply(a.slice(),{...table,length:0}),false);
});
