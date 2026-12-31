/** Optional Ed25519 attestation of an immutable server race result.
 * This is anonymous room-result proof, not a profile authentication or global
 * rating. No key is created or persisted by this module. The operator must
 * supply a private key only to the independently hosted authoritative relay.
 */
import {createPrivateKey,createPublicKey,createHash,sign,verify} from 'node:crypto';
const VERSION='ekart-race-receipt-v1';
export function canonicalResult(v){
 if(v===null||typeof v==='string'||typeof v==='boolean')return JSON.stringify(v);
 if(typeof v==='number'){if(!Number.isFinite(v))throw Error('invalid number');return JSON.stringify(v);}
 if(Array.isArray(v))return '['+v.map(canonicalResult).join(',')+']';
 if(v&&typeof v==='object'&&(Object.getPrototypeOf(v)===Object.prototype||Object.getPrototypeOf(v)===null))return '{'+Object.keys(v).sort().map(k=>JSON.stringify(k)+':'+canonicalResult(v[k])).join(',')+'}';
 throw Error('invalid canonical result');
}
function publicKid(key){return createHash('sha256').update(key.export({format:'der',type:'spki'})).digest('hex').slice(0,32)}
function isResult(result){return result&&result.version==='ekart-race-result-v1'&&typeof result.raceId==='string'&&/^[a-f0-9]{32}$/.test(result.raceId)&&['final','cancelled'].includes(result.status)&&Array.isArray(result.drivers)&&result.drivers.length>=2&&result.drivers.length<=6;}
export function createResultSigner(privateKey){
 const key=privateKey?.type==='private'?privateKey:createPrivateKey(privateKey);
 if(key.asymmetricKeyType!=='ed25519')throw Error('Ed25519 result key required');
 const pub=createPublicKey(key),kid=publicKid(pub);
 function signed(payload){return Object.freeze({...payload,signature:sign(null,Buffer.from(canonicalResult(payload),'utf8'),key).toString('base64url')});}
 return Object.freeze({kid,
  sign(result){if(!isResult(result))throw Error('invalid server result');return signed({version:VERSION,kid,result});},
  // Full private report exclusively for the trusted worker ingest endpoint.
  // Never publish the binding subjects on a client WebSocket.
  signVerified(result,bindings){
   if(!isResult(result)||result.status!=='final'||result.config?.identity!=='verified-v1'||!Array.isArray(bindings)||bindings.length!==result.drivers.length||
     bindings.some((b,i)=>!b||b.id!==result.drivers[i].id||typeof b.subject!=='string'||!(/^[a-f0-9]{64}$/).test(b.subject))||new Set(bindings.map(b=>b.subject)).size!==bindings.length)throw Error('invalid verified report');
   return signed({version:'ekart-verified-report-v1',kid,result,bindings:Object.freeze(bindings.map(b=>Object.freeze({id:b.id,subject:b.subject})))});
  }
 });
}
export function verifyRaceReceipt(receipt,publicKey){
 try{
  const key=publicKey?.type==='public'?publicKey:createPublicKey(publicKey);
  if(key.asymmetricKeyType!=='ed25519'||receipt?.version!==VERSION||receipt.kid!==publicKid(key)||!isResult(receipt.result)||typeof receipt.signature!=='string'||! /^[A-Za-z0-9_-]{86}$/.test(receipt.signature))return false;
  return verify(null,Buffer.from(canonicalResult({version:receipt.version,kid:receipt.kid,result:receipt.result}),'utf8'),key,Buffer.from(receipt.signature,'base64url'));
 }catch{return false;}
}
