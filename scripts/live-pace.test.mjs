import {test} from 'node:test';
import {strict as assert} from 'node:assert';
import {readFileSync as read,writeFileSync as write} from 'node:fs';
import vm from 'node:vm';
import {getTrack,createKart,DT} from '../relay/kirov-physics.mjs';
const sandbox={window:{}};vm.runInNewContext(read('public/live-pace.js','utf8'),sandbox);
const P=sandbox.window.EkartLivePace, near=(a,b)=>assert.ok(Math.abs(a-b)<1e-8,`${a} vs ${b}`);
const circle=Array.from({length:192},(_,i)=>[Math.cos(i*Math.PI/96)*10,Math.sin(i*Math.PI/96)*10]);
function walk(s,from,to,t,step,cut=0){
 const events=[];for(let p=from;p<=to;p++){t+=typeof step==='function'?step(p):step;const e=P.tick(s,t,p,cut);if(e)events.push(e)}return {t,events};
}
test('first grid lap never a reference; 48 observed same-distance deltas, old reference at finish and next lap uses new best',()=>{
 const s=P.begin(circle,1,0);assert.equal(s.count,48);
 let a=walk(s,1,192,0,.1);
 assert.equal(s.best,null);assert.equal(a.events.at(-1).kind,'waiting');
 a=walk(s,193,384,a.t,.1);
 assert.equal(s.best.lap,2);near(s.best.seconds,19.2);assert.equal(a.events.at(-1).kind,'reference');
 const ref=s.best.points.slice();const start=a.t;
 a=walk(s,385,576,a.t,p=>p<=480?.08:.11);
 assert.equal(a.events.length,48);assert.equal(a.events.at(-1).referenceLap,2);
 for(const e of a.events){assert.equal(e.kind,'delta');const p=Math.ceil(s.bounds[e.station]);const elapsed=Math.min(p,96)*.08+Math.max(0,p-96)*.11;near(e.delta,elapsed-ref[e.station-1]);}
 near(a.events.at(-1).delta,a.t-start-19.2);assert.equal(s.best.lap,3);
 a=walk(s,577,581,a.t,.1);assert.equal(a.events[0].referenceLap,3);assert.ok(a.events[0].delta>0);
});
test('returns, significant reverse, missing station crossings, invalid time and boost cannot create a faster reference',()=>{
 const s=P.begin(circle,1);let a=walk(s,1,384,0,.1),t=a.t;const best=s.best;
 a=walk(s,385,420,t,.01);t=a.t;assert.equal(a.events[0].kind,'delta');
 assert.equal(P.tick(s,t+2,420,1).kind,'dirty');a=walk(s,421,576,t+2,.01,1);
 assert.equal(s.best,best);assert.ok(a.events.every(e=>e.kind!=='delta'));
 a=walk(s,577,590,a.t,.1,1);assert.equal(P.tick(s,a.t+.1,586,1).kind,'dirty');
 a=walk(s,587,768,a.t+.1,.01,1);assert.equal(s.best,best);
 // A 12-index controller jump can cross multiple stations; no fictitious split.
 assert.equal(P.tick(s,a.t+.1,780,1).kind,'dirty');
 a=walk(s,781,960,a.t+.1,.01,1);assert.equal(s.best,best);
 assert.equal(P.tick(s,a.t+.01,961,1,true).kind,'disabled');assert.equal(s.best,null);
 assert.equal(P.tick(s,a.t+.02,962,1),null);
 const bad=P.begin(circle,-1);assert.equal(P.tick(bad,.1,14,0).kind,'disabled');
 const time=P.begin(circle,1);P.tick(time,.1,1,0);assert.equal(P.tick(time,.05,2,0).kind,'disabled');
});
test('all four actual tracks have 48 unique increasing stations in both directions; true 3D distance',()=>{
 for(const id of ['kirov','kazan-v3','shikana','paris']){
  const q=getTrack(id);assert.ok(q,id);
  for(const dir of [1,-1]){
   const g=P.stations(q.route,dir);assert.ok(g,id);assert.equal(g.count,48);assert.ok(g.bounds.every((v,i)=>!i||Math.ceil(v)>Math.ceil(g.bounds[i-1])));
   near(g.length,q.route.reduce((sum,a,i)=>{const b=q.route[(i+1)%q.route.length];return sum+Math.hypot(a[0]-b[0],a[1]-b[1],(a[2]??0)-(b[2]??0))},0));
  }
 }
});
test('real 180 Hz Kirov driving, both directions, independently verify each of 48 same-station deltas',()=>{
 const shots={};
 for(const dir of [1,-1]){
  const q=getTrack('kirov'),p=q.at(0),kart=createKart({x:p[0],z:p[1],a:q.theta(0,dir),p:0,dir},6,q,null);
  const s=P.begin(q.route,dir,0),clamp=(v,a,b)=>Math.max(a,Math.min(b,v)),diff=a=>Math.atan2(Math.sin(a),Math.cos(a));let car=kart.snapshot(),input={},steps=0,timing=[],events=[];
  for(;steps<180*250&&car.progress<q.N*3;steps++){
   if(steps%9===0){const target=q.at((car.progress+Math.round((1.9+Math.max(0,car.v)*.18)/.18))*dir),dist=Math.hypot(target[0]-car.x,target[1]-car.z),err=diff(Math.atan2(target[1]-car.z,target[0]-car.x)-car.a),turn=Math.atan(2*1.05*Math.sin(err)/Math.max(1,dist)),gain=1/(1+.012*Math.max(0,Math.abs(car.v)-4)**2),command=clamp(turn/(.51*gain),-1,1);
    const slower=(car.progress>q.N*2.35&&car.progress<q.N*2.44);input={steer:Math.sign(command)*(-.68+Math.sqrt(.68**2+1.28*Math.abs(command)))/.64,gas:car.v<(slower?2.8:3.7),brake:car.v>(slower?3.2:4.1),reverse:false};}
   kart.step(input);kart.locate();car=kart.snapshot();const elapsed=(steps+1)*DT;timing.push([car.progress,elapsed,car.x,car.z]);const ev=P.tick(s,elapsed,car.progress,0,false,[car.x,car.z,car.a,0]);if(car.progress>=q.N*2&&car.progress<q.N*3&&!s.dirty){const g=P.ghostAt(s);assert.ok(g);const target=s.best.ghost;assert.ok(target.length>2);const gt=Math.min(s.best.seconds,elapsed-s.start);const j=target.findIndex(row=>row[0]>=gt);assert.ok(j>=0);const a=target[Math.max(0,j-1)],b=target[j];const f=b[0]===a[0]?0:(gt-a[0])/(b[0]-a[0]);near(g.x,a[1]+(b[1]-a[1])*f);near(g.z,a[2]+(b[2]-a[2])*f);near(Math.sin(g.a),Math.sin(a[3]+Math.atan2(Math.sin(b[3]-a[3]),Math.cos(b[3]-a[3]))*f));near(g.y,0);
 const distance=Math.hypot(g.x-car.x,g.z-car.z),front=(g.x-car.x)*Math.cos(car.a)+(g.z-car.z)*Math.sin(car.a);if(distance>=4.2&&distance<6.0&&front>distance*.80&&!shots[String(dir)])shots[String(dir)]={player:{x:car.x,z:car.z,a:car.a,y:0},ghost:g,distance,progress:car.progress};}if(ev?.kind==='delta')events.push(ev);
  }
  assert.equal(car.wallImpacts,0);assert.equal(events.length,48,'direction '+dir);
  const cross=p=>timing.find(a=>a[0]>=p)[1],base2=cross(q.N),base3=cross(q.N*2);
  for(const e of events){assert.equal(e.referenceLap,2);const b=s.bounds[e.station];near(e.delta,(cross(q.N*2+b)-base3)-(cross(q.N+b)-base2))}
  console.log('actual Kirov',JSON.stringify({dir,reference:base3-base2,current:cross(q.N*3)-base3,delta:events.at(-1).delta,checkpoints:events.length}));
 }
 assert.equal(Object.keys(shots).length,2);if(process.env.EKART_GHOST_EXPORT)write(process.env.EKART_GHOST_EXPORT,JSON.stringify(shots,null,2));
});
test('real HUD updates measured gap only, hides for traffic, online-init and prohibited modes',()=>{
 const html=read('public/index.html','utf8'),code=html.slice(html.indexOf('let comparedTrace=null,livePace=null;'),html.indexOf('let xy=[]'));
 const ids=Object.fromEntries(['livePace','livePaceRef','livePaceDelta','livePaceGhost'].map(id=>[id,{hidden:true,dataset:{},textContent:''}]));
 const ctx={by:id=>ids[id],window:{EkartLivePace:P},route:circle,progress:0,cut:0,demo:false,lensEdit:false,weekendSession:null,boostUsed:false,limiterDisabled:()=>false};
 vm.runInNewContext(code+'\nstartLivePace(1,false,false)',ctx);assert.equal(ids.livePace.hidden,false);assert.equal(ids.livePaceGhost.hidden,true);
 vm.runInNewContext("for(let p=1;p<=384;p++){const e=window.EkartLivePace.tick(livePace,p*.1,p,0,false,[p*.1,p*.2]);if(e)paintLivePace(e)}",ctx);assert.equal(ids.livePaceGhost.hidden,false);assert.equal(ids.livePaceGhost.textContent,'◇ Призрак К2');
 vm.runInNewContext("paintLivePace({kind:'delta',referenceLap:2,station:17,count:48,delta:-.1234})",ctx);
 assert.equal(ids.livePaceRef.textContent,'Δ К2 · 17/48');assert.equal(ids.livePaceDelta.textContent,'−0,12 с');assert.equal(ids.livePace.dataset.tone,'gain');
 vm.runInNewContext("paintLivePace({kind:'delta',referenceLap:3,station:4,count:48,delta:.3})",ctx);assert.equal(ids.livePaceDelta.textContent,'+0,30 с');assert.equal(ids.livePace.dataset.tone,'loss');
 vm.runInNewContext('boostUsed=true;tickLivePace(.1,1,0)',ctx);assert.equal(ids.livePace.hidden,true);
 for(const cmd of ['startLivePace(1,true,false)','startLivePace(1,false,true)','demo=true;startLivePace(1,false,false)','demo=false;weekendSession={};startLivePace(1,false,false)']){
  vm.runInNewContext(cmd,ctx);assert.equal(ids.livePace.hidden,true);
 }
 assert.match(html,/function init\(\)\{\$\('livePace'\)\.hidden=true/);
 assert.match(html,/function sectorTick\(t,p,cuts\)\{\s*tickLivePace\(t,p,cuts\)/);
 assert.match(html,/if\(!onlineRace\)window\.EkartTelemetry\?\.sectorTick\?\.\(total,progress,cut\)/);
 assert.match(html,/<script src="\.\/live-pace\.js\?v=133"><\/script>/);
 assert.match(read('public/sw.js','utf8'),/'\.\/live-pace\.js'/);
});

test('measured flying-lap ghost preserves exact boundary coordinates, replays at elapsed time, holds finish and never extrapolates',()=>{
 const s=P.begin(circle,1,0);let t=0;
 function drive(from,to,step,offset=0){for(let p=from;p<=to;p++){t+=step;P.tick(s,t,p,0,false,[p*.37+offset,p*-.21+offset]);}}
 drive(1,192,.1);assert.equal(P.ghostAt(s),null);
 const start=t;drive(193,384,.1);const ref=s.best;assert.equal(ref.lap,2);assert.equal(ref.ghost[0][0],0);near(ref.ghost[0][1],192*.37);near(ref.ghost[0][2],192*-.21);near(ref.ghost.at(-1)[0],ref.seconds);near(ref.ghost.at(-1)[1],384*.37);assert.equal(ref.ghost.at(-1)[0],t-start);
 assert.equal(P.ghostAt(s).lap,2);near(P.ghostAt(s).x,192*.37);
 drive(385,430,.15,200);const at=P.ghostAt(s),elapsed=t-s.start;near(at.x,(192+elapsed/.1)*.37);near(at.z,(192+elapsed/.1)*-.21);assert.equal(at.finished,false);
 drive(431,530,.15,200);const finish=P.ghostAt(s);assert.equal(finish.finished,true);near(finish.x,384*.37);near(finish.z,384*-.21);
 assert.equal(P.tick(s,t+.01,530,1,false,[1,2]).kind,'dirty');assert.equal(P.ghostAt(s),null);
 assert.equal(P.tick(s,t+.02,530,1,true,[1,2]).kind,'disabled');assert.equal(P.ghostAt(s),null);
});
test('missing or delayed pose invalidates ghost without changing measured delta or fastest lap',()=>{
 const s=P.begin(circle,-1);let t=0;
 for(let p=1;p<=384;p++){t+=.1;P.tick(s,t,p,0,false,p===300?null:[p,0]);}
 assert.equal(s.best.lap,2);assert.equal(s.best.ghost,null);assert.equal(P.ghostAt(s),null);
 for(let p=385;p<=576;p++){t+=.08;P.tick(s,t,p,0,false,[p,0]);}
 assert.equal(s.best.lap,3);assert.ok(s.best.ghost.length>100);assert.ok(P.ghostAt(s));
 for(let p=577;p<=768;p++){t+=p===650?.3:.06;P.tick(s,t,p,0,false,[p,0]);}
 assert.equal(s.best.lap,4);assert.equal(s.best.ghost,null);assert.equal(P.ghostAt(s),null);
});
test('mini-map ghost draws one distinct diamond from actual recorded coordinate only in solo live session',()=>{
 const html=read('public/index.html','utf8'),code=html.slice(html.indexOf(' const ghost=state===\'go\''),html.indexOf(" // World position and heading of the local kart"));assert.ok(code.includes('strokeText(label'));
 const calls=[],methods=['save','translate','beginPath','moveTo','lineTo','closePath','stroke','strokeText','fillText','restore'];const c=Object.fromEntries(methods.map(m=>[m,(...a)=>calls.push([m,...a])]));
 const sb={state:'go',onlineRace:false,race:false,contactMode:false,demo:false,lensEdit:false,weekendSession:null,window:{EkartTelemetry:{ghostAt:()=>({x:2,z:3,lap:2,finished:false})}},MX:x=>x*5+10,MZ:z=>z*5+20,isMultilevel:false,c};
 vm.runInNewContext(code,sb);assert.deepEqual(calls.find(x=>x[0]==='translate'),['translate',20,35]);assert.equal(calls.find(x=>x[0]==='fillText')[1],'К2');assert.equal(calls.filter(x=>x[0]==='closePath').length,1);
 for(const field of ['onlineRace','race','contactMode','demo','lensEdit','weekendSession']){calls.length=0;sb[field]=true;vm.runInNewContext('{'+code+'}',sb);assert.equal(calls.length,0,field);sb[field]=false;}
 calls.length=0;sb.state='replay';vm.runInNewContext('{'+code+'}',sb);assert.equal(calls.length,0);
});

test('world ghost is actual measured heading and elevation, interpolated across angle wrap and never drawn over player',()=>{
 const s=P.begin(circle,1,0);let t=0;
 for(let p=1;p<=384;p++){t+=.1;P.tick(s,t,p,0,false,[p*.1,p*.2,p%2?Math.PI-.1:-Math.PI+.1,.01*p]);}
 const g0=P.ghostAt(s);near(g0.y,1.92);near(Math.cos(g0.a),Math.cos(-Math.PI+.1));
 t+=.05;P.tick(s,t,385,0,false,[100,100,0,0]);const g=P.ghostAt(s);near(Math.cos(g.a),-1);near(g.y,1.925);
 assert.equal(P.worldVisible(g,g.x,g.z,g.y),false);assert.equal(P.worldVisible(g,g.x+1,g.z,g.y),false);assert.equal(P.worldVisible(g,g.x,g.z,g.y+1.5),true);assert.equal(P.worldVisible(g,g.x+3,g.z,g.y),true);assert.equal(P.worldVisible(g,g.x+30,g.z,g.y),false);
 assert.equal(P.worldVisible({...g,a:undefined},g.x+3,g.z,g.y),false);
});
test('production world ghost is last depth-tested kart draw, uniform reset, only in enabled GPU solo mode',()=>{
 const html=read('public/index.html','utf8'),code=html.slice(html.indexOf('// The actual fastest flying lap is replayed only'),html.indexOf('if(gl.soft)gl.present();cinemaLights',html.indexOf('// The actual fastest flying lap is replayed only')));
 const calls=[],g={x:4,z:0,y:1.6,a:-.23,lap:2};const sb={gl:{soft:false,uniform1f:(...a)=>calls.push(a)},U:{ghostMode:'ghost'},state:'go',onlineRace:false,race:false,contactMode:false,demo:false,lensEdit:false,weekendSession:null,classic:false,ghostChoice:{checked:true},window:{EkartTelemetry:{ghostAt:()=>g},EkartLivePace:P},x:0,z:0,driverHeight:()=>1.6,visibleSliceLevel:()=>true,inLens:()=>true,selectedKart:3,farKart:i=>'model'+i,draw:(...a)=>calls.push(a)};
 vm.runInNewContext(code,sb);assert.deepEqual(calls,[['ghost',1],['model3',4,0,-.23,1.6],['ghost',0]]);
 for(const field of ['onlineRace','race','contactMode','demo','lensEdit','weekendSession','classic']){calls.length=0;sb[field]=true;vm.runInNewContext(code,sb);assert.deepEqual(calls,[],field);sb[field]=false;}
 for(const gate of ['visibleSliceLevel','inLens']){calls.length=0;sb[gate]=()=>false;vm.runInNewContext(code,sb);assert.deepEqual(calls,[],gate);sb[gate]=()=>true;}
 sb.ghostChoice.checked=false;calls.length=0;vm.runInNewContext(code,sb);assert.equal(calls.length,0);sb.ghostChoice.checked=true;
 sb.gl.soft=true;vm.runInNewContext(code,sb);assert.equal(calls.length,0);sb.gl.soft=false;
 sb.draw=()=>{throw Error('draw failure')};assert.throws(()=>vm.runInNewContext(code,sb),/draw failure/);assert.deepEqual(calls,[['ghost',1],['ghost',0]]);
 const branch=html.slice(html.indexOf('if(ghostMode>.5)'),html.indexOf('vec3 c=color;'));assert.match(branch,/if\(b>=7\.\)discard/);assert.match(branch,/gl_FragColor=.*return/);assert.ok(!branch.includes('texture2D'));
 assert.match(html,/id="ghost3D" type="checkbox" checked/);
});

test('Kazan wide actual controller ghost follows measured upper and lower decks through a third flying lap', {timeout:30000},()=>{
 const q=getTrack('kazan-v3','wide'),p=q.at(0),kart=createKart({x:p[0],z:p[1],a:q.theta(0,1),p:0,dir:1},6,q,'kazan-rsx');const s=P.begin(q.route,1);
 const clamp=(v,l,h)=>Math.max(l,Math.min(h,v)),diff=a=>Math.atan2(Math.sin(a),Math.cos(a));let car=kart.snapshot(),input={},steps=0,lo=Infinity,hi=-Infinity,samples=0;
 for(;steps<180*300&&car.progress<q.N*3;steps++){
  if(steps%9===0){const target=q.at(car.progress+Math.round((2.8+Math.max(0,car.v)*.28)/.18)),dist=Math.hypot(target[0]-car.x,target[1]-car.z),err=diff(Math.atan2(target[1]-car.z,target[0]-car.x)-car.a),turn=Math.atan(2*1.05*Math.sin(err)/Math.max(1,dist)),gain=1/(1+.012*Math.max(0,Math.abs(car.v)-4)**2),command=clamp(turn/(.51*gain),-1,1);input={steer:clamp(Math.sign(command)*(-.68+Math.sqrt(.68**2+1.28*Math.abs(command)))/.64,-1,1),gas:car.v<4.7,brake:car.v>5.2,reverse:false};}
  kart.step(input);kart.locate();car=kart.snapshot();const elapsed=(steps+1)*DT;P.tick(s,elapsed,car.progress,0,false,[car.x,car.z,car.a,car.height]);
  if(s.lap===3){const g=P.ghostAt(s);assert.ok(g);lo=Math.min(lo,g.y);hi=Math.max(hi,g.y);samples++;assert.ok(Number.isFinite(g.a));}
 }
 assert.equal(car.wallImpacts,0);assert.ok(car.progress>=q.N*3);assert.ok(lo<.1&&hi>2.5&&samples>10000);console.log('actual Kazan ghost',JSON.stringify({samples,lo,hi}));
});
