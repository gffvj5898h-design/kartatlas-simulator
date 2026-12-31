import test from 'node:test';
import assert from 'node:assert/strict';
import {AuthorityRoom,PROTOCOL} from '../relay/room-authority.mjs';
import {createKart,grid,route,N,barriers,collide} from '../relay/kirov-physics.mjs';
const gas=seq=>({seq,gas:true,brake:false,reverse:false,steer:0});
function room(hp=6){
 const r=new AuthorityRoom({hp,dir:1}),a=r.join('Roman',0),b=r.join('Friend',1);
 return {r,a,b}
}
test('real Kirov source and same physical grid: both directions, no overlap',()=>{
 assert.equal(N,1164);assert.ok(barriers.length>600);
 for(const d of [1,-1]){const slots=grid(6,d);for(let i=0;i<slots.length;i++)for(let j=0;j<i;j++)assert.ok(Math.hypot(slots[i].x-slots[j].x,slots[i].z-slots[j].z)>1.49)}
});
test('authoritative start, inputs only, no client pose, duplicate and stale lease rejected',()=>{
 const {r,a,b}=room();assert.throws(()=>r.start(b.token,b.lease,5));
 const s=r.start(a.token,a.lease,10);assert.equal(s.startAt,5010);
 assert.equal(s.protocol,PROTOCOL);assert.ok(!JSON.stringify(s).includes(a.token));
 assert.throws(()=>r.input(a.token,a.lease,{...gas(0),x:400,lap:2},12));
 r.input(a.token,a.lease,gas(1),15);const frozen=r.advance(5009);assert.ok(frozen.players.every(p=>p.state.v===0&&p.state.lap===0));
 const resumed=r.reconnect(b.token,5010);assert.equal(resumed.id,b.id);assert.equal(resumed.room.players[1].slot,1);
 assert.throws(()=>r.input(b.token,b.lease,gas(0),5011));
 assert.equal(r.input(b.token,resumed.lease,gas(1),5015).accepted,true);
 assert.equal(r.input(b.token,resumed.lease,gas(1),5016).accepted,false);
 assert.equal(r.snapshot().players[0].penaltyMs,2000);
});
test('server advances actual rigid body with live inputs; disconnect brakes and slot resumes without teleport',()=>{
 const {r,a,b}=room(9);r.start(a.token,a.lease,10);
 let now=5011;
 for(let seq=0;seq<24;seq++){r.input(a.token,a.lease,gas(seq),now);now+=50;r.advance(now)}
 const moving=r.snapshot().players[0];assert.ok(moving.state.v>2&&moving.state.charge<100,moving.state.v);
 assert.ok(r.disconnect(a.token,a.lease,now+1));
 for(let k=0;k<20;k++){now+=50;r.advance(now)}
 const stopped=r.snapshot().players[0];assert.ok(Math.abs(stopped.state.v)<Math.abs(moving.state.v));
 const again=r.reconnect(a.token,now+2);assert.equal(again.id,a.id);assert.equal(again.room.players[0].slot,a.room.players[0].slot);
 assert.ok(Math.hypot(again.room.players[0].state.x-stopped.state.x,again.room.players[0].state.z-stopped.state.z)<.1);
 assert.throws(()=>r.input(a.token,a.lease,gas(25),now+3));
});
test('authoritative collision separates overlapping actual models and uses symmetric impulse',()=>{
 const p=grid(2,1)[0],a=createKart({...p,dir:1},6),b=createKart({...p,x:p.x+.50,dir:1},6);
 const before=Math.hypot(a.snapshot().x-b.snapshot().x,a.snapshot().z-b.snapshot().z);
 assert.ok(collide(a,b));const after=Math.hypot(a.snapshot().x-b.snapshot().x,a.snapshot().z-b.snapshot().z);
 assert.ok(after>before);assert.ok(Math.abs(a.snapshot().v+b.snapshot().v)<1e-8);
});
test('lagged server never applies a future packet to an old tick',()=>{
 const {r,a}=room();r.start(a.token,a.lease,10);
 // A 2-second gap creates a backlog, but the throttle arrives only at 7010.
 r.input(a.token,a.lease,gas(1),7010);
 for(let i=0;i<3;i++)r.advance(7010);
 const snapshot=r.snapshot();assert.ok(snapshot.players[0].state.v<.002);assert.ok(snapshot.tick<=360);
 r.advance(7060);assert.ok(r.snapshot().players[0].state.v>.005);
});
test('explicit lobby leave transfers host; in-race leave is DNF and never resumes movement',()=>{
 const {r,a,b}=room();let result=r.leave(a.token,a.lease,2);assert.equal(result.host,b.id);assert.equal(result.players[0].slot,0);
 const c=r.join('Third',3);r.start(b.token,b.lease,4);
 result=r.leave(c.token,c.lease,5);assert.ok(result.players.find(p=>p.id===c.id).dnf);
 const resumed=r.reconnect(c.token,6);assert.equal(r.input(c.token,resumed.lease,gas(1),7).accepted,false);
});
test('fidelity room is a separate stock/limited scenario; stable protocol remains exact',()=>{
 const stable=new AuthorityRoom({hp:9,dir:1}),explicit=new AuthorityRoom({hp:9,dir:1,physics:'stable'});
 assert.deepEqual(stable.config,explicit.config);assert.ok(!('physics' in stable.config)&&!('initial' in stable.config));
 for(const options of [
  {physics:'fidelity-v1'},
  {physics:'fidelity-v1',initial:{soc:'8',remaining:40}},
  {physics:'fidelity-v1',initial:{soc:8,remaining:41}},
  {physics:'fidelity-v1',initial:{soc:8,remaining:40,charge:100}},
  {physics:'stable',initial:{soc:100,remaining:100}},
  {physics:'other',initial:{soc:100,remaining:100}}
 ])assert.throws(()=>new AuthorityRoom({hp:9,dir:1,...options}));
 const initial={soc:8,remaining:40};
 const r=new AuthorityRoom({hp:9,dir:1,physics:'fidelity-v1',initial});initial.soc=100;
 const a=r.join('Roman',0),b=r.join('Friend',1);
 const started=r.start(a.token,a.lease,10);
 assert.deepEqual(started.config.initial,{soc:8,remaining:40});
 assert.ok(Object.isFrozen(r.config.initial));
 for(const p of started.players){assert.equal(p.state.charge,8);assert.deepEqual(Array.from(p.state.fidelity.values.slice(0,3)),[40,40,8]);}
 let now=5011;
 for(let seq=0;seq<24;seq++){r.input(a.token,a.lease,gas(seq),now);now+=50;r.advance(now)}
 const [m,parked]=r.snapshot().players;
 assert.ok(m.state.v>0.5);assert.ok(m.state.charge<parked.state.charge);
 assert.ok(m.state.fidelity.values[4]>parked.state.fidelity.values[4]);
 assert.ok(m.state.fidelity.values[0]<=40&&m.state.fidelity.values[1]<=40);
 assert.ok(m.state.fidelity.grips[0]<1&&m.state.fidelity.grips[1]<1);
 assert.ok(r.disconnect(a.token,a.lease,now));
 const again=r.reconnect(a.token,now);assert.deepEqual(again.room.players[0].state.fidelity,m.state.fidelity);
 assert.throws(()=>r.input(a.token,again.lease,{...gas(100),soc:100,remaining:100},now));
});
test('exact extracted controller derates physical Sport thrust when pack is empty and tyres worn',()=>{
 const p={...grid(2,1)[0],dir:1};
 const stocks=createKart(p,9),fresh=createKart(p,9,undefined,null,{soc:100,remaining:100}),low=createKart(p,9,undefined,null,{soc:8,remaining:40});
 for(let i=0;i<360;i++)for(const kart of [stocks,fresh,low]){kart.step(gas(i));kart.locate();}
 const a=fresh.snapshot(),b=low.snapshot();
 assert.ok(!('fidelity' in stocks.snapshot()));
 assert.ok(a.v>b.v*1.1,[a.v,b.v]);
 assert.equal(a.wallImpacts+b.wallImpacts,0);assert.ok(a.motorWatts>b.motorWatts*1.25);
 assert.ok(a.fidelity.values[0]>b.fidelity.values[0]&&a.fidelity.grips[1]>b.fidelity.grips[1]);
 assert.ok(a.charge<100&&b.charge<8);
});
test('readiness is per transport lease, stale lease cannot ready a replacement, legacy racers remain compatible',()=>{
 const r=new AuthorityRoom({track:'kirov',hp:6,dir:1}),A=r.join('Host',0,null,true),B=r.join('Legacy',0);
 assert.equal(r.snapshot().players.find(p=>p.id===A.id).ready,false);
 assert.equal(r.snapshot().players.find(p=>p.id===B.id).ready,true);
 assert.throws(()=>r.start(A.token,A.lease,1),/drivers are not ready/);
 r.setReady(A.token,A.lease,true,2);const A2=r.reconnect(A.token,3,false);
 assert.equal(r.snapshot().players.find(p=>p.id===A.id).ready,false);
 assert.throws(()=>r.setReady(A.token,A.lease,true,4),/stale or unauthorized/);
 assert.throws(()=>r.setReady(A2.token,A2.lease,'yes',5),/invalid readiness/);
 assert.throws(()=>r.start(A2.token,A2.lease,6),/drivers are not ready/);
 r.setReady(A2.token,A2.lease,true,7);
 const s=r.start(A2.token,A2.lease,8);assert.ok(s.startAt>8);
 r.setReady(A2.token,A2.lease,false,9);assert.equal(r.snapshot().startAt,s.startAt);
});
