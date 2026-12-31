import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync as read} from 'node:fs';
const html=read('public/index.html','utf8');
const src=html.slice(html.indexOf('function paintOpticalLayer('),html.indexOf('function cinemaLights('));
function fixture(){
 const calls=[],fx={width:1920,height:1080,hidden:false},cv={dataset:{softwareReflection:'roughness'}};
 const env=vm.createContext({fx,cv,fxCtx:{clearRect(...x){calls.push(['clear',...x])}},cinemaLights(...x){calls.push(['paint',...x])},view:0,state:'go',cinematic:true,classic:false});
 vm.runInContext(src,env);
 return {env,fx,cv,calls,draw:e=>env.paintOpticalLayer(e,800,400,1,2,3,4,5,6)};
}
test('overhead view clears stale reflections once rather than clearing/reallocating 300 identical transparent frames',()=>{
 const f=fixture();f.env.view=2;
 for(let i=0;i<300;i++)f.draw('auto');
 assert.equal(f.fx.hidden,true);assert.equal(f.cv.dataset.softwareReflection,'none');
 assert.deepEqual(f.calls,[['clear',0,0,1920,1080]]);
 assert.equal(f.fx.width,1920);assert.equal(f.fx.height,1080);
 f.env.view=0;f.draw('auto');assert.equal(f.fx.hidden,false);assert.deepEqual(f.calls.at(-1),['paint',800,400,1,2,3,4,5,6]);
});
test('all previously active paths still paint every frame, previous empty paths clear only once',()=>{
 for(const state of ['go','menu','replay','paused','finish'])for(const view of [0,1,2,3])for(const cinematic of [true,false])for(const classic of [true,false])for(const effects of ['auto','off']){
  const f=fixture();Object.assign(f.env,{state,view,cinematic,classic});
  const oldActive=effects!=='off'&&!(view===2&&state!=='menu')&&(cinematic||!classic);
  f.draw(effects);f.draw(effects);f.draw(effects);
  assert.equal(f.calls.filter(c=>c[0]==='paint').length,oldActive?3:0);
  assert.equal(f.calls.filter(c=>c[0]==='clear').length,oldActive?0:1);
  assert.equal(f.fx.hidden,!oldActive);
 }
});
test('frame consumes same options, dimensions and camera; export still excludes hidden layer',()=>{
 assert.match(html,/paintOpticalLayer\(frameGfx.effects,w,h,X,height,Z,hd,pitch,zoom\);/);
 assert.match(html,/if\(!fx.hidden&&fx.width&&fx.height\)/);
});
