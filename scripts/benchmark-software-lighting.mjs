/** Compare exact CPU raster optimizations on Kazan wide with real scene and vertex buffers.
 * Uses current raster, same vertices/camera/AA, same road material, light, mesh and geometry.
 * No phone, browser, or GPU FPS claim.
 * Usage: node scripts/benchmark-software-lighting.mjs SCENE_DIR SURFACE_RGBA OUT BASE_HTML [--near]
 */
import {readFileSync as read,writeFileSync,mkdirSync} from 'node:fs';
import {performance} from 'node:perf_hooks';
const [folder,surfacePath,out,baseHtml]=process.argv.slice(2),scene=JSON.parse(read(folder+'/scene.json')),W=680,H=440;
mkdirSync(out,{recursive:true});
const surfacePixels=new Uint8ClampedArray(read(surfacePath)),decalPixels=new Uint8ClampedArray(read(folder+'/atlas.rgba'));
const mesh=n=>{const b=read(folder+'/'+n+'.bin');return new Float32Array(b.buffer,b.byteOffset,b.byteLength/4)};
const html=read('public/index.html','utf8'),cut=(a,b)=>{const i=html.indexOf(a),j=html.indexOf(b,i);if(i<0||j<0)throw Error(a);return html.slice(i,j)};
const spatial=new Function('isMultilevel',`const {min,max,hypot:H,floor}=Math,STRIDE=10;`+cut('function regions(data){','let frustum=null;')+';return regions')(true);
const lens=new Function('C','S','abs','Math',cut('let frustum=null;','// The reflection and main hall')+';return {setLens,inLens}')(Math.cos,Math.sin,Math.abs,Math);
const lod=new Function(cut('function raceDetailTier(','function mediumForKart(')+';return raceDetailTier')();
const raster=new Function('STRIDE','decalPixels','decalRasterW','decalRasterH','surfacePixels','asphalt','groundW','groundH','state','inLens',cut('function raster(canvas){','</script><script>')+'\nreturn raster')(10,decalPixels,1024,2048,surfacePixels,new Uint8Array(4),1,1,'go',lens.inLens);
let result;const canvas={width:W,height:H,getContext(){return {createImageData(w,h){return {data:new Uint8ClampedArray(w*h*4)}},putImageData(img){result=img.data}}}};
const oldSource=read(baseHtml,'utf8'),oa=oldSource.indexOf('function raster(canvas){'),ob=oldSource.indexOf('</script><script>',oa);
const oldRaster=new Function('STRIDE','decalPixels','decalRasterW','decalRasterH','surfacePixels','asphalt','groundW','groundH','state','inLens',oldSource.slice(oa,ob)+'\nreturn raster')(10,decalPixels,1024,2048,surfacePixels,new Uint8Array(4),1,1,'go',lens.inLens);
let gl=oldRaster(canvas);const baseline=gl,currentRenderer=raster(canvas);
const widths=JSON.parse(read('public/kazan-v3-width.js','utf8').match(/=\s*(\[[\d.,\s]+\])/)[1]);
const buildMask=new Function(cut('function buildKazanSurfaceMask(','let dummyTex')+';return buildKazanSurfaceMask')();
currentRenderer.setRoadAtlas(buildMask(scene.route,i=>widths[i%widths.length]));baseline.setRoadAtlas(buildMask(scene.route,i=>widths[i%widths.length]));
const blocks=(data)=>{
 const out=[];for(let i=0;i<data.length;i+=900){const end=Math.min(data.length,i+900),lo=[Infinity,Infinity,Infinity],hi=[-Infinity,-Infinity,-Infinity];for(let j=i;j<end;j+=10)for(let k=0;k<3;k++){lo[k]=Math.min(lo[k],data[j+k]);hi[k]=Math.max(hi[k],data[j+k])}out.push([...lo.map((x,k)=>(x+hi[k])*.5),Math.hypot(...lo.map((x,k)=>hi[k]-x))*.5,end]);}return out;
};
const buffers=['scene','roof'].map(name=>{const p=spatial(mesh(name)),b=gl.createBuffer();gl.bindBuffer(0,b);gl.bufferData(0,p.ordered);b.cells=p.ranges;return b});
const models=Object.fromEntries(['kart','kartMedium','kartFar'].map(name=>{const data=mesh(name),b=gl.createBuffer();gl.bindBuffer(0,b);gl.bufferData(0,data);b.blocks=blocks(data);return [name,{b,triangles:data.length/30}]}));
const u=(k,...v)=>gl['uniform'+v.length+'f'](k,...v);
const N=scene.route.length,index=i=>((i%N)+N)%N;
function pose(i,lane=0){
 const [x,z,y=0]=scene.route[index(i)],a=scene.route[index(i+5)],b=scene.route[index(i-5)],hd=Math.atan2(a[1]-b[1],a[0]-b[0]);return [x-lane*Math.sin(hd),z+lane*Math.cos(hd),y,hd];
}
function run(i,adapt,copy=false,filter=false){
 const [px,pz,L,hd]=pose(i),co=Math.cos(hd),si=Math.sin(hd),pitch=.26,c=Math.cos(pitch),s=Math.sin(pitch),zoom=1.55;
 const x=px-3.2*co,z=pz-3.2*si,y=L+1.68;
 u('eye',x,y,z);u('front',co*c,-s,si*c);u('up',co*s,c,si*s);u('right',-si,0,co);u('res',zoom/(W/H),zoom);lens.setLens(x,z,hd,pitch,zoom/(W/H),false);
 u('contact',px,pz,co,si);u('rivalPos',-100,-100,1,0);u('modern',1);u('film',1);u('maximumQuality',1);u('tail',0);u('photo',0);u('edgeAA',1);u('decalFilter',filter?1:0);
 u('obj',0,0,0);u('rot',1,0);u('moving',0);gl.clear();
 const staticStart=performance.now();for(const b of buffers){gl.bindBuffer(0,b);gl.drawArrays();}
 const staticMs=performance.now()-staticStart,classes=[];
 // Three distinct nearby stock models at lane/longitudinal separations plus
 // one distant car defines the same controlled view in both tests.
 const group=[pose(i),pose(i+1,-1.47),pose(i-1,1.47),pose(i+30,0)];
 const materialStart=performance.now();gl.setRoadContacts(group.map(([kx,kz,L0,angle])=>[kx,kz,L0,Math.cos(angle),Math.sin(angle)]));gl.multilevelRoadPass();const materialMs=performance.now()-materialStart,meshStart=performance.now();
 for(const [j,[kx,kz,L0,angle]] of group.entries()){
  const d=(kx-x)*co*c+(kz-z)*si*c-(L0+.56-y)*s;
  const pixels=H*.5*zoom*1.25/Math.max(.20,d);
  const far=j>0&&Math.hypot(kx-x,kz-z)>4.7;
  const name=far?'kartFar':adapt&&lod(pixels,false,true)?'kartMedium':'kart';
  classes.push({name,pixels,triangles:models[name].triangles});
  u('moving',1);u('obj',kx,L0,kz);u('rot',Math.cos(angle),Math.sin(angle));
  const l=scene.neon.map(v=>[(v[0]-kx)**2+(v[2]-kz)**2,v]).sort((a,b)=>a[0]-b[0]);
  for(let k=0;k<2;k++){const v=l[k][1];u('light'+k,v[0],v[1],v[2],v[4]);u('tint'+k,...v[3]);}
  gl.bindBuffer(0,models[name].b);gl.drawArrays();
 }
 const movingMs=performance.now()-meshStart,aaStart=performance.now();gl.present();
 return {staticMs,materialMs,movingMs,aaMs:performance.now()-aaStart,classes,pixels:copy?Buffer.from(result):null};
}
const ids=[0,Math.floor(N*.24),Math.floor(N*.54)],records=[];
for(const i of ids){gl=baseline;const a=run(i,!process.argv.includes('--near'),true,true);gl=currentRenderer;const b=run(i,!process.argv.includes('--near'),true,true);writeFileSync(out+'/'+i+'-old.rgba',a.pixels);writeFileSync(out+'/'+i+'-new.rgba',b.pixels);if(!a.pixels.equals(b.pixels))throw Error('changed pixels '+i);let changed=0,large=0;for(let p=0;p<a.pixels.length;p+=4){const x=Math.max(...[0,1,2].map(q=>Math.abs(a.pixels[p+q]-b.pixels[p+q])));changed+=x>0;large+=x>12;}records.push({i,changed,large,materialMs:b.materialMs});}
function test(renderer){gl=renderer;const start=performance.now(),samples=ids.map(i=>run(i,!process.argv.includes('--near'),false,true));return {total:performance.now()-start,material:samples.reduce((a,b)=>a+b.materialMs,0),static:samples.reduce((a,b)=>a+b.staticMs,0),moving:samples.reduce((a,b)=>a+b.movingMs,0)}}
for(let i=0;i<2;i++){test(baseline);test(currentRenderer);}const old=[],now=[];for(let i=0;i<5;i++){if(i%2){now.push(test(currentRenderer));old.push(test(baseline));}else{old.push(test(baseline));now.push(test(currentRenderer));}}
console.log(JSON.stringify(Object.entries(models).map(([name,{b,triangles}])=>({name,triangles,unique:b.lightingIndex?.count,vertices:b.data.length/10})),null,2));
const med=(v,key)=>v.map(x=>x[key]).sort((a,b)=>a-b)[2];console.log(JSON.stringify({resolution:[W,H],records,old,now,oldTotal:med(old,'total'),newTotal:med(now,'total'),material:med(now,'material')},null,2));
