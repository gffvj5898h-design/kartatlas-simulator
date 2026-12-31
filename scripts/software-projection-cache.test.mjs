import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync as read} from 'node:fs';
const html=read(process.env.CANDIDATE_HTML||'public/index.html','utf8'),start=html.indexOf('function raster(canvas){'),end=html.indexOf('</script><script>',start),src=html.slice(start,end);
const i=src.indexOf('    const a=i+j*STRIDE,id=projected.ids'),j=src.indexOf('\n   }\n   const sponsorFace',i);
assert.ok(i>=0&&j>i);
const old=src.slice(0,i)+`    const a=i+j*STRIDE;let px=p[a],py=p[a+1],pz=p[a+2];
    const M=rig[keys[a/STRIDE]];
    if(M){const x=px,y=py,z=pz;px=M[0]*x+M[1]*y+M[2]*z+M[3];py=M[4]*x+M[5]*y+M[6]*z+M[7];pz=M[8]*x+M[9]*y+M[10]*z+M[11];}
    const X=co*px-si*pz-ex,Y=py-ey,Z=si*px+co*pz-ez;
    const d=X*f[0]+Y*f[1]+Z*f[2];if(d<.09)outside++;
    zz[j]=d;xx[j]=(X*r[0]+Z*r[2])*F;yy[j]=-(X*u[0]+Y*u[1]+Z*u[2])*F;far+=d;`+src.slice(j);
const a=src.indexOf('function buildProjectionIndex'),b=src.indexOf('function softwareClipPlane',a);
const lib=new Function('STRIDE',src.slice(a,b)+';return {buildProjectionIndex,projectionGeneration,forceEpoch(v){projectionEpoch=v},seen(){return projectionSeen}}')(10);
function fixture(source){
 const raster=new Function('STRIDE','decalPixels','surfacePixels','state','inLens',source+';return raster')(10,null,null,'go',()=>true),W=257,H=171;
 let image;const canvas={width:W,height:H,getContext(){return {createImageData(w,h){return {data:new Uint8ClampedArray(w*h*4)}},putImageData(img){image=Buffer.from(img.data)}}}},gl=raster(canvas);
 const u=(k,...v)=>gl['uniform'+v.length+'f'](k,...v);
 u('eye',-3,1,0);u('obj',0,0,0);u('front',1,0,0);u('right',0,0,1);u('up',0,1,0);u('rot',1,0);u('res',1,1.5);u('moving',1);u('modern',1);u('photo',1);u('light0',1,2,0,1);u('tint0',.4,.1,.8);u('light1',-1,2,1,1);u('tint1',.2,.9,.4);
 const vert=(x,y,z)=>[x,y,z,.22,.38,.55,-1,0,0,.81],q=[...vert(0,.1,-.8),...vert(.12,1.5,-.7),...vert(.3,1.3,.8),...vert(0,.1,-.8),...vert(.3,1.3,.8),...vert(0,.25,.7)];
 const p=Float32Array.from(q),b=gl.createBuffer();b.rigKeys=Uint8Array.from([1,1,1,2,1,1]);gl.bindBuffer(0,b);gl.bufferData(0,p);
 return {render(motion,turn=0,moving=1,near=false){u('moving',moving);u('obj',near?-2.94:0,0,0);u('rot',Math.cos(turn),Math.sin(turn));u('rigMotion',...motion);gl.clear();gl.drawArrays();gl.present();return image},p,b};
}

test('exact position index separates rig joints and bitwise coordinates, not material',()=>{const v=[1,2,3,.2,.3,.4,0,1,0,.81],w=[...v],q=[...v],r=[...v];w[3]=.8;q[2]=3.01;const data=Float32Array.from([...v,...w,...v,...q,...r]),keys=Uint8Array.from([1,1,2,1,1]);const index=lib.buildProjectionIndex(data,keys);assert.deepEqual([...index.ids],[0,0,1,2,0]);assert.equal(index.count,3);assert.ok(index.ids instanceof Uint16Array);const e=lib.projectionGeneration(3);lib.seen()[0]=e;lib.forceEpoch(0xffffffff);assert.equal(lib.projectionGeneration(3),1);assert.deepEqual([...lib.seen()],[0,0,0]);});
test('actual software renderer exact pixels across repeated poses and camera transforms, near clip and fixed material',()=>{const a=fixture(old),b=fixture(src);const cases=[[[0,0,0,0],0,1,false],[[.9,-.3,-1,2],0,1,false],[[-.9,.2,3,-4],.5,1,false],[[.9,-.3,-1,2],.1,0,false],[[.9,0,0,0],0,1,true],[[.9,-.3,-1,2],0,1,false]];const again=[];for(const args of cases){const x=a.render(...args),y=b.render(...args);assert.deepEqual(x,y);again.push(y);}assert.notDeepEqual(again[0],again[1]);assert.deepEqual(again[1],again[5]);assert.ok(b.b.projectionIndex);const cached=b.b.projectionIndex;b.render([.5,0,0,0],.25,1,false);assert.equal(b.b.projectionIndex,cached);b.b.rigKeys=Uint8Array.from([1,1,1,3,1,1]);b.render([.5,0,0,0],.25,1,false);assert.notEqual(b.b.projectionIndex,cached);});
test('index uses wide IDs above 65,536 vertices and does not merge signed zero',()=>{const n=65537,p=new Float32Array(n*10),keys=new Uint8Array(n).fill(1);for(let i=0;i<n;i++)p[i*10]=i;const result=lib.buildProjectionIndex(p,keys);assert.ok(result.ids instanceof Uint32Array);assert.equal(result.count,n);assert.equal(result.ids.at(-1),65536);const a=new Float32Array(20);a[10]=-0;assert.equal(lib.buildProjectionIndex(a,new Uint8Array([1,1])).count,2);});
