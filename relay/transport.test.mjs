import test from 'node:test';
import assert from 'node:assert/strict';
import {WebSocket} from 'ws';
import {createRelay} from './server.mjs';
import {PROTOCOL} from './room-authority.mjs';
const ORIGIN='https://e-kart.example.test';
const command=(ws,type,data={})=>ws.send(JSON.stringify({protocol:PROTOCOL,type,...data}));
function client(url,origin=ORIGIN){
 const ws=new WebSocket(url,{origin}),queue=[],waiters=[];
 ws.on('message',d=>{
  let value=JSON.parse(d.toString());const i=waiters.findIndex(x=>x.p(value));
  if(i>=0){const w=waiters.splice(i,1)[0];clearTimeout(w.timer);w.resolve(value)}else queue.push(value);
 });
 const opened=new Promise((resolve,reject)=>{ws.once('open',resolve);ws.once('error',reject)});
 function wait(p){
  const i=queue.findIndex(p);if(i>=0)return Promise.resolve(queue.splice(i,1)[0]);
  return new Promise((resolve,reject)=>{const waiter={p,resolve,timer:setTimeout(()=>{const j=waiters.indexOf(waiter);if(j>=0)waiters.splice(j,1);reject(Error('message timeout'))},3000)};waiters.push(waiter)});
 }
 return {ws,opened,wait};
}
test('real local WebSocket transport: two independent clients, shared start, authoritative motion, reconnect, origin gate',async()=>{
 let t=1000;const relay=createRelay({origins:[ORIGIN],clock:()=>t,tickMs:15});
 const addr=await relay.listen(),url='ws://127.0.0.1:'+addr.port+'/race-v1';
 const clients=[];
 try{
  const blocked=client(url,'https://other.example.test');clients.push(blocked);await assert.rejects(blocked.opened);
  const a=client(url),b=client(url);clients.push(a,b);await Promise.all([a.opened,b.opened]);
  command(a.ws,'create',{nick:'Roman',config:{track:'kirov',hp:9,dir:1}});
  const A=await a.wait(x=>x.type==='session');assert.equal(A.room.players.length,1);
  command(b.ws,'join',{nick:'Friend',code:A.room.code});const B=await b.wait(x=>x.type==='session');assert.equal(B.room.players.length,2);
  assert.ok(!JSON.stringify(B.room).includes(A.token));assert.notEqual(A.id,B.id);
  command(b.ws,'start');assert.match((await b.wait(x=>x.type==='error')).message,/host/);
  command(a.ws,'start');const startA=await a.wait(x=>x.type==='snapshot'&&x.room.startAt!==null),startB=await b.wait(x=>x.type==='snapshot'&&x.room.startAt!==null);
  assert.equal(startA.room.startAt,startB.room.startAt);
  t=startA.room.startAt;
  // Renew valid throttle every 50 ms; the relay supplies all positions.
  for(let i=0;i<14;i++){
   command(a.ws,'input',{input:{seq:i,gas:true,brake:false,steer:0,reverse:false}});
   command(b.ws,'input',{input:{seq:i,gas:false,brake:true,steer:0,reverse:false}});
   t+=50;await a.wait(x=>x.type==='snapshot'&&x.room.serverNow===t&&x.room.players[0].ack>=i);
  }
  const moving=await b.wait(x=>x.type==='snapshot'&&x.room.tick>=100);
  assert.ok(moving.room.players[0].state.v>0);
  command(a.ws,'input',{input:{seq:999,gas:true,brake:false,steer:0,reverse:false,x:999}});
  assert.match((await a.wait(x=>x.type==='error')).message,/shape/);
  const b2=client(url);clients.push(b2);await b2.opened;command(b2.ws,'reconnect',{code:A.room.code,token:B.token});
  const resumed=await b2.wait(x=>x.type==='session');assert.equal(resumed.id,B.id);assert.equal(resumed.room.players[1].slot,B.room.players[1].slot);
  assert.equal(resumed.room.startAt,startA.room.startAt);assert.notEqual(resumed.lease,B.lease);
 }finally{for(const c of clients)c.ws.terminate();await relay.close()}
});
test('real local WebSocket fidelity room: locked initial scenario, independent packs, reconnect',async()=>{
 let t=1000;const relay=createRelay({origins:[ORIGIN],clock:()=>t,tickMs:15});
 const addr=await relay.listen(),url='ws://127.0.0.1:'+addr.port+'/race-v1',clients=[];
 try{
  const a=client(url),b=client(url);clients.push(a,b);await Promise.all([a.opened,b.opened]);
  command(a.ws,'create',{nick:'Roman',config:{track:'kirov',hp:9,dir:1,physics:'fidelity-v1',initial:{soc:1000,remaining:40}}});
  assert.match((await a.wait(x=>x.type==='error')).message,/scenario/);
  for(const track of ['kazan','kazan-v3','shikana','paris']){
   command(a.ws,'create',{nick:'Roman',config:{track,hp:9,dir:-1}});
   assert.match((await a.wait(x=>x.type==='error')).message,/unsupported demo track layout/);
  }
  command(a.ws,'create',{nick:'Roman',config:{track:'kirov',layout_revision:'legacy',hp:9,dir:-1,physics:'fidelity-v1',initial:{soc:8,remaining:40}}});
  const A=await a.wait(x=>x.type==='session');
  command(b.ws,'join',{nick:'Friend',code:A.room.code,config:{physics:'stable',initial:{soc:100,remaining:100}}});
  const B=await b.wait(x=>x.type==='session');assert.deepEqual(B.room.config.initial,{soc:8,remaining:40});
  command(a.ws,'start');
  const start=await a.wait(x=>x.type==='snapshot'&&x.room.startAt!==null);
  const also=await b.wait(x=>x.type==='snapshot'&&x.room.startAt!==null);assert.equal(start.room.startAt,also.room.startAt);
  for(const p of start.room.players)assert.deepEqual(p.state.fidelity.values.slice(0,3),[40,40,8]);
  t=start.room.startAt;
  for(let i=0;i<30;i++){
   command(a.ws,'input',{input:{seq:i,gas:true,brake:false,steer:0,reverse:false}});
   command(b.ws,'input',{input:{seq:i,gas:false,brake:true,steer:0,reverse:false}});
   t+=50;await a.wait(x=>x.type==='snapshot'&&x.room.serverNow===t&&x.room.players[0].ack>=i);
  }
  const moving=await b.wait(x=>x.type==='snapshot'&&x.room.tick>=250);
  const [active,parked]=moving.room.players;
  assert.ok(active.state.v>1&&active.state.charge<parked.state.charge);
  assert.ok(active.state.fidelity.values[4]>parked.state.fidelity.values[4]);
  command(a.ws,'input',{input:{seq:999,gas:true,brake:false,steer:0,reverse:false,fidelity:{values:[100,100,100]}}});
  assert.match((await a.wait(x=>x.type==='error')).message,/shape/);
  const a2=client(url);clients.push(a2);await a2.opened;command(a2.ws,'reconnect',{code:A.room.code,token:A.token});
  const resumed=await a2.wait(x=>x.type==='session');assert.equal(resumed.id,A.id);assert.equal(resumed.room.config.physics,'fidelity-v1');
  assert.ok(resumed.room.players[0].state.charge<=active.state.charge&&resumed.room.players[0].state.charge<8);
  assert.equal(resumed.room.startAt,start.room.startAt);
  assert.ok(resumed.room.players[0].state.fidelity.values[0]<=40);
  command(a2.ws,'leave');await a2.wait(x=>x.type==='left');
  t+=1000;command(b.ws,'leave');await b.wait(x=>x.type==='left');
  const end=client(url);clients.push(end);await end.opened;command(end.ws,'reconnect',{code:A.room.code,token:B.token});
  const final=(await end.wait(x=>x.type==='session')).room.result;
  assert.equal(final.status,'final');const driver=final.drivers.find(p=>p.id===A.id).resources.terminal,stationary=final.drivers.find(p=>p.id===B.id).resources.terminal;
  assert.ok(driver.batteryWh>stationary.batteryWh);assert.ok(driver.elapsedMs<stationary.elapsedMs);
  assert.equal(final.drivers[0].resources.laps.length,0);assert.equal(final.drivers[1].resources.laps.length,0);
 }finally{for(const c of clients)c.ws.terminate();await relay.close()}
});
test('final receipt signed once and identical after reconnect from a cancelled race',async()=>{
 const {generateKeyPairSync}=await import('node:crypto');
 const {createResultSigner,verifyRaceReceipt}=await import('./receipt.mjs');
 const pair=generateKeyPairSync('ed25519'),signer=createResultSigner(pair.privateKey);let signs=0,t=1000;
 const relay=createRelay({origins:[ORIGIN],clock:()=>t,tickMs:15,resultSigner:{sign:r=>{signs++;return signer.sign(r)}}});
 const addr=await relay.listen(),url='ws://127.0.0.1:'+addr.port+'/race-v1',clients=[];
 try{
  const a=client(url),b=client(url);clients.push(a,b);await Promise.all([a.opened,b.opened]);
  command(a.ws,'create',{nick:'Host',config:{track:'kirov',hp:6,dir:1}});const A=await a.wait(x=>x.type==='session');
  command(b.ws,'join',{nick:'Guest',code:A.room.code});const B=await b.wait(x=>x.type==='session');
  command(a.ws,'start');const start=await a.wait(x=>x.type==='snapshot'&&x.room.startAt!=null);assert.ok(start.room.startAt>t);
  command(a.ws,'leave');await a.wait(x=>x.type==='left');
  command(b.ws,'leave');await b.wait(x=>x.type==='left');
  const c=client(url);clients.push(c);await c.opened;command(c.ws,'reconnect',{code:A.room.code,token:B.token});
  const first=await c.wait(x=>x.type==='session');
  assert.equal(first.room.result.status,'cancelled');assert.ok(verifyRaceReceipt(first.room.receipt,pair.publicKey));assert.equal(signs,1);
  const next=await c.wait(x=>x.type==='snapshot'&&x.room.receipt);
  assert.deepEqual(next.room.receipt,first.room.receipt);assert.equal(signs,1);
 }finally{for(const c of clients)c.ws.terminate();await relay.close()}
});
