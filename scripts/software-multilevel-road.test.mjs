import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync as read} from 'node:fs';
const html=read('public/index.html','utf8'),a=html.indexOf('function raster(canvas){'),b=html.indexOf('</script><script>',a);
const raster=new Function('STRIDE','decalPixels','decalRasterW','decalRasterH','surfacePixels','asphalt','groundW','groundH','state','inLens',html.slice(a,b)+'\nreturn raster')(10,null,1024,2048,new Uint8Array(256*256*4).fill(128),new Uint8Array(4),1,1,'go',()=>true);
const W=200,H=150;
function world({layer=0,cover=false,contact=null,enabled=true,classic=false,flow=false}={}){
 let image;const canvas={width:W,height:H,getContext(){return {createImageData(w,h){return {data:new Uint8ClampedArray(w*h*4)}},putImageData(obj){image=Buffer.from(obj.data)}}}};
 const gl=raster(canvas),u=(k,...v)=>gl['uniform'+v.length+'f'](k,...v),pitch=.56;
 const mask={width:128,height:256,pixels:new Uint8Array(128*256*4)};
 if(enabled)gl.setRoadAtlas(mask);gl.setRoadContacts(contact?[contact]:[]);
 u('eye',5,layer+3.1,2);u('front',0,-Math.sin(pitch),Math.cos(pitch));u('up',0,Math.cos(pitch),Math.sin(pitch));u('right',1,0,0);u('res',1.25,1.67);u('obj',0,0,0);u('rot',1,0);
 u('moving',0);u('modern',classic?0:1);u('film',flow?0:1);u('maximumQuality',flow?0:1);u('edgeAA',0);gl.clear();
 const mesh=(x0,x1,z0,z1,y,coat,c)=>{const a=[x0,y,z0,...c,0,1,0,coat],b=[x1,y,z0,...c,0,1,0,coat],c0=[x1,y,z1,...c,0,1,0,coat],d=[x0,y,z1,...c,0,1,0,coat];const bfr=gl.createBuffer();gl.bindBuffer(0,bfr);gl.bufferData(0,new Float32Array([...a,...b,...c0,...a,...c0,...d]));gl.drawArrays();};
 mesh(1,9,3,10,layer,1.60,[.27,.28,.29]);
 if(cover)mesh(4,6,5,7,layer+.4,0,[.90,.12,.10]);
 gl.present();const before=image;gl.multilevelRoadPass();gl.present();return {before,after:image};
}
const changed=(a,b)=>{let k=0;for(let i=0;i<a.length;i+=4)if(a[i]!==b[i]||a[i+1]!==b[i+1]||a[i+2]!==b[i+2])k++;return k};
test('mapped material changes visible road only; an opaque closer non-road fragment remains exact',()=>{
 const {before,after}=world({cover:true});assert.ok(changed(before,after)>1000);
 let opaque=0;for(let i=0;i<before.length;i+=4){if(before[i]>150&&before[i+1]<70){opaque++;assert.equal(before[i],after[i]);assert.equal(before[i+1],after[i+1]);assert.equal(before[i+2],after[i+2]);}}
 assert.ok(opaque>100);
});
test('a coat-1.60 high roof remains untouched in the Paris geometry',()=>{const {before,after}=world({layer:7.6});assert.deepEqual(before,after);});
test('road pass is disabled in classic and flow, same-level contact casts shadow, different deck cannot',()=>{
 for(const opts of [{enabled:false},{classic:true},{flow:true}]){const {before,after}=world(opts);assert.deepEqual(before,after);}
 const base=world({layer:2.8}).after,upper=world({layer:2.8,contact:[5,6,2.8,0,1]}).after,lower=world({layer:2.8,contact:[5,6,0,0,1]}).after;
 assert.deepEqual(base,lower);assert.ok(changed(base,upper)>100);
 let darker=0;for(let i=0;i<base.length;i+=4)if(upper[i]<base[i])darker++;assert.ok(darker>100);
});
