/** Transport-independent authoritative Kirov race core, isolated from the
 * production HTTP beta. Server owns every position, speed, collision and lap.
 * WebSocket adapter and public deployment are separate future milestones.
 */
import {randomBytes,createHash,timingSafeEqual} from 'node:crypto';
import {createKart,grid,getTrack,sodiClasses,DT,collide,resourceScenario} from './kirov-physics.mjs';
export const PROTOCOL='ekart-authority-v1';
const MAX=6,START_DELAY=5000,STALE=350,MS=DT*1000,TICK_BUDGET=90,MAX_RACE_MS=8*60e3;
const neutral=Object.freeze({gas:false,brake:false,steer:0,reverse:false});
const safeStop=Object.freeze({gas:false,brake:true,steer:0,reverse:false});
const secret=()=>randomBytes(24).toString('hex');
const digest=s=>createHash('sha256').update(s).digest();
const validSecret=s=>typeof s==='string'&&/^[a-f0-9]{48}$/.test(s);
const validNick=s=>typeof s==='string'&&s.trim().length>=2&&s.trim().length<=24&&!/[\x00-\x1f\x7f]/.test(s);
const validTime=n=>Number.isFinite(n)&&n>=0;
function inputPacket(p){
 if(!p||typeof p!=='object'||Array.isArray(p)||Object.keys(p).some(k=>!['seq','gas','brake','steer','reverse'].includes(k)))throw Error('invalid input shape');
 if(!Number.isSafeInteger(p.seq)||p.seq<0||typeof p.gas!=='boolean'||typeof p.brake!=='boolean'||typeof p.reverse!=='boolean'||!Number.isFinite(p.steer)||Math.abs(p.steer)>1)throw Error('invalid input');
 return {seq:p.seq,gas:p.gas&&!p.brake,brake:p.brake,reverse:p.reverse&&!p.gas&&!p.brake,steer:p.steer};
}
export class AuthorityRoom{
 constructor({hp,dir,track='kirov',layout_revision='legacy',kartId=null,physics='stable',initial,identity}){
  if(identity!==undefined&&identity!=='verified-v1')throw Error('unsupported identity mode');
  if(!['stable','fidelity-v1'].includes(physics)||physics==='stable'&&initial!==undefined)throw Error('unsupported physics configuration');
  const scenario=physics==='fidelity-v1'?resourceScenario(initial):null;
  if(![6,9].includes(hp)||![1,-1].includes(dir))throw Error('unsupported race configuration');
  this.trackData=getTrack(track,layout_revision);
  if(track==='kazan'||track==='kazan-v3'){
   kartId=kartId??(hp===9?'kazan-sport':'kazan-rsx');
   if(sodiClasses[kartId]!==hp)throw Error('unsupported model and power');
  }else kartId=null;
  this.config=Object.freeze({hp,dir,track,layout_revision,kartId,laps:3,protocol:PROTOCOL,...(scenario?{physics,initial:scenario}:{}),...(identity?{identity}:{})});
  this.code=randomBytes(4).toString('hex').toUpperCase();this.raceId=randomBytes(16).toString('hex');this.finalResult=null;this.players=[];this.host=null;this.startAt=null;this.tick=0;this.now=0;this.closed=false;
 }
 _at(now){if(!validTime(now)||now<this.now)throw Error('invalid server clock');return now}
 _member(token,lease){
  if(!validSecret(token)||!validSecret(lease))throw Error('unauthorized');
  const hash=digest(token);const p=this.players.find(q=>timingSafeEqual(hash,q.hash));
  if(!p||!p.connected||p.lease!==lease)throw Error('stale or unauthorized connection');
  return p;
 }
 join(nick,now,subject=null,requireReady=false){
  this.advance(now);
  if(typeof requireReady!=='boolean')throw Error('invalid readiness option');
  if(this.closed||this.startAt!==null||this.players.length>=MAX||!validNick(nick))throw Error('cannot join room');
  if(this.config.identity==='verified-v1'){if(typeof subject!=='string'||!(/^[a-f0-9]{64}$/).test(subject)||this.players.some(p=>p.subject===subject))throw Error('verified profile required or already in room');}
  else if(subject!==null)throw Error('casual room cannot attach profile');
  const slot=this.players.length,token=secret(),lease=secret(),id=randomBytes(8).toString('hex');
  this.players.push({id,nick:nick.trim(),slot,subject,hash:digest(token),lease,connected:true,requiresReady:requireReady,ready:!requireReady,seq:-1,input:neutral,received:now,active:neutral,activeAt:now,queue:[],kart:null,finishMs:null,lapTimes:[],resourceLaps:[],terminalResource:null,withdrawn:false,penaltyMs:0,attempts:0,rateSince:now});
  if(slot===0)this.host=id;
  return {token,lease,id,room:this.snapshot()};
 }
 reconnect(token,now,requireReady=false){
  this.advance(now);
  if(typeof requireReady!=='boolean')throw Error('invalid readiness option');
  if(!validSecret(token))throw Error('unauthorized');
  const h=digest(token),p=this.players.find(q=>timingSafeEqual(h,q.hash));if(!p)throw Error('unauthorized');
  // New transport lease invalidates the old connection, including queued input.
  p.connected=true;p.lease=secret();p.requiresReady=p.requiresReady||requireReady;if(this.startAt===null)p.ready=!p.requiresReady;p.input=neutral;p.received=now;p.queue=[];p.active=safeStop;p.activeAt=now;p.attempts=0;p.rateSince=now;
  return {token,lease:p.lease,id:p.id,room:this.snapshot()};
 }
 disconnect(token,lease,now){
  this.advance(now);
  let p;try{p=this._member(token,lease)}catch{return false}
  p.connected=false;if(p.requiresReady&&this.startAt===null)p.ready=false;p.input=safeStop;p.received=now;p.queue=[];p.active=safeStop;p.activeAt=now;return true;
 }
 leave(token,lease,now){
  this.advance(now);
  const p=this._member(token,lease);
  if(this.startAt===null){
   this.players=this.players.filter(q=>q!==p);
   this.players.forEach((q,i)=>q.slot=i);
   if(p.id===this.host)this.host=this.players[0]?.id??null;
   if(!this.players.length)this.closed=true;
  }else{
   // A driver who already crossed the finish may leave without losing the
   // recorded classification. Only an unfinished explicit exit is DNF.
   p.connected=false;if(p.finishMs===null&&!p.withdrawn){p.withdrawn=true;p.terminalResource=this._resource(p,this.tick);}p.active=safeStop;p.queue=[];
   if(this.players.every(q=>q.finishMs!==null||q.withdrawn))this.closed=true;
  }
  return this.snapshot();
 }
 setReady(token,lease,ready,now){
  this.advance(now);const p=this._member(token,lease);
  if(typeof ready!=='boolean')throw Error('invalid readiness');
  if(this.startAt===null&&!this.closed&&p.requiresReady)p.ready=ready;
  return this.snapshot();
 }
 start(token,lease,now){
  this.advance(now);
  const p=this._member(token,lease);
  if(this.closed||p.id!==this.host||this.startAt!==null||this.players.length<2||this.players.some(q=>!q.connected))throw Error('host and all drivers must be present');
  if(this.players.some(q=>!q.ready))throw Error('drivers are not ready');
  const slots=grid(MAX,this.config.dir,this.trackData);
  for(const q of this.players){q.kart=createKart({...slots[q.slot],dir:this.config.dir},this.config.hp,this.trackData,this.config.kartId,this.config.initial??null);q.input=neutral;q.received=now;q.queue=[];q.active=neutral;q.activeAt=now;}
  this.startAt=now+START_DELAY;this.tick=0;
  return this.snapshot();
 }
 input(token,lease,packet,now){
  this.advance(now);
  const p=this._member(token,lease),input=inputPacket(packet);
  if(this.startAt===null||p.finishMs!==null||p.withdrawn||this.closed)return {ack:p.seq,accepted:false};
  if(now-p.rateSince>=1000){p.rateSince=now;p.attempts=0}
  if(++p.attempts>90)throw Error('input rate exceeded');
  if(input.seq<=p.seq)return {ack:p.seq,accepted:false};
  p.seq=input.seq;p.input=input;p.received=now;
  p.queue.push({at:now,input});if(p.queue.length>180)p.queue.splice(0,p.queue.length-180);
  if(now<this.startAt&&(input.gas||input.reverse))p.penaltyMs=2000;
  return {ack:p.seq,accepted:true};
 }
 _resource(p,tick){
  if(this.config.physics!=='fidelity-v1'||!p.kart)return null;
  const values=p.kart.resourceMetrics();
  if(!values)return null;
  return Object.freeze({elapsedMs:Math.round(tick*MS),...values});
 }
 advance(now){
  this._at(now);
  if(this.startAt===null&&!this.closed){
   const old=this.players.length;
   this.players=this.players.filter(p=>p.connected||now-p.received<30000);
   if(this.players.length!==old){
    this.players.forEach((p,i)=>p.slot=i);
    if(!this.players.some(p=>p.id===this.host))this.host=this.players[0]?.id??null;
    if(!this.players.length)this.closed=true;
   }
  }
  if(this.startAt!==null&&!this.closed){
   const target=Math.max(0,Math.min(Math.floor(MAX_RACE_MS/MS),Math.floor((now-this.startAt)/MS))),end=Math.min(target,this.tick+TICK_BUDGET);
   while(this.tick<end){
    const t=this.startAt+(this.tick+1)*MS;
    for(const p of this.players){
     if(p.finishMs!==null||p.withdrawn)continue;
     // When the event loop is catching up, never apply a packet to an
     // earlier simulated tick than its server receipt time.
     while(p.queue.length&&p.queue[0].at<=t){const q=p.queue.shift();p.active=q.input;p.activeAt=q.at}
     let input=!p.connected||t-p.activeAt>STALE||t<p.activeAt?safeStop:p.active;
     // Keep the kart stationary under a false-start delay, server side only.
     if(t<this.startAt+p.penaltyMs)input=safeStop;
     p.kart.step(input);
    }
    const running=this.players.filter(p=>p.finishMs===null&&!p.withdrawn);
    for(let i=0;i<running.length;i++)for(let j=0;j<i;j++)collide(running[j].kart,running[i].kart);
    for(const p of running){
     const progress=p.kart.locate(),elapsed=Math.round((this.tick+1)*MS);
     if(progress>=(p.lapTimes.length+1)*this.trackData.N&&p.lapTimes.length<3){
      const previous=p.lapTimes.reduce((sum,n)=>sum+n,0);
      p.lapTimes.push(elapsed-previous);
      const sample=this._resource(p,this.tick+1);if(sample)p.resourceLaps.push(sample);
     }
     if(progress>=3*this.trackData.N&&p.lapTimes.length===3){p.finishMs=elapsed;p.terminalResource=this._resource(p,this.tick+1);}
    }
    this.tick++;
    if(this.players.every(p=>p.finishMs!==null||p.withdrawn)||this.tick*MS>=MAX_RACE_MS-.001){this.closed=true;break;}
   }
  }
  this.now=now;
  return this.snapshot();
 }
 verifiedBindings(){
  if(this.config.identity!=='verified-v1'||this.finalResult?.status!=='final')return null;
  return this.finalResult.drivers.map(p=>({id:p.id,subject:this.players.find(q=>q.id===p.id)?.subject}));
 }
 snapshot(){
  const rows=this.players.map(p=>({id:p.id,nick:p.nick,slot:p.slot,connected:p.connected,ready:p.ready,ack:p.seq,finishMs:p.finishMs,lapTimes:p.lapTimes.slice(),dnf:p.finishMs===null&&(p.withdrawn||this.closed),withdrawn:p.withdrawn,penaltyMs:p.penaltyMs,state:p.kart?.snapshot()??null}));
  const order=rows.slice().sort((a,b)=>{
   if(a.finishMs!==null||b.finishMs!==null)return a.finishMs===null?1:b.finishMs===null?-1:a.finishMs-b.finishMs||a.slot-b.slot;
   if(a.dnf!==b.dnf)return a.dnf?1:-1;
   return (b.state?.progress??-Infinity)-(a.state?.progress??-Infinity)||a.slot-b.slot;
  });
  const places=new Map(order.map((p,i)=>[p.id,i+1]));
  // Final server-owned result is captured only when the room closes. Exact
  // elapsed time already includes the real false-start wait, never add twice.
  // Equal server-tick finish times share a rank; slot only sorts the display.
  if(this.closed&&this.startAt!==null&&!this.finalResult){
   const finished=order.filter(p=>p.finishMs!==null),config=Object.freeze({...this.config,...(this.config.initial?{initial:Object.freeze({...this.config.initial})}:{})});
   const drivers=order.map(p=>{
    const member=this.players.find(q=>q.id===p.id),terminal=member.terminalResource??this._resource(member,this.tick);
    const resources=terminal?Object.freeze({version:'ekart-resource-samples-v1',laps:Object.freeze(member.resourceLaps.slice()),terminal}):null;
    return Object.freeze({id:p.id,nick:p.nick,slot:p.slot,status:p.finishMs!==null?'finished':p.withdrawn?'withdrawn':'timeout',position:p.finishMs===null?null:1+finished.filter(q=>q.finishMs<p.finishMs).length,
     finishMs:p.finishMs,lapTimes:Object.freeze(p.lapTimes.slice()),penaltyMs:p.penaltyMs,progress:Number.isFinite(p.state?.progress)?Math.round(p.state.progress*1000)/1000:0,...(resources?{resources}:{})});
   });
   this.finalResult=Object.freeze({version:'ekart-race-result-v1',raceId:this.raceId,roomCode:this.code,config,startAt:Math.round(this.startAt),closedAt:Math.round(this.now),simulationMs:Math.round(this.tick*MS),status:this.tick>0?'final':'cancelled',drivers:Object.freeze(drivers)});
  }
  return {protocol:PROTOCOL,code:this.code,host:this.host,config:this.config,startAt:this.startAt,serverNow:this.now,tick:this.tick,lagMs:this.startAt===null||this.closed?0:Math.max(0,Math.round(this.now-this.startAt-this.tick*MS)),closed:this.closed,players:rows.map(p=>({...p,place:places.get(p.id)})),...(this.finalResult?{result:this.finalResult}:{})};
 }
}
