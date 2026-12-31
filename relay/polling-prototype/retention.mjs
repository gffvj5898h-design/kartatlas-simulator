/** Optional bounded lifetime for the isolated protected polling prototype.
 * The deployment clock must be synchronized. A persisted SQL deletion floor
 * additionally fences replay after a room is reclaimed. No deployed route. */
import {admissionFingerprint,validateAdmission} from './admission.mjs';
const enc=new TextEncoder(),hex=x=>Array.from(new Uint8Array(x),n=>n.toString(16).padStart(2,'0')).join('');
const hash=async s=>hex(await crypto.subtle.digest('SHA-256',enc.encode(s)));
const stamp=n=>{if(!Number.isFinite(n)||n<0||!Number.isSafeInteger(Math.floor(n))||n>Number.MAX_SAFE_INTEGER-86400000*4)throw Error('invalid server clock');return Math.floor(n)};
export const UTC_DAY_MS=86400000;
export const RESERVATION_DEFAULTS=Object.freeze({dailyUnits:80000,maxMutations:18000,minStartRemaining:16501});
export const RESERVATION_OVERHEAD=16;
const grantRE=/^(0|[1-9][0-9]{0,15})\.([a-f0-9]{32})\.([a-f0-9]{64})$/;
export const RETENTION_DEFAULTS=Object.freeze({
 grantMs:120000,hardMs:1800000,idleMs:120000,finalMs:120000,deleteMarginMs:30000,
 roomCap:64,activeCap:16,createWindowMs:60000,createCap:4,burst:12,perSecond:8
});
export class RoomRetention{
 #key;#id;
 constructor(key,limits={},budgetLimits=null){
  if(!(key instanceof Uint8Array)||key.length!==32)throw Error('retention requires 256-bit server key');
  if(!limits||Object.keys(limits).some(k=>!(k in RETENTION_DEFAULTS)))throw Error('invalid retention limits');
  this.limits=Object.freeze({...RETENTION_DEFAULTS,...limits});
  const q=this.limits;
  if(Object.values(q).some(v=>!Number.isSafeInteger(v)||v<=0||v>86400000)||q.activeCap>q.roomCap||q.roomCap>1024||q.createCap>q.roomCap||q.burst>64||q.perSecond>30||q.idleMs>q.hardMs||q.finalMs>q.hardMs)throw Error('invalid retention limits');
  if(budgetLimits!==null){
   if(!budgetLimits||typeof budgetLimits!=='object'||Array.isArray(budgetLimits)||Object.keys(budgetLimits).some(k=>!(k in RESERVATION_DEFAULTS)))throw Error('invalid room budget');
   this.budget=Object.freeze({...RESERVATION_DEFAULTS,...budgetLimits});
   const b=this.budget;
   if(Object.values(b).some(v=>!Number.isSafeInteger(v)||v<1)||b.dailyUnits>80000||b.maxMutations+RESERVATION_OVERHEAD>b.dailyUnits||b.minStartRemaining>b.maxMutations)throw Error('invalid room budget');
  }else this.budget=null;
  this.#key=crypto.subtle.importKey('raw',new Uint8Array(key),{name:'HMAC',hash:'SHA-256'},false,['sign','verify']);
 }
 async #sign(s){return hex(await crypto.subtle.sign('HMAC',await this.#key,enc.encode(s)))}
 async id(){return this.#id??=this.#sign('ekart-retention-policy-v1|'+JSON.stringify(this.limits)+(this.budget?'|reservation-v1|'+JSON.stringify(this.budget):''))}
 async #message(p,at,nonce){return JSON.stringify(['ekart-create-grant-v1',await this.id(),at,nonce,p.operationKey,await admissionFingerprint(p)])}
 async #code(p,nonce){return (await hash('ekart-retained-room-v1|'+p.operationKey+'|'+nonce)).slice(0,8).toUpperCase()}
 async prepare(p,now){
  const at=stamp(now),nonce=hex(crypto.getRandomValues(new Uint8Array(16)));
  const base={...p,type:'create'};validateAdmission(base);
  const grant=at+'.'+nonce+'.'+await this.#sign(await this.#message(base,at,nonce));
  return {grant,code:await this.#code(base,nonce),expiresAt:at+this.limits.grantMs};
 }
 async grant(p,now){
  const {grant,...base}=p;validateAdmission(base);
  if(typeof grant!=='string'||!grantRE.test(grant))throw Error('invalid create grant');
  const [,s,nonce,tag]=grantRE.exec(grant),at=Number(s),t=stamp(now);
  if(!Number.isSafeInteger(at)||t<at||t>=at+this.limits.grantMs)throw Error('create grant expired');
  const mac=Uint8Array.from(tag.match(/../g),x=>parseInt(x,16));
  if(!await crypto.subtle.verify('HMAC',await this.#key,mac,enc.encode(await this.#message(base,at,nonce))))throw Error('invalid create grant');
  return {base,code:await this.#code(base,nonce),grantHash:await hash(grant),grantUntil:at+this.limits.grantMs};
 }
 reservation(createdAt){
  if(!this.budget)return null;
  const day=Math.floor(createdAt/UTC_DAY_MS),lastDay=Math.floor((createdAt+this.limits.hardMs-1)/UTC_DAY_MS),b=this.budget;
  return {version:1,day,lastDay,dailyUnits:b.dailyUnits,maxMutations:b.maxMutations,minStartRemaining:b.minStartRemaining,units:b.maxMutations+RESERVATION_OVERHEAD};
 }
 checkMutationBudget(m,rev,{start=false}={}){
  if(!m?.budget)return;
  if(!Number.isSafeInteger(rev)||rev<0||rev>=m.budget.maxMutations)throw Error('room mutation budget exhausted');
  if(start&&m.budget.maxMutations-rev<m.budget.minStartRemaining)throw Error('room start budget insufficient');
 }
 budgetInfo(m,rev){
  return m?.budget?{remainingMutations:m.budget.maxMutations-rev,minimumStartRemaining:m.budget.minStartRemaining}:null;
 }
 async initial(grant,now){
  const t=stamp(now),q=this.limits;
  return {version:1,policy:await this.id(),grantHash:grant.grantHash,grantUntil:grant.grantUntil,createdAt:t,lastAt:t,closedAt:null,
   expiresAt:Math.min(t+q.hardMs,t+q.idleMs),purgeAfter:Math.max(t+q.idleMs,grant.grantUntil,t+q.createWindowMs)+q.deleteMarginMs,rates:{},...(this.budget?{budget:this.reservation(t)}:{})};
 }
 async read(state,now,{allowExpired=false}={}){
  const m=state.retention,t=stamp(now),q=this.limits;
  if(!m||m.version!==1||m.policy!==await this.id()||!m.rates||typeof m.rates!=='object'||Array.isArray(m.rates)||Object.keys(m.rates).length>32||
     ![m.grantUntil,m.createdAt,m.lastAt,m.expiresAt,m.purgeAfter].every(Number.isSafeInteger)||m.createdAt>m.lastAt||m.lastAt>t||
     !(m.closedAt===null||Number.isSafeInteger(m.closedAt)&&m.closedAt>=m.createdAt&&m.closedAt<=m.lastAt)||
     m.expiresAt!==Math.min(m.createdAt+q.hardMs,m.lastAt+q.idleMs,m.closedAt===null?Infinity:m.closedAt+q.finalMs)||
     m.purgeAfter!==Math.max(m.expiresAt,m.grantUntil,m.createdAt+q.createWindowMs)+q.deleteMarginMs||
     typeof m.grantHash!=='string'||!/^[a-f0-9]{64}$/.test(m.grantHash))throw Error('retention mode mismatch or clock rollback');
  const expected=this.reservation(m.createdAt);
  if(expected?(!m.budget||Object.keys(m.budget).length!==Object.keys(expected).length||Object.keys(expected).some(k=>m.budget[k]!==expected[k])):m.budget!==undefined)throw Error('room budget mode mismatch');
  if(!allowExpired&&t>=m.expiresAt)throw Error('room expired');
  return m;
 }
 check(m,now){const t=stamp(now);if(t<m.lastAt)throw Error('invalid server clock');if(t>=m.expiresAt)throw Error('room expired');}
 consume(m,id,now){
  const q=this.limits,t=stamp(now),r=m.rates[id];
  if(r&&(!Number.isFinite(r.balance)||r.balance<0||r.balance>q.burst||!Number.isSafeInteger(r.at)||r.at>t))throw Error('invalid rate state');
  const balance=r?Math.min(q.burst,r.balance+(t-r.at)*q.perSecond/1000):q.burst;
  if(balance<1)throw Error('room rate exceeded');
  m.rates[id]={balance:balance-1,at:t};
 }
 advance(m,room,now){
  const t=stamp(now),q=this.limits;
  this.check(m,t);m.lastAt=t;
  if(room.closed&&m.closedAt===null)m.closedAt=t;
  m.expiresAt=Math.min(m.createdAt+q.hardMs,t+q.idleMs,m.closedAt===null?Infinity:m.closedAt+q.finalMs);
  m.purgeAfter=Math.max(m.expiresAt,m.grantUntil,m.createdAt+q.createWindowMs)+q.deleteMarginMs;
  // Departed members cannot rejoin with their old admission secrets. Retain
  // reconnect rate across lease rotation, discard only removed lobby members.
  for(const id of Object.keys(m.rates))if(!room.players.some(p=>p.id===id))delete m.rates[id];
 }
}
