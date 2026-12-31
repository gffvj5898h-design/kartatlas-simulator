import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync as read} from 'node:fs';
import {createKart,getTrack,DT} from '../relay/kirov-physics.mjs';
const sandbox={window:{}};vm.runInNewContext(read('public/tires.js','utf8'),sandbox);
const {rivalTargets,rivalMix,create}=sandbox.window.EkartRubber;
const listener={x:0,z:0,y:0,a:0,v:0,side:0};
const car=(id,x,z,v=10,y=0,a=0)=>({id,x,z,y,a,v,side:0});
test('driver-oriented panning, bounded distance/deck attenuation, actual Doppler, no idle or stale source',()=>{
 const right=rivalTargets(listener,car('r',1,3)),left=rivalTargets(listener,car('l',1,-3));
 assert.ok(right.pan>.9&&left.pan<-.9);assert.equal(right.gain[0],left.gain[0]);
 assert.ok(rivalTargets({...listener,a:Math.PI},car('r',1,3)).pan<-.9);
 const approaching=rivalTargets(listener,car('a',3,0,10,0,Math.PI)),leaving=rivalTargets(listener,car('b',3,0,10,0,0));
 assert.ok(approaching.pitch[0]>leaving.pitch[0]);
 assert.ok(approaching.pitch[0]/leaving.pitch[0]<1.1);
 const near=rivalTargets(listener,car('n',2,0)),far=rivalTargets(listener,car('f',12,0)),deck=rivalTargets(listener,car('d',2,0,10,3.2));
 assert.ok(near.gain[0]>8*far.gain[0]);assert.ok(deck.gain[0]<near.gain[0]*.2);assert.ok(deck.cutoff<near.cutoff);
 for(const x of [car('stop',2,0,0),car('far',19,0),{...car('stale',2,0),fresh:false},{...car('end',2,0),finished:true},{...car('bad',2,0),v:NaN}])assert.equal(rivalTargets(listener,x),null);
 assert.deepEqual(Array.from(rivalMix(listener,[car('4',10,0),car('2',3,0),car('1',2,0),car('3',5,0)]),r=>r.id),['1','2','3']);
});
test('fixed reusable three-voice graph, slot identity across order swaps, mono fallback and mute cancellation',()=>{
 const param=()=>({value:0,events:[],setTargetAtTime(v,t,tc){this.events.push({v,t,tc})},cancelScheduledValues(t){this.events.push({cancel:t})}});
 const simple=()=>({connect(){},start(){}});
 const run=stereo=>{
  const gains=[],oscillators=[],pans=[],filters=[];
  const ac={sampleRate:4000,currentTime:1,state:'running',destination:{},
   createBuffer:(n,size)=>({getChannelData:()=>new Float32Array(size)}),createBufferSource:simple,
   createBiquadFilter:()=>{const n={...simple(),frequency:param(),Q:param()};filters.push(n);return n},
   createGain:()=>{const n={...simple(),gain:param()};gains.push(n);return n},
   createOscillator:()=>{const n={...simple(),frequency:param()};oscillators.push(n);return n},
   createDynamicsCompressor:()=>({...simple(),threshold:param(),knee:param(),ratio:param(),attack:param(),release:param()})};
  if(stereo)ac.createStereoPanner=()=>{const n={...simple(),pan:param()};pans.push(n);return n};
  const graph=create(ac),update=(t,rs)=>{ac.currentTime=t/1000;graph.update(t,7,[0,0,0],[0,0,0],100,{wheel:7,force:200},listener,rs)};
  update(1000,[]);assert.equal(oscillators.length,3);const count=gains.length;
  update(1040,[car('left',2,-1),car('right',3,1),car('ahead',5,0),car('far',14,0)]);
  assert.equal(oscillators.length,9);assert.equal(gains.length,count+6);
  assert.equal(pans.length,stereo?4:0);assert.ok(gains.slice(-6).every(g=>g.gain.events.at(-1).v>0));
  const channels=gains.slice(-6).map(g=>g.gain.events.filter(e=>e.cancel!==undefined).length);
  update(1080,[car('right',1,.5),car('left',3,-1),car('ahead',6,0)]);
  assert.equal(oscillators.length,9);assert.deepEqual(gains.slice(-6).map(g=>g.gain.events.filter(e=>e.cancel!==undefined).length),channels);
  update(1120,[{...car('right',1,.5),fresh:false},car('ahead',6,0)]);
  assert.equal(gains.slice(-6).filter(g=>g.gain.events.at(-1).v===0).length,4);
  graph.silence();assert.ok(gains.slice(-6).every(g=>g.gain.events.at(-1).v===0));assert.ok(gains.slice(0,7).every(g=>g.gain.events.at(-1).v===0));
  update(1160,[]);assert.ok(gains.slice(-6).every(g=>g.gain.events.at(-1).v===0));assert.equal(oscillators.length,9);
 };
 run(false);run(true);
});
test('production adapter uses live bot kinematics, filtered fresh remote poses and no fake replay sources',()=>{
 const h=read('public/index.html','utf8'),from=h.indexOf('function raceAudioSources('),to=h.indexOf("document.addEventListener('visibilitychange'",from);
 let calls=[],mutes=0;
 const sb={motor:{hp:9},onlineRace:false,pack:[{index:0,x:2,z:3,course:.3,p:4,speed:5,side:.4,laneMotion:.2,finish:0},{index:1,finish:3}],levelAt:p=>p*.1,dir:1,race:true,op:4,N:1000,os:8,demo:false,skidAudio:{update(...args){calls.push(args)}},state:'go',ready:0,document:{hidden:false},onlineHidden:false,onlineConnectionFrozen:false,$:()=>({classList:{contains:()=>false}}),raceAudioRunning:false,silenceTires:()=>{mutes++;sb.raceAudioRunning=false},tyreFront:[0,0,0],tyreRear:[0,0,0],fronts:{temp:23},rears:{temp:55},conditions:{trackGrip:100},v:7,braking:false,driveDemand:300,x:0,z:0,a:0,lateralSpeed:0,driverHeight:()=>0};
 vm.runInNewContext(h.slice(from,to),sb);
 let out=vm.runInNewContext('raceAudioSources([],null,true)',sb);assert.equal(out.length,1);assert.equal(out[0].v,5);assert.ok(Math.abs(out[0].side-.6)<1e-10);
 sb.isMultilevel=false;sb.steer=.17;sb.onlineRace=true;sb.field=[Object.assign([1,2,3,0,0,2],{audio:{v:9,side:.2,fresh:true}}),Object.assign([2,4,0,0,0,3],{audio:{v:10,side:0,fresh:false}})];
 out=vm.runInNewContext('raceAudioSources(field,null,true)',sb);assert.equal(out.length,1);assert.equal(out[0].id,'online-2');assert.equal(out[0].v,9);
 vm.runInNewContext('updateTires(30,7,raceAudioSources(field,null,true))',sb);assert.equal(calls.length,1);assert.equal(calls[0][7].length,1);assert.equal(calls[0][5].steer,.17);assert.equal(calls[0][5].frontTemp,23);assert.equal(calls[0][5].rearTemp,55);
 sb.onlineConnectionFrozen=true;vm.runInNewContext('updateTires(60,7,[]);updateTires(90,7,[])',sb);assert.equal(mutes,1);assert.equal(calls.length,1);
 assert.match(h,/state==='go'&&!ready&&!onlineHidden&&!onlineConnectionFrozen/);
 assert.match(read('public/authority-client.js','utf8'),/if\(withAudio\)pose\.audio=\{v:r\.v,side:r\.lateralSpeed,fresh:connected&&now\(\)-distinctRecv<=650\}/);
 assert.match(read('public/online.js','utf8'),/if\(withAudio\)pose\.audio=\{v,side:0,fresh:Date\.now\(\)\+offset-\(p\.stateAt\?\?0\)<=1600\}/);
});
test('two actual Kirov model karts give changing audible relative motor positions during a controlled run',()=>{
 const q=getTrack('kirov'),clamp=(v,a,b)=>Math.max(a,Math.min(b,v)),diff=a=>Math.atan2(Math.sin(a),Math.cos(a));
 const make=(offset)=>{const p=q.at(offset);return createKart({x:p[0],z:p[1],a:q.theta(offset),p:offset,dir:1},6,q,null)};
 const player=make(0),bot=make(40);
 function command(s,goal){const target=q.at(s.progress+Math.round((1.9+Math.max(0,s.v)*.18)/.18)),dist=Math.hypot(target[0]-s.x,target[1]-s.z),err=diff(Math.atan2(target[1]-s.z,target[0]-s.x)-s.a),turn=Math.atan(2*1.05*Math.sin(err)/Math.max(1,dist)),gain=1/(1+.012*Math.max(0,Math.abs(s.v)-4)**2),c=clamp(turn/(.51*gain),-1,1);return {steer:Math.sign(c)*(-.68+Math.sqrt(.68**2+1.28*Math.abs(c)))/.64,gas:s.v<goal,brake:s.v>goal+.4,reverse:false}}
 const sample=(s)=>({x:s.x,z:s.z,a:s.a,y:0,v:s.v,side:s.lateralSpeed??0});
 let a=player.snapshot(),b=bot.snapshot(),pa,bi,results=[];
 for(let step=0;step<180*5;step++){
  if(step%9===0){pa=command(a,3.8);bi=command(b,2.7);}
  player.step(pa);player.locate();bot.step(bi);bot.locate();a=player.snapshot();b=bot.snapshot();
  if(step%18===0){const r=rivalTargets(sample(a),{id:'controlled-rival',...sample(b)});if(r)results.push(r);}
 }
 assert.equal(a.wallImpacts,0);assert.equal(b.wallImpacts,0);assert.ok(results.length>35);assert.ok(Math.min(...results.map(r=>r.distance))>1.3);assert.ok(Math.max(...results.map(r=>r.gain[0]))>3*Math.min(...results.map(r=>r.gain[0])));
 const out={sampleCount:results.length,minDistance:Math.min(...results.map(r=>r.distance)),maxDistance:Math.max(...results.map(r=>r.distance)),minGain:Math.min(...results.map(r=>r.gain[0])),maxGain:Math.max(...results.map(r=>r.gain[0])),pan:[Math.min(...results.map(r=>r.pan)),Math.max(...results.map(r=>r.pan))],pitch:[Math.min(...results.map(r=>r.pitch[0])),Math.max(...results.map(r=>r.pitch[0]))]};
 console.log('actual controller SFX targets',JSON.stringify(out));
});
test('legacy ghost snapshots append audio only on request, interpolate speed and mark stale independently of visible kart',()=>{
 const js=read('public/online.js','utf8'),code=js.slice(js.indexOf('function positions('),js.indexOf("window.addEventListener('offline'"));
 const c=vm.createContext({Date:{now:()=>2000},id:'me',offset:0,latency:100,snapshot:[{id:'p',slot:4,state:{speed:10},stateAt:1900,lastSeen:2000,samples:[{t:1200,x:0,z:0,a:3.1,height:0,speed:2},{t:1500,x:3,z:0,a:-3.1,height:0,speed:8},{t:1900,x:7,z:2,a:-3,height:0,speed:10}]}]});
 vm.runInContext(code,c);const plain=vm.runInContext('positions(0)[0]',c),audio=vm.runInContext('positions(0,true)[0]',c);
 assert.equal(plain.audio,undefined);assert.deepEqual(Array.from(plain),Array.from(audio));assert.ok(Math.abs(audio.audio.v-7.6)<1e-8);assert.equal(audio.audio.fresh,true);
 const stale=vm.runInContext('Date.now=()=>3600;positions(0,true)[0]',c);assert.equal(stale.audio.fresh,false);
});
test('authority snapshot client adds observed interpolated v and side only on demand; no new packets or protocol',()=>{
 const js=read('public/authority-client.js','utf8'),root={};vm.runInNewContext(js,{window:root,URL,setTimeout,clearTimeout});
 class FakeSocket{static last;constructor(){FakeSocket.last=this;this.readyState=0;this.listeners={};this.sent=[]}addEventListener(k,f){(this.listeners[k]??=[]).push(f)}emit(k,v={}){for(const f of this.listeners[k]??[])f(v)}open(){this.readyState=1;this.emit('open')}send(s){this.sent.push(s)}message(m){this.emit('message',{data:JSON.stringify(m)})}close(){this.readyState=3}}
 let t=1000;const api=root.EkartAuthorityClient.create('ws://127.0.0.1:8080/race-v1',{Socket:FakeSocket,now:()=>t,storage:{getItem(){return null},setItem(){},removeItem(){}}});const P=root.EkartAuthorityClient.PROTOCOL;
 const mk=(stamp,tick,v,side)=>({protocol:P,code:'A1B2C3D4',tick,serverNow:stamp,startAt:1000,players:[{id:'me',slot:0,finishMs:null,state:{x:0,z:0,a:0,v:0,lateralSpeed:0,steer:0,height:0,progress:0}},{id:'r',slot:1,finishMs:null,state:{x:4,z:0,a:0,v,lateralSpeed:side,yaw:0,steer:0,height:0,progress:10}}]});
 api.create('Roman',{hp:6});const ws=FakeSocket.last;ws.open();ws.message({type:'session',protocol:P,id:'me',token:'a'.repeat(48),room:mk(1000,0,2,.1)});
 t=1100;ws.message({type:'snapshot',room:mk(1100,1,6,.5)});const n=ws.sent.length;
 const old=api.positions(50)[0],next=api.positions(50,true)[0];assert.equal(old.audio,undefined);assert.deepEqual(Array.from(old),Array.from(next));assert.equal(next.audio.v,4);assert.ok(Math.abs(next.audio.side-.3)<1e-9);assert.equal(next.audio.fresh,true);assert.equal(ws.sent.length,n);
 t=1800;ws.message({type:'snapshot',room:mk(1100,1,6,.5)});assert.equal(api.positions(50,true)[0].audio.fresh,false);api.leave();
});
