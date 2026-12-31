import {readFileSync as read} from 'node:fs';
import assert from 'node:assert/strict';
import {test} from 'node:test';
const html=read('public/index.html','utf8');const a=html.indexOf('let floorMipSource='),b=html.indexOf('function floorPass(){',a);
const {floorMips,floorTextureFootprint}=new Function(html.slice(a,b)+';return {floorMips,floorTextureFootprint}')();
test('CPU asphalt mips retain exact native texels, uniform intensity, and average high frequency checker',()=>{
 let source=new Uint8ClampedArray(256*256*4);for(let y=0;y<256;y++)for(let x=0;x<256;x++)source[(y*256+x)*4]=(x+y)%2?255:0;
 let m=floorMips(source);assert.equal(m.length,9);assert.equal(m.reduce((n,a)=>n+a.length,0),87381);assert.equal(floorMips(source),m);
 assert.equal(m[0][0],0);assert.equal(m[0][1],255);for(let i=1;i<9;i++)assert.ok(m[i].every(v=>v===128));
 const uniform=new Uint8ClampedArray(256*256*4).fill(91);m=floorMips(uniform);assert.ok(m.every(a=>a.every(v=>v===91)));assert.notEqual(m,floorMips(source));
});
test('conservative row-level footprint matches actual adjacent perspective floor rays at both screen edges',()=>{
 for(const pitch of [.17,.35,.9])for(const w of [460,680,1772]){
  const h=w*.65,F=h*.5*1.72,E=[3,1.48,4],f=[Math.cos(pitch),-Math.sin(pitch),0],u=[Math.sin(pitch),Math.cos(pitch),0],r=[0,0,1];
  for(const row of [h*.5,h*.75,h*.98]){
   const b=(h*.5-row)/F,d=-E[1]/(f[1]+u[1]*b);
   const world=(x,y)=>{const a=(x-w*.5)/F,b=(h*.5-y)/F,d=-E[1]/(f[1]+u[1]*b);return [E[0]+d*(f[0]+u[0]*b+r[0]*a),E[2]+d*(f[2]+u[2]*b+r[2]*a)];};
   let exact=0;for(const x of [0,w*.5,w])for(const [dx,dy] of [[1,0],[0,1]]){const a=world(x,row),b=world(x+dx,row+dy);exact=Math.max(exact,Math.hypot(a[0]-b[0],a[1]-b[1])*102.4);}
   assert.ok(Math.abs(floorTextureFootprint(F,w,b,d,E,f,u,r)-exact)<1e-8,JSON.stringify({pitch,w,row,exact}));
  }
 }
});
test('only the modern Kirov optical layer uses less intense, broader reflections; GLSL uses bounded linear-energy mix',()=>{
 const a=html.indexOf('function reflectedStrip('),b=html.indexOf('let loadAvg=',a);const {softReflectionFinish}=new Function(html.slice(a,b)+';return {softReflectionFinish}')();
 const old=softReflectionFinish(250,5,.8),dry=softReflectionFinish(250,5,.8,true);assert.ok(dry.radius>old.radius);assert.ok(dry.strength<old.strength*.60);
 assert.match(html,/softReflectionFinish\(F\/opticalScale,\(a\[2\]\+b\[2\]\)\*\.5,polish,!isMultilevel\),r=radius\*opticalScale/);
 assert.match(html,/vec3 ambient=pow\(max\(c,vec3\(0\.\)\),vec3\(2\.2\)\)/);
 assert.match(html,/float reflectivity=\(\.036\+\.29\*grazing\)\*mix\(\.43,\.88,buff\)/);
 assert.match(html,/c=pow\(mix\(ambient,reflected,reflectivity\),vec3\(1\.\/2\.2\)\)/);
 for(const grazing of [0,.5,1])for(const buff of [.1,.5,1]){const r=(.036+.29*grazing)*(.43+(.88-.43)*buff);assert.ok(r>0&&r<.3);}
});

test('rough Kirov mirror uses about 36% fewer pixels without changing main or other venue budgets',()=>{
 const i=html.indexOf('function reflectionResolution('),j=html.indexOf('function reflectScene(',i),res=new Function(html.slice(i,j)+';return reflectionResolution;')();
 for(const [w,h] of [[1440,900],[2532,1170],[1772,1217]])for(const quality of [true,false])for(const detail of [1,.55]){
  const a=res(w,h,quality,8192,detail),b=res(w,h,quality,8192,detail,true);assert.ok(b.w*b.h/(a.w*a.h)>.62&&b.w*b.h/(a.w*a.h)<.65);assert.ok(b.w<=a.w&&b.h<=a.h);
 }
 assert.match(html,/roughFloor=!isMultilevel&&!classic/);assert.match(html,/roughFloor!==lastMirrorRough/);assert.match(html,/lastMirrorRough=roughFloor/);
});
