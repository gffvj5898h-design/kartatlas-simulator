import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const h=readFileSync('public/index.html','utf8');
const a=h.indexOf('function allowCappedFrame('),b=h.indexOf('function frame(now)',a);
assert.ok(a>0&&b>a);
const f=vm.runInNewContext(h.slice(a,b)+';allowCappedFrame');
const gate=()=>({cap:0,due:0,last:0});
function run(display,cap,duration=120000){
 const times=Array.from({length:Math.floor(duration*display/1000)},(_,i)=>i*1000/display);
 let prev=-500,old=[],next=[],g=gate();
 for(const now of times){if(now-prev>=1000/cap-2){old.push(now);prev=now;}if(f(now,cap,g))next.push(now)}
 return {old,next,secs:duration/1000};
}
test('phase scheduler holds requested average without reducing already compatible rates',()=>{
 for(const [display,cap] of [[60,30],[120,30],[120,60],[90,30],[90,60],[59.94,30],[59.94,60],[144,60]]){
  const r=run(display,cap),n=r.next.length/r.secs,o=r.old.length/r.secs;
  assert.ok(Math.abs(n-Math.min(display,cap))<.2,JSON.stringify({display,cap,n,o}));
  assert.ok(r.next.every((now,i)=>!i||now-r.next[i-1]>1000/cap*.5999));
  console.log({display,cap,oldFps:o,newFps:n});
 }
 const r=run(90,60);assert.ok(r.next.length>r.old.length*1.3);
});
test('caps reset on mode change or pause, never chase missed frames after suspension',()=>{
 const g=gate();
 assert.equal(f(0,30,g),true);assert.equal(f(10,30,g),false);
 assert.equal(f(4000,30,g),true);assert.equal(f(4001,30,g),false);assert.equal(f(4033,30,g),true);
 assert.equal(f(4040,0,g),true);assert.equal(f(4041,0,g),true);
 assert.equal(f(4042,60,g),true);assert.equal(f(4045,60,g),false);
 assert.equal(f(1,30,g),true);assert.equal(f(2,30,g),false);
});
test('jittered 120 Hz timestamps maintain 30 FPS average without close duplicates',()=>{
 const g=gate(),accepted=[];let t=0;
 for(let i=0;i<12000;i++){t+=1000/120+Math.sin(i*2.718)*1.3;if(f(t,30,g))accepted.push(t)}
 assert.ok(Math.abs(accepted.length/(t/1000)-30)<.2);
 assert.ok(accepted.every((x,i)=>!i||x-accepted[i-1]>=20));
 assert.match(h,/!allowCappedFrame\(now,!onlineRace&&!replayVideoTask\?capFps:0,renderPacing\)/);
 assert.match(h,/while\(accumulator>=1\/180&&state==="go"\)/);
});
