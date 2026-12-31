import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync as read} from 'node:fs';
const html=read('public/index.html','utf8'),cut=(a,b)=>{const i=html.indexOf(a),j=html.indexOf(b,i);assert.ok(i>=0&&j>=0,a);return html.slice(i,j)};
const {buildDecalMask,decalRectHasInk,buildDecalCoverage}=new Function('STRIDE',cut('function buildDecalMask(','function getDecalCoverage(')+';return {buildDecalMask,decalRectHasInk,buildDecalCoverage}')(10);
const sample=new Function(cut('function sampleDecalBilinear(','const filteredInk=')+';return sampleDecalBilinear')();
test('alpha-tile prefix never discards any potentially visible sample, including tile boundaries',()=>{
 const W=32,H=24,pixels=new Uint8ClampedArray(W*H*4);
 for(const [x,y,a] of [[7,8,255],[8,7,128],[23,16,1],[31,23,255]])pixels[(x+y*W)*4+3]=a;
 const mask=buildDecalMask(pixels,W,H);
 assert.equal(decalRectHasInk(mask,0,0,2,2),false); // isolated empty tile
 assert.equal(decalRectHasInk(mask,0,9,2,11),true); // conservative positive tile
 assert.equal(decalRectHasInk(mask,12,10,14,12),false);
 for(let y0=-2;y0<H+2;y0+=3)for(let x0=-2;x0<W+2;x0+=3){
  for(const [x1,y1] of [[x0+1,y0+1],[x0+8,y0+8]]){
   const bound=(v,l)=>Math.max(0,Math.min(l-1,v));
   let actual=false;for(let y=bound(Math.floor(y0)-1,H);y<=bound(Math.ceil(y1)+1,H);y++)for(let x=bound(Math.floor(x0)-1,W);x<=bound(Math.ceil(x1)+1,W);x++)if(pixels[(x+y*W)*4+3])actual=true;
   if(actual)assert.equal(decalRectHasInk(mask,x0,y0,x1,y1),true);
  }
 }
 const data=new Float32Array(60);
 function key(x,y){return 4+Math.round(x*2048/W)+2048*Math.round(y*4096/H);}
 for(let j=0;j<3;j++){data[j*10+9]=key(13+j*.2,11+j*.2);data[30+j*10+9]=key(7+j*.2,8+j*.2);}
 assert.deepEqual(Array.from(buildDecalCoverage(data,mask)),[0,1]);
});
test('software bilinear decal is premultiplied correctly, so transparent colour never halos around text',()=>{
 const pixels=new Uint8ClampedArray([255,0,0,255,0,255,0,0,0,0,255,0,255,255,255,0]),out=new Float64Array(4);
 sample(pixels,2,2,0.5,0.5,out);assert.deepEqual(Array.from(out),[63.75,0,0,.25]);
 sample(pixels,2,2,1,1,out);assert.deepEqual(Array.from(out),[0,0,0,0]);
 sample(pixels,2,2,0,0,out);assert.deepEqual(Array.from(out),[255,0,0,1]);
 assert.match(html,/gl\.uniform1f\('decalFilter',maximumQuality\?1:0\)/);
});
