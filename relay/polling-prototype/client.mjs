/** Isolated browser-compatible HTTP transport experiment. No production route,
 * automatic account creation, persistence, token disclosure, or scoring. */
import {POLLING_PROTOCOL} from './poll.mjs';
import {ticketOK} from './freshness.mjs';
const PERIOD=200,SLOTS=6,MAX_RETRIES=3,MAX_AGE=330;
const authOK=t=>typeof t==='string'&&/^[a-f0-9]{48}$/.test(t);
const clamp=(x,a,b)=>Math.max(a,Math.min(x,b));
function budgetOK(b,rev){return b&&Number.isSafeInteger(b.remainingMutations)&&b.remainingMutations>=0&&Number.isSafeInteger(b.minimumStartRemaining)&&b.minimumStartRemaining>=1&&rev>=0&&b.remainingMutations+rev<=80000&&b.minimumStartRemaining<=b.remainingMutations+rev;}
function validControls(c){return c&&typeof c.gas==='boolean'&&typeof c.brake==='boolean'&&typeof c.reverse==='boolean'&&Number.isFinite(c.steer)&&Math.abs(c.steer)<=1;}
/** Polling request response must include actual server receive/send times. An
 * NTP-style interval bounds offset; do not assume aligned device clocks or
 * interpret room simulation time as the network clock. */
export class PollPhase {
 constructor(){this.offset=null;this.uncertainty=null;this.samples=[];}
 observe(t0,t1,timing){
  const {received,sent}=timing??{};
  if(![t0,t1,received,sent].every(Number.isFinite)||t1<t0||sent<received)return false;
  const lo=sent-t1,hi=received-t0;
  if(lo>hi)return false;
  this.samples=this.samples.filter(s=>t1-s.at<=5000);this.samples.push({at:t1,lo,hi});
  this.samples=this.samples.slice(-12);
  // Only intersect consistent samples; if clocks drift/jump, fall back to
  // the fresh sample instead of claiming an impossible phase estimate.
  const low=Math.max(...this.samples.map(s=>s.lo)),high=Math.min(...this.samples.map(s=>s.hi));
  if(low>high)this.samples=[{at:t1,lo,hi}];
  const a=low<=high?low:lo,b=low<=high?high:hi;
  this.offset=(a+b)/2;this.uncertainty=(b-a)/2;return true;
 }
 next(local,slot,anchor=0){
  if(!Number.isFinite(local)||!Number.isInteger(slot)||slot<0||slot>=SLOTS||!Number.isFinite(anchor))throw Error('invalid phase');
  if(this.offset===null)return local+PERIOD+(slot*PERIOD/SLOTS);
  const origin=anchor+slot*PERIOD/SLOTS,serverNow=local+this.offset;
  return origin+Math.ceil((serverNow-origin+.001)/PERIOD)*PERIOD-this.offset;
 }
}
export function fetchPoll(endpoint,fetcher=globalThis.fetch){
 return async (body,timeout)=>{
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),timeout);
  try{
   const r=await fetcher(endpoint,{method:'POST',headers:{'content-type':'application/json'},cache:'no-store',body:JSON.stringify(body),signal:controller.signal});
   if(r.status!==200){if(r.status===429){try{return {status:r.status,data:await r.json()};}catch{}}return {status:r.status};}
   return {status:200,data:await r.json()};
  }finally{clearTimeout(timer);}
 };
}
/** Caller supplies a monotonic clock and drives due() / poll() with timers.
 * One in-flight request. Retries reuse EXACT sequence and command, never old
 * lease after reconnect. A stale/ambiguous command stops the transport, not
 * the server's safety logic; caller must explicitly reconnect. */
