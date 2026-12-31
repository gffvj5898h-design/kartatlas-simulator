/** Same actual game mesh and rasterizer, AA on/off, no external browser/device claim.
 * Usage: node scripts/benchmark-software-aa.mjs HTML SCENE SURFACE_RGBA OUTPUT
 */
import {readFileSync as read, writeFileSync,mkdirSync} from 'node:fs';
import {performance} from 'node:perf_hooks';
const [htmlPath,folder,surfacePath,out]=process.argv.slice(2),scene=JSON.parse(read(folder+'/scene.json')),W=680,H=440;
mkdirSync(out,{recursive:true});
const surfacePixels=new Uint8ClampedArray(read(surfacePath)),asphalt=new Uint8ClampedArray(read(folder+'/asphalt.bin'));
const mesh=n=>{const a=read(folder+'/'+n+'.bin');return new Float32Array(a.buffer,a.byteOffset,a.byteLength/4)};
const html=read(htmlPath,'utf8'),src=html.slice(html.indexOf('function raster(canvas){'),html.indexOf('</script><script>',html.indexOf('function raster(canvas){')));
const raster=new Function('STRIDE','decalPixels','decalRasterW','decalRasterH','surfacePixels','asphalt','groundW','groundH','state','inLens',src+'\nreturn raster')(10,null,1024,2048,surfacePixels,asphalt,scene.width,scene.height,'go',()=>true);
let result;const canvas={width:W,height:H,getContext(){return {createImageData(w,h){return {data:new Uint8ClampedArray(w*h*4)}},putImageData(img){result=img.data}}}};
const gl=raster(canvas);
const buffers=['hall','neonMesh','kart11'].map(name=>{const b=gl.createBuffer();gl.bindBuffer(0,b);gl.bufferData(0,mesh(name));return b});
const u=(k,...v)=>gl['uniform'+v.length+'f'](k,...v);
function run(i,aa,copy=false){
 const [kx,kz]=scene.route[i],a=scene.route[(i+5)%scene.route.length],b=scene.route[(i-5+scene.route.length)%scene.route.length],heading=Math.atan2(a[1]-b[1],a[0]-b[0]);const co=Math.cos(heading),si=Math.sin(heading);
 const x=kx-2.8*co,z=kz-2.8*si,y=1.65,pitch=.35,c=Math.cos(pitch),s=Math.sin(pitch),zoom=1.55;
 u('eye',x,y,z);u('front',co*c,-s,si*c);u('up',co*s,c,si*s);u('right',-si,0,co);u('res',zoom/(W/H),zoom);
 u('contact',kx,kz,co,si);u('rivalPos',-100,-100,1,0);u('modern',1);u('film',1);u('maximumQuality',1);u('tail',0);u('photo',0);u('edgeAA',aa?1:0);
 u('obj',0,0,0);u('rot',1,0);u('moving',0);gl.clear();gl.floorPass();
 for(let j=0;j<2;j++){gl.bindBuffer(0,buffers[j]);gl.drawArrays();}
 gl.surfacePass();u('moving',1);u('obj',kx,0,kz);u('rot',co,si);
 const l=scene.neon.map(v=>[(v[0]-kx)**2+(v[2]-kz)**2,v]).sort((a,b)=>a[0]-b[0]);
 for(let j=0;j<2;j++){const L=l[j][1];u('light'+j,L[0],L[1],L[2],L[4]);u('tint'+j,...L[3]);}
 gl.bindBuffer(0,buffers[2]);gl.drawArrays();const start=performance.now();gl.present();
 return {present:performance.now()-start,pixels:copy?Buffer.from(result):null};
}
const series=[60,200,425],records=[];
for(const i of series){const off=run(i,false,true),on=run(i,true,true);let n=0,large=0;for(let j=0;j<off.pixels.length;j+=4){const d=Math.max(...[0,1,2].map(k=>Math.abs(off.pixels[j+k]-on.pixels[j+k])));n+=d>0;large+=d>12;}records.push({i,changed:n,large});writeFileSync(out+'/'+i+'-off.rgba',off.pixels);writeFileSync(out+'/'+i+'-on.rgba',on.pixels);}
function test(n){const p=[];const start=performance.now();for(const i of series)p.push(run(i,n).present);return {total:performance.now()-start,present:p.reduce((a,b)=>a+b,0)}}
for(let i=0;i<2;i++){test(false);test(true)}
const off=[],on=[];for(let i=0;i<5;i++){if(i%2){on.push(test(true));off.push(test(false));}else{off.push(test(false));on.push(test(true));}}
const median=(a,key)=>a.map(n=>n[key]).sort((a,b)=>a-b)[2];
console.log(JSON.stringify({resolution:[W,H],records,off,on,offMedian:median(off,'total'),onMedian:median(on,'total'),presentOff:median(off,'present'),presentOn:median(on,'present')},null,2));
