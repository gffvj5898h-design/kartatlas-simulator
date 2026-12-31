/** Durable private relay -> Worker report queue, single relay process.
 * Operator supplies a private persistent directory; never a public web root.
 * Files contain only signed reports (including opaque subjects), never keys.
 * A report is deleted only after an affirmative idempotent Worker receipt.
 */
import fs from 'node:fs/promises';
import {constants} from 'node:fs';
import path from 'node:path';
import {randomBytes,createHash} from 'node:crypto';
import {canonicalResult} from './receipt.mjs';
const ID=/^[a-f0-9]{32}$/,FILE=/^[a-f0-9]{32}\.json$/,MAX_REPORT=48000;
const reportId=r=>r?.version==='ekart-verified-report-v1'&&r.result?.status==='final'&&r.result?.config?.identity==='verified-v1'&&typeof r.result?.raceId==='string'&&ID.test(r.result.raceId)&&typeof r.signature==='string'&&/^[A-Za-z0-9_-]{86}$/.test(r.signature)&&Array.isArray(r.bindings)?r.result.raceId:null;
const hash=s=>createHash('sha256').update(s).digest('hex');
export async function createReportOutbox({directory,send,maxItems=256,maxBytes=16*1024*1024,intervalMs=2000,clock=()=>Date.now()}={}){
 if(typeof directory!=='string'||!path.isAbsolute(directory)||typeof send!=='function'||!Number.isInteger(maxItems)||maxItems<4||maxItems>4096||!Number.isInteger(maxBytes)||maxBytes<MAX_REPORT*4||maxBytes>256*1024*1024)throw Error('invalid private outbox configuration');
 await fs.mkdir(directory,{recursive:true,mode:0o700});
 const dir=await fs.lstat(directory);
 if(!dir.isDirectory()||dir.isSymbolicLink()||(dir.mode&0o077)!==0)throw Error('outbox must be a private non-symlink directory (0700)');
 const entries=new Map(),reserving=new Map(),inFlight=new Map(),acked=new Map();
 let stopped=false,bytes=0,timer=null;
 const filename=id=>path.join(directory,id+'.json');
 async function syncDir(){const fd=await fs.open(directory,'r');try{await fd.sync();}finally{await fd.close();}}
 async function readReport(id){
  const fd=await fs.open(filename(id),constants.O_RDONLY|(constants.O_NOFOLLOW??0));
  try{
   const st=await fd.stat();if(!st.isFile()||(st.mode&0o077)!==0||st.size>MAX_REPORT)throw Error('invalid report file');
   const data=await fd.readFile('utf8'),report=JSON.parse(data);
   if(reportId(report)!==id||canonicalResult(report)!==data)throw Error('invalid stored report');
   return {report,data,bytes:st.size};
  }finally{await fd.close();}
 }
 // Restore only the narrowly-named report files. Ignore unrelated files and
 // truncated temp files; keep invalid named files for operator inspection.
 for(const d of await fs.readdir(directory,{withFileTypes:true})){
  if(!FILE.test(d.name))continue;
  const id=d.name.slice(0,32),st=await fs.lstat(path.join(directory,d.name));
  const size=st.size;entries.set(id,{size,next:0,attempts:0,invalid:!st.isFile()||st.isSymbolicLink()||(st.mode&0o077)!==0||size>MAX_REPORT});bytes+=size;
 }
 function reservedBytes(){let total=0;for(const size of reserving.values())total+=size;return total;}
 function canAccept(){return !stopped&&entries.size+reserving.size<maxItems-2&&bytes+reservedBytes()<maxBytes-MAX_REPORT*2;}
 function cacheAck(id,digest){acked.set(id,digest);if(acked.size>2048)acked.delete(acked.keys().next().value);}
 async function enqueue(report){
  if(stopped)throw Error('outbox stopped');
  const id=reportId(report);if(!id)throw Error('invalid signed report');
  const data=canonicalResult(report),digest=hash(data),size=Buffer.byteLength(data,'utf8');
  if(size>MAX_REPORT)throw Error('report exceeds bound');
  if(acked.has(id)){if(acked.get(id)!==digest)throw Error('conflicting acknowledged report');return {id,done:true};}
  if(entries.has(id)){
   const existing=await readReport(id);
   if(existing.data!==data)throw Error('conflicting pending report');
   await syncDir();return {id,done:false};
  }
  if(reserving.has(id)){
   // Another submission for the same immutable race is writing to disk.
   // Return retryable false, never replace an in-progress publication.
   return {id,busy:true,done:false};
  }
  if(entries.size+reserving.size>=maxItems||bytes+reservedBytes()+size>maxBytes)throw Error('private outbox full');
  reserving.set(id,size);
  const temp=path.join(directory,'.'+id+'.'+randomBytes(8).toString('hex')+'.tmp');
  let published=false;
  try{
   const fd=await fs.open(temp,'wx',0o600);try{await fd.writeFile(data,'utf8');await fd.sync();}finally{await fd.close();}
   // Atomic non-overwriting publication in the same private directory.
   try{await fs.link(temp,filename(id));published=true;}
   catch(e){if(e.code!=='EEXIST')throw e;const existing=await readReport(id);if(existing.data!==data)throw Error('conflicting pending report');published=true;}
   await fs.unlink(temp);
   // If fsync fails do not claim durable success, but keep the linked file.
   await syncDir();
   if(!entries.has(id)){entries.set(id,{size,next:0,attempts:0,invalid:false});bytes+=size;}
   return {id,done:false};
  }catch(e){
   // Remove only our random temporary file, never a linked candidate.
   try{await fs.unlink(temp)}catch{}
   if(published&&!entries.has(id)){entries.set(id,{size,next:clock()+2000,attempts:0,invalid:false});bytes+=size;}
   throw e;
  }finally{reserving.delete(id);}
 }
 function tryDelivery(id){
  if(inFlight.has(id))return inFlight.get(id);
  const e=entries.get(id);if(stopped||!e||e.invalid||e.next>clock())return Promise.resolve(acked.has(id));
  const attempt=(async()=>{
   let item;
   try{item=await readReport(id);}catch{e.invalid=true;return false;}
   try{
    if(await send(item.report)!==true)throw Error('not acknowledged');
    // Acked by trusted destination. Delete only this exact report; the Worker
    // verifies race id/hash and treats retries after a lost response as duplicate.
    const current=await readReport(id);if(current.data!==item.data)throw Error('report changed while delivering');
    await fs.unlink(filename(id));
    // Worker explicitly acknowledged; even if removal isn't flushed the
    // file may only reappear as an idempotent duplicate after restart.
    await syncDir().catch(()=>{});entries.delete(id);bytes-=e.size;cacheAck(id,hash(item.data));return true;
   }catch{
    e.attempts++;e.next=clock()+Math.min(120000,1000*2**Math.min(e.attempts,7));return false;
   }
  })();
  inFlight.set(id,attempt);
  attempt.finally(()=>inFlight.delete(id)).catch(()=>{});
  return attempt;
 }
 async function submit(report){
  const item=await enqueue(report);if(item.done)return true;if(item.busy||inFlight.size>=2&&!inFlight.has(item.id))return false;
  return tryDelivery(item.id);
 }
 async function drainOnce(){
  if(stopped)return;
  // Limit concurrent sends to two; pending work persists through restarts.
  const available=Math.max(0,2-inFlight.size);
  const ids=[...entries].filter(([id,e])=>!inFlight.has(id)&&!e.invalid&&e.next<=clock()).slice(0,available).map(([id])=>id);
  await Promise.all(ids.map(tryDelivery));
 }
 if(intervalMs>0){timer=setInterval(()=>{drainOnce().catch(()=>{});},intervalMs);timer.unref?.();}
 return Object.freeze({submit,drainOnce,canAccept,state:id=>acked.has(id)?'accepted':entries.has(id)?(entries.get(id).invalid?'invalid':'pending'):'unknown',status:()=>({pending:entries.size,invalid:[...entries.values()].filter(e=>e.invalid).length,bytes,available:canAccept()}),async stop(){stopped=true;if(timer)clearInterval(timer);await Promise.allSettled([...inFlight.values()]);}});
}
