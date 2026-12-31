import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync as read} from 'node:fs';
const html=read('public/index.html','utf8'),start=html.indexOf('function raster(canvas){'),end=html.indexOf('</script><script>',start),src=html.slice(start,end);
const f=src.indexOf('function floorPass(){'),p=src.indexOf('function paintDeferredFloor(){',f),q=src.indexOf('function surfacePass(){',p);
assert.ok(f>0&&p>f&&q>p);
const eager=src.slice(p,q)
 .replace('function paintDeferredFloor(){\n if(!floorPending)return;floorPending=false;const V=floorView;floorView=null;','function floorPass(){')
 .replace('   if(pix[k]!==FLOOR_PENDING)continue;\n','')
 .replace('   // The depth pass wrote the exact same Float32 inverse depth.','   depth[k]=inv');
const reference=(src.slice(0,f)+eager+src.slice(q)).replace(' paintDeferredFloor();\n if(V.edgeAA)',' if(V.edgeAA)');
function build(source){
 const W=260,H=178,groundW=512,groundH=512,asphalt=new Uint8ClampedArray(groundW*groundH*4),tex=new Uint8ClampedArray(256*256*4);
 for(let i=0;i<asphalt.length;i+=4){asphalt[i]=45+i%56;asphalt[i+1]=65+i%35;asphalt[i+2]=72+i%21;asphalt[i+3]=(i*7)%256;}
 for(let i=0;i<tex.length;i+=4){tex[i]=i%255;tex[i+3]=255;}
 const factory=new Function('STRIDE','decalPixels','surfacePixels','asphalt','groundW','groundH','state','inLens',source+';return raster')(10,null,tex,asphalt,groundW,groundH,'go',()=>true);
 let image;const canvas={width:W,height:H,getContext(){return {createImageData(w,h){return {data:new Uint8ClampedArray(w*h*4)}},putImageData(img){image=Buffer.from(img.data)}}}},gl=factory(canvas);
 const u=(k,...v)=>gl['uniform'+v.length+'f'](k,...v),vertex=(x,y,z,paint)=>[x,y,z,...paint,0,1,0,0];
 const quad=(x0,x1,y,z0,z1,paint)=>[...vertex(x0,y,z0,paint),...vertex(x1,y,z0,paint),...vertex(x1,y,z1,paint),...vertex(x0,y,z0,paint),...vertex(x1,y,z1,paint),...vertex(x0,y,z1,paint)];
 const b=gl.createBuffer();gl.bindBuffer(0,b);gl.bufferData(0,Float32Array.from([...quad(8,15,.8,4,8,[.4,.25,.12]),...quad(3,14,.1,9,10,[.2,.3,.4])]));
 return function run({pitch=.4,photo=1,aa=1,modern=1,maximum=1,fine=1,skipFloor=false,mutate=false}={}){
  u('eye',11,2,2);u('front',0,-Math.sin(pitch),Math.cos(pitch));u('up',0,Math.cos(pitch),Math.sin(pitch));u('right',1,0,0);u('res',1.25,1.7);u('obj',0,0,0);u('rot',1,0);u('moving',0);
  u('modern',modern);u('film',1);u('photo',photo);u('maximumQuality',maximum);u('floorFine',fine);u('edgeAA',aa);u('tail',.4);u('contact',11,6,1,0);u('rivalPos',13,8,1,0);
  gl.clear();if(!skipFloor)gl.floorPass();if(mutate){u('photo',1-photo);u('tail',.7);u('contact',15,11,0,1);}gl.bindBuffer(0,b);gl.drawArrays();gl.surfacePass();
  const depth=[];for(let y=0;y<H;y+=4)for(let x=0;x<W;x+=4)for(const d of [1,3,6,15])depth.push(gl.visible(x,y,d));
  gl.present();return {image,depth};
 };
}
test('deferred visible floor is byte-exact to eager floor with occlusion, AA, camera/quality, uniform changes and no floor frame',()=>{
 const baseline=build(reference),candidate=build(src);
 for(const opts of [{},{pitch:1.05,aa:0,photo:0},{maximum:0,modern:0,aa:0},{mutate:true},{fine:0},{skipFloor:true},{pitch:.15,photo:0}]){
  const a=baseline(opts),b=candidate(opts);assert.deepEqual(a.image,b.image);assert.deepEqual(a.depth,b.depth);
  assert.ok(b.image.every((v,i)=>i%4!==3||v===255),'no internal alpha sentinel reaches presentation');
 }
});
