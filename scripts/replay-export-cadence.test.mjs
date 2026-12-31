import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const ctx=vm.createContext({});vm.runInContext(readFileSync('public/replay-video.js','utf8'),ctx);
const api=ctx.EkartReplayVideo;
test('30Hz export retains phase on 75, 90, 120 and 144Hz display refreshes',()=>{
 const results={};
 for(const hz of [60,75,90,120,144]){
  const c=api.exportClock(10);c.begin(1000);
  for(let i=1;i<=hz*10;i++){const now=1000+i*1000/hz;assert.equal(c.sample(now).interrupted,false);}
  results[hz]=c.count();assert.equal(c.count(),301,'refresh '+hz);
  assert.equal(c.position(11000),10);
 }
 console.log(results);
});
test('irregular display frames skip missed slots, not seconds; stall detection still uses actual capture',()=>{
 const c=api.exportClock(8);c.begin(100);
 assert.equal(c.sample(145).draw,true);
 assert.equal(c.sample(157).draw,false);
 assert.equal(c.sample(200).draw,true);
 assert.equal(c.count(),3);
 assert.equal(c.sample(205).draw,false);
 assert.equal(c.sample(600).draw,true);
 assert.equal(c.count(),4);
 assert.equal(c.position(600),.5);
 assert.equal(c.sample(2110).interrupted,true);
 assert.equal(c.count(),4);
});
