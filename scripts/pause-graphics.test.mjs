import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync as read,existsSync} from 'node:fs';
const h=read('public/index.html','utf8');
const c=vm.createContext({max:Math.max,min:Math.min});
vm.runInContext(h.slice(h.indexOf('function normalizeGraphicsOptions('),h.indexOf('let graphicsOptions=')),c);
vm.runInContext(h.slice(h.indexOf('function renderResolution('),h.indexOf('let lastStill=null;')),c);
const normal=c.normalizeGraphicsOptions(null);
test('manual advanced choices normalize without persisting malformed values, casting does not overwrite the saved choices',()=>{
 const x=c.normalizeGraphicsOptions({scale:99,fps:'30',shadows:'detail',reflections:'high',airplay:true,aniso:'16',lod:'high',aa:'auto'});
 assert.equal(x.scale,'1');assert.equal(x.reflections,'high');assert.equal(x.fps,'30');assert.equal(x.shadows,'detail');assert.equal(x.aniso,'16');
 const cast=c.activeGraphicsOptions(x,false);assert.equal(cast.cast,true);assert.equal(cast.fps,30);assert.equal(cast.shadows,'basic');assert.equal(cast.reflections,'off');assert.equal(cast.effects,'off');assert.equal(cast.lod,'low');
 assert.equal(x.shadows,'detail');assert.equal(x.reflections,'high');
 assert.equal(c.activeGraphicsOptions(x,true).reflections,'high');assert.equal(c.activeGraphicsOptions(x,false,true).cast,false);
 assert.equal(c.normalizeGraphicsOptions({airplay:'true'}).airplay,false);
});
test('AirPlay caps rendering dimensions and adapts below the limit, manual scale preserves aspect',()=>{
 for(const [w,h,dpr] of [[844,390,3],[932,430,3],[1363,936,2],[390,844,3],[1920,1080,1]]){
  const cfg={width:w,height:h,dpr,menu:false,seeKart:false,soft:false,cinematic:true,ultra:true,maximum:true,softBudget:525000,gpuScale:1,demo:false};
  const base=c.renderResolution(cfg),cast=c.renderResolution({...cfg,cast:true}),down=c.renderResolution({...cfg,cast:true,gpuScale:.5}),scaled=c.renderResolution({...cfg,renderScale:.7});
  assert.ok(Math.max(cast.width,cast.height)<=1280&&Math.min(cast.width,cast.height)<=720);
  assert.ok(down.width*down.height<=cast.width*cast.height*.26);
  assert.ok(scaled.width*scaled.height<base.width*base.height*.51);
  assert.ok(Math.abs(cast.width/cast.height-w/h)<.01);
 }
 const cfg={width:844,height:390,dpr:3,menu:true,seeKart:true,soft:false,cinematic:true,ultra:true,maximum:true,softBudget:525000,gpuScale:1,demo:false};
 assert.ok(c.renderResolution(cfg).width>1280);
});
test('shared real controls move rather than cloning; resume returns settings and never starts a fresh race',()=>{
 const end=h.slice(h.indexOf('function showPauseSettings('),h.indexOf('function stop('));
 assert.match(end,/pauseSettingsMount'\)\.appendChild\(setup\)/);
 assert.match(end,/menu-settings'\)\.insertBefore\(setup/);
 assert.match(end,/selectSettingsSection\(1\)/);
 const resume=h.slice(h.indexOf('function resume(){'),h.indexOf('function resume(){')+660);
 assert.match(resume,/showPauseSettings\(false,false\)/);assert.match(resume,/startSequence\.resume\(prev\)/);assert.doesNotMatch(resume,/\bstart\(\)/);
 for(const id of ['gfxScale','gfxFps','gfxShadows','gfxReflections','gfxEffects','gfxLOD','gfxAniso','gfxAA','gfxAirplay','setup','response','audio'])assert.equal((h.match(new RegExp(' id="'+id+'"','g'))||[]).length,1,id);
 assert.match(h,/if\(end\.dataset\.settings==='true'\)showPauseSettings\(false\)/);
 assert.match(h,/capFps=!onlineRace/);assert.match(h,/while\(accumulator>=1\/180&&state==="go"\)/);
});
test('cover is native cached track render and replaces only the entrance illustration',()=>{
 assert.ok(existsSync('public/welcome-dam75-kirov.webp'));
 assert.match(h,/id="welcomeHero"[^>]+welcome-dam75-kirov\.webp/);
 assert.doesNotMatch(h,/<svg class="circuit"/);
 assert.match(read('public/sw.js','utf8'),/welcome-dam75-kirov\.webp/);
 assert.match(h,/id="welcomeGo"/);assert.match(h,/id="welcomeProfileToggle"/);
});
