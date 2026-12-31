import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const html=readFileSync('public/index.html','utf8');
const read=(key,end)=>html.slice(html.indexOf(key),html.indexOf(end,html.indexOf(key)));
const context=vm.createContext({C:Math.cos,S:Math.sin,max:Math.max,abs:Math.abs,floor:Math.floor});
vm.runInContext(read('const clock=n=>','\n')+'\n'+read('function recentLapData','function renderRecentLaps')+read('function wheelProjection','function positionSeatDash'),context);
const go=code=>JSON.parse(vm.runInContext('JSON.stringify('+code+')',context));
test('latest five laps compare with individually preceding laps including one outside the visible five',()=>{
 const rows=go('recentLapData([24,23,22.95,23.2,22,22,21.5])');
 assert.deepEqual(rows.map(x=>[x.lap,x.trend,x.delta]),[[7,'faster','−0,500'],[6,'even','0,000'],[5,'faster','−1,200'],[4,'slower','+0,250'],[3,'faster','−0,050']]);
 assert.equal(go('recentLapData([24])')[0].delta,'—');
 assert.deepEqual(go('recentLapData([])'),[]);
});
test('shaft center stays fixed at all wheel angles, including hub depth',()=>{
 for(const z of [-49,0,22,29])for(const a of [-.8,-.4,0,.4,.8]){
  assert.deepEqual(go('wheelProjection('+a+')(0,0,'+z+')'),go('wheelProjection(0)(0,0,'+z+')'));
 }
 assert.notDeepEqual(go('wheelProjection(.7)(100,0,0)'),go('wheelProjection(0)(100,0,0)'));
 assert.doesNotMatch(html,/clamp\(-yaw\*3\.1|tiltX=clamp\(yaw/);
 assert.doesNotMatch(html,/id="powerLabel"/);
});
