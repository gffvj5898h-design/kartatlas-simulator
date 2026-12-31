import {test} from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync as read} from 'node:fs';
import {createKart,getTrack,DT} from '../relay/kirov-physics.mjs';
const html=read('public/index.html','utf8'),ctx=vm.createContext({});vm.runInContext(read('public/replay-video.js','utf8'),ctx);const A=ctx.EkartReplayVideo;
const row=(t,lap=0,cut=0)=>[t,t,30,0,0,10,0,0,0,t,0,0,cut,lap,55,62,81,6,3200,0,0];
const flying={flying:true,valid:true},standing={flying:false,valid:true};
test('clean flying choice wins over faster standing or dirty video, with separately labeled raw fastest and tied earliest',()=>{
 const r=A.lapRecorder();r.add(row(0));r.complete(10,1,row(10),standing);assert.equal(r.choices().primary.lap,1);assert.equal(r.choices().primary.standing,true);assert.equal(r.bestClean(),null);
 r.add(row(16,1));r.complete(12,2,row(22,1),flying);assert.equal(r.choices().primary.lap,2);assert.equal(r.choices().alternate.lap,1);
 r.add(row(26,2,1));r.complete(8,3,row(30,2,1),flying);assert.equal(r.best().dirty,true);assert.equal(r.choices().primary.lap,2);assert.equal(r.choices().alternate.lap,3);
 r.add(row(35,3,1));r.complete(10,4,row(40,3,1),{flying:true,valid:false,reason:'boost'});assert.equal(r.bestClean().lap,2);
 r.add(row(44,4,1));r.complete(9,5,row(49,4,1),flying);assert.equal(r.bestClean().lap,5);assert.equal(r.bestClean().rows[0][0],40);assert.equal(r.bestClean().rows.at(-1)[0],49);
 r.add(row(52,5,1));r.complete(9,6,row(58,5,1),flying);assert.equal(r.bestClean().lap,5);
 r.add(row(60,6,1));r.complete(7,7,row(65,6,1),flying);assert.equal(r.choices().primary.lap,7);assert.equal(r.choices().alternate,null);
 r.reset();assert.equal(r.bestClean(),null);assert.equal(r.best(),null);
});
test('overflow does not substitute slower complete captures, dirty overflow does not invalidate existing clean best; rolling first can qualify',()=>{
 const r=A.lapRecorder(4);r.add(row(0));r.complete(4,1,row(4),flying);assert.equal(r.bestClean().lap,1);
 for(const t of [4.1,4.2,4.3,4.4,4.5])r.add(row(t,1,1));r.complete(3,2,row(7,1,1),flying);assert.equal(r.best(),null);assert.equal(r.bestClean().lap,1);
 for(const t of [7.1,7.2,7.3,7.4,7.5])r.add(row(t,2,1));r.complete(2,3,row(9,2,1),flying);assert.equal(r.bestClean(),null);
 r.add(row(10,3,1));r.complete(3,4,row(12,3,1),flying);assert.equal(r.bestClean(),null);assert.equal(r.choices().primary,null);
 r.add(row(12.5,4,1));r.complete(1,5,row(13,4,1),flying);assert.equal(r.choices().primary.lap,5);
});
test('actual capture hook captures eligibility before counter mutation, UI labels clean vs standing/return and hides online/active final controls',()=>{
 const recorder=A.lapRecorder(),elements=Object.fromEntries(['watchBest','watchFastest'].map(id=>[id,{hidden:true,textContent:''}]));let end=row(0);recorder.add(end);
 const sb={replayLapRecorder:recorder,replayLapPenalty:0,laps:[],rollingSession:null,onlineRace:false,penalty:0,boostUsed:false,limiterDisabled:()=>false,startSequence:{result:()=>({kind:'reaction'})},sample:()=>end,$:id=>elements[id],clock:n=>n.toFixed(3),finalRaceActive:()=>false};
 const src=html.slice(html.indexOf('function captureLapFilm('),html.indexOf('function setReplayVideoStatus('));vm.runInNewContext(src,sb);
 end=row(10);sb.captureLapFilm(10);sb.laps.push(10);sb.paintReplayChoices(true);assert.match(elements.watchBest.textContent,/Быстрейший со старта · 10\.000/);assert.equal(elements.watchFastest.hidden,true);
 end=row(22,1);sb.captureLapFilm(12);sb.laps.push(12);sb.paintReplayChoices(true);assert.match(elements.watchBest.textContent,/Лучший чистый с хода · 12\.000/);assert.match(elements.watchFastest.textContent,/Быстрейший со старта · 10\.000/);
 end=row(30,2,1);sb.penalty=2;sb.captureLapFilm(8);sb.laps.push(8);sb.paintReplayChoices(true);assert.match(elements.watchFastest.textContent,/возврат/);assert.equal(recorder.bestClean().lap,2);
 sb.finalRaceActive=()=>true;sb.paintReplayChoices(false);assert.ok(elements.watchBest.hidden&&elements.watchFastest.hidden);sb.onlineRace=true;sb.paintReplayChoices(true);assert.ok(elements.watchBest.hidden&&elements.watchFastest.hidden);
 assert.match(html,/captureLapFilm\(lapTime\);laps\.push\(lapTime\)/);assert.match(html,/replayLapPenalty=0;recTick=cut=0/);
});
test('real Kirov driving produces a complete clean flying replay bounded by actual 180Hz crossings',()=>{
 const q=getTrack('kirov'),p=q.at(0),kart=createKart({x:p[0],z:p[1],a:q.theta(0),p:0,dir:1},6,q,null),r=A.lapRecorder();
 const clamp=(v,a,b)=>Math.max(a,Math.min(b,v)),diff=a=>Math.atan2(Math.sin(a),Math.cos(a));let s=kart.snapshot(),input={},times=[];
 const frame=t=>[t,s.x,s.z,s.a,0,s.v,s.lateralSpeed??0,0,0,t-(times.at(-1)??0),0,s.progress,0,times.length,55,55,100,6,0,input.gas?1:0,input.brake?1:0];r.add(frame(0));
 for(let k=0;k<180*240&&s.progress<q.N*3;k++){
  if(k%9===0){const target=q.at(s.progress+Math.round((1.9+Math.max(0,s.v)*.18)/.18)),dist=Math.hypot(target[0]-s.x,target[1]-s.z),err=diff(Math.atan2(target[1]-s.z,target[0]-s.x)-s.a),turn=Math.atan(2*1.05*Math.sin(err)/Math.max(1,dist)),gain=1/(1+.012*Math.max(0,Math.abs(s.v)-4)**2),command=clamp(turn/(.51*gain),-1,1),slow=s.progress>q.N*2.35&&s.progress<q.N*2.44;input={steer:Math.sign(command)*(-.68+Math.sqrt(.68**2+1.28*Math.abs(command)))/.64,gas:s.v<(slow?2.8:3.7),brake:s.v>(slow?3.2:4.1),reverse:false};}
  kart.step(input);kart.locate();s=kart.snapshot();const t=(k+1)*DT,cross=s.progress>=(times.length+1)*q.N;
  if(k%6===5||cross)r.add(frame(t));if(cross){const elapsed=t-(times.at(-1)??0);r.complete(elapsed,times.length+1,frame(t),{flying:times.length>0,valid:true});times.push(t);}
 }
 assert.equal(s.wallImpacts,0);assert.equal(times.length,3);const b=r.bestClean();assert.equal(b.lap,2);assert.equal(b.rows[0][0],times[0]);assert.equal(b.rows.at(-1)[0],times[1]);assert.equal(b.seconds,times[1]-times[0]);assert.ok(b.rows.length>1500);console.log('actual clean replay',JSON.stringify({times,lap:b.lap,seconds:b.seconds,frames:b.rows.length}));
});
