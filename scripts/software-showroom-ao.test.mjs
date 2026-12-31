import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync as read} from 'node:fs';
const html=read('public/index.html','utf8'),start=html.indexOf('function raster(canvas){'),end=html.indexOf('</script><script>',start),src=html.slice(start,end);
const helper=src.slice(src.indexOf('let showroomAO=null;'),src.indexOf('function buildLightingIndex('));
const fn=new Function(helper+';return {softwareKartVisibility,softwareKartProbe,softwareShowroomFinish}')();
const atlas=new Uint8ClampedArray(1024*1024*4);
for(let y=0;y<588;y++)for(let x=0;x<924;x++){
 const page=(y>=294?2:0)+(x>=462?1:0),i=(y*1024+x)*4;
 atlas[i]=[230,80,150,50][page];atlas[i+1]=[190,110,220,90][page];atlas[i+2]=[160,60,130,100][page];atlas[i+3]=255;
}
for(let y=590;y<640;y++)for(let x=0;x<1024;x++){
 const i=(y*1024+x)*4,tile=Math.floor(x/256);atlas[i]=[15,65,115,165][tile];atlas[i+1]=[25,75,125,175][tile];atlas[i+2]=[35,85,135,185][tile];atlas[i+3]=255;
}
test('software atlas samples signed directional pages, both pilot modes and room probe interpolation',()=>{
 assert.ok(Math.abs(fn.softwareKartVisibility(atlas,0,.4,0,1,0,0,1)-230/255)<1e-10);
 assert.ok(Math.abs(fn.softwareKartVisibility(atlas,0,.4,0,-1,0,0,1)-80/255)<1e-10);
 assert.ok(Math.abs(fn.softwareKartVisibility(atlas,0,.4,0,0,1,0,2)-220/255)<1e-10);
 assert.equal(fn.softwareKartVisibility(atlas,100,-100,100,-1,0,0,2),.25);
 const n=Math.SQRT1_2;assert.ok(Math.abs(fn.softwareKartVisibility(atlas,0,.4,0,n,n,0,1)-(230+190)/510)<1e-10);
 assert.ok(Math.abs(fn.softwareKartProbe(atlas,1,0,0,19,38,1)-100/255)<1e-10);
 const matte=[.3,.3,.3],glass=[.3,.3,.3];fn.softwareShowroomFinish(atlas,matte,[0,.9,0],[-1,0,0],[1,0,0],.4,.11,1,19,38);fn.softwareShowroomFinish(atlas,glass,[0,.9,0],[-1,0,0],[1,0,0],.4,.97,1,19,38);
 assert.ok(matte.every(x=>x<.3));assert.ok(glass[2]>glass[0]&&glass[2]>matte[2]);
});
function render(){
 let image;const canvas={width:188,height:127,getContext(){return {createImageData(w,h){return {data:new Uint8ClampedArray(w*h*4)}},putImageData(img){image=Buffer.from(img.data)}}}};
 const raster=new Function('STRIDE','decalPixels','surfacePixels','state','inLens',src+';return raster')(10,null,null,'menu',()=>true),gl=raster(canvas);
 const vertex=(x,y,z,paint)=>[x,y,z,...paint,-1,0,0,.97],vertices=Float32Array.from([...vertex(0,.3,-.6,[.07,.08,.09]),...vertex(0,1.3,-.6,[.1,.12,.15]),...vertex(0,1.3,.6,[.1,.12,.15]),...vertex(0,.3,-.6,[.07,.08,.09]),...vertex(0,1.3,.6,[.1,.12,.15]),...vertex(0,.3,.6,[.06,.07,.08])]);
 const b=gl.createBuffer();gl.bindBuffer(0,b);gl.bufferData(0,vertices);
 const u=(k,...v)=>gl['uniform'+v.length+'f'](k,...v);
 return function run(data,mode,photo=1,maximum=1){
  u('eye',-3,1,0);u('obj',0,0,0);u('front',1,0,0);u('right',0,0,1);u('up',0,1,0);u('rot',1,0);u('res',1,1.5);u('moving',1);u('modern',1);u('photo',photo);u('maximumQuality',maximum);u('vehicleAO',mode);u('edgeAA',1);
  gl.setShowroomAO(data);gl.clear();gl.bindBuffer(0,b);gl.drawArrays();gl.present();return image;
 };
}
test('showroom AO gated only by actual mesh/Maximum/photo and released; non-showroom raster byte-identical',()=>{
 const run=render();const base=run(null,1);assert.deepEqual(run(atlas,0),base);assert.notDeepEqual(run(atlas,1),base);assert.notDeepEqual(run(atlas,2),run(atlas,1));
 assert.deepEqual(run(atlas,1,0),run(null,1,0));assert.deepEqual(run(atlas,1,1,0),run(null,1,1,0));
 assert.deepEqual(run(null,1),base);
});
