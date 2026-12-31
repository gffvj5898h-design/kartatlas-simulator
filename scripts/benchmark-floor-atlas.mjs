/** Native CPU atlas-filter comparison, real asphalt asset and
 * generated venue atlas. Constant atlas isolates unchanged aggregate sampling.
 * Usage: node scripts/benchmark-floor-atlas.mjs OLD NEXT SCENE SURFACE_RGBA */
import {readFileSync as read, writeFileSync as write} from 'node:fs';
import {performance} from 'node:perf_hooks';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
const [old,newer,scenePath,texturePath]=process.argv.slice(2),scene=JSON.parse(read(scenePath+'/scene.json'));
const texture=new Uint8ClampedArray(read(texturePath)),atlas=new Uint8ClampedArray(read(scenePath+'/asphalt.bin')),constant=new Uint8ClampedArray(atlas.length);
for(let i=0;i<constant.length;i+=4){constant[i]=65;constant[i+1]=65;constant[i+2]=65;constant[i+3]=120;}
function builder(file,W,H,ground){const h=read(file,'utf8'),i=h.indexOf('function raster(canvas){'),j=h.indexOf('</script><script>',i),factory=new Function('STRIDE','decalPixels','surfacePixels','asphalt','groundW','groundH','state','inLens',h.slice(i,j)+';return raster')(10,null,texture,ground,scene.width,scene.height,'go',()=>true);
 let result;const canvas={width:W,height:H,getContext(){return {createImageData(w,h){return {data:new Uint8ClampedArray(w*h*4)}},putImageData(im){result=Buffer.from(im.data)}}}},gl=factory(canvas);
 const u=(k,...v)=>gl['uniform'+v.length+'f'](k,...v);
 return (shift=0,modern=1,quality=1,pitch=.35,fine=1)=>{const [kx,kz]=scene.route[200],a=scene.route[205],b=scene.route[195],heading=Math.atan2(a[1]-b[1],a[0]-b[0]),co=Math.cos(heading),si=Math.sin(heading),c=Math.cos(pitch),s=Math.sin(pitch),zoom=1.60;
 u('eye',kx-2.8*co+shift,1.65,kz-2.8*si+shift*.5);u('front',co*c,-s,si*c);u('up',co*s,c,si*s);u('right',-si,0,co);u('res',zoom/(W/H),zoom);u('modern',modern);u('maximumQuality',quality);u('floorFine',fine);u('film',1);u('photo',0);u('edgeAA',0);u('tail',0);u('contact',-100,-100,1,0);u('rivalPos',-100,-100,1,0);u('moving',0);gl.clear();gl.floorPass();gl.present();return result;
 };
}
function delta(A,B,W,H){let sum=0,sq=0,n=0;for(let y=Math.round(H*.56);y<Math.round(H*.90);y++)for(let x=Math.round(W*.2);x<Math.round(W*.8);x++){const i=(y*W+x)*4,d=A[i]-B[i];sum+=Math.abs(d);sq+=d*d;n++;}return {meanAbs:sum/n,rms:Math.sqrt(sq/n),n};}
const rows=[];
for(const [W,H] of [[460,316],[680,440],[1363,936]]){
 const b0=builder(old,W,H,constant),b1=builder(newer,W,H,constant),a0=builder(old,W,H,atlas),a1=builder(newer,W,H,atlas);
 assert.deepEqual(a0(0,0),a1(0,0),'legacy mode must remain byte-identical');
 assert.deepEqual(a0(0,1,0),a1(0,1,0),'lower quality must remain byte-identical');assert.deepEqual(a0(0,1,1,.35,0),a1(0,1,1,.35,0),'active racing path must remain byte-identical');assert.deepEqual(b0(0),b1(0),'constant atlas must remain byte-identical');
 const shifts=[.001,.002,.004,.006];const comparisons=shifts.map(x=>({shift:x,old:delta(b0(0),b0(x),W,H),new:delta(b1(0),b1(x),W,H),atlasOld:delta(a0(0),a0(x),W,H),atlasNew:delta(a1(0),a1(x),W,H)}));
 if(W===680){write(scenePath+'/old-floor.rgba',a0(0));write(scenePath+'/new-floor.rgba',a1(0));}
 const time=fn=>{let t=performance.now();for(let i=0;i<8;i++)fn(i*.001);return performance.now()-t};time(a0);time(a1);
 const A=[],B=[];for(let i=0;i<3;i++){if(i%2){B.push(time(a1));A.push(time(a0))}else{A.push(time(a0));B.push(time(a1))}}
 const median=v=>v.slice().sort((a,b)=>a-b)[1];rows.push({resolution:[W,H],comparisons,oldMedianMs:median(A),newMedianMs:median(B),oldMs:A,newMs:B});
}
console.log(JSON.stringify(rows,null,2));
