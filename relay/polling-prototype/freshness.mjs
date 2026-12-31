/** Local-only authenticated freshness envelope. Server key is configured
 * out-of-band and shared by drivers; never sent or persisted. */
const enc=new TextEncoder(),hex=x=>Array.from(new Uint8Array(x),n=>n.toString(16).padStart(2,'0')).join('');
export const INPUT_TTL=450;
const ticketRE=/^(0|[1-9][0-9]{0,15})\.([a-f0-9]{64})$/;
export const ticketOK=t=>typeof t==='string'&&ticketRE.test(t);
const integerTime=n=>{if(!Number.isFinite(n)||n<0||!Number.isSafeInteger(Math.floor(n)))throw Error('invalid server clock');return Math.floor(n)};
const hash=async s=>hex(await crypto.subtle.digest('SHA-256',enc.encode(s)));
export class FreshInput {
 #key;#keyId;
 constructor(secret){
  if(!(secret instanceof Uint8Array)||secret.length!==32)throw Error('freshness requires a 256-bit server key');
  this.#key=crypto.subtle.importKey('raw',new Uint8Array(secret),{name:'HMAC',hash:'SHA-256'},false,['sign','verify']);
 }
 async keyId(){return this.#keyId??=this.#sign('ekart-freshness-key-id-v1');}
 async #sign(s){return hex(await crypto.subtle.sign('HMAC',await this.#key,enc.encode(s)));}
 #message(room,member,seq,at){return JSON.stringify(['ekart-freshness-v1',room.code,room.raceId,member.id,member.lease,seq,at]);}
 async issue(room,member,now){
  const at=integerTime(now),seq=member.seq+1;
  if(!Number.isSafeInteger(seq)||seq<0)throw Error('sequence exhausted');
  return at+'.'+await this.#sign(this.#message(room,member,seq,at));
 }
 async verify(room,member,seq,ticket,now){
  if(!ticketOK(ticket))throw Error('invalid freshness ticket');
  const [,stamp,tag]=ticketRE.exec(ticket),at=Number(stamp);
  if(!Number.isSafeInteger(at)||at<0)throw Error('invalid freshness ticket');
  const bytes=Uint8Array.from(tag.match(/../g),n=>parseInt(n,16));
  if(!await crypto.subtle.verify('HMAC',await this.#key,bytes,enc.encode(this.#message(room,member,seq,at))))throw Error('invalid freshness ticket');
  const age=integerTime(now)-at;
  return age>=0&&age<=INPUT_TTL;
 }
 async init(l){l.freshness={version:1,keyId:await this.keyId(),inputs:{}};}
 async check(l){
  if(l?.freshness?.version!==1||l.freshness.keyId!==await this.keyId()||!l.freshness.inputs||typeof l.freshness.inputs!=='object')throw Error('freshness mode mismatch');
  return l.freshness.inputs;
 }
 async accept(room,member,l,input,ticket,now){
  // Validate exact wire shape before any simulation/mutation, including duplicates.
  if(!input||typeof input!=='object'||Array.isArray(input)||Object.keys(input).length!==5||Object.keys(input).some(k=>!['seq','gas','brake','steer','reverse'].includes(k))||
   !Number.isSafeInteger(input.seq)||input.seq<0||typeof input.gas!=='boolean'||typeof input.brake!=='boolean'||typeof input.reverse!=='boolean'||!Number.isFinite(input.steer)||Math.abs(input.steer)>1)throw Error('invalid input');
  if(input.seq!==member.seq&&input.seq!==member.seq+1)throw Error('unexpected input sequence');
  const fresh=await this.verify(room,member,input.seq,ticket,now);
  const digest=await hash(JSON.stringify([ticket,input.seq,input.gas,input.brake,input.steer,input.reverse]));
  const known=l.freshness.inputs[member.id];
  if(input.seq===member.seq){
   if(known?.digest!==digest||known.seq!==input.seq)throw Error('input replay differs');
   return {duplicate:true,digest};
  }
  if(!fresh)throw Error('expired input ticket');
  return {duplicate:false,digest};
 }
 record(l,member,input,digest){l.freshness.inputs[member.id]={seq:input.seq,digest};}
}
