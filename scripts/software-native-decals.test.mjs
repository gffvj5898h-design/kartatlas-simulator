import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync as read} from 'node:fs';
const html=read(process.env.CANDIDATE_HTML||'public/index.html','utf8'),start=html.indexOf('function buildSparseNativeDecal('),end=html.indexOf('const filteredInk=',start);
const {buildSparseNativeDecal,sampleSparseDecalBilinear,sampleDecalBilinear,sparseDecalTexel,requiredNativeTiles}=new Function('STRIDE',html.slice(start,end)+';return {buildSparseNativeDecal,sampleSparseDecalBilinear,sampleDecalBilinear,sparseDecalTexel,requiredNativeTiles}')(10);
const a=html.indexOf('function decalRectHasInk('),b=html.indexOf('function getDecalCoverage(',a);const {decalRectHasInk,buildDecalCoverage}=new Function('STRIDE',html.slice(a,b)+';return {decalRectHasInk,buildDecalCoverage}')(10);
test('native sparse atlas exactly matches dense premultiplied samples across tile and band boundaries',()=>{
 const W=48,H=144,raw=new Uint8ClampedArray(W*H*4);
 const points=[[0,0],[15,15],[16,16],[31,127],[32,128],[47,143]];
 for(const [x,y] of points){const p=(y*W+x)*4;raw.set([(x*17+2)&255,(y*31+1)&255,210,1+(x*2+y*7)%255],p);}
 // Bright RGB with zero alpha must never leak at sparse tile edges.
 raw[(8*W+33)*4]=255;
 const native=buildSparseNativeDecal(W,H,(y,h)=>raw.subarray(y*W*4,(y+h)*W*4));assert.equal(native.count,4);assert.ok(native.bytes<2*1024*1024);
 const x=new Float64Array(4),y=new Float64Array(4);for(let v=-.25;v<H+.5;v+=.53)for(let u=-.25;u<W+.5;u+=.47){sampleSparseDecalBilinear(native,u,v,x);sampleDecalBilinear(raw,W,H,u,v,y);assert.deepEqual(x,y);}
 for(const [u,v] of points)assert.ok(decalRectHasInk(native.mask,u,v,u,v));
 assert.ok(!decalRectHasInk(native.mask,39,39,41,41));
 assert.equal(sparseDecalTexel(native,33,8),0);
 const solid=new Uint8ClampedArray(512*1024*4).fill(255);assert.equal(buildSparseNativeDecal(512,1024,(y,h)=>solid.subarray(y*512*4,(y+h)*512*4),1),null);
});
test('native-size decals are confined to the stationary Maximum garage, race remains compact',()=>{
 assert.match(html,/menu&&seeKart&&maximumQuality&&\$\('ekWelcome'\)\.hidden&&!\$\('menu-garage'\)\.hidden&&ensureNativeDecals\(\)/);
 assert.match(html,/gl\.uniform1f\('nativeDecal',native\?1:0\)/);
 assert.match(html,/const mask=activeNativeDecal\?activeNativeDecal\.mask:decalMask/);
 assert.match(html,/decalNative\.modelData===p/);
});

test('dense atlas crops only the selected triangle footprint including bilinear neighbours',()=>{
 const W=2048,H=4096,raw=new Uint8ClampedArray(W*128*4).fill(255),verts=new Float32Array(30);
 for(const [j,x,y] of [[0,15,127],[1,17,129],[2,31,130]])verts[j*10+9]=4+x+2048*y;
 const wanted=requiredNativeTiles(verts);assert.equal(wanted.length,128*256);
 assert.equal(wanted[(127>>4)*128],1);assert.equal(wanted[(128>>4)*128+2],1);assert.equal(wanted[(512>>4)*128],0);
 const calls=[];const native=buildSparseNativeDecal(W,H,(y,h)=>{calls.push(y);return raw.subarray(0,W*h*4);},12,wanted);
 assert.deepEqual(calls,[0,128]);assert.ok(native.count<=12);assert.ok(native.bytes<2*1024*1024);assert.equal(sparseDecalTexel(native,31,129),0xffffffff);assert.equal(sparseDecalTexel(native,400,400),0);
});
