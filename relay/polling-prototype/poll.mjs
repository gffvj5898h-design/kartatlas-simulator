/** Local transport experiment: commands only, no client pose, private
 * persisted room; CAS commits before returning a successful projection.
 * A local HTTP server and a real isolated D1-style SQLite store are used
 * for tests. This module is deliberately NOT mounted in worker/index.js. */
import {exportRoom,restoreRoom} from './checkpoint.mjs';
import {FreshInput} from './freshness.mjs';
import {RoomRetention,UTC_DAY_MS} from './retention.mjs';
import {admissionCode,admit,reconnect,createLedger,readLedger,validateAdmission} from './admission.mjs';
export const POLLING_PROTOCOL='ekart-contact-poll-prototype-v1';
const codeOK=s=>typeof s==='string'&&/^[A-F0-9]{8}$/.test(s);
const allowed=(obj,keys)=>Object.keys(obj).every(k=>keys.includes(k));
export class PollingDriver{
 constructor({store,AuthorityRoom,createKart,clock=()=>Date.now(),afterRead=async()=>{},maxAttempts=4,admissionRequired=false,freshnessKey=null,retentionLimits=null,budgetLimits=null}){
  this.store=store;this.AuthorityRoom=AuthorityRoom;this.createKart=createKart;this.clock=clock;this.afterRead=afterRead;this.maxAttempts=maxAttempts;this.admissionRequired=admissionRequired;
  if(freshnessKey&&!admissionRequired)throw Error('freshness requires protected admission');
  this.freshness=freshnessKey?new FreshInput(freshnessKey):null;
  if(retentionLimits!==null&&(!admissionRequired||!freshnessKey||typeof store.createRetained!=='function'||typeof store.casRetained!=='function'||typeof store.dueRetained!=='function'||typeof store.deleteRetained!=='function'))throw Error('retention requires protected store and freshness');
  if(budgetLimits!==null&&(retentionLimits===null||typeof store.advanceBudgetClock!=='function'))throw Error('daily budget requires retention');
  this.retention=retentionLimits!==null?new RoomRetention(freshnessKey,retentionLimits,budgetLimits):null;
 }
 async checkFreshness(ledger){
  if(this.freshness)await this.freshness.check(ledger);
  else if(ledger?.freshness)throw Error('freshness mode mismatch');
 }
 async withTicket(answer,room,member){
  return this.freshness&&member?.connected&&!member.withdrawn&&!room.closed?{...answer,ticket:await this.freshness.issue(room,member,Math.max(room.now,this.clock()))}:answer;
 }
 async sweepExpired(limit=16){
  if(!this.retention||!Number.isSafeInteger(limit)||limit<1||limit>64)throw Error('invalid room cleanup');
  const now=Math.floor(this.clock()),policy=await this.retention.id();
  if(!Number.isSafeInteger(now)||now<0)throw Error('invalid server clock');
  if(this.retention.budget)await this.store.advanceBudgetClock(now);
  const candidates=await this.store.dueRetained(policy,now,limit);
  let removed=0;for(const row of candidates)if(await this.store.deleteRetained(row,policy,now))removed++;
  return {scanned:candidates.length,removed};
 }
 async readRetention(row,now){
  if(this.retention){
   if(row.retentionFloor!=null&&now<row.retentionFloor)throw Error('retention clock rollback');
   const retained=await this.retention.read(row.state,now);
   if(retained.budget&&(row.budgetFloor==null||Math.floor(now/UTC_DAY_MS)<row.budgetFloor||!Number.isSafeInteger(row.rev)||row.rev<0||row.rev>retained.budget.maxMutations))throw Error('daily budget clock or policy mismatch');
   return retained;
  }
  if(row.state.retention)throw Error('retention mode mismatch');return null;
 }
 async mutate(code,operation){
  if(!codeOK(code))throw Error('invalid room code');
  const received=this.clock();if(!Number.isFinite(received)||received<0)throw Error('invalid server clock');
  let generation=null;
  for(let attempt=0;attempt<this.maxAttempts;attempt++){
   const row=await this.store.read(code);if(!row)throw Error('room not found');
   await this.afterRead({code,rev:row.rev,attempt});
   const retained=await this.readRetention(row,this.retention?this.clock():received);
   if(retained){
    if(generation!==null&&generation!==row.state.raceId)throw Error('room generation changed');
    generation=row.state.raceId;
   }
   const room=restoreRoom(row.state,this.AuthorityRoom,this.createKart);
   // Concurrent requests arriving out of order must not rewind the server.
   const now=Math.max(received,room.now,this.retention?this.clock():received);
   const ledger=this.admissionRequired?readLedger(row.state):null;
   if(!this.admissionRequired&&row.state.admissions)throw Error('admission mode mismatch');
   await this.checkFreshness(ledger);
   const gate=(options={})=>{if(retained)this.retention.checkMutationBudget(retained,row.rev,options)};
   const result=await operation(room,now,ledger,retained,gate);
   const completed=this.retention?this.clock():now;
   if(retained&&completed<now)throw Error('invalid server clock');
   if(retained)this.retention.check(retained,completed);
   const budgetInfo=rev=>retained?.budget?{budget:this.retention.budgetInfo(retained,rev)}:{};
   if(result?.replay===true)return {...result.answer,...budgetInfo(row.rev),revision:row.rev,timing:{received,sent:this.clock()}};
   gate();
   const answer=ledger&&result?.replay===false?result.answer:result;
   if(retained)this.retention.advance(retained,room,Math.max(room.now,completed));
   const state={...exportRoom(room),...(ledger?{admissions:ledger}:{}),...(retained?{retention:retained}:{})};
   const saved=retained?await this.store.casRetained(code,row.rev,state,generation,retained.policy,Math.floor(completed)):await this.store.cas(code,row.rev,state);
   if(saved)return {...answer,...budgetInfo(row.rev+1),revision:row.rev+1,timing:{received,sent:this.clock()}};
  }
  throw Error('room busy; retry');
 }
 async admission(p){
  if(this.retention&&p.type==='prepare-create')return this.retention.prepare(p,this.clock());
  const received=this.clock();
  if(!Number.isFinite(received)||received<0)throw Error('invalid server clock');
  const grant=this.retention&&p.type==='create'?await this.retention.grant(p,received):null;
  if(grant)p=grant.base;else validateAdmission(p);
  if(p.type==='join'||p.type==='reconnect')return this.mutate(p.code,async(room,now,l,retained,gate)=>{
   const joinGate=retained?{beforeNew:()=>{gate();if(room.closed||room.startAt!==null||room.players.length>=6)throw Error('cannot join room');}}:{};
   const reconnectGate=retained?{beforeNew:member=>{gate();this.retention.consume(retained,member.id,now)}}:{};
   const result=await (p.type==='join'?admit(room,l,p,now,joinGate):reconnect(room,l,p,now,reconnectGate));
   if(this.freshness&&p.type==='reconnect'&&!result.replay)delete l.freshness.inputs[result.answer.id];
   return {...result,answer:await this.withTicket(result.answer,room,room.players.find(m=>m.id===result.answer.id))};
  });
  const code=grant?grant.code:await admissionCode(p.operationKey);
  const recover=async row=>{
   const retained=await this.readRetention(row,this.retention?this.clock():received);
   if(retained&&retained.grantHash!==grant.grantHash)throw Error('create grant unavailable');
   const room=restoreRoom(row.state,this.AuthorityRoom,this.createKart);
   const ledger=readLedger(row.state);await this.checkFreshness(ledger);
   const result=await admit(room,ledger,p,Math.max(room.now,received),{allowNew:false});
   const answer=await this.withTicket(result.answer,room,room.players.find(m=>m.id===result.answer.id));
   if(retained)this.retention.check(retained,this.clock());
   if(grant&&this.clock()>=grant.grantUntil)throw Error('create grant expired');
   return {...answer,...(retained?.budget?{budget:this.retention.budgetInfo(retained,row.rev)}:{}),revision:row.rev,timing:{received,sent:this.clock()}};
  };
  const existing=await this.store.read(code);
  if(existing)return recover(existing);
  const room=new this.AuthorityRoom(p.config),ledger=createLedger();room.code=code;
  if(this.freshness)await this.freshness.init(ledger);
  const admitted=await admit(room,ledger,p,received);
  const answer=await this.withTicket(admitted.answer,room,room.players.find(m=>m.id===admitted.answer.id));
  let revision,retained=null;
  try{
   if(grant){
    const commitAt=Math.floor(this.clock());if(commitAt>=grant.grantUntil||commitAt<Math.floor(received))throw Error('create grant expired');
    retained=await this.retention.initial(grant,commitAt);
    revision=await this.store.createRetained(code,{...exportRoom(room),admissions:ledger,retention:retained},this.retention.limits,commitAt);
   }else revision=await this.store.create(code,{...exportRoom(room),admissions:ledger});
  }
  catch(e){
   // A concurrent INSERT or lost post-commit result: recover only a
   // row that proves possession of this exact create operation secret.
   const row=await this.store.read(code);if(!row)throw e;return recover(row);
  }
  return {...answer,...(retained?.budget?{budget:this.retention.budgetInfo(retained,revision)}:{}),revision,timing:{received,sent:this.clock()}};
 }
 async request(p){
  if(!p||typeof p!=='object'||Array.isArray(p)||p.protocol!==POLLING_PROTOCOL)throw Error('invalid protocol');
  if(this.admissionRequired&&['create','join','reconnect',...(this.retention?['prepare-create']:[])].includes(p.type))return this.admission(p);
  if(p.type==='create'){
   if(!allowed(p,['type','protocol','config','nick'])||!p.config||!allowed(p.config,['hp','dir','track','layout_revision','kartId','physics','initial']))throw Error('invalid create');
   const room=new this.AuthorityRoom(p.config),now=this.clock(),joined=await room.join(p.nick,now,null,true);
   const revision=await this.store.create(room.code,exportRoom(room));
   return {...joined,revision,timing:{received:now,sent:this.clock()}}; // prototype only; future idempotent create/join needed
  }
  if(p.type==='join'){
   if(!allowed(p,['type','protocol','code','nick']))throw Error('invalid join');
   return this.mutate(p.code,(room,now)=>room.join(p.nick,now,null,true));
  }
  if(p.type==='reconnect'){
   if(!allowed(p,['type','protocol','code','token']))throw Error('invalid reconnect');
   return this.mutate(p.code,(room,now)=>room.reconnect(p.token,now,true));
  }
  const fields=['type','protocol','code','token','lease'];
  if(p.type==='ready'&&allowed(p,[...fields,'ready'])){
   return this.mutate(p.code,async (room,now,l,retained,gate)=>{const member=await room._member(p.token,p.lease);if(retained){gate();this.retention.consume(retained,member.id,now);}return this.withTicket({room:await room.setReady(p.token,p.lease,p.ready,now)},room,member)});
  }
  if(p.type==='start'&&allowed(p,fields)){
   return this.mutate(p.code,async (room,now,l,retained,gate)=>{const member=await room._member(p.token,p.lease);if(retained){gate({start:true});this.retention.consume(retained,member.id,now);}return this.withTicket({room:await room.start(p.token,p.lease,now)},room,member)});
  }
  if(p.type==='poll'&&allowed(p,[...fields,'input',...(this.freshness?['ticket']:[])])){
   return this.mutate(p.code,async (room,now,l,retained,gate)=>{
    const member=await room._member(p.token,p.lease);let ack=null;
    if(p.input!==undefined){
     if(this.freshness){
      // Check age at this actual attempt, including CAS contention; reject
      // before advancing the room or granting any new control input.
      const checked=await this.freshness.accept(room,member,l,p.input,p.ticket,Math.max(now,this.clock()));
      if(checked.duplicate)return {replay:true,answer:await this.withTicket({room:room.snapshot(),ack:{ack:member.seq,accepted:false}},room,member)};
      // Do not backdate an accepted fresh packet after a slow CAS retry.
      const appliedAt=Math.max(now,this.clock());
      if(!await this.freshness.verify(room,member,p.input.seq,p.ticket,appliedAt))throw Error('expired input ticket');
      if(retained){gate();this.retention.consume(retained,member.id,appliedAt);}
      ack=await room.input(p.token,p.lease,p.input,appliedAt);
      if(ack.accepted)this.freshness.record(l,member,p.input,checked.digest);
     }else ack=await room.input(p.token,p.lease,p.input,now);
    }else{
     if(p.ticket!==undefined)throw Error('unexpected ticket');
     if(retained&&room.closed)return {replay:true,answer:{room:room.snapshot()}};
     if(retained){gate();this.retention.consume(retained,member.id,now);}
     room.advance(now);
    }
    return this.withTicket({room:room.snapshot(),...(ack?{ack}:{})},room,room.players.find(m=>m.id===member.id));
   });
  }
  if(p.type==='leave'&&allowed(p,fields)){
   return this.mutate(p.code,async (room,now,l,retained,gate)=>{const member=await room._member(p.token,p.lease);if(retained){gate();this.retention.consume(retained,member.id,now);}return {room:await room.leave(p.token,p.lease,now)}});
  }
  throw Error('invalid command');
 }
}
