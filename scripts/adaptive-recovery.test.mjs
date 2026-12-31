import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync as read} from 'node:fs';
const html=read('public/index.html','utf8'),ctx=vm.createContext({max:Math.max,min:Math.min});
vm.runInContext(html.slice(html.indexOf('function adaptGraphics('),html.indexOf('// Render the empty hall first.')),ctx);
const step=(q,load,now,opts={})=>ctx.adaptiveQualityStep({...q,load,now,cinematic:true,ultra:true,hasMirror:false,soft:false,target:30,...opts});
const initial={main:1,reflection:1,budget:525000,lastDown:-Infinity};
test('AirPlay / 30 cap: downshift during real overload, stable target restores previously unrecoverable quality after cooldown',()=>{
 let q=initial;
 for(let i=1;i<=5;i++)q=step(q,60,i*1000);
 assert.ok(q.main<.65);const floor=q.main;
 for(let i=6;i<9;i++)q=step(q,1000/30,i*1000);
 assert.equal(q.main,floor);
 for(let i=9;i<=25;i++)q=step(q,1000/30,i*1000);
 assert.equal(q.main,1);
 // Original capped algorithm cannot meet a below-91% threshold on a 30 FPS cap.
 let old=floor;for(let i=0;i<17;i++)if(1000/30<1000/30*.91)old=Math.min(1,old+.035);
 assert.equal(old,floor);console.log({loadOverMs:60,target:30,before:floor,oldRecovery:old,newRecovery:q.main});
});
test('explicit Low mirror degrades actual main buffer on first bad window; High in Flow still adjusts reflection first',()=>{
 const low=ctx.adaptiveMirrorEnabled(false,0,true,'low'),high=ctx.adaptiveMirrorEnabled(false,0,false,'high');
 assert.equal(low,false);assert.equal(high,true);
 assert.equal(ctx.adaptiveMirrorEnabled(true,0,true,'high'),false);
 assert.equal(ctx.adaptiveMirrorEnabled(false,2,true,'high'),false);
 let q=step(initial,55,1000,{hasMirror:low});assert.equal(q.main,.92);assert.equal(q.reflection,1);
 q=step(initial,55,1000,{hasMirror:high});assert.equal(q.main,1);assert.equal(q.reflection,.85);
});
test('software 60 FPS setting actually reduces budget at 30ms; stable target can recover after cooldown',()=>{
 let q=step(initial,30,1000,{soft:true,target:60});
 assert.ok(q.budget<initial.budget);const b=q.budget;
 q=step(q,1000/60,3000,{soft:true,target:60});assert.equal(q.budget,b);
 q=step(q,1000/60,5000,{soft:true,target:60});assert.ok(q.budget>b);
});
test('capped non-multiple display cadence is measured from elapsed time / delivered frames; video export does not resize adaptively',()=>{
 const f=vm.runInNewContext(html.slice(html.indexOf('function allowCappedFrame('),html.indexOf('function frame(now)'))+';allowCappedFrame');
 for(const [hz,cap] of [[90,60],[144,60],[60,30]]){
  const g={cap:0,due:0,last:0},ts=[];
  for(let i=0;i<hz*10;i++){let t=i*1000/hz;if(f(t,cap,g))ts.push(t);}
  let mean=0;for(let i=1;i<ts.length;i++)mean+=ts[i]-ts[i-1];mean/=ts.length-1;
  assert.ok(Math.abs(mean-1000/cap)<.15);
  const old=ctx.graphicsLoad;let weighted=1000/cap;for(let i=1;i<ts.length;i++)weighted=old(weighted,ts[i]-ts[i-1]);
  console.log({hz,cap,mean,oldWeighted:weighted});
 }
 assert.match(html,/perfWindowMs\/perfWindowFrames/);
 assert.match(html,/const graphicsActive=.*&&!replayVideoTask/);
});
