import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const window={};
const html=readFileSync('public/index.html','utf8');
vm.runInNewContext(readFileSync('public/start-lights.js','utf8'),{window});
const {create,penalty}=window.EkartStartLights;
const plain=v=>JSON.parse(JSON.stringify(v));
test('five red lights lead to a randomized hold; actual displayed green controls timing',()=>{
 const slow=create(()=>1),fast=create(()=>0);
 for(const x of [slow,fast])x.reset(200);
 assert.equal(fast.snapshot(200).count,1);
 assert.equal(fast.snapshot(200+430).count,2);
 assert.equal(fast.snapshot(200+1720).count,5);
 assert.equal(fast.advance(2469),false);
 assert.equal(slow.advance(2470),false);
 // Simulate a delayed rendering frame. Time is measured from that frame, not the due time.
 assert.equal(fast.advance(2600),true);
 assert.equal(fast.input(2650,'brake'),false);
 assert.equal(fast.input(2717,'gas'),true);
 assert.deepEqual(plain(fast.result()),{kind:'reaction',ms:117});
 assert.equal(fast.input(2920,'gas'),false);
 assert.deepEqual(plain(fast.snapshot(2800)),{phase:'reaction',count:5,ms:117});
 assert.equal(fast.snapshot(5100).phase,'hidden');
 assert.equal(slow.advance(3220),true);
});
test('gas before visible green is a false start even when released; no fabricated reaction',()=>{
 for(const key of ['gas','reverse']){
  const x=create(()=>0);x.reset(0);
  assert.equal(x.input(500,'brake'),false);
  assert.equal(x.input(680,key),true);
  assert.equal(x.snapshot(1000).phase,'jump');
  assert.equal(x.advance(2270),true);
  assert.equal(x.input(2530,'gas'),false);
  assert.equal(x.snapshot(2600).phase,'penalty');
  assert.deepEqual(plain(x.result()),{kind:'false'});assert.equal(penalty,2);
 }
});
test('pausing freezes reds; pausing before reaction invalidates the measurement, restart clears it',()=>{
 const x=create(()=>0);x.reset(100);
 x.pause(800);assert.equal(x.snapshot(4100).phase,'hidden');
 assert.equal(x.advance(4100),false);x.resume(4100);
 assert.equal(x.advance(5669),false);assert.equal(x.advance(5670),true);
 x.pause(5680);x.resume(7600);
 assert.equal(x.input(7700,'gas'),false);assert.equal(x.result().kind,'interrupted');
 x.reset(8000);assert.equal(x.result(),null);assert.equal(x.snapshot(8000).phase,'red');
 x.clear();assert.equal(x.snapshot(8100).phase,'hidden');
});
test('runtime connects keyboard and touch, locks both traction directions, and reports at finish',()=>{
 assert.match(html,/if\(!driveInputOpen\(\)\)return;const k=codes\[e.code\];if\(!e.repeat\)\{if\(!keys\[k\]\)startInput\(k\);keys\[k\]=1\}/);
 assert.match(html,/b\.classList\.add\('down'\);startInput\(key\)/);
 assert.match(html,/startTractionLock>0\?0:gas\?\(tune&&tuningApi\?tuningApi.motor\(tune,motorForce,speed\):motorForce\(speed\)\)/);
 assert.match(html,/startTractionLock=max\(0,startTractionLock-dt\)/);
 assert.match(html,/startTractionLock=window\.EkartStartLights\.penalty/);
 assert.match(html,/\+launchSummary\(\)/);
 assert.doesNotMatch(html,/Math\.ceil\(ready\)/);
});
