import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync as read} from 'node:fs';
const html=read('public/index.html','utf8');
const env=vm.createContext({});
vm.runInContext(html.slice(html.indexOf('function opticalLayerSize('),html.indexOf('function cinemaLights(')),env);
const fit=env.opticalLayerSize;
test('unloaded high quality and render exports preserve the exact original overlay',()=>{
 for(const r of [.28,.35,.36,.5])for(const [w,h] of [[844,390],[1920,1080],[390,844]]){
  const orig=fit(w,h,r,w*2,h*2,true);
  assert.equal(orig.width,Math.round(w*r));assert.equal(orig.height,Math.round(h*r));assert.equal(orig.factor,1);
  const exportSize=fit(w,h,r,300,150,false);assert.equal(exportSize.width,orig.width);assert.equal(exportSize.height,orig.height);assert.equal(exportSize.factor,1);
 }
});
test('overloaded 4K screen secondary canvas shrinks with scene, not CSS viewport',()=>{
 const rows=[];
 for(const [cssW,cssH,reduce,sceneW,sceneH] of [[3840,2160,.35,508,286],[3840,2160,.5,960,540],[844,390,.35,360,166],[1920,1080,.36,640,360]]){
  const base=fit(cssW,cssH,reduce,sceneW,sceneH,false),q=fit(cssW,cssH,reduce,sceneW,sceneH,true);
  assert.ok(q.width*q.height<=Math.max(1,Math.floor(sceneW*sceneH*.65)));
  assert.ok(q.width<=base.width&&q.height<=base.height);
  assert.ok(Math.abs(q.width/base.width-q.height/base.height)<.005);
  rows.push({css:[cssW,cssH],scene:[sceneW,sceneH],oldPixels:base.width*base.height,newPixels:q.width*q.height,reduction:1-q.width*q.height/(base.width*base.height)});
 }
 assert.ok(rows[0].reduction>.9);console.log(rows);
});
test('actual render scales all filter radii and keeps depth-mask perspective, capture and menu exempt',()=>{
 assert.match(html,/opticalLayerSize\(lensEdit\?cv.clientWidth:innerWidth,lensEdit\?cv.clientHeight:innerHeight,reduction,w,h,!lensEdit&&state!=='menu'&&!replayVideoTask\)/);
 assert.match(html,/softReflectionFinish\(F\/opticalScale/);
 assert.match(html,/gl\.floorMaskRuns\(ww,hh,F,sp,cp,Y/);
 assert.match(html,/clamp\(rad\*F\/d,3\*opticalScale/);
 assert.match(html,/fx\.width=ww;fx\.height=hh/);
});
