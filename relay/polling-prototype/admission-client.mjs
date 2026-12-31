/** Local prototype client admission transaction. Never mint a replacement
 * after an ambiguous response: one immutable operation owns all retries.
 * Caller must keep this instance until completion or explicit abandonment.
 * No disk/web storage or production browser wiring here. */
import {newOperationKey,validateAdmission} from './admission.mjs';
import {POLLING_PROTOCOL} from './poll.mjs';
const recoverable=new Set([0,409,429,502,503,504]);
const authOK=s=>typeof s==='string'&&/^[a-f0-9]{48}$/.test(s);
export class AdmissionAttempt {
 #body;#pending=false;#result=null;#state='pending';#attempts=0;#uncertain=false;#prepareAttempts=0;#grantCode=null;#retainedCreate=false;
 constructor({request,command,clock=()=>performance.now(),retainedCreate=false}){
  if(typeof request!=='function'||typeof clock!=='function'||!command||'operationKey' in command)throw Error('invalid admission attempt');
  const body={...command,protocol:POLLING_PROTOCOL,operationKey:newOperationKey()};
  validateAdmission(body);if(retainedCreate&&body.type!=='create')throw Error('grant only for create');this.#retainedCreate=!!retainedCreate;this.#body=JSON.stringify(body);this.request=request;this.clock=clock;this.created=clock();
 }
 get state(){return this.#state}
 get attempts(){return this.#attempts}
 async tryOnce(){
  if(this.#pending)throw Error('admission already in flight');
  if(this.#state!=='pending')return {state:this.#state,...(this.#result?{session:this.#result}:{})};
  const remaining=10000-(this.clock()-this.created);
  if(remaining<=0||this.#attempts>=3){this.#state='ambiguous';return {state:this.#state};}
  this.#pending=true;let r;
  // Preparation is stateless: losing that reply creates no room. Once an
  // authenticated-shaped grant is received, pin it and the exact code for
  // every create retry; do not re-prepare after an ambiguous create.
  if(this.#retainedCreate&&!this.#grantCode){
   this.#prepareAttempts++;
   let prepared;const candidate=JSON.parse(this.#body);
   try{prepared=await this.request({...candidate,type:'prepare-create'},Math.min(2000,remaining));}catch{prepared={status:0};}
   const d=prepared?.data;
   if(prepared?.status!==200||!d||!/^\d{1,16}\.[a-f0-9]{32}\.[a-f0-9]{64}$/.test(d.grant)||!/^[A-F0-9]{8}$/.test(d.code)||!Number.isSafeInteger(d.expiresAt)){
    this.#pending=false;if(this.#prepareAttempts>=3||!recoverable.has(prepared?.status)||this.clock()-this.created>=10000)this.#state='rejected';
    return {state:this.#state};
   }
   this.#body=JSON.stringify({...candidate,grant:d.grant});this.#grantCode=d.code;
  }
  this.#attempts++;
  // A fresh object from the immutable serialized body protects retries from
  // accidental caller mutation (including nested race configuration).
  const body=JSON.parse(this.#body);const left=10000-(this.clock()-this.created);
  if(left<=0){this.#pending=false;this.#state=this.#attempts===1?'rejected':'ambiguous';return {state:this.#state};}
  try{r=await this.request(body,Math.min(2000,left));}catch{r={status:0};}finally{this.#pending=false;}
  if(r?.status===200){
   const s=r.data,expectedCode=body.type==='create'?this.#grantCode:body.code;
   if(!authOK(s?.token)||!authOK(s?.lease)||!s?.id||!Number.isSafeInteger(s?.revision)||!s.room?.players?.some(p=>p.id===s.id&&p.connected)||
      !/^[A-F0-9]{8}$/.test(s.room.code)||(expectedCode&&s.room.code!==expectedCode)||(body.type==='reconnect'&&(s.token!==body.token||s.lease===body.expectedLease))){
    this.#state='ambiguous';return {state:this.#state};
   }
   this.#result=s;this.#state='complete';return {state:this.#state,session:s};
  }
  if(recoverable.has(r?.status)){if(r.status!==409&&r.status!==429)this.#uncertain=true;if(this.#attempts>=3||this.clock()-this.created>=10000)this.#state='ambiguous';}
  else this.#state=this.#uncertain?'ambiguous':'rejected';
  return {state:this.#state};
 }
}
