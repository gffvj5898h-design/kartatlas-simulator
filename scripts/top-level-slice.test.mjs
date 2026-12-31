import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync as read} from 'node:fs';
const html=read('public/index.html','utf8'),start=html.indexOf('function raster(canvas){'),end=html.indexOf('</script><script>',start),src=html.slice(start,end);
const clip=new Function(src.slice(src.indexOf('function softwareClipPlane('),src.indexOf('function render(){'))+'return softwareClipPlane')();
test('actual polygon height and near-plane clipping preserve intersections and finite vertices',()=>{
 const tri=[[0,0,2,0],[4,0,2,3],[0,4,.02,3]];
 let q=clip(tri,3,1.5,true);assert.equal(q.length,3);assert.ok(q.every(p=>p[3]<=1.5&&p.every(Number.isFinite)));assert.ok(q.some(v=>v[0]===2&&v[3]===1.5));
 q=clip(q,2,.09,false);assert.ok(q.every(p=>p[2]>=.09));assert.equal(clip([[0,0,2,3],[1,1,2,3],[2,2,2,4]],3,1.5,true).length,0);
 assert.deepEqual(clip(tri,3,10,true),tri);
});
function fixture(){
 const raster=new Function('STRIDE','decalPixels','surfacePixels','state','inLens',src+';return raster')(10,null,null,'go',()=>true),W=300,H=240;
 let image;const canvas={width:W,height:H,getContext(){return {createImageData(w,h){return {data:new Uint8ClampedArray(w*h*4)}},putImageData(img){image=Buffer.from(img.data)}}}},gl=raster(canvas);
 const u=(k,...v)=>gl['uniform'+v.length+'f'](k,...v);
 u('eye',0,6,0);u('obj',0,0,0);u('front',0,-1,0);u('right',0,0,1);u('up',1,0,0);u('rot',1,0);u('res',1,1.25);u('modern',0);u('photo',0);u('film',0);
 const vert=(x,y,z,paint,n=[0,1,0])=>[x,y,z,...paint,...n,0];
 const plane=(y,r,paint)=>{const a=vert(-r,y,-r,paint),b=vert(r,y,-r,paint),c=vert(r,y,r,paint),d=vert(-r,y,r,paint);return [...a,...b,...c,...a,...c,...d]};
 function draw(data,moving=0){const b=gl.createBuffer();gl.bindBuffer(0,b);gl.bufferData(0,Float32Array.from(data));u('moving',moving);gl.drawArrays();}
 const floor=plane(0,4,[.20,.32,.20]),upper=plane(3,3,[.16,.19,.70]),kart=plane(.5,.8,[.90,.12,.08]);
 return {render({slice=0,deck=true,wall=null}={}){u('topSliceY',slice);gl.clear();draw(floor);if(deck)draw(upper);if(wall)draw(wall);draw(kart,1);const depth=gl.visible(150,120,5.5);gl.present();return {image,depth,center:Array.from(image.subarray((120*W+150)*4,(120*W+150)*4+3))}},vert};
}
test('real software top slice removes overlapping elevated deck and reveals lower kart; disabled view byte-exact',()=>{
 const f=fixture(),off=f.render({slice:0}),cut=f.render({slice:1.65}),reference=f.render({slice:0,deck:false});
 assert.ok(off.center[2]>off.center[0],'upper deck occludes lower kart');
 assert.ok(cut.center[0]>cut.center[2]*2,'lower kart visible');
 assert.deepEqual(cut.image,reference.image);assert.equal(cut.depth,reference.depth);
 assert.deepEqual(f.render({slice:0}).image,off.image);
 const v=f.vert,paint=[.65,.45,.10],normal=[0,0,1],a=v(-2,0,-1,paint,normal),b=v(2,0,-1,paint,normal),c=v(2,3,-1,paint,normal),d=v(-2,3,-1,paint,normal),c2=v(2,1.5,-1,paint,normal),d2=v(-2,1.5,-1,paint,normal);
 const whole=[...a,...b,...c,...a,...c,...d],manual=[...a,...b,...c2,...a,...c2,...d2];
 const sliced=f.render({deck:false,slice:1.5,wall:whole}),ref=f.render({deck:false,wall:manual});
 let different=0;for(let i=0;i<ref.image.length;i+=4)if(ref.image[i]!==sliced.image[i]||ref.image[i+1]!==sliced.image[i+1]||ref.image[i+2]!==sliced.image[i+2])different++;
 assert.ok(different<300,'partially clipped upright wall matches manually shortened wall '+different);
});
test('only multilevel top camera activates slice; GPU fragment discard before material and higher rivals hidden visually, not physics',()=>{
 assert.match(html,/const sliceY=above&&isMultilevel\?driverHeight\(\)\+1\.65:0/);
 assert.match(html,/if\(topSliceY>0\.&&moving<\.5&&w\.y>topSliceY\)discard;/);
 assert.match(html,/if\(finish\|\|!visibleSliceLevel\(oy\)\|\|!inLens\(ox,oz,1\.8\)\)continue/);
 assert.match(html,/if\(!p\[3\]&&visibleSliceLevel\(p\[4\]\?\?0\)/);
 assert.match(html,/cv\.dataset\.levelSlice=sliceY\?String\(sliceY\.toFixed\(2\)\):'off'/);
 assert.match(html,/id="levelSlice" hidden role="status"/);
 const physics=html.slice(html.indexOf('function physics(dt)'),html.indexOf('const map=$'));
 assert.doesNotMatch(physics,/topSlice|visibleSliceLevel/);
});
