/** Isolated, opt-in idempotent admission for the HTTP authority prototype.
 * An operation key is a per-operation 256-bit client secret (not a public ID).
 * Never log it, store it in the room, or reuse it across admissions.
 * No production network binding. */
const enc=new TextEncoder();
const hex=x=>Array.from(x,n=>n.toString(16).padStart(2,'0')).join('');
const keyOK=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const authOK=x=>typeof x==='string'&&/^[a-f0-9]{48}$/.test(x);
const codeOK=x=>typeof x==='string'&&/^[A-F0-9]{8}$/.test(x);
const hash=async x=>hex(new Uint8Array(await crypto.subtle.digest('SHA-256',enc.encode(x))));
export const ADMISSION_TTL=120000,ADMISSION_CAP=32;
export const newOperationKey=()=>hex(crypto.getRandomValues(new Uint8Array(32)));
const fields=(p,keys)=>p&&Object.keys(p).every(k=>keys.includes(k));
function canonical(v){
 if(v===null||typeof v!=='object')return JSON.stringify(v);
 if(Array.isArray(v))return '['+v.map(canonical).join(',')+']';
 return '{'+Object.keys(v).sort().map(k=>JSON.stringify(k)+':'+canonical(v[k])).join(',')+'}';
}
const operation=async (key,scope)=>{
 if(!keyOK(key))throw Error('invalid operation key');
 return hash('ekart-admission-v1|'+scope+'|'+key);
};
const tokenFor=async(key,code,raceId,type)=>(await hash('ekart-admission-token-v1|'+code+'|'+raceId+'|'+type+'|'+key)).slice(0,48);
const authHash=async s=>new Uint8Array(await crypto.subtle.digest('SHA-256',enc.encode(s)));
const output=(p,token,room)=>({id:p.id,token,lease:p.lease,room:room.snapshot()});
export function createLedger(){return {version:1,admissions:[],reconnects:{}};}
export function readLedger(state){
 const l=state.admissions;
 if(!l||l.version!==1||!Array.isArray(l.admissions)||l.admissions.length>ADMISSION_CAP||!l.reconnects||typeof l.reconnects!=='object')throw Error('invalid admission ledger');
 return l;
}
function assertFresh(r,now){
 if(now<r.at||now-r.at>ADMISSION_TTL)throw Error('operation expired');
}
export async function admissionCode(key){
 if(!keyOK(key))throw Error('invalid operation key');
 return (await hash('ekart-admission-room-v1|'+key)).slice(0,8).toUpperCase();
}
export async function admissionFingerprint(p){
 return hash(canonical({type:p.type,nick:typeof p.nick==='string'?p.nick.trim():p.nick,...(p.type==='create'?{config:p.config}:{})}));
}
export async function admit(room,l,p,now,{allowNew=true,beforeNew=()=>{}}={}){
 const op=await operation(p.operationKey,room.code+'|'+p.type),fingerprint=await admissionFingerprint(p),prior=l.admissions.find(x=>x.op===op);
 const token=await tokenFor(p.operationKey,room.code,room.raceId,p.type);
 if(prior){
  assertFresh(prior,now);
  if(prior.fingerprint!==fingerprint)throw Error('operation differs');
  const member=room.players.find(x=>x.id===prior.id);
  if(!member||!member.connected||member.withdrawn||await hash(member.lease)!==prior.leaseHash)throw Error('admission superseded');
  await room._member(token,member.lease);
  return {answer:output(member,token,room),replay:true};
 }
 if(!allowNew||l.admissions.length>=ADMISSION_CAP)throw Error('admission unavailable');
 beforeNew();
 const joined=await room.join(p.nick,now,null,true),member=room.players.find(x=>x.id===joined.id);
 member.hash=await authHash(token);
 l.admissions.push({op,fingerprint,id:member.id,leaseHash:await hash(member.lease),at:now});
 return {answer:output(member,token,room),replay:false};
}
export async function reconnect(room,l,p,now,{beforeNew=()=>{}}={}){
 if(!authOK(p.token)||!authOK(p.expectedLease))throw Error('invalid reconnect auth');
 const op=await operation(p.operationKey,room.code+'|reconnect');
 const tokenHash=await authHash(p.token);
 const member=room.players.find(x=>{let d=0;for(let i=0;i<32;i++)d|=x.hash[i]^tokenHash[i];return d===0;});
 if(!member||member.withdrawn)throw Error('unauthorized reconnect');
 const prior=l.reconnects[member.id];
 if(prior?.op===op){
  assertFresh(prior,now);
  if(prior.expectedHash!==await hash(p.expectedLease)||prior.leaseHash!==await hash(member.lease)||!member.connected)throw Error('reconnect superseded');
  return {answer:output(member,p.token,room),replay:true};
 }
 // CAS on the observed lease: an older operation cannot rotate a newer lease.
 // Also retain bounded per-member history so reusing a previous secret is
 // rejected even with a modified expected lease. No silent eviction/replay.
 const used=prior?.used??[];
 if(used.includes(op)||used.length>=ADMISSION_CAP||member.lease!==p.expectedLease)throw Error('stale reconnect operation');
 beforeNew(member);
 const newSession=await room.reconnect(p.token,now,true);
 l.reconnects[member.id]={op,expectedHash:await hash(p.expectedLease),leaseHash:await hash(newSession.lease),at:now,used:[...used,op]};
 return {answer:newSession,replay:false};
}
export function validateAdmission(p){
 if(!keyOK(p.operationKey))throw Error('invalid operation key');
 const base=['protocol','type','operationKey'];
 if(p.type==='create'){
  if(!fields(p,[...base,'config','nick'])||!p.config||typeof p.config!=='object'||Array.isArray(p.config)||!fields(p.config,['hp','dir','track','layout_revision','kartId','physics','initial']))throw Error('invalid create');
 }else if(p.type==='join'){
  if(!codeOK(p.code)||!fields(p,[...base,'code','nick']))throw Error('invalid join');
 }else if(p.type==='reconnect'){
  if(!codeOK(p.code)||!fields(p,[...base,'code','token','expectedLease']))throw Error('invalid reconnect');
 }else throw Error('invalid admission');
}
