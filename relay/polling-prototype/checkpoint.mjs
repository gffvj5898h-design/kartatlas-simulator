/** Server-only checkpoint adapter. Nothing in this envelope is returned to the
 * browser. Authenticate before committing; never hydrate a client payload. */
const copy=v=>JSON.parse(JSON.stringify(v));
const tokenHashOK=h=>typeof h==='string'&&/^[a-f0-9]{64}$/.test(h);
const tokenOK=t=>typeof t==='string'&&/^[a-f0-9]{48}$/.test(t);
const hex=(x,n)=>typeof x==='string'&&new RegExp('^[a-f0-9]{'+n+'}$','i').test(x);
export function exportRoom(room){
 const protocol='ekart-room-checkpoint-v1';
 const players=room.players.map(p=>{
  const {kart,hash,...rest}=p;
  return {...copy(rest),hash:Array.from(hash,x=>x.toString(16).padStart(2,'0')).join(''),kart:kart?.checkpoint()??null};
 });
 return {protocol,code:room.code,raceId:room.raceId,config:copy(room.config),players,
  host:room.host,startAt:room.startAt,tick:room.tick,now:room.now,closed:room.closed,
  finalResult:room.finalResult?copy(room.finalResult):null};
}
export function restoreRoom(data,AuthorityRoom,createKart){
 if(!data||data.protocol!=='ekart-room-checkpoint-v1'||!hex(data.code,8)||!hex(data.raceId,32)||
  !Array.isArray(data.players)||data.players.length>6||!Number.isSafeInteger(data.tick)||data.tick<0||
  !Number.isFinite(data.now)||data.now<0||!(data.startAt===null||Number.isFinite(data.startAt))||typeof data.closed!=='boolean')throw Error('invalid stored room');
 if(data.config?.identity!==undefined)throw Error('verified rooms not supported by polling prototype');
 // Recheck the supported track, layout, power and resource scenario through
 // the existing authority constructor. Config never comes from a client restore.
 const room=new AuthorityRoom(data.config);
 if(JSON.stringify(room.config)!==JSON.stringify(data.config))throw Error('stored configuration mismatch');
 room.code=data.code;room.raceId=data.raceId;room.host=data.host;room.startAt=data.startAt;room.tick=data.tick;room.now=data.now;room.closed=data.closed;
 room.finalResult=data.finalResult?copy(data.finalResult):null;
 const ids=new Set();
 room.players=data.players.map((raw,i)=>{
  if(!raw||!hex(raw.id,16)||ids.has(raw.id)||raw.slot!==i||!tokenHashOK(raw.hash)||!tokenOK(raw.lease)||
    typeof raw.connected!=='boolean'||typeof raw.ready!=='boolean'||!Number.isSafeInteger(raw.seq)||raw.seq< -1||
    !Array.isArray(raw.queue)||raw.queue.length>180||!Array.isArray(raw.lapTimes)||raw.lapTimes.length>3||
    !Array.isArray(raw.resourceLaps)||raw.resourceLaps.length>3||(room.startAt===null?raw.kart!==null:raw.kart===null))throw Error('invalid stored member');
  ids.add(raw.id);const {hash,kart,...rest}=copy(raw);let body=null;
  if(kart){
   body=createKart({x:0,z:0,a:0,p:0,dir:room.config.dir},room.config.hp,room.trackData,room.config.kartId,room.config.initial??null);
   body.restore(kart);
  }
  return {...rest,hash:Uint8Array.from(hash.match(/../g),x=>parseInt(x,16)),kart:body};
 });
 if(room.players.length&&!ids.has(room.host)||!room.players.length&&room.host!==null)throw Error('invalid stored room host');
 return room;
}
