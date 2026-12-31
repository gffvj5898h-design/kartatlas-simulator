import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const html=readFileSync('public/index.html','utf8');
const c=vm.createContext({});
const slice=(a,b)=>html.slice(html.indexOf(a),html.indexOf(b,html.indexOf(a)));
vm.runInContext(slice('function renderResolution(','let lastStill=null;')+slice('function reflectionResolution(','function reflectScene('),c);
const phone={width:844,height:390,dpr:3,menu:false,seeKart:false,soft:false,cinematic:true,ultra:true,softBudget:525000,gpuScale:1,demo:false,still:false};
test('Maximum supersamples beyond native Retina and keeps mobile/desktop budgets',()=>{
 const old=c.renderResolution(phone),high=c.renderResolution({...phone,maximum:true});
 assert.equal(old.width,2532);assert.equal(old.height,1170);
 assert.ok(high.width>old.width*1.35&&high.height>old.height*1.35);
 assert.ok(high.width*high.height<6205000);
 const d=c.renderResolution({...phone,width:1920,height:1080,dpr:1,maximum:true});
 assert.ok(d.width>=3840&&d.width*d.height<9805000);
 console.log({ultra:[old.width,old.height],max:[high.width,high.height],desktop:[d.width,d.height]});
});
test('adaptive resolution and hardware limit constrain Maximum without affecting old modes',()=>{
 const slow=c.renderResolution({...phone,maximum:true,gpuScale:.5});
 const cap=c.renderResolution({...phone,maximum:true,maxDimension:2048});
 const soft=c.renderResolution({...phone,maximum:true,soft:true,softBudget:317000});
 assert.ok(slow.width*slow.height<1555000);assert.ok(cap.width<=2048&&cap.height<=2048);
 assert.ok(soft.width*soft.height<452000);
 assert.ok(c.renderResolution({...phone,maximum:false}).width===2532);
});
test('reflection takes more samples in Maximum yet bounds memory and can return old size',()=>{
 const old=c.reflectionResolution(2532,1170,false),high=c.reflectionResolution(3545,1638,true);
 assert.ok(high.w*high.h>old.w*old.h*5&&high.w*high.h<=2400000);
 assert.ok(c.reflectionResolution(7000,4000,true,1024).w<=1024);
 console.log({old,high});
 assert.match(html,/lastMirrorMode!==maximumQuality/);
 assert.match(html,/if\(!reflectionReady&&maximumQuality\)/);
});
test('native AA, 512px source texture, adaptive anisotropy, material and software sampling guard',()=>{
 assert.match(html,/antialias:true/);
 assert.match(html,/getContextAttributes\(\)\?\.antialias/);
 assert.match(html,/photo.naturalWidth===512&&photo.naturalHeight===512\?photo:tmp/);
 assert.match(html,/Math.min\(maximumQuality\?16:cinematic\?8:2,anisotropyLimit\)/);
 assert.match(html,/grainVisibility/);assert.match(html,/seamFootprint/);assert.match(html,/materialVisibility/);
 assert.match(html,/if\(V.maximumQuality\)\{/);
 assert.match(html,/id="maximum"/);assert.match(html,/\['maximum','maximum'\]/);
});
test('native HD sponsor sign is sampled as one GPU plane and remains exact in Float32',()=>{
 const png=readFileSync('public/dam-sign-hd.png');
 assert.equal(png.readUInt32BE(16),2048);assert.equal(png.readUInt32BE(20),512);
 for(const [u,v] of [[0,0],[2047,511],[1023,333]]){
  const k=-1-u-2048*v;assert.equal(Math.fround(k),k);const n=-k-1;assert.equal(n%2048,u);assert.equal(Math.floor(n/2048),v);
 }
 assert.match(html,/else if\(signUV.x>=0\.\)\{\s*vec4 plaque=texture2D\(signAtlas,signUV\);\s*if\(plaque.a<\.5\)discard;c=plaque.rgb;/);
 assert.match(html,/if\(!gl.soft\)\{\s*\/\/ One high-resolution[\s\S]*?key\(0,511\).*key\(2047,0\).*key\(0,0\)/);
 assert.match(html,/signHD.naturalWidth!==2048\|\|signHD.naturalHeight!==512/);
 assert.match(html,/get\('quality'\)==='maximum'/);
 assert.match(readFileSync('public/sw.js','utf8'),/dam-sign-hd.png/);
});
