import test from 'node:test';import assert from 'node:assert/strict';import vm from 'node:vm';import {readFileSync} from 'node:fs';
const html=readFileSync('public/index.html','utf8');
test('retina resolution is 3x in Ultra when GPU can sustain it; falls back under load',()=>{
 const c=vm.createContext({});
 const src=html.slice(html.indexOf('function renderResolution('),html.indexOf('let lastStill=null;'));
 vm.runInContext(src,c);
 const config={width:844,height:390,dpr:3,menu:false,seeKart:false,soft:false,cinematic:true,ultra:true,softBudget:525000,gpuScale:1,demo:false,still:false};
 const res=c.renderResolution(config),hd=c.renderResolution({...config,ultra:false}),low=c.renderResolution({...config,gpuScale:.5});
 assert.equal(res.width,2532);assert.equal(res.height,1170);assert.ok(res.width*res.height>hd.width*hd.height*2.7);assert.ok(low.width*low.height<1202000);
 const menu=c.renderResolution({...config,menu:true,seeKart:true,soft:true,still:true,gpuScale:.5});
 assert.ok(menu.width*menu.height<=2805000&&menu.width>hd.width);
 const sw=c.renderResolution({...config,soft:true,softBudget:317000});assert.ok(sw.width*sw.height<=318000);
 console.log({ultra:[res.width,res.height],hd:[hd.width,hd.height],low:[low.width,low.height],software:[sw.width,sw.height]});
});
test('4096-high texture coordinates remain lossless in the packed Float32 geometry',()=>{
 const src=html.slice(html.indexOf('function decalCoord('),html.indexOf('function panelLoft('));
 const c=vm.createContext({clamp:(v,a,b)=>Math.max(a,Math.min(v,b))});vm.runInContext(src,c);
 for(let row=0;row<7;row++)for(const zone of ['side','nose','front'])for(const t of [0,.37,1])for(const cross of [0,.5,1]){
  const n=c.decalCoord(row,zone,t,cross,.3,1),val=Math.fround(n);
  assert.equal(val,n);assert.ok(n>=4&&n<2**24);let k=n-4;const nose=Math.floor(k/8388608);k%=8388608;
  assert.equal(nose,zone==='nose'?1:0);const x=k%2048,y=Math.floor(k/2048);
  assert.ok(y>=row*512&&y<(row+1)*512);assert.ok(zone==='side'?x<1024:zone==='nose'?x>=1024&&x<1536:x>=1536);
 }
 assert.match(html,/EXT_texture_filter_anisotropic/);assert.match(html,/livery-atlas\.png\?v=45/);
 assert.match(html,/UNPACK_PREMULTIPLY_ALPHA_WEBGL,true/);assert.match(html,/cv\.dataset\.liveries\]\.join/);
});
test('software flow also adapts, static garage/demo budgets remain stable and wall-clock EMA rejects tab suspension',()=>{
 const c=vm.createContext({max:Math.max,min:Math.min});
 vm.runInContext(html.slice(html.indexOf('function renderResolution('),html.indexOf('let lastStill=null;')),c);
 const config={width:844,height:390,dpr:3,menu:false,seeKart:false,soft:true,cinematic:false,ultra:false,softBudget:410000,gpuScale:1,demo:false,still:false};
 const a=c.renderResolution(config),b=c.renderResolution({...config,softBudget:145000});
 assert.ok(a.width*a.height>400000&&b.width*b.height<146000);
 assert.ok(c.renderResolution({...config,menu:true,softBudget:145000}).budget===410000);
 assert.equal(c.renderResolution({...config,demo:true,softBudget:145000}).budget,c.renderResolution({...config,demo:true}).budget);
 let slow=16.7,fast=16.7;for(let i=0;i<4;i++)slow=c.graphicsLoad(slow,250);for(let i=0;i<60;i++)fast=c.graphicsLoad(fast,1000/60);
 assert.ok(slow>210&&fast<17);assert.equal(c.graphicsLoad(35,4000),35);
 let budget=410000;for(let i=0;i<6;i++)budget=c.adaptSoftwareBudget(slow,false,false,budget);assert.equal(budget,145000);
 for(let i=0;i<20;i++)budget=c.adaptSoftwareBudget(fast,false,false,budget);assert.equal(budget,410000);
 assert.ok(c.adaptSoftwareBudget(36,false,false,200000)===200000);
 const max=c.renderResolution({...config,cinematic:true,ultra:true,maximum:true,softBudget:145000});
 assert.ok(max.budget>145000&&max.budget<207000);
});
