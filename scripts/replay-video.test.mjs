import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync as read} from 'node:fs';
import vm from 'node:vm';
const env=vm.createContext({setTimeout,clearTimeout});vm.runInContext(read('public/replay-video.js','utf8'),env);
const A=env.EkartReplayVideo,html=read('public/index.html','utf8');
const row=(time,lap=0,cut=0,gas=1,brake=0)=>[time,100+time,30,.2,.3,10,0,0,0,time,brake,0,cut,lap,55,62,81,6,3200,gas,brake];
test('isolates fastest complete lap, including start/end, and ignores partial lap',()=>{
 const r=A.lapRecorder();r.add(row(0));r.add(row(10));r.complete(20,1,row(20));r.add(row(27,1));r.complete(15,2,row(35,1));r.add(row(41,2));
 const b=r.best();assert.equal(b.lap,2);assert.equal(b.seconds,15);assert.equal(b.rows[0][0],20);assert.equal(b.rows.at(-1)[0],35);assert.equal(b.rows[0][9],0);assert.equal(b.rows[0][13],1);
 r.complete(19,3,row(54,2));assert.equal(r.best().lap,2);r.reset();assert.equal(r.best(),null);
});
test('same-time duplicate safely replaces; earliest best wins tie; recorded return marked; overflow never substitutes slower lap',()=>{
 const r=A.lapRecorder(4);r.add(row(0));r.add(row(1));r.add(row(1));r.complete(2,1,row(2,0,1));assert.equal(r.best().rows.length,3);assert.equal(r.best().dirty,true);
 r.add(row(3,1,1));r.complete(2,2,row(4,1,1));assert.equal(r.best().lap,1);
 for(const t of [4.1,4.2,4.3,4.4,4.5])r.add(row(t,2,1));r.complete(1,3,row(5,2,1));assert.equal(r.best(),null);
 r.add(row(6,3,1));r.complete(2,4,row(7,3,1));assert.equal(r.best(),null);
});
test('long race ring buffer does not erase early fastest lap; actual gas brake speed steering and tyre data',()=>{
 const r=A.lapRecorder();r.add(row(0));r.complete(10,1,row(10));for(let i=1;i<=3600;i++)r.add(row(10+i/30,1));r.complete(120,2,row(130,1));assert.equal(r.best().lap,1);
 const a=row(0),b=row(1,0,0,0,1);b[5]=20;b[14]=65;b[16]=79;
 const d=A.telemetry(a,b,.5);assert.equal(d.speed,54);assert.equal(d.gas,1);assert.equal(d.brake,0);assert.equal(d.front,60);assert.equal(d.soc,80);assert.equal(d.kw,3.2);assert.ok(Math.abs(d.steering-17.1887)<.001);assert.equal(A.telemetry(a,b,1).brake,1);
 const old=a.slice(0,16);assert.equal(A.telemetry(old,old,0).gas,null);assert.equal(A.telemetry(old,old,0).soc,null);assert.equal(A.telemetry(old,old,0).kw,null);assert.equal(A.speedGraph([a,b],5).length,5);
});
test('MediaRecorder prefers MP4, falls back to WebM, emits video blob and releases resources; cancelled export does not emit file',()=>{
 class R{static isTypeSupported(t){return t==='video/mp4'}constructor(s,o){this.mimeType=o.mimeType;this.state='inactive'}start(ms){assert.equal(ms,500);this.state='recording'}stop(){this.state='inactive';this.ondataavailable({data:new Blob(['content'],{type:this.mimeType})});this.onstop()}}
 let released=0,frames=0,out=[],track={stop(){released++},requestFrame(){frames++}},canvas={captureStream(fps){assert.equal(fps,30);return {getVideoTracks:()=>[track],getTracks:()=>[track]}}};
 let r=A.startRecording(canvas,R,Blob,{done(b,ext){out.push([b,ext])}});r.frame();r.stop();assert.equal(out.length,1);assert.equal(out[0][1],'mp4');assert.ok(out[0][0].size);assert.equal(released,1);assert.equal(frames,1);
 r=A.startRecording(canvas,R,Blob,{done(){assert.fail('cancel emitted media')}});r.cancel();assert.ok(released>=2);assert.equal(A.preferredMime({isTypeSupported:t=>t==='video/webm;codecs=vp8'}),'video/webm;codecs=vp8');
});
test('game records at actual lap boundary before lap counter advances; only recorded frame is captured; files precached',()=>{
 assert.match(html,/captureLapFilm\(lapTime\);laps\.push\(lapTime\)/);assert.match(html,/if\(!onlineRace\)replayLapRecorder\?\.add\(snap\)/);assert.match(html,/ctx\.drawImage\(cv,0,0,w,h\)/);assert.match(html,/drawPanel\(ctx,/);assert.match(html,/replayVideoAPI\.startRecording\(canvas/);assert.match(html,/watchBest/);assert.match(read('public/sw.js','utf8'),/replay-video\.js/);
});
test('export clock holds real lap duration at slow rendering and skips redundant 60Hz copies',()=>{
 const clock=A.exportClock(12);clock.begin(1000);assert.equal(clock.count(),1);
 assert.equal(clock.sample(1016).draw,false);assert.equal(clock.sample(1033).draw,true);
 assert.equal(clock.sample(1050).draw,false);assert.equal(clock.sample(1500).draw,true);assert.equal(clock.position(1500),.5);
 assert.equal(clock.position(13000),12);assert.equal(clock.position(14000),12);assert.equal(clock.sample(3100).interrupted,true);
 // At a normal speed, always allow the exact final frame, even within interval.
 const end=A.exportClock(.05);end.begin(100);assert.equal(end.sample(133).draw,true);assert.equal(end.sample(150).draw,true);assert.equal(end.position(150),.05);
 assert.match(html,/replayVideoTask\.clock\.position\(now\)/);assert.match(html,/task\.clock\.begin\(performance\.now\(\)\)/);
});

test('advertised MP4 start fails, next WebM starts on the same video-only stream; actual container controls extension',()=>{
 const attempts=[],events=[];let releases=0,streamCalls=0,active;
 const track={stop(){releases++}},stream={getTracks:()=>[track],getVideoTracks:()=>[track]},canvas={captureStream(){streamCalls++;return stream}};
 class Recorder{
  static isTypeSupported(t){return /mp4|vp8/.test(t)}
  constructor(st,opts){assert.equal(st,stream);attempts.push(opts?.mimeType);this.mimeType=opts?.mimeType;this.state='inactive'}
  start(){if(this.mimeType.includes('mp4'))throw Error('advertised but blocked');this.state='recording';active=this}
  stop(){this.state='inactive';this.ondataavailable?.({data:new Blob(['valid'],{type:'video/webm'})});this.onstop?.()}
 }
 const r=A.startRecording(canvas,Recorder,Blob,{done(b,e){events.push([b.type,e])},error(e){assert.fail(e.message)}});
 assert.equal(streamCalls,1);assert.deepEqual(attempts,['video/mp4;codecs=avc1.42001f','video/mp4','video/webm;codecs=vp8']);
 assert.equal(releases,0);r.stop();r.cancel();r.stop();assert.deepEqual(events,[['video/webm','webm']]);assert.equal(releases,1);assert.equal(active.onstop,null);
});
test('stop watchdog rejects lost event; cancellation discards even delayed callbacks and releases exactly once',()=>{
 const timers=new Map();let seq=0,cleared=0,release=0,done=0,errors=[],active;
 const ctx=vm.createContext({setTimeout(fn,ms){assert.equal(ms,10000);const id=++seq;timers.set(id,fn);return id},clearTimeout(id){timers.delete(id);cleared++}});
 vm.runInContext(read('public/replay-video.js','utf8'),ctx);const api=ctx.EkartReplayVideo;
 class Hung{static isTypeSupported(t){return t==='video/webm'}constructor(){active=this;this.mimeType='video/webm';this.state='inactive'}start(){this.state='recording'}stop(){this.state='inactive'}}
 const track={stop(){release++}},canvas={captureStream(){return {getVideoTracks:()=>[track],getTracks:()=>[track]}}};
 const handlers={done(){done++},error(e){errors.push(e.message)}};
 let r=api.startRecording(canvas,Hung,Blob,handlers);const stale=active.onstop;r.stop();r.stop();assert.equal(timers.size,1);[...timers.values()][0]();stale();r.cancel();
 assert.equal(release,1);assert.equal(done,0);assert.equal(errors.length,1);assert.match(errors[0],/не завершил/);assert.equal(timers.size,0);
 r=api.startRecording(canvas,Hung,Blob,handlers);const late=active.onstop;r.stop();r.cancel();late();assert.equal(release,2);assert.equal(timers.size,0);assert.equal(cleared,2);assert.equal(errors.length,1);
});
test('all rejected encoders or missing track release captured resources; missing detection tries generic options',()=>{
 let releases=0,attempts=0;const track={stop(){releases++}},canvas={captureStream(){return {getVideoTracks:()=>[track],getTracks:()=>[track]}}};
 class Broken{static isTypeSupported(){return true}constructor(){attempts++;throw Error('no codec')}}
 assert.throws(()=>A.startRecording(canvas,Broken,Blob),/no codec/);assert.equal(attempts,6);assert.equal(releases,1);
 assert.throws(()=>A.startRecording({captureStream(){return {getVideoTracks:()=>[],getTracks:()=>[track]}}},Broken,Blob),/видеопоток/);assert.equal(releases,2);
 class Generic{constructor(s,opts){attempts++;if(opts)throw Error('no bitrate');this.state='inactive';this.mimeType='video/mp4'}start(){this.state='recording'}stop(){this.state='inactive';this.ondataavailable?.({data:new Blob(['x'],{type:'video/mp4'})});this.onstop?.()}}
 let ext;const r=A.startRecording(canvas,Generic,Blob,{done(b,e){ext=e}});r.stop();assert.equal(ext,'mp4');assert.equal(releases,3);assert.equal(attempts,8);
});
