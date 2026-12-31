import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync as read} from 'node:fs';
const html=read('public/index.html','utf8');
const src=html.slice(html.indexOf('function raster(canvas){'),html.indexOf('</script><script>',html.indexOf('function raster(canvas){')));
function fixture(){
 const raster=new Function('STRIDE','decalPixels','surfacePixels','state','inLens',src+'\nreturn raster')(10,null,null,'go',()=>true);
 let image;const canvas={width:257,height:171,getContext(){return {createImageData(w,h){return {data:new Uint8ClampedArray(w*h*4)}},putImageData(img){image=Buffer.from(img.data)}}}};
 const gl=raster(canvas);
 const u=(k,...v)=>gl['uniform'+v.length+'f'](k,...v);
 u('eye',-3,1,0);u('obj',0,0,0);u('front',1,0,0);u('right',0,0,1);u('up',0,1,0);u('rot',1,0);u('res',1,1.5);u('moving',1);u('modern',1);u('photo',1);u('light0',1,2,0,1);u('tint0',.4,.1,.8);u('light1',-1,2,1,1);u('tint1',.2,.9,.4);
 const vert=(x,y,z)=>[x,y,z,.22,.38,.55,-1,0,0,.81];
 const a=vert(0,.1,-.8),b=vert(.12,1.5,-.7),c=vert(.3,1.3,.8),d=vert(0,.25,.7);
 const q=[...a,...b,...c,...a,...c,...d];
 const draw=a=>{const b=gl.createBuffer();gl.bindBuffer(0,b);gl.bufferData(0,Float32Array.from(a));gl.drawArrays()};
 return {gl,canvas,q,draw,pixels:()=>{gl.present();return image}};
}
test('duplicate-vertex shading cache exactly matches independent triangles',()=>{
 const f=fixture();f.gl.clear();f.draw(f.q);const one=f.pixels();assert.ok(one.some((v,i)=>i%4!==3&&v>50),'real shaded pixels');
 f.gl.clear();f.draw(f.q.slice(0,30));f.draw(f.q.slice(30));assert.deepEqual(f.pixels(),one);
});
test('integer floor clip spans equal brute visible scan with different FX sizes and depth',()=>{
 const {gl,canvas,q,draw}=fixture();gl.clear();draw(q);
 for(const [ww,hh] of [[255,133],[103,101],[420,281]])for(const [F,sp,cp,Y] of [[85,.15,.98,1.05],[120,.30,.95,1.62]]){
  const run=[],old=[];gl.floorMaskRuns(ww,hh,F,sp,cp,Y,(...args)=>run.push(args));
  for(let j=0;j<hh;j++){const invD=(sp+(j+.5-hh*.5)*cp/F)/Y;if(invD<=0)continue;let start=-1;
   for(let i=0;i<ww;i++){if(gl.visible((i+.5)*canvas.width/ww,(j+.5)*canvas.height/hh,.992/invD)){if(start<0)start=i}else if(start>=0){old.push([start,j,i-start,1]);start=-1}}
   if(start>=0)old.push([start,j,ww-start,1]);
  }
  assert.deepEqual(run,old);
 }
});
