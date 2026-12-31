import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync as read} from 'node:fs';
const html=read(process.env.CANDIDATE_HTML||'public/index.html','utf8'),start=html.indexOf('function raster(canvas){'),end=html.indexOf('</script><script>',start),src=html.slice(start,end);
// Reference deliberately scans every static/moving triangle, including tiny hidden
// triangles. It also uses the prior robust norm for bounded scene coordinates.
const a=src.indexOf('      // Conservative scan bounds:'),b=src.indexOf('     if(road){',a);assert.ok(a>0&&b>a);
let reference=src.slice(0,a)+src.slice(b);
reference=reference.replace('cachedShade(i,out0);cachedShade(i+STRIDE,out1);cachedShade(i+2*STRIDE,out2);','shade(i,out0);shade(i+STRIDE,out1);shade(i+2*STRIDE,out2);');
for(const [x,y,z] of [['vx0','vy0','vz0'],['hx','hy','hz'],['ax','ay','az']])reference=reference.replaceAll(`Math.sqrt(${x}*${x}+${y}*${y}+${z}*${z})`,`Math.hypot(${x},${y},${z})`);
const W=211,H=151,pitch=.56;
function make(code){let image;const canvas={width:W,height:H,getContext(){return {createImageData(w,h){return {data:new Uint8ClampedArray(w*h*4)}},putImageData(obj){image=Buffer.from(obj.data)}}}};
 const surface=new Uint8Array(256*256*4).fill(128),decal=new Uint8Array(8*8*4);for(let i=0;i<64;i++){decal[i*4]=(i*19)&255;decal[i*4+1]=(i*43)&255;decal[i*4+3]=i%3?255:0;}
 const raster=new Function('STRIDE','decalPixels','decalRasterW','decalRasterH','surfacePixels','asphalt','groundW','groundH','state','inLens',code+'\nreturn raster')(10,decal,8,8,surface,new Uint8Array(4),1,1,'go',()=>true),gl=raster(canvas),u=(k,...v)=>gl['uniform'+v.length+'f'](k,...v);
 gl.setRoadAtlas({width:128,height:256,pixels:new Uint8Array(128*256*4)});gl.setRoadContacts([[5,6,0,0,1]]);
 function buffer(data,lit=false){const b=gl.createBuffer();gl.bindBuffer(0,b);gl.bufferData(0,Float32Array.from(data));b.lit=lit;return b;}
 function draw(data,lit=false){const b=buffer(data,lit);gl.bindBuffer(0,b);gl.drawArrays();}
 const vertex=(x,y,z,paint,coat,s=0)=>[x,y,z,...paint,Math.sin(s),Math.cos(s),0,coat];
 const quad=(A,B,C,D)=>[...A,...B,...C,...A,...C,...D];
 const box=(x0,x1,z0,z1,y,paint,coat)=>quad(vertex(x0,y,z0,paint,coat),vertex(x1,y,z0,paint,coat),vertex(x1,y,z1,paint,coat),vertex(x0,y,z1,paint,coat));
 const p=[.3,.4,.7],movingBuffer=buffer(quad(vertex(-.6,.2,-.4,p,4,.2),vertex(.8,.4,-.4,p,4+2048,.5),vertex(.8,.6,.4,p,4+2048*1024+100,.7),vertex(-.6,.35,.4,p,4+2048*1024,.6)));
 // Reuse the same vertex buffer between frames and differently oriented lit karts.
 let seed=8735;const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
 function run(index){const px=5+(index-1)*.3,pz=2+index*.17;
  u('eye',px,3.1,pz);u('front',0,-Math.sin(pitch),Math.cos(pitch));u('up',0,Math.cos(pitch),Math.sin(pitch));u('right',1,0,0);u('res',1.25,1.67);u('obj',0,0,0);u('rot',1,0);u('moving',0);u('modern',1);u('film',1);u('maximumQuality',1);u('edgeAA',index%2);u('decalFilter',1);gl.clear();
  draw(box(1,9,3,11,0,[.28,.27,.25],1.6));draw(box(4,6,5,7,.35,[.7,.12,.1],0));
  // Triangles spanning near plane and tiny/subpixel silhouettes, some behind foreground.
  draw([...vertex(4.5,2.9,pz-.15,[.3,.5,.75],0),...vertex(5.5,2.8,pz+.45,[.3,.5,.75],0),...vertex(5,2.55,pz+.85,[.3,.5,.75],0)]);
  seed=5731+index;const tiny=[];for(let i=0;i<240;i++){const x=3.8+rand()*2.5,y=.05+rand()*.45,z=4.8+rand()*2.5,d=.001+rand()*.032,paint=[rand(),rand(),rand()];tiny.push(...vertex(x,y,z,paint,0),...vertex(x+d,y+.001,z,paint,0),...vertex(x,y+d,z+d,paint,0));}draw(tiny,true);gl.multilevelRoadPass();
  u('moving',1);u('obj',5,.1,6);u('rot',Math.cos(index*.3),Math.sin(index*.3));u('photo',index%2);u('light0',5,4,6,1);u('tint0',.7,.2,.3);u('light1',6,2,7,.7);u('tint1',.1,.2,.9);
  gl.bindBuffer(0,movingBuffer);gl.drawArrays();u('obj',6.5,.1,6.6);u('rot',Math.cos(-index*.45-.3),Math.sin(-index*.45-.3));u('light0',6,2,7,.8);u('tint0',.1,.9,.2);gl.bindBuffer(0,movingBuffer);gl.drawArrays();
  const flags=[];for(let y=0;y<H;y+=3)for(let x=0;x<W;x+=3)for(const d of [1,2,3,5,9])flags.push(gl.visible(x,y,d));gl.present();return {image,flags};}
 return run;
}
test('static/road and moving triangles match unculled scan including clipping, occlusion and changing light',()=>{const old=make(reference),cur=make(src);for(let f=0;f<3;f++){const a=old(f),b=cur(f);assert.deepEqual(a.image,b.image);assert.deepEqual(a.flags,b.flags);assert.ok(b.image.some((v,i)=>i%4!==3&&v>100));}});

const idxStart=src.indexOf('function buildLightingIndex('),idxEnd=src.indexOf('function render(){',idxStart);
const cache=new Function('STRIDE',src.slice(idxStart,idxEnd)+';return {buildLightingIndex,lightingGeneration,forceEpoch(v){lightingEpoch=v},seen(){return lightingSeen}}')(10);
test('index merges only identical shading inputs, ignores UV within exact coat class, preserves different normals',()=>{
 const v=[1,2,3,.4,.5,.6,0,1,0,4],a=[...v],b=[...v],c=[...v],d=[...v],e=[...v],f=[...v];b[9]=4+2048;c[9]=8388612;d[9]=7340036;e[7]=.95;f[4]=.51;
 const result=cache.buildLightingIndex(Float32Array.from([...a,...b,...c,...d,...e,...f]));assert.deepEqual([...result.ids],[0,0,1,2,3,4]);assert.equal(result.count,5);
 const gen=cache.lightingGeneration(4);cache.seen()[0]=gen;cache.forceEpoch(0xffffffff);assert.equal(cache.lightingGeneration(4),1);assert.deepEqual([...cache.seen()],[0,0,0,0]);cache.seen()[1]=1;assert.equal(cache.lightingGeneration(5),1);assert.deepEqual([...cache.seen()],[0,0,0,0,0]);
});
