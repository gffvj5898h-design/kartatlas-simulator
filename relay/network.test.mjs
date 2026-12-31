import test from 'node:test';
import assert from 'node:assert/strict';
import {WebSocket} from 'ws';
import {createRelay} from './server.mjs';
import '../public/authority-client.js';
const P=globalThis.EkartAuthorityClient.PROTOCOL,origin='https://e-kart.example.test',code='A1B2C3D4',me='driver-a',other='driver-b',token='a'.repeat(48);
class FakeSocket{
 static last;constructor(){FakeSocket.last=this;this.readyState=0;this.listeners={};this.sent=[];}
 addEventListener(k,f){(this.listeners[k]??=[]).push(f)} emit(k,v={}){for(const f of this.listeners[k]??[])f(v)}
 open(){this.readyState=1;this.emit('open')} send(s){this.sent.push(JSON.parse(s))} message(m){this.emit('message',{data:JSON.stringify(m)})}
 close(){this.readyState=3;this.emit('close',{code:1000})}
}
function room(serverNow,tick,x=0,lagMs=0){const st={x,z:0,a:0,v:1,lateralSpeed:0,yaw:0,steer:0,height:0,progress:x,charge:100,frontTemp:55,rearTemp:55};return {protocol:P,code,host:me,tick,serverNow,lagMs,startAt:1000,config:{hp:6},players:[{id:me,slot:0,ack:-1,state:st,finishMs:null},{id:other,slot:1,ack:-1,state:st,finishMs:null}]};}
function fake(feature=true){let t=5000;const api=globalThis.EkartAuthorityClient.create('ws://127.0.0.1:8080/race-v1',{Socket:FakeSocket,now:()=>t,storage:{getItem(){return null},setItem(){},removeItem(){}}});api.create('Roman',{hp:6});const ws=FakeSocket.last;ws.open();ws.message({type:'session',protocol:P,id:me,token,room:room(1000,0),...(feature?{features:['net-v1']}: {})});return {api,ws,at:n=>t=n};}
test('measurement is negotiated, checks opaque ping sequence, separates RTT from state age and server queue',()=>{
 const {api,ws,at}=fake(),ping=ws.sent.find(x=>x.type==='ping');assert.ok(ping);assert.deepEqual(Object.keys(ping).sort(),['protocol','seq','type']);
 at(5080);ws.message({type:'pong',protocol:P,seq:ping.seq+1,serverNow:1080});assert.equal(api.network().rttMs,null);
 ws.message({type:'pong',protocol:P,seq:ping.seq,serverNow:1080});assert.equal(api.network().rttMs,80);assert.equal(api.network().jitterMs,0);
 at(5130);ws.message({type:'snapshot',room:room(1050,1,1,320)});assert.equal(api.network().serverLagMs,320);assert.equal(api.network().snapshotAgeMs,0);
 at(5540);assert.equal(api.network().snapshotAgeMs,410);assert.equal(api.network().rttMs,80);
 at(6200);ws.message({type:'snapshot',room:room(1100,2,2,5)});const ping2=ws.sent.filter(x=>x.type==='ping').at(-1);assert.notEqual(ping.seq,ping2.seq);
 at(6340);ws.message({type:'pong',protocol:P,seq:ping2.seq,serverNow:1230});assert.equal(api.network().rttMs,95);assert.equal(api.network().jitterMs,15);
 api.leave();assert.equal(api.network().connected,false);assert.equal(api.network().rttMs,null);
});
test('jitter reserve is bounded, remote rendering never rewinds or extrapolates, legacy relay receives no probe',()=>{
 const {api,ws,at}=fake();at(5050);ws.message({type:'snapshot',room:room(1050,1,10)});at(5100);ws.message({type:'snapshot',room:room(1100,2,20)});at(5150);ws.message({type:'snapshot',room:room(1150,3,30)});const x0=api.positions()[0][0];
 at(5380);ws.message({type:'snapshot',room:room(1200,4,40)});const n=api.network();assert.ok(n.interpolationMs>100&&n.interpolationMs<=240);const x1=api.positions()[0][0];assert.ok(x1>=x0&&x1<=40);
 at(5700);assert.ok(api.positions()[0][0]<=40);assert.notEqual(api.network().snapshotAgeMs,null);
 // A retroactive snapshot must not rewind latest server state.
 ws.message({type:'snapshot',room:room(1190,4,1)});assert.equal(api.room.serverNow,1200);api.leave();
 const l=fake(false);assert.equal(l.api.network().supported,false);assert.equal(l.api.network().interpolationMs,100);assert.ok(!l.ws.sent.some(x=>x.type==='ping'));l.api.leave();
});
function until(f,timeout=4000){return new Promise((resolve,reject)=>{const t=Date.now();const run=()=>{if(f())return resolve();if(Date.now()-t>timeout)return reject(Error('timeout'));setTimeout(run,10)};run()})}
test('real loopback relay advertises and echoes probe without changing room physics or input protocol',async()=>{
 const r=createRelay({origins:[origin],tickMs:30}),addr=await r.listen(),url='ws://127.0.0.1:'+addr.port+'/race-v1';const sockets=[];
 class Socket extends WebSocket{constructor(u){super(u,{origin});sockets.push(this)}}
 const A=globalThis.EkartAuthorityClient.create(url,{Socket}),B=globalThis.EkartAuthorityClient.create(url,{Socket});
 try{A.create('Roman',{track:'kirov',hp:6,dir:1});await until(()=>A.connected&&A.network().rttMs!==null);assert.ok(A.network().supported);assert.equal(A.room.startAt,null);assert.equal(A.room.tick,0);
 B.join('Friend',A.room.code);await until(()=>B.connected&&B.network().rttMs!==null&&A.room.players.length===2);assert.ok(B.network().supported);assert.equal(B.room.startAt,null);assert.equal(B.room.tick,0);
 A.start();await until(()=>A.room.startAt!==null&&B.room.startAt===A.room.startAt);assert.equal(A.room.tick,0);
 }finally{A.leave();B.leave();for(const s of sockets)s.terminate();await r.close()}
});
