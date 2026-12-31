import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const html=readFileSync('public/index.html','utf8');
const terrain=html.match(/<script>\nconst isKazan=[\s\S]*?<\/script>/)[0].slice(8,-9);
const maskSource=html.slice(html.indexOf('function buildKazanSurfaceMask('),html.indexOf("let dummyTex,reflection"));
function fixture(q){
 const ctx=vm.createContext({window:{},URLSearchParams,location:{search:q}});
 for(const n of ['kazan.js','kazan-v2.js','kazan-v3.js','kazan-v3-width.js','kazan-pit.js','kazan-look.js']) vm.runInContext(readFileSync('public/'+n,'utf8'),ctx);
 vm.runInContext(terrain,ctx);
 const r=vm.runInContext('route',ctx),w=vm.runInContext('kazanHalfWidthAt',ctx);
 const mask=vm.runInContext(maskSource+'\nbuildKazanSurfaceMask(kazanRoute,kazanHalfWidthAt)',ctx);
 return {r,w,mask};
}
test('route-local wear atlas distinguishes curves, rail shadow and two independently traversable decks',()=>{
 for(const q of ['?track=kazan&layout=2','?track=kazan&layout=3&width=legacy','?track=kazan&layout=3&width=wide']){
  const t=Date.now(),{r,w,mask}=fixture(q);
  assert.equal(mask.width,1024);assert.equal(mask.height,1536);assert.equal(mask.pixels.length,6*1024*1024);
  const sample=(x,z,layer,c)=>mask.pixels[((Math.floor(z*8)+layer*768)*1024+Math.floor(x*8))*4+c];
  let marks=[0,0],count=[0,0],upperShade=0,upperCount=0,maxRubber=0,railSamples=0;
  let curveRubber=0,curveN=0,straightRubber=0,straightN=0;
  const n=r.length,at=i=>r[(i+n)%n],tangent=i=>{const a=at(i-5),b=at(i+5),dx=b[0]-a[0],dz=b[1]-a[1],l=Math.hypot(dx,dz);return [dx/l,dz/l]};
  for(let i=0;i<n;i+=3){
   const [x,z,y]=r[i],l=y>=1.4?1:0,[dx,dz]=tangent(i),[ax,az]=tangent(i-8),[bx,bz]=tangent(i+8);
   const curve=Math.abs(Math.atan2(ax*bz-az*bx,ax*bx+az*bz));
   let local=0;
   for(let off=-1.7;off<=1.7;off+=.16)local=Math.max(local,sample(x-off*dz,z+off*dx,l,0));
   maxRubber=Math.max(maxRubber,local);marks[l]+=local;count[l]++;
   if(curve>.35){curveRubber+=local;curveN++}else if(curve<.035){straightRubber+=local;straightN++}
   if(y>2.63){upperShade+=sample(x,z,0,2);upperCount++}
   railSamples+=sample(x-dz*w(i),z+dx*w(i),l,2);
  }
  assert.ok(marks[0]/count[0]>35&&marks[1]/count[1]>35&&maxRubber>100);
  assert.ok(curveRubber/curveN>straightRubber/straightN*1.35);
  assert.ok(upperShade/upperCount>70);
  assert.ok(railSamples/(count[0]+count[1])>95);
  let distinct=0;
  for(let i=0;i<768*1024;i+=41)if(mask.pixels[i*4]!==mask.pixels[(i+768*1024)*4])distinct++;
  assert.ok(distinct>300,'upper and lower rubber masks must not be the same');
  console.log(q,{buildMs:Date.now()-t,curve:curveRubber/curveN,straight:straightRubber/straightN,upperShadow:upperShade/upperCount,rail:railSamples/(count[0]+count[1]),distinct});
 }
});
test('Kazan materials reuse the existing texture unit, preserve Kirov shader, and isolate shadows by elevation',()=>{
 const raw=html.slice(html.indexOf('shader(gl.FRAGMENT_SHADER,'),html.indexOf('gl.linkProgram(prog)'));
 let source='';
 const ctx=vm.createContext({surfaceNormals:true,isKazan:false,gl:{FRAGMENT_SHADER:0},shader:(_,s)=>{source=s}});
 vm.runInContext(raw,ctx);
 assert.doesNotMatch(source,/trackLevels|atlasUV|static route-local masks/i);assert.match(source,/texture2D\(pavement,\(w.xz\+4\.\)\/vec2\(48\.,96\.\)\)/);
 ctx.isKazan=true;vm.runInContext(raw,ctx);
 assert.match(source,/uniform vec2 trackLevels/);
 assert.match(source,/texture2D\(pavement,atlasUV\)/);
 assert.match(source,/abs\(w.y-trackLevels.x\)/);
 assert.match(source,/abs\(w.y-trackLevels.y\)/);
 assert.match(html,/sampler\(1,'pavement',mask.width,mask.height,mask.pixels\)/);
 assert.match(html,/else sampler\(1,'pavement',groundW,groundH,asphalt\)/);
 assert.match(html,/if\(isKazan&&!gl.soft\)gl.uniform2f\(U.trackLevels,driverHeight\(\),other\?\.\[4\]\?\?-100\)/);
});
