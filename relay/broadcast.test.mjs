import test from 'node:test';
import assert from 'node:assert/strict';
import {WebSocket} from 'ws';
import {createRelay} from './server.mjs';
import {PROTOCOL} from './room-authority.mjs';
const origin='https://e-kart.example.test';
const until=(f,timeout=4000)=>new Promise((resolve,reject)=>{const start=Date.now();const run=()=>{if(f())return resolve();if(Date.now()-start>timeout)return reject(Error('timeout'));setTimeout(run,5)};run()});
test('six racing peers receive one identical authoritative wire frame from one serialization',async()=>{
 let now=1000;const r=createRelay({origins:[origin],tickMs:12,clock:()=>now});const addr=await r.listen(),url='ws://127.0.0.1:'+addr.port+'/race-v1';const peers=[];
 async function open(type,params){const ws=new WebSocket(url,{origin}),p={ws,session:null,packets:new Map()};peers.push(p);
  ws.on('message',raw=>{const message=JSON.parse(raw.toString());if(message.type==='session')p.session=message;if(message.type==='snapshot'&&Number.isInteger(message.room.testFrame))p.packets.set(message.room.testFrame,raw.toString())});
  await until(()=>ws.readyState===WebSocket.OPEN);ws.send(JSON.stringify({protocol:PROTOCOL,type,...params}));await until(()=>p.session);return p;
 }
 try{
  const first=await open('create',{nick:'Host',config:{track:'kirov',hp:6,dir:1}}),code=first.session.room.code;
  for(let i=1;i<6;i++)await open('join',{nick:'Guest '+i,code});
  const room=r.rooms.get(code).room,original=room.snapshot.bind(room);const encodes=new Map();let frame=0;
  room.snapshot=()=>{const value=original(),id=++frame;return {...value,toJSON(){encodes.set(id,(encodes.get(id)??0)+1);return {...value,testFrame:id}}}};
  first.ws.send(JSON.stringify({protocol:PROTOCOL,type:'start'}));await until(()=>room.startAt!==null);now=room.startAt+100;
  await until(()=>[...peers[0].packets.keys()].filter(id=>peers.every(p=>p.packets.has(id))&&JSON.parse(peers[0].packets.get(id)).room.tick>0).length>=5);
  const common=[...peers[0].packets.keys()].filter(id=>peers.every(p=>p.packets.has(id))&&JSON.parse(peers[0].packets.get(id)).room.tick>0);
  assert.ok(common.length>=5);for(const id of common){assert.equal(encodes.get(id),1);const wire=peers[0].packets.get(id);assert.ok(peers.every(p=>p.packets.get(id)===wire));assert.equal(JSON.parse(wire).room.players.length,6)}
  console.log('verified identical racing frames',common.length,'peers',peers.length,'serializations per frame',encodes.get(common[0]));
 }finally{for(const p of peers)p.ws.terminate();await r.close()}
});
