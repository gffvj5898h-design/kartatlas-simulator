/** Exact controlled CPU static and lighting comparison, with actual ordered 8 m cells.
 * Runs real raster on same vertices/camera, AA off for hash and depth visibility
 * (including movement) and AA. No GPU/device FPS claim.
 * Usage: node scripts/benchmark-software-static.mjs BASE NEXT SCENE SURFACE_RGBA VENUE
 */
import {readFileSync as read} from 'node:fs';
import {performance} from 'node:perf_hooks';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
const [base,next,folder,surfacePath,venue]=process.argv.slice(2),multilevel=venue==='kazan',scene=JSON.parse(read(folder+'/scene.json')),W=680,H=440;
const surfacePixels=new Uint8ClampedArray(read(surfacePath)),asphalt=multilevel?new Uint8Array(4):new Uint8ClampedArray(read(folder+'/asphalt.bin'));
const mesh=n=>{const b=read(folder+'/'+n+'.bin');return new Float32Array(b.buffer,b.byteOffset,b.byteLength/4)};
const solidNames=multilevel?['scene','roof']:['hall','neonMesh'],kart=mesh(multilevel?'kart':'kart11');
const h=read(next,'utf8');
const cut=(a,b)=>{const i=h.indexOf(a),j=h.indexOf(b,i);assert.ok(i>=0&&j>=0,a);return h.slice(i,j)};
const spatial=new Function('isMultilevel',`const {min,max,hypot:H,floor}=Math,STRIDE=10;`+cut('function regions(data){','let frustum=null;')+';return {regions}')(multilevel);
const prepared=solidNames.map(n=>{
 const {ordered,ranges}=spatial.regions(mesh(n));
 return {data:ordered,cells:ranges};
});
function factory(html){
 const src=html.slice(html.indexOf('function raster(canvas){'),html.indexOf('</script><script>',html.indexOf('function raster(canvas){')));
 // Recreate exact inLens, same basis used in frame() for main and top cameras.
 const lens=new Function('C','S','abs','Math',cut('let frustum=null;','// The reflection and main hall')+';return {setLens,inLens}')(Math.cos,Math.sin,Math.abs,Math);
 const raster=new Function('STRIDE','decalPixels','decalRasterW','decalRasterH','surfacePixels','asphalt','groundW','groundH','state','inLens',src+'\nreturn raster')(10,null,1024,2048,surfacePixels,asphalt,scene.width??1,scene.height??1,'go',lens.inLens);
 return {raster,lens};
}
function instance(html,isNew){
 const {raster,lens}=factory(html);let result;
 const canvas={width:W,height:H,getContext(){return {createImageData(w,h){return {data:new Uint8ClampedArray(w*h*4)}},putImageData(img){result=img.data}}}};
 const gl=raster(canvas);
 const buffers=prepared.map(p=>{
  const b=gl.createBuffer();gl.bindBuffer(0,b);gl.bufferData(0,p.data);b.cells=p.cells;return b;
 });
 const ks=['kart11','kartAMG'].map(n=>{const data=mesh(n),b=gl.createBuffer();gl.bindBuffer(0,b);gl.bufferData(0,data);const blocks=[];for(let i=0;i<data.length;i+=900){const j1=Math.min(data.length,i+900),lo=[Infinity,Infinity,Infinity],hi=[-Infinity,-Infinity,-Infinity];for(let j=i;j<j1;j+=10)for(let k=0;k<3;k++){lo[k]=Math.min(lo[k],data[j+k]);hi[k]=Math.max(hi[k],data[j+k])}blocks.push([...lo.map((x,k)=>(x+hi[k])*.5),Math.hypot(...lo.map((x,k)=>hi[k]-x))*.5,j1]);}b.blocks=blocks;return b;});
 const u=(name,...v)=>gl['uniform'+v.length+'f'](name,...v);
 function run(i,measure=false,top=false){
  const [kx,kz,L=0]=scene.route[i],a=scene.route[(i+5)%scene.route.length],b=scene.route[(i-5+scene.route.length)%scene.route.length],heading=Math.atan2(a[1]-b[1],a[0]-b[0]);const co=Math.cos(heading),si=Math.sin(heading);
  const x=kx-2.8*co,z=kz-2.8*si,y=top?8:L+1.65,pitch=top?1.12:.35,c=Math.cos(pitch),s=Math.sin(pitch),zoom=top?1.3:1.55;
  u('eye',x,y,z);u('front',co*c,-s,si*c);u('up',co*s,c,si*s);u('right',-si,0,co);u('res',zoom/(W/H),zoom);
  lens.setLens(x,z,heading,pitch,zoom/(W/H),top);
  u('contact',kx,kz,co,si);u('rivalPos',-100,-100,1,0);u('modern',1);u('film',1);u('maximumQuality',1);u('tail',0);u('photo',i%2);u('edgeAA',1);u('decalFilter',1);
  u('obj',0,0,0);u('rot',1,0);u('moving',0);gl.clear();
  if(!multilevel)gl.floorPass();
  for(let j=0;j<buffers.length;j++){if(top&&multilevel&&j===1)continue;gl.bindBuffer(0,buffers[j]);gl.drawArrays();}
  if(!multilevel)gl.surfacePass();
  u('moving',1);u('obj',kx,L,kz);u('rot',co,si);
  const lights=scene.neon.map(v=>[(v[0]-kx)**2+(v[2]-kz)**2,v]).sort((a,b)=>a[0]-b[0]);
  for(let j=0;j<2&&j<lights.length;j++){const v=lights[j][1];u('light'+j,v[0],v[1],v[2],v[4]);u('tint'+j,...v[3]);}
  gl.bindBuffer(0,ks[i%2]);gl.drawArrays();
  let depth=null;
  if(measure){const flags=[];for(let yy=0;yy<H;yy+=4)for(let xx=0;xx<W;xx+=4){let bits=0;for(const [n,d] of [1,2.5,5,10,20].entries())if(gl.visible(xx,yy,d))bits|=1<<n;flags.push(bits);}depth=createHash('sha256').update(Buffer.from(flags)).digest('hex');}
  gl.present();
  return {colour:measure?createHash('sha256').update(result).digest('hex'):null,depth};
 }
 return run;
}
const old=instance(read(base,'utf8'),false),cur=instance(h,true),N=scene.route.length,frames=[[Math.floor(N*.05),false],[Math.floor(N*.25),false],[Math.floor(N*.51),false],[Math.floor(N*.80),false],[Math.floor(N*.36),true]];
const identical=[];
for(const [i,top] of frames){
 const a=old(i,true,top),b=cur(i,true,top);
 assert.equal(a.colour,b.colour,'pixel equality '+venue+' '+i+' '+top);assert.equal(a.depth,b.depth,'depth equality '+venue+' '+i+' '+top);
 identical.push({i,top,...a});
}
const bench=run=>{const start=performance.now();for(const [i,top] of frames)run(i,false,top);return performance.now()-start};
bench(old);bench(cur);
const oldMs=[],newMs=[];for(let i=0;i<5;i++){if(i%2){newMs.push(bench(cur));oldMs.push(bench(old))}else{oldMs.push(bench(old));newMs.push(bench(cur))}}
const med=v=>v.slice().sort((a,b)=>a-b)[2];
console.log(JSON.stringify({venue,resolution:[W,H],triangles:prepared.map(p=>p.data.length/30),cells:prepared.map(p=>p.cells.length),identical,oldMs,newMs,oldMedianMs:med(oldMs),newMedianMs:med(newMs),speedup:med(oldMs)/med(newMs)},null,2));
