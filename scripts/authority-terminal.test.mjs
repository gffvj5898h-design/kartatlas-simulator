import test from 'node:test';
import assert from 'node:assert/strict';
import '../public/authority-client.js';
const {create,PROTOCOL}=globalThis.EkartAuthorityClient;
const code='ABCD1234',token='a'.repeat(48),endpoint='ws://127.0.0.1:8080/race-v1',key='ekart-authority-tab-v1';
function fixture(saved=false){
 const mem=new Map(),storage={getItem:k=>mem.get(k),setItem:(k,v)=>mem.set(k,v),removeItem:k=>mem.delete(k)};
 if(saved)storage.setItem(key,JSON.stringify({endpoint,code,token}));
 const sockets=[],timers=new Map(),events=[];let serial=0,time=1000;
 class Socket{
  constructor(){this.readyState=0;this.handlers={};this.sent=[];sockets.push(this);}
  addEventListener(k,f){this.handlers[k]=f}
  fire(k,v){this.handlers[k]?.(v)}
  open(){this.readyState=1;this.fire('open',{})}
  message(m){this.fire('message',{data:JSON.stringify(m)})}
  send(raw){this.sent.push(JSON.parse(raw))}
  close(){this.readyState=3;this.fire('close',{code:1000})}
  closed(code){this.readyState=3;this.fire('close',{code})}
 }
 const c=create(endpoint,{Socket,storage,now:()=>time,schedule:(f,ms)=>{timers.set(++serial,{f,ms});return serial;},cancel:i=>timers.delete(i)});
 c.listen({error:m=>events.push(m),terminal:m=>events.push('terminal:'+m)});
 return {c,mem,sockets,timers,events,at:t=>time=t};
}
function session(s,started=false){s.message({type:'session',protocol:PROTOCOL,token,id:'me',room:{protocol:PROTOCOL,code,players:[{id:'me',ack:0,finishMs:null}],serverNow:1000,tick:0,startAt:started?2000:null}})}
test('expired saved token is erased immediately; ordinary lobby actions become available',()=>{
 const f=fixture(true);assert.equal(f.c.resume(),true);const s=f.sockets[0];s.open();assert.equal(s.sent[0].type,'reconnect');
 s.message({type:'error',message:'room not found'});
 assert.equal(f.c.hasSaved,false);assert.equal(f.c.room,null);assert.equal(f.c.connected,false);assert.equal(f.timers.size,0);
 assert.match(f.events.at(-1),/Комната закрыта/);f.c.create('Host',{hp:6});f.sockets.at(-1).open();
 assert.equal(f.sockets.at(-1).sent[0].type,'create');
});
test('server expiry closes active race without invented finish or reconnect loop',()=>{
 const f=fixture();f.c.create('Host',{hp:6});const s=f.sockets[0];s.open();session(s,true);assert.ok(f.c.hasSaved);
 s.closed(4006);assert.equal(f.c.hasSaved,false);assert.equal(f.c.connected,false);assert.equal(f.timers.size,0);assert.equal(f.c.room.startAt,2000);assert.equal(f.c.room.result,undefined);
 assert.equal(f.c.sendInput({gas:true,steer:0}),false);f.c.leave();assert.equal(f.c.room,null);
});
test('recoverable network close still reconnects using same token',()=>{
 const f=fixture();f.c.create('Host',{hp:6});const s=f.sockets[0];s.open();session(s);
 s.closed(1006);assert.ok(f.c.hasSaved);assert.equal(f.timers.size,1);
 const [i,t]=[...f.timers][0];f.timers.delete(i);t.f();const next=f.sockets.at(-1);next.open();
 assert.equal(next.sent[0].type,'reconnect');assert.equal(next.sent[0].token,token);
 session(next);assert.equal(f.c.connected,true);
});
test('join rejection returns to lobby and preserves exact reason',()=>{
 const f=fixture();f.c.join('Guest',code);const s=f.sockets[0];s.open();s.message({type:'error',message:'room not found'});
 assert.equal(f.c.hasSaved,false);assert.equal(f.c.room,null);assert.equal(f.timers.size,0);assert.equal(f.events.at(-1),'room not found');
});

test('half-open socket with duplicate state triggers exactly one reconnect without changing membership',()=>{
 const f=fixture();f.c.create('Host',{hp:6});const s=f.sockets[0];s.open();session(s,true);const room=f.c.room;
 f.at(2600);assert.equal(f.c.sendInput({gas:true,steer:0}),false);
 assert.equal(f.c.sendInput({gas:false,brake:true,steer:0},true),true);
 f.at(5000);s.message({type:'snapshot',room});assert.equal(f.c.network().snapshotAgeMs,4000);assert.equal(f.c.lastReceived,1000);assert.equal(f.c.healthCheck(),false);
 f.at(5500);assert.equal(f.c.healthCheck(),true);assert.equal(f.c.connected,false);assert.equal(f.c.hasSaved,true);
 assert.equal(f.c.healthCheck(),false);assert.equal(f.timers.size,1);assert.equal(f.c.room.startAt,2000);
 const [i,t]=[...f.timers][0];f.timers.delete(i);t.f();const next=f.sockets.at(-1);next.open();
 assert.equal(next.sent[0].type,'reconnect');assert.equal(next.sent[0].token,token);
 session(next,true);assert.equal(f.c.connected,true);assert.equal(f.c.healthCheck(),false);
});
test('unanswered create never repeats unconfirmed initial operation',()=>{
 const f=fixture();f.c.create('Host',{hp:6});const s=f.sockets[0];s.open();f.at(11000);
 assert.equal(f.c.healthCheck(),true);assert.equal(f.c.room,null);assert.equal(f.c.hasSaved,false);assert.equal(f.timers.size,0);
 assert.match(f.events.at(-1),/не подтвердил/);
});
test('unanswered recovery is bounded by the existing retry budget',()=>{
 const f=fixture(true);assert.equal(f.c.resume(),true);f.sockets[0].open();f.at(11000);
 assert.equal(f.c.healthCheck(),true);assert.equal(f.c.hasSaved,true);assert.equal(f.timers.size,1);
 const [i,t]=[...f.timers][0];f.timers.delete(i);t.f();assert.equal(f.sockets.length,2);
});
