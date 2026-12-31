/** Short-lived profile ticket minted by the separate authenticated Worker.
 * Secret is supplied only by the operator. Tickets are never in rooms,
 * URLs, logs or result payloads. Nonces are consumed after successful join.
 */
import {createHmac,timingSafeEqual} from 'node:crypto';
const VERSION='ekart-contact-ticket-v1',HEX64=/^[a-f0-9]{64}$/,ROOM=/^[A-F0-9]{8}$/;
const nickOK=s=>typeof s==='string'&&s.length>=2&&s.length<=24&&/^[\p{L}\p{N}][\p{L}\p{N} _.-]{1,23}$/u.test(s);
export function createTicketVerifier(secret){
 if(typeof secret!=='string'||!HEX64.test(secret))throw Error('invalid ticket key');
 const key=Buffer.from(secret,'hex'),used=new Map();
 function prune(now){for(const [nonce,expires] of used)if(expires<now)used.delete(nonce);}
 return Object.freeze({
  verify(ticket,scope,room,now){
   prune(now);
   if(typeof ticket!=='string'||ticket.length>1200)throw Error('verified ticket required');
   const parts=ticket.split('.');if(parts.length!==2||!parts.every(x=>/^[A-Za-z0-9_-]+$/.test(x))||parts[1].length!==43)throw Error('invalid verified ticket');
   const [body,signature]=parts,actual=Buffer.from(signature,'base64url'),expected=createHmac('sha256',key).update(VERSION+'.'+body).digest();
   if(actual.length!==expected.length||actual.toString('base64url')!==signature||!timingSafeEqual(actual,expected))throw Error('invalid verified ticket');
   let p;try{const bytes=Buffer.from(body,'base64url');if(bytes.toString('base64url')!==body)throw Error('encoding');p=JSON.parse(bytes.toString('utf8'));}catch{throw Error('invalid verified ticket')}
   if(!p||Object.keys(p).sort().join(',')!=='aud,exp,iat,nick,nonce,room,scope,sub,v'||p.v!==VERSION||p.aud!=='ekart-authority-v1'||!HEX64.test(p.sub??'')||!nickOK(p.nick)||typeof p.nonce!=='string'||!(/^[a-f0-9]{32}$/).test(p.nonce)||p.scope!==scope||p.room!==room||scope==='create'&&room!==null||scope==='join'&&!ROOM.test(room??'')||!Number.isSafeInteger(p.iat)||!Number.isSafeInteger(p.exp)||p.exp-p.iat<=0||p.exp-p.iat>45000||p.iat>now+5000||p.exp<now||used.has(p.nonce)||used.size>=4096)throw Error('expired, replayed or mismatched verified ticket');
   return Object.freeze({subject:p.sub,nick:p.nick,nonce:p.nonce,expires:p.exp});
  },
  consume(claim){used.set(claim.nonce,claim.expires);}
 });
}
