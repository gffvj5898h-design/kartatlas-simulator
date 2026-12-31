import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync as read} from 'node:fs';
const html=read('public/index.html','utf8');
const start=html.indexOf('function writeChangedHudText('),end=html.indexOf('// Recompute clearances on layout changes only',start);
assert.ok(start>=0&&end>start);
const helpers=html.slice(start,end);
function harness(extra={}){
 const ctx=vm.createContext({Math,min:Math.min,state:'go',onlineRace:false,weekendSession:null,weekendLabels:{race:'Финал',qualifying:'Квалификация',practice:'Тренировка'},weekendApi:{stageLength:()=>3},weekendState:{},laps:[],race:false,activeRaceLaps:5,contactMode:false,demo:false,packPlace:()=>2,contactCount:6,progress:0,op:1,onlineMe:'p',onlinePlayers:[],onlineNetText:' · 20 мс',...extra});
 vm.runInContext(helpers+';this.label=raceLapHudText;this.write=writeChangedHudText;',ctx);return ctx;
}
test('lap HUD selects exact final label in every former branch without altering race state',()=>{
 const cases=[
 [{},false,'КРУГ 1'],
 [{race:true,laps:[22],progress:10,op:1},false,'КРУГ 2 / 5  ·  1 МЕСТО'],
 [{race:true,contactMode:true,laps:[22]},false,'КРУГ 2 / 5  ·  2 ИЗ 6'],
 [{race:true,contactMode:true,state:'replay'},false,'КРУГ 1 / 5  ·  ПОВТОР'],
 [{weekendSession:{phase:'race'},race:true,laps:[20]},false,'ФИНАЛ · 2 / 3 · 2 МЕСТО'],
 [{weekendSession:{phase:'qualifying'},race:true},false,'КВАЛИФИКАЦИЯ · 1 / 3 · БЕЗ КОНТАКТА'],
 [{onlineRace:true,race:true,weekendSession:{phase:'race'},laps:[20],onlinePlayers:[{id:'p',state:{progress:0}},{id:'r',state:{progress:5}}]},false,'КРУГ 2 / 3 · 2 ИЗ 2 · 20 мс'],
 [{onlineRace:true,authorityRace:true,onlinePlayers:[{id:'p',place:3},{id:'r',place:1}]},false,'КРУГ 1 / 3 · 3 ИЗ 2 · 20 мс'],
 [{state:'menu'},true,null],
 [{state:'paused',race:true},false,'КРУГ 1 / 5  ·  2 МЕСТО']
 ];
 for(const [extra,menu,expected] of cases){
  const c=harness(extra),before=JSON.stringify(c.laps);assert.equal(c.label(menu),expected);assert.equal(JSON.stringify(c.laps),before);
 }
});
test('unchanged online/solo/qualifying HUD emits one write per visible change, not per frame',()=>{
 let text='',writes=0;const node={get textContent(){return text},set textContent(v){writes++;text=v}};
 const c=harness({onlineRace:true,onlinePlayers:[{id:'p',state:{progress:0}},{id:'r',state:{progress:5}}]});
 for(let i=0;i<600;i++)c.write(node,c.label(false));
 assert.equal(writes,1);assert.equal(text,'КРУГ 1 / 3 · 2 ИЗ 2 · 20 мс');
 c.progress=8;
 for(let i=0;i<600;i++)c.write(node,c.label(false));
 assert.equal(writes,2);assert.equal(text,'КРУГ 1 / 3 · 1 ИЗ 2 · 20 мс');
 c.onlineRace=false;c.weekendSession={phase:'qualifying'};c.race=true;
 for(let i=0;i<600;i++)c.write(node,c.label(false));
 assert.equal(writes,3);assert.equal(text,'КВАЛИФИКАЦИЯ · 1 / 3 · БЕЗ КОНТАКТА');
 c.laps.push(24);for(let i=0;i<600;i++)c.write(node,c.label(false));assert.equal(writes,4);
 console.log('HUD simulated stable frames: 2400; actual lap label writes: '+writes+'; old online/weekend path: 4800 assignments');
});
test('production loop retains one HUD dispatch and every timing/start/replay hook',()=>{
 assert.match(html,/const lapHud=raceLapHudText\(menu\);if\(lapHud!==null\)writeChangedHudText\(\$\('lap'\),lapHud\);paintReplayVideo\(\);paintTimedPractice\(\);/);
 assert.match(html,/writeChangedHudText\(\$\('timer'\),clock\(/);
 assert.match(html,/writeChangedHudText\(\$\('notice'\),ready>0/);
 assert.match(html,/if\(typeof paintAuthorityGap==='function'\)paintAuthorityGap\(\);paintBoost\(\);drawStart\(performance.now\(\)\);requestAnimationFrame\(frame\)/);
});
