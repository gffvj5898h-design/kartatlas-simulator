/** Compare the old and new exact CPU rasterizer on the same captured bind-pose
 * scene. Isolates implementation savings from increased GPU-only detail. */
import {readFileSync as read} from 'node:fs';
import {performance} from 'node:perf_hooks';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
const [base,next,folder,surfacePath]=process.argv.slice(2),compareAA=process.argv.includes('--edge-aa');
const scene=JSON.parse(read(folder+'/scene.json')),W=680,H=440;
const surfacePixels=new Uint8ClampedArray(read(surfacePath));
const asphalt=new Uint8ClampedArray(read(folder+'/asphalt.bin'));
const mesh=(name)=>{const a=read(folder+'/'+name+'.bin');return new Float32Array(a.buffer,a.byteOffset,a.byteLength/4)};
const hall=mesh('hall'),kart=mesh('kart11'),neon=mesh('neonMesh');
function factory(html){
 const src=html.slice(html.indexOf('function raster(canvas){'),html.indexOf('</script><script>',html.indexOf('function raster(canvas){')));
 return new Function('STRIDE','decalPixels','decalRasterW','decalRasterH','surfacePixels','asphalt','groundW','groundH','state','inLens',src+'\nreturn raster')(10,null,1024,2048,surfacePixels,asphalt,scene.width,scene.height,'go',()=>true);
}
function instance(raster){
 let result;const canvas={width:W,height:H,getContext(){return {createImageData(w,h){return {data:new Uint8ClampedArray(w*h*4)}},putImageData(img){result=img.data}}}};
 const gl=raster(canvas);
 const buffers=[hall,neon,kart].map(data=>{const b=gl.createBuffer();gl.bindBuffer(0,b);gl.bufferData(0,data);return b});
 const u=(k,...v)=>gl['uniform'+v.length+'f'](k,...v);
 function run(i,measureMask=false,aa=false){
  const [kx,kz]=scene.route[i],a=scene.route[(i+5)%scene.route.length],b=scene.route[(i-5+scene.route.length)%scene.route.length],heading=Math.atan2(a[1]-b[1],a[0]-b[0]);const co=Math.cos(heading),si=Math.sin(heading);
  const x=kx-2.8*co,z=kz-2.8*si,y=1.65,pitch=.35,c=Math.cos(pitch),s=Math.sin(pitch),zoom=1.55;
  u('eye',x,y,z);u('front',co*c,-s,si*c);u('up',co*s,c,si*s);u('right',-si,0,co);u('res',zoom/(W/H),zoom);
  u('contact',kx,kz,co,si);u('rivalPos',-100,-100,1,0);u('modern',1);u('film',1);u('maximumQuality',1);u('edgeAA',aa?1:0);u('tail',0);u('photo',0);
  u('obj',0,0,0);u('rot',1,0);u('moving',0);gl.clear();gl.floorPass();
  for(let j=0;j<2;j++){gl.bindBuffer(0,buffers[j]);gl.drawArrays();}
  gl.surfacePass();
  let maskTime=0,maskHash=null;
  if(measureMask){
   const ww=600,hh=388,F=hh*.5*zoom,rows=[];
   const start=performance.now(),emit=(...r)=>rows.push(r);
   if(gl.floorMaskRuns)gl.floorMaskRuns(ww,hh,F,s,c,y,emit);
   else for(let j=0;j<hh;j++){const invD=(s+(j+.5-hh*.5)*c/F)/y;if(invD<=0)continue;let start=-1;for(let i=0;i<ww;i++){if(gl.visible((i+.5)*W/ww,(j+.5)*H/hh,.992/invD)){if(start<0)start=i}else if(start>=0){emit(start,j,i-start,1);start=-1}}if(start>=0)emit(start,j,ww-start,1)}
   maskTime=performance.now()-start;maskHash=createHash('sha256').update(JSON.stringify(rows)).digest('hex');
  }
  u('moving',1);u('obj',kx,0,kz);u('rot',co,si);
  const l=scene.neon.map(v=>[(v[0]-kx)**2+(v[2]-kz)**2,v]).sort((a,b)=>a[0]-b[0]);
  for(let j=0;j<2;j++){const L=l[j][1];u('light'+j,L[0],L[1],L[2],L[4]);u('tint'+j,...L[3]);}
  gl.bindBuffer(0,buffers[2]);gl.drawArrays();
  let depthVisibilityHash=null;
  if(measureMask){
   const flags=[];
   for(let y=0;y<H;y+=4)for(let x=0;x<W;x+=4){
    let bits=0;for(const [k,d] of [1,2.5,5,10,20].entries())if(gl.visible(x,y,d))bits|=1<<k;
    flags.push(bits);
   }
   depthVisibilityHash=createHash('sha256').update(Buffer.from(flags)).digest('hex');
  }
  gl.present();
  return {hash:createHash('sha256').update(result).digest('hex'),maskTime,maskHash,depthVisibilityHash};
 }
 return run;
}
const old=instance(factory(read(base,'utf8'))),cur=instance(factory(read(next,'utf8')));
const checks=[];
for(const i of [60,200,425]){const a=old(i,true),b=cur(i,true);assert.equal(a.hash,b.hash,'pixel equality '+i);assert.equal(a.maskHash,b.maskHash,'mask equality '+i);assert.equal(a.depthVisibilityHash,b.depthVisibilityHash,'moving depth visibility '+i);checks.push({routeIndex:i,hash:a.hash,depthVisibilityHash:a.depthVisibilityHash,oldMaskMs:a.maskTime,newMaskMs:b.maskTime})}
const bench=(run,aa=false)=>{let t=performance.now();for(const i of [60,200,425])run(i,true,aa);return performance.now()-t};
bench(old);bench(cur,compareAA);
const oldMs=[],newMs=[];for(let i=0;i<3;i++){if(i%2){newMs.push(bench(cur,compareAA));oldMs.push(bench(old))}else{oldMs.push(bench(old));newMs.push(bench(cur,compareAA))}}
const med=a=>a.slice().sort((a,b)=>a-b)[1];console.log(JSON.stringify({resolution:[W,H],newPostAA:compareAA,identicalFrames:checks,oldMs,newMs,oldMedianMs:med(oldMs),newMedianMs:med(newMs),speedup:med(oldMs)/med(newMs)},null,2));
