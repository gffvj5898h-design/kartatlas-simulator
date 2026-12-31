import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const js=readFileSync('public/online.js','utf8');
test('irregular server packet timestamps interpolate at buffered time, heading wraps and stale kart disappears',()=>{
 const code=js.slice(js.indexOf('function positions('),js.indexOf("window.addEventListener('offline'"));
 const c=vm.createContext({Date:{now:()=>2000},id:'me',offset:0,latency:100,snapshot:[{id:'p',slot:4,state:{},stateAt:1900,lastSeen:2000,samples:[{t:1200,x:0,z:0,a:3.1,height:0},{t:1500,x:3,z:0,a:-3.1,height:0},{t:1900,x:7,z:2,a:-3,height:0,speed:10}]},{id:'finished',finishAt:1900,state:{},stateAt:1900},{id:'stale',state:{},stateAt:-10000}]});
 vm.runInContext(code,c);
 const out=vm.runInContext('positions(0)',c);
 assert.equal(out.length,1);assert.equal(out[0][5],4);
 // target=1480ms, sample between 1200 and 1500
 assert.ok(Math.abs(out[0][0]-2.8)<.001);assert.ok(Math.abs(out[0][2])>3);
 const late=vm.runInContext("Date.now=()=>3000;positions(0)",c);
 assert.ok(late[0][0]>=7&&late[0][0]<=8.8+1e-8);
});
test('cadence is bounded by poll send times and polls final state promptly until acknowledged',()=>{
 assert.match(js,/interval\(\)-\(performance.now\(\)-lastPoll\)/);
 assert.match(js,/pending.lap!==3\|\|!room.players.some/);
 assert.match(js,/pollBackoff=400/);
});

test('online visibility clears input without leaving, wall-clock laps include background time',()=>{
 const html=readFileSync('public/index.html','utf8');
 const start=html.indexOf('document.onvisibilitychange=()=>{');const block=html.slice(start,html.indexOf("addEventListener('pagehide'",start));
 // Execute the actual visibility handler in isolation, including the new replay branch.
 const calls=[];const c=vm.createContext({document:{hidden:true},onlineRace:true,state:'go',onlineHidden:false,onlineInterrupted:false,prev:0,accumulator:4,performance:{now:()=>123},interruptDriveInput:()=>calls.push('interrupt'),drawStart:()=>calls.push('drawStart'),stop:()=>calls.push('stop'),replayVideoTask:{},cancelReplayVideo:()=>calls.push('cancelVideo'),runReplay:v=>calls.push('play:'+v)});
 vm.runInContext(block,c);vm.runInContext('document.onvisibilitychange()',c);
 assert.equal(c.onlineHidden,true);assert.equal(c.onlineInterrupted,true);assert.deepEqual(calls,['interrupt']);
 calls.length=0;vm.runInContext('document.hidden=false;document.onvisibilitychange()',c);
 assert.equal(c.onlineHidden,false);assert.equal(c.prev,123);assert.equal(c.accumulator,0);assert.deepEqual(calls,['interrupt','drawStart']);
 calls.length=0;vm.runInContext("onlineRace=false;document.hidden=true;state='go';document.onvisibilitychange()",c);assert.deepEqual(calls,['stop','interrupt']);
 calls.length=0;vm.runInContext("state='replay';document.onvisibilitychange()",c);assert.deepEqual(calls,['cancelVideo','play:false','interrupt']);
 assert.match(html,/state==='go'&&!onlineHidden/);
 assert.match(html,/lapTime=onlineRace\?Math.max\(0,\(Date.now\(\)-onlineLapWallStart\)\/1000\):t/);
});
