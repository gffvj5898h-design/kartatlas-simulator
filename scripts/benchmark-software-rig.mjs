// Deterministic matched actual game-mesh renderer benchmark. Never downloads or plays audio.
import {readFileSync as read,writeFileSync as write} from 'node:fs';
import {createHash} from 'node:crypto';
import {performance} from 'node:perf_hooks';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {mkdirSync} from 'node:fs';
// Run the checked-in export-kirov-render.mjs --software for both HTML inputs.
const [oldPath,newPath,renderPath,assetPath,outPath]=process.argv.slice(2);
if(!outPath)throw Error('usage: node scripts/benchmark-software-rig.mjs baseline.html candidate.html candidate-render assets-dir output-dir');
const dir=pathToFileURL(resolve(renderPath)+'/'),assetDir=pathToFileURL(resolve(assetPath)+'/'),outDir=pathToFileURL(resolve(outPath)+'/');mkdirSync(resolve(outPath),{recursive:true});
const h=read(newPath,'utf8');const extract=h=>h.slice(h.indexOf('function raster(canvas){'),h.indexOf('</script><script>',h.indexOf('function raster(canvas){'))),src=extract(h),baseline=extract(read(oldPath,'utf8'));
const scene=JSON.parse(read(new URL('scene.json',dir)));
const {min,max,floor,hypot:H,cos:C,sin:S,abs}=Math,STRIDE=10,isMultilevel=false;
const cut=(a,b)=>h.slice(h.indexOf(a),h.indexOf(b,h.indexOf(a)));
const regions=new Function('min','max','floor','H','STRIDE','isMultilevel',cut('function regions(data){','let frustum=null;')+'return regions')(min,max,floor,H,STRIDE,false);
const float=name=>new Float32Array(Uint8Array.from(read(new URL(name+'.bin',dir))).buffer);
const rgba=name=>new Uint8ClampedArray(read(new URL(name+'.rgba',assetDir)));
const asphalt=new Uint8ClampedArray(read(new URL('asphalt.bin',dir))),surfacePixels=rgba('surface'),decalPixels=rgba('decal');
function data(name,spatial=false){
 let p=float(name),cells,blocks;
 if(spatial){const r=regions(p);p=r.ordered;cells=r.ranges;}
 else if(p.length/10>500){blocks=[];for(let i=0;i<p.length;i+=900){const end=min(p.length,i+900);let x0=1e5,y0=1e5,z0=1e5,x1=-1e5,y1=-1e5,z1=-1e5;for(let j=i;j<end;j+=10){x0=min(x0,p[j]);x1=max(x1,p[j]);y0=min(y0,p[j+1]);y1=max(y1,p[j+1]);z0=min(z0,p[j+2]);z1=max(z1,p[j+2]);}blocks.push([(x0+x1)/2,(y0+y1)/2,(z0+z1)/2,H(x1-x0,y1-y0,z1-z0)/2,end]);}}
 return {p,cells,blocks,keys: name==='kartAMG'||name==='kart11'?new Uint8Array(read(new URL(name+'.rig',dir))):null};
}
const assets={hall:data('hall',true),neon:data('neonMesh',true),rail:data('rail',true),amg:data('kartAMG'),rental:data('kart11'),far:data('kart11Far')};
function make(width,height,mode){
 let frustum=null,im;const inLens=(x,z,r)=>{const v=frustum,dx=x-v[0],dz=z-v[1];if(v[7])return dx*dx+dz*dz<(r+26)**2;const d=dx*v[2]+dz*v[3];return d+r>-2.5&&d-r<67&&abs(dz*v[2]-dx*v[3])<=d*v[4]+v[5]*r+v[6]+.4;};
 const source=mode==='base'?baseline:src;
 const raster=new Function('STRIDE','decalPixels','decalRasterW','decalRasterH','surfacePixels','asphalt','groundW','groundH','state','inLens',source+';return raster')(10,decalPixels,1024,2048,surfacePixels,asphalt,scene.width,scene.height,'go',inLens);
 const canvas={width,height,getContext(){return {createImageData(w,h){return {data:new Uint8ClampedArray(w*h*4)}},putImageData(img){im=img.data}}}},gl=raster(canvas);
 const u=(k,...v)=>gl['uniform'+v.length+'f'](k,...v);
 const buffers={};
 for(const [name,v] of Object.entries(assets)){const b=gl.createBuffer();if(v.cells)b.cells=v.cells;if(v.blocks)b.blocks=v.blocks;if(v.keys&&mode!=='base')b.rigKeys=v.keys;gl.bindBuffer(0,b);gl.bufferData(0,v.p);buffers[name]=b;}
 function draw(name,x=0,z=0,a=0,moving=0){u('obj',x,0,z);u('rot',C(a),S(a));u('moving',moving);u('rigMotion',...(mode==='animated'&&moving?[.73,-.22,-2.7,-3.1]:[0,0,0,0]));gl.bindBuffer(0,buffers[name]);gl.drawArrays();}
 const point=i=>scene.route[(i+scene.route.length)%scene.route.length],heading=i=>{const a=point(i-5),b=point(i+5);return Math.atan2(b[1]-a[1],b[0]-a[0]);};
 const views=[{i:0,car:1},{i:190,car:1},{i:530,car:1},{i:720,car:1},{i:1010,car:1},{i:0,car:1,garage:true},{i:530,car:1,garage:true}];
 function run(view,hash){
  const {i,garage}=view,[x,z]=point(i),a=heading(i),hd=a+(garage?2.36:0),pitch=garage?.441:.249,range=garage?2.69:3.20,heightCam=garage?1.69:1.68,lateral=garage?-1.28:0,zoom=garage?1.89:1.60,asp=width/height;
  const X=x-range*C(hd)-lateral*S(hd),Z=z-range*S(hd)+lateral*C(hd),[rx,rz]=point(i+22),ra=heading(i+22);
  const span=asp/zoom;frustum=[X,Z,C(hd),S(hd),C(pitch)*span,Math.sqrt(1+(C(pitch)*span)**2),S(pitch)*span*5,false];
  u('eye',X,heightCam,Z);u('front',C(hd)*C(pitch),-S(pitch),S(hd)*C(pitch));u('right',-S(hd),0,C(hd));u('up',C(hd)*S(pitch),C(pitch),S(hd)*S(pitch));u('res',zoom/asp,zoom);u('contact',x,z,C(a),S(a));u('rivalPos',rx,rz,C(ra),S(ra));
  u('film',1);u('modern',1);u('maximumQuality',1);u('photo',garage?1:0);u('edgeAA',1);u('decalFilter',1);u('tail',.1);
  u('light0',x+2,4.7,z+1,1);u('light1',x-3,4.7,z-2,.7);u('tint0',.8,.85,1);u('tint1',1,.9,.8);
  const cpu0=process.cpuUsage(),now=performance.now();gl.clear();gl.floorPass();draw('hall');draw('neon');gl.surfacePass();const staticEnd=performance.now(),cpuStatic=process.cpuUsage();
  if(!garage){draw('far',rx,rz,ra,1);const [sx,sz]=point(i+9);draw('far',sx+.9,sz-.8,heading(i+9),1);}
  draw('amg',x,z,a,1);const moveEnd=performance.now(),cpuMove=process.cpuUsage(cpuStatic);gl.present();const end=performance.now(),cpuTotal=process.cpuUsage(cpu0);
  const result={total:end-now,moving:moveEnd-staticEnd,cpu:(cpuTotal.user+cpuTotal.system)/1000,cpuMoving:(cpuMove.user+cpuMove.system)/1000};
  if(hash){const b=Buffer.from(im);if(view.garage&&view.i===0)write(new URL('rig-'+mode+'-'+width+'.rgba',outDir),b);const d=[];for(let y=0;y<height;y+=3)for(let x=0;x<width;x+=3)for(const z of [1,3,6,12,24])d.push(gl.visible(x,y,z)?1:0);result.hash=createHash('sha256').update(b).update(Buffer.from(d)).digest('hex');}return result;
 }
 return {views,run};
}
const median=a=>[...a].sort((a,b)=>a-b)[Math.floor(a.length/2)];
const sizes=[[548,376],[680,440]].filter(([w])=>!process.env.BENCH_WIDTH||Number(process.env.BENCH_WIDTH)===w),rounds=process.env.BENCH_ROUNDS?Math.max(3,Math.min(15,Number(process.env.BENCH_ROUNDS))):7;
for(const [w,h] of sizes){
 const variants=['base','zero','animated'].map(t=>({t,renderer:make(w,h,t),all:[],mov:[],cpu:[],cpuMov:[]}));
 // Warm JIT, then interleave order. Exact color+depth sampled per scene.
 for(const v of variants)for(const view of v.renderer.views)v.renderer.run(view,false);
 for(let round=0;round<rounds;round++){
  for(const v of [...variants.slice(round%3),...variants.slice(0,round%3)]){
   let total=0,moving=0,cpu=0,cpuMoving=0;const hashes=[];
   for(const view of v.renderer.views){const r=v.renderer.run(view,round===0);total+=r.total;moving+=r.moving;cpu+=r.cpu;cpuMoving+=r.cpuMoving;if(r.hash)hashes.push(r.hash);}
   if(round===0)v.hashes=hashes;
   v.all.push(total);v.mov.push(moving);v.cpu.push(cpu);v.cpuMov.push(cpuMoving);
  }
 }
 const base=variants[0];console.log(w,h,variants.map(v=>({mode:v.t,exactFrames:v.hashes.filter((h,i)=>h===base.hashes[i]).length,total:median(v.all),moving:median(v.mov),cpu:median(v.cpu),cpuMoving:median(v.cpuMov),runs:v.all.map(x=>Math.round(x))})));
}
