import test from 'node:test';
import assert from 'node:assert/strict';
import {getTrack,createKart,DT} from '../relay/kirov-physics.mjs';
import {AuthorityRoom} from '../relay/room-authority.mjs';
const clamp=(v,l,h)=>Math.max(l,Math.min(h,v));
const diff=a=>Math.atan2(Math.sin(a),Math.cos(a));
function controls(s,track,dir,seq=0){
 const look=['kirov','shikana'].includes(track.track)?1.9+Math.max(0,s.v)*.18:2.8+Math.max(0,s.v)*.28;
 const target=track.at((s.progress+Math.round(look/.18))*dir);
 const dist=Math.hypot(target[0]-s.x,target[1]-s.z),err=diff(Math.atan2(target[1]-s.z,target[0]-s.x)-s.a);
 const turn=Math.atan(2*1.05*Math.sin(err)/Math.max(1,dist)),gain=1/(1+.012*Math.max(0,Math.abs(s.v)-4)**2);
 const command=clamp(turn/(.51*gain),-1,1);
 // Server accepts fractional input on the actual analog steering curve.
 const steer=Math.sign(command)*(-.68+Math.sqrt(.68**2+1.28*Math.abs(command)))/.64;
 return {seq,steer:clamp(steer,-1,1),gas:s.v<(['kirov','shikana'].includes(track.track)?3.7:4.7),brake:s.v>(['kirov','shikana'].includes(track.track)?4.1:5.2),reverse:false};
}
function traverse(cfg){
 const q=getTrack(cfg.track,cfg.layout),p=q.at(0),kart=createKart({x:p[0],z:p[1],a:q.theta(0,cfg.dir),p:0,dir:cfg.dir},cfg.hp,q,cfg.model);
 let s=kart.snapshot(),maxDev=0,steps=0,input=controls(s,q,cfg.dir);
 for(;steps<27000&&s.progress<q.N;steps++){
  if(steps%9===0)input=controls(s,q,cfg.dir);
  kart.step(input);kart.locate();s=kart.snapshot();
  const p=q.at(s.progress*cfg.dir);maxDev=Math.max(maxDev,Math.hypot(s.x-p[0],s.z-p[1]));
 }
 return {track:cfg.track,layout:cfg.layout,dir:cfg.dir,progress:s.progress,expected:q.N,seconds:steps*DT,maxDev,impacts:s.wallImpacts,height:s.height};
}
for(const hp of [6,9])for(const dir of [1,-1]){
 test('full actual server demo circuit '+hp+' hp dir '+dir,{timeout:30000},()=>{
  const r=traverse({track:'kirov',layout:'legacy',model:null,hp,dir});console.log(r);
  assert.ok(r.progress>=r.expected,JSON.stringify(r));assert.ok(r.maxDev<1.6,JSON.stringify(r));assert.equal(r.impacts,0);
 });
}
for(const [track,layout] of [['kazan','legacy'],['kazan-v3','legacy'],['kazan-v3','wide'],['shikana','legacy'],['paris','legacy'],['kirov','wide']]){
 test('demo rejects removed course or layout '+track+' '+layout,()=>{
  assert.throws(()=>getTrack(track,layout),/unsupported demo track layout/);
  assert.throws(()=>new AuthorityRoom({track,layout_revision:layout,hp:6,dir:1}),/unsupported demo track layout/);
 });
}
test('complete three-lap server race from grid, ordered lap times and DNF classification',{timeout:45000},()=>{
 const q=getTrack('kirov'),room=new AuthorityRoom({track:'kirov',hp:6,dir:1});
 const host=room.join('Test driver',0),guest=room.join('Test withdrawal',1),start=room.start(host.token,host.lease,2);
 room.leave(guest.token,guest.lease,start.startAt);
 let now=start.startAt,seq=0,snapshot=room.snapshot();
 while(!snapshot.closed&&now-start.startAt<220000){
  const me=snapshot.players.find(p=>p.id===host.id);
  room.input(host.token,host.lease,controls(me.state,q,1,seq++),now);
  now+=50;snapshot=room.advance(now);
 }
 const me=snapshot.players.find(p=>p.id===host.id),dnf=snapshot.players.find(p=>p.id===guest.id);
 console.log({finishMs:me.finishMs,lapTimes:me.lapTimes,progress:me.state.progress,wallImpacts:me.state.wallImpacts});
 assert.ok(snapshot.closed&&me.finishMs>0,JSON.stringify(me));
 assert.equal(me.lapTimes.length,3);assert.equal(me.lapTimes.reduce((a,b)=>a+b,0),me.finishMs);
 assert.equal(me.place,1);assert.equal(dnf.dnf,true);assert.equal(dnf.place,2);
 assert.ok(me.state.progress>=3*q.N);assert.ok(me.state.wallImpacts<=1);
 const result=snapshot.result;assert.equal(result.version,'ekart-race-result-v1');assert.equal(result.status,'final');assert.match(result.raceId,/^[a-f0-9]{32}$/);
 assert.deepEqual(result.drivers.map(p=>[p.id,p.status,p.position]),[[host.id,'finished',1],[guest.id,'withdrawn',null]]);
 assert.equal(result.drivers[0].finishMs,me.finishMs);assert.deepEqual(result.drivers[0].lapTimes,me.lapTimes);
 assert.ok(Object.isFrozen(result)&&Object.isFrozen(result.drivers[0].lapTimes));
 const left=room.leave(host.token,host.lease,now+1);
 assert.equal(left.players.find(p=>p.id===host.id).dnf,false);assert.equal(left.players.find(p=>p.id===host.id).withdrawn,false);
 assert.strictEqual(left.result,result);const resumed=room.reconnect(host.token,now+2);assert.strictEqual(resumed.room.result,result);

});
test('complete three-lap fidelity server race retains exact cumulative lap resources and early withdrawal stop',{timeout:45000},()=>{
 const q=getTrack('kirov'),room=new AuthorityRoom({track:'kirov',hp:6,dir:1,physics:'fidelity-v1',initial:{soc:100,remaining:70}});
 const host=room.join('Fidelity driver',0),guest=room.join('Early withdrawal',1),start=room.start(host.token,host.lease,2);
 let now=start.startAt,seq=0,snapshot=room.snapshot(),withdrew=false;
 while(!snapshot.closed&&now-start.startAt<235000){
  const me=snapshot.players.find(p=>p.id===host.id);
  room.input(host.token,host.lease,controls(me.state,q,1,seq++),now);
  if(!withdrew&&now>=start.startAt+3000){room.leave(guest.token,guest.lease,now);withdrew=true;}
  now+=50;snapshot=room.advance(now);
 }
 const result=snapshot.result,me=result?.drivers.find(p=>p.id===host.id),dnf=result?.drivers.find(p=>p.id===guest.id);
 assert.equal(result.status,'final');assert.equal(me.status,'finished');assert.equal(me.resources.laps.length,3);assert.equal(dnf.status,'withdrawn');
 assert.equal(dnf.resources.terminal.elapsedMs,3000);assert.equal(dnf.resources.laps.length,0);
 assert.ok(dnf.resources.terminal.batteryWh>0&&dnf.resources.terminal.batteryWh<.1);
 let elapsed=0,previous={batteryWh:0,soc:100,frontRemaining:70,rearRemaining:70};
 for(const [i,p] of me.resources.laps.entries()){
  elapsed+=me.lapTimes[i];assert.equal(p.elapsedMs,elapsed);
  assert.ok(p.batteryWh>previous.batteryWh&&p.soc<previous.soc&&p.frontRemaining<=previous.frontRemaining&&p.rearRemaining<=previous.rearRemaining);
  assert.ok(Math.abs(p.batteryWh-p.mechanicalWh-p.lossWh-p.auxWh)<.005);
  previous=p;
 }
 assert.deepEqual(me.resources.terminal,me.resources.laps.at(-1));assert.ok(me.resources.terminal.batteryWh>dnf.resources.terminal.batteryWh);
 assert.ok(Object.isFrozen(me.resources)&&Object.isFrozen(me.resources.laps[0]));
 const resumed=room.reconnect(guest.token,now+1);assert.strictEqual(resumed.room.result,result);
 console.log({lapTimes:me.lapTimes,resourceLaps:me.resources.laps,dnf:dnf.resources.terminal});
});
