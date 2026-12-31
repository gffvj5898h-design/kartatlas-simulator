import {readFileSync as read} from 'node:fs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
const h=read('public/index.html','utf8'),first=h.indexOf('function floorAtlasUpsample('),last=h.indexOf('function floorPass(){',first);
const upsample=new Function(h.slice(first,last)+';return floorAtlasUpsample')();
const pack=(a,b,c,d)=>(a|(b<<8)|(c<<16)|(d<<24))>>>0;
const channel=(x,i)=>(x>>>(i*8))&255;
test('2x atlas midpoint reconstruction matches scalar RGBA math, all original texels are exact and edges clamp',()=>{
 let seed=831822;const w=57,height=119,src=Uint32Array.from({length:w*height},()=>seed=(Math.imul(seed,1664525)+1013904223)>>>0),out=upsample(src,w,height);
 assert.equal(out.length,src.length*4);
 for(let z=0;z<height*2;z++)for(let x=0;x<w*2;x++){
  const i=x>>1,j=z>>1,k=j*w+i,q=k+(i<w-1?1:0),r=k+(j<height-1?w:0),t=r+(i<w-1?1:0);
  const a=src[k],b=src[q],c=src[r],d=src[t],xx=x&1,zz=z&1;
  for(let n=0;n<4;n++){const expected=(channel(a,n)*(2-xx)*(2-zz)+channel(b,n)*xx*(2-zz)+channel(c,n)*(2-xx)*zz+channel(d,n)*xx*zz)>>>2;assert.equal(channel(out[z*w*2+x],n),expected);}
 }
 const constant=pack(123,245,0,255);assert.ok(upsample(Uint32Array.from([constant,constant,constant,constant]),2,2).every(v=>v===constant));
 assert.equal(upsample(src,2048,2048),null);assert.equal(upsample(null,768,1536),null);
});
test('only static Maximum modern software floor builds fine atlas, with memory cap and lazy access after initialization',()=>{
 assert.match(h,/if\(V.modern&&V.maximumQuality&&V.floorFine\)\{\n  if\(floorAtlasFine===null\)floorAtlasFine=floorAtlasUpsample\(floorAtlasWords\(\),groundW,groundH\)\|\|false;\n \}else floorAtlasFine=null/);
 assert.match(h,/function floorAtlasWords\(\)\{return floorAtlasLE&&asphalt/);assert.match(h,/const polish=basePolish\/255/);
 assert.match(h,/The depth pass wrote the exact same Float32 inverse depth/);
});