export class PollClient {
 constructor({request,clock=()=>performance.now()}){
  if(typeof request!=='function')throw Error('request required');this.request=request;this.clock=clock;this.phase=new PollPhase();this.pending=null;this.inflight=false;this.session=null;this.room=null;this.budget=null;this.revision=-1;this.seq=0;this.nextAt=Infinity;this.state='unattached';this.stats={requests:0,retries:0,losses:0,busy:0,duplicates:0,acked:0};
 }
 attach(session,t0,t1){
  if(this.inflight)throw Error('request in flight');
  if(!authOK(session?.token)||!authOK(session?.lease)||!session?.id||!Number.isSafeInteger(session?.revision)||!session.room?.code)throw Error('invalid session');
  const me=session.room.players?.find(p=>p.id===session.id);
  if(!me||!Number.isSafeInteger(me.ack)||!Number.isInteger(me.slot)||me.slot<0||me.slot>=SLOTS||me.ack< -1)throw Error('invalid member');
  if(session.ticket!==undefined&&!ticketOK(session.ticket))throw Error('invalid input ticket');
  if(session.budget!==undefined&&!budgetOK(session.budget,session.revision))throw Error('invalid room budget');
  this.budget=session.budget?{...session.budget}:null;
  this.protectedInputs=session.ticket!==undefined;this.ticket=session.ticket;
  this.session={code:session.room.code,id:session.id,token:session.token,lease:session.lease};this.room=session.room;this.revision=session.revision;this.seq=me.ack+1;this.pending=null;this.phase=new PollPhase();
  this.phase.observe(t0,t1,session.timing);this.state='active';this.nextAt=this.phase.next(t1,me.slot,this.room.startAt??0);
  if(this.room.closed||me.finishMs!==null||me.withdrawn){this.state='finished';this.nextAt=Infinity;}else if(this.budget?.remainingMutations===0){this.state='budget_exhausted';this.nextAt=Infinity;}
 }
 due(){return this.state==='active'&&!this.inflight&&this.clock()>=this.nextAt;}
 fail(reason){this.pending=null;this.state='reconnect_required';this.nextAt=Infinity;return {state:this.state,reason};}
 async poll(controls){
  if(!this.due())return {state:this.state,skipped:true};
  const initial=this.clock(),me=this.room.players.find(p=>p.id===this.session.id);
  if(!me||!me.connected)return this.fail('membership lost');
  if(this.room.closed||me.finishMs!==null||me.withdrawn){this.state='finished';this.nextAt=Infinity;return {state:this.state};}
  if(!this.pending){
   if(!validControls(controls))throw Error('invalid controls');
   const canInput=this.room.startAt!==null;
   const packet={protocol:POLLING_PROTOCOL,type:'poll',code:this.session.code,token:this.session.token,lease:this.session.lease,...(canInput?{input:{seq:this.seq,gas:controls.gas,brake:controls.brake,steer:controls.steer,reverse:controls.reverse},...(this.protectedInputs?{ticket:this.ticket}:{})}:{})};
   this.pending={packet,created:initial,attempts:0};
  }
  const p=this.pending,remaining=MAX_AGE-(initial-p.created);
  if(remaining<=0||p.attempts>=MAX_RETRIES)return this.fail('retry budget exhausted');
  if(p.attempts++)this.stats.retries++;
  this.inflight=true;this.stats.requests++;let response;
  try{response=await this.request(p.packet,Math.max(1,Math.min(110,Math.floor(remaining))));}catch{this.stats.losses++;response={status:0};}finally{this.inflight=false;}
  const end=this.clock();
  if(response?.status!==200){
   if(response?.status===429&&this.budget&&response.data?.code==='room_budget_exhausted'){this.pending=null;this.state='budget_exhausted';this.nextAt=Infinity;return {state:this.state,reason:'room mutation budget exhausted'};}
   if(![0,409,429,502,503,504].includes(response?.status))return this.fail('request rejected');
   if(response.status===409)this.stats.busy++;
   const delay=clamp(35*p.attempts+me.slot*4,35,100);
   if(p.attempts>=MAX_RETRIES||end+delay-p.created>=MAX_AGE)return this.fail('retry budget exhausted');
   this.nextAt=end+delay;return {state:this.state,retry:true};
  }
  const data=response.data,r=data?.room,member=r?.players?.find(q=>q.id===me.id);
  if(!r||r.code!==this.session.code||!member||!Number.isSafeInteger(data.revision)||data.revision<this.revision||!Number.isSafeInteger(member.ack))return this.fail('invalid or stale response');
  if(this.budget?(!budgetOK(data.budget,data.revision)||data.budget.remainingMutations+data.revision!==this.budget.remainingMutations+this.revision||data.budget.minimumStartRemaining!==this.budget.minimumStartRemaining):data.budget!==undefined)return this.fail('invalid room budget response');
  if(p.packet.input){
   const expected=p.packet.input.seq,ack=data.ack;
   if(!ack||ack.ack!==member.ack||typeof ack.accepted!=='boolean'||member.ack>expected)return this.fail('unexpected sequence');
   if(member.ack<expected){if(!r.closed&&member.finishMs===null&&!member.withdrawn)return this.fail('input not acknowledged');}
   else{this.seq=expected+1;this.stats.acked++;if(!ack.accepted)this.stats.duplicates++;}
  }
  if(this.protectedInputs&&!r.closed&&member.finishMs===null&&!member.withdrawn&&!ticketOK(data.ticket))return this.fail('missing input ticket');
  if(this.protectedInputs)this.ticket=data.ticket;
  this.pending=null;this.room=r;this.revision=data.revision;if(this.budget)this.budget={...data.budget};this.phase.observe(initial,end,data.timing);
  if(r.closed||member.finishMs!==null||member.withdrawn){this.state='finished';this.nextAt=Infinity;}
  else if(this.budget?.remainingMutations===0){this.state='budget_exhausted';this.nextAt=Infinity;}
  else this.nextAt=this.phase.next(end,member.slot,r.startAt??0);
  return {state:this.state,room:r};
 }
}
