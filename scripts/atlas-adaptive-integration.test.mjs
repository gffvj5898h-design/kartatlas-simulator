import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync as read} from 'node:fs';
const html=read('public/index.html','utf8');
const declaration=html.match(/^let loadAvg=.*;$/m)?.[0];assert.ok(declaration);
const source=html.slice(html.indexOf('function adaptGraphics('),html.indexOf('// Render the empty hall first.'));
const block=html.slice(html.indexOf('const graphicsActive='),html.indexOf('brakeAura+=',html.indexOf('const graphicsActive=')));
function fixture(){const ctx=vm.createContext({max:Math.max,min:Math.min,cinematic:true,ultra:true,isMultilevel:false,view:0,frameGfx:{reflections:'off'},gl:{soft:false},capFps:30,state:'go',playing:true,demo:null,document:{hidden:false},replayVideoTask:null});
 vm.runInContext(declaration+'\n'+source+'\nfunction simulate(now,frameMs){'+block+'\nreturn {main:gpuScale,reflection:gpuReflectionScale,budget:softBudget,active:graphicsWasActive,lastDown:lastPerfDown}}',ctx);return ctx;}
test('executed Atlas render-loop adaptive block recovers quality without altering capture or demo analytics',()=>{
 const ctx=fixture();let t=0,q=ctx.simulate(0,0);
 for(;t<5000;){t+=60;q=ctx.simulate(t,60)}
 assert.ok(q.main<.75);const low=q.main;
 ctx.replayVideoTask={};for(let i=0;i<60;i++){t+=90;q=ctx.simulate(t,90)}assert.equal(q.active,false);assert.equal(q.main,low);
 ctx.replayVideoTask=null;for(let i=0;i<650;i++){t+=1000/30;q=ctx.simulate(t,1000/30)}assert.equal(q.main,1);
 ctx.demo={};q=ctx.simulate(t+10000,10000);assert.equal(q.active,false);assert.equal(q.main,1);
 assert.match(html,/window\.KartatlasClub\?\.tick\(frameMs\/1000\)/);
});
