/** Optional memory-only ingress budget for a single loopback HTTP adapter.
 * Use actual socket peer address here, never a request-supplied forwarding
 * header. Multiple workers need a real shared edge limit before public use. */
const DEFAULTS=Object.freeze({globalBurst:120,globalPerSecond:90,peerBurst:60,peerPerSecond:45,peerCap:128,peerIdleMs:60000});
export class IngressBudget{
 constructor({limits={},clock=()=>Date.now()}={}){
  if(Object.keys(limits).some(k=>!(k in DEFAULTS)))throw Error('invalid ingress limits');
  this.q=Object.freeze({...DEFAULTS,...limits});
  if(Object.values(this.q).some(v=>!Number.isSafeInteger(v)||v<1||v>86400000)||this.q.peerCap>1024)throw Error('invalid ingress limits');
  this.clock=clock;this.global=null;this.peers=new Map();this.last=null;
 }
 spend(peer){
  const t=this.clock(),q=this.q;
  if(typeof peer!=='string'||peer.length>64||!Number.isFinite(t)||t<0||this.last!==null&&t<this.last)return false;
  this.last=t;
  const balance=(r,burst,rate)=>r?Math.min(burst,r.balance+(t-r.at)*rate/1000):burst;
  let p=this.peers.get(peer);
  if(!p){
   for(const [id,r] of this.peers)if(t-r.at>=q.peerIdleMs)this.peers.delete(id);
   if(this.peers.size>=q.peerCap)return false;
  }
  const g=balance(this.global,q.globalBurst,q.globalPerSecond),b=balance(p,q.peerBurst,q.peerPerSecond);
  if(g<1||b<1)return false;
  this.global={balance:g-1,at:t};this.peers.set(peer,{balance:b-1,at:t});return true;
 }
}
