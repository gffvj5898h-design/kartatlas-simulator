import test from 'node:test';
import assert from 'node:assert/strict';
import {WebSocket} from 'ws';
import {createRelay} from './server.mjs';
import '../public/authority-client.js';
const KEY='ekart-authority-tab-v1',origin='https://e-kart.example.test';
const sockets=[];
class Socket extends WebSocket{constructor(url){super(url,{origin});sockets.push(this)}}
const store=()=>{const m=new Map();return {getItem:k=>m.get(k),setItem:(k,v)=>m.set(k,v),removeItem:k=>m.delete(k)}};
function until(f,timeout=4000){return new Promise((resolve,reject)=>{let started=Date.now();const run=()=>{if(f())return resolve();if(Date.now()-started>timeout)return reject(Error('timeout'));setTimeout(run,10)};run()})}
test('duplicate tab can take over once; replaced tab cannot resume or clear the new tab lease',async()=>{
 const r=createRelay({origins:[origin],tickMs:15}),addr=await r.listen(),url='ws://127.0.0.1:'+addr.port+'/race-v1';
 const aStore=store(),bStore=store(),A=globalThis.EkartAuthorityClient.create(url,{Socket,storage:aStore}),B=globalThis.EkartAuthorityClient.create(url,{Socket,storage:bStore});
 let C=null,D=null;const terminal=[];
 try{
  A.create('Host',{track:'kirov',hp:6,dir:1});await until(()=>A.connected);
  B.join('Guest',A.room.code);await until(()=>B.connected&&A.room.players.length===2);
  A.start();await until(()=>A.room.startAt&&B.room.startAt);
  B.listen({terminal:m=>terminal.push(m)});
  const id=B.id,code=B.room.code,dup=store();dup.setItem(KEY,bStore.getItem(KEY));
  C=globalThis.EkartAuthorityClient.create(url,{Socket,storage:dup});assert.equal(C.resume(),true);
  await until(()=>C.connected&&C.id===id&&!B.connected&&terminal.length===1);
  assert.equal(B.hasSaved,false);assert.equal(B.resume(),false);assert.equal(B.canResume(code),false);assert.equal(bStore.getItem(KEY),undefined);
  assert.equal(C.connected,true);assert.equal(C.hasSaved,true);assert.equal(C.room.players.length,2);
  // Real reload using the same storage must preserve the newer instance.
  D=globalThis.EkartAuthorityClient.create(url,{Socket,storage:dup});assert.equal(D.resume(),true);
  await until(()=>D.connected&&!C.connected);
  assert.equal(C.hasSaved,false);assert.equal(C.resume(),false);assert.equal(D.hasSaved,true);
  C.leave();assert.equal(D.hasSaved,true);assert.equal(D.id,id);
 }finally{A.leave();B.leave();C?.leave();D?.leave();for(const s of sockets)s.terminate();await r.close()}
});
test('translated unauthorized and missing-room responses terminate based on protocol text, not presentation language',()=>{
 const original=globalThis.KartatlasLanguage;
 globalThis.KartatlasLanguage={translateServerMessage:x=>'TRANSLATED '+x};
 const instances=[];
 class FakeSocket{constructor(){this.handlers={};this.readyState=1;instances.push(this)}addEventListener(k,f){this.handlers[k]=f}send(){}close(){}}
 try{for(const raw of ['unauthorized','room not found']){
  const storage=store(),url='ws://127.0.0.1:1234/race-v1';storage.setItem(KEY,JSON.stringify({endpoint:url,code:'AABBCCDD',token:'a'.repeat(48)}));
  const pending=[],terminal=[],client=globalThis.EkartAuthorityClient.create(url,{Socket:FakeSocket,storage,schedule:(f,n)=>{pending.push(f);return 1},cancel:()=>{}});
  client.listen({terminal:m=>terminal.push(m)});assert.equal(client.resume(),true);
  const own=instances.at(-1);own.handlers.message({data:JSON.stringify({type:'error',protocol:'ekart-authority-v1',message:raw})});
  assert.equal(client.hasSaved,false);assert.equal(client.room,null);assert.equal(terminal.length,1);assert.equal(pending.length,0);
 }}finally{globalThis.KartatlasLanguage=original}
});
