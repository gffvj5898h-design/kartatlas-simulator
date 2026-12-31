import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync as read} from 'node:fs';
const html=read('public/index.html','utf8');
const src=html.slice(html.indexOf('function edgeAwareAA('),html.indexOf('let aaOut=null'));
const aa=new Function(src+'\nreturn edgeAwareAA')();
test('directional software edge AA improves sampled diagonal edges versus high-resolution coverage, flat areas stay exact',()=>{
 const w=144,h=100,pix=new Uint32Array(w*h),depth=new Float32Array(w*h),ref=new Float32Array(w*h),out=new Uint32Array(w*h),luma=new Uint8Array(w*h);
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  const i=y*w+x,edge=(u,v)=>u>.67*v+w*.17,solid=edge(x+.5,y+.5);
  pix[i]=solid?0xffffffff:0xff101010;depth[i]=solid?.5:.2;
  let frac=0;for(let a=0;a<8;a++)for(let b=0;b<8;b++)frac+=Number(edge(x+(a+.5)/8,y+(b+.5)/8));ref[i]=16+239*frac/64;
 }
 const source=pix.slice(),z=depth.slice(),mse=p=>p.reduce((t,v,i)=>t+((v&255)-ref[i])**2,0)/p.length;
 assert.equal(aa(pix,depth,w,h,out,luma),true);
 assert.deepEqual(pix,source);assert.deepEqual(depth,z);
 assert.ok(mse(out)<mse(pix)*.35,[mse(out),mse(pix)]);
 assert.equal(out[0],pix[0]);assert.equal(out[50*w+10],pix[50*w+10]);
 assert.ok(out.every(v=>(v&255)>=16&&(v&255)<=255));
});
test('flat colours and axis-aligned step remain crisp; software AA is not labelled MSAA',()=>{
 const w=32,h=32,pix=new Uint32Array(w*h),depth=new Float32Array(w*h),out=new Uint32Array(w*h),luma=new Uint8Array(w*h);
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){pix[y*w+x]=x<16?0xff101010:0xffffffff;depth[y*w+x]=x<16?.2:.5;}
 aa(pix,depth,w,h,out,luma);assert.deepEqual(out,pix);
 assert.match(html,/gl\.uniform1f\('edgeAA',cinematic&&!classic\?1:0\)/);
 assert.match(html,/cv\.dataset\.softwareAA=cinematic&&!classic\?'edge-aware':'none'/);
 assert.match(html,/if\(V\.edgeAA\)\{/);
});
