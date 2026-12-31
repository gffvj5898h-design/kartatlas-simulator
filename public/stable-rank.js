(()=>{
'use strict';
const key='ek-stable-score-pending-v1';
const ownerOK=o=>typeof o==='string'&&/^[a-f0-9]{64}$/.test(o);
const valid=d=>d?.track==='shikana-v1'? (d.physics_revision==='shikana-v1'&&['rental','sport'].includes(d.mode)&&['forward','reverse'].includes(d.direction)&&['solo','race','contact'].includes(d.kind)&&Number.isInteger(d.time_ms)&&d.time_ms>=15000&&d.time_ms<=600000&&d.play==='offline'&&d.clean===true&&d.unlimited===false&&[22,38,55].includes(d.heat)&&[80,90,100].includes(d.grip)) : d?.track==='kirov-v2'? (d.physics_revision==='kirov-power-v2'&&['rental','sport'].includes(d.mode)&&['forward','reverse'].includes(d.direction)&&['solo','race','contact'].includes(d.kind)&&Number.isInteger(d.time_ms)&&d.time_ms>=13000&&d.time_ms<=600000&&d.play==='offline'&&d.clean===true&&d.unlimited===false&&[22,38,55].includes(d.heat)&&[80,90,100].includes(d.grip)) : d?.track==='kazan-v3' ? (['wide','legacy'].includes(d.width)&&['kazan-lrx','kazan-rsx-teen','kazan-rsx','kazan-sport','kazan-2drive','sport-boost'].includes(d.kart_id)&&d.physics_revision==='sodi-v1'&&['forward','reverse'].includes(d.direction)&&['solo','race','contact'].includes(d.kind)&&Number.isInteger(d.time_ms)&&d.time_ms>=18000&&d.time_ms<=600000&&d.play==='offline'&&d.clean===true&&d.unlimited!==true&&d.boosted===(d.kart_id==='sport-boost')&&[22,38,55].includes(d.heat)&&[80,90,100].includes(d.grip)) : d&&['kirov','kazan','kazan-v2'].includes(d.track)&&['rental','sport'].includes(d.mode)&&
 ['forward','reverse'].includes(d.direction)&&['solo','race','contact'].includes(d.kind)&&
 Number.isInteger(d.time_ms)&&d.time_ms>=1&&d.time_ms<=86400000;
const id=(o,d)=>(d.track==='kazan-v3'?[o,d.track,d.width,d.kart_id,d.physics_revision,d.direction]:[o,d.track,d.mode,d.direction]).join(':');
function create({request,report=()=>{}}){
 let actor=null,busy=false;
 const fallback=new Map(),best=new Map();
 function read(){
  let stored;
  try{stored=JSON.parse(localStorage.getItem(key)||'[]')}catch{}
  const map=new Map(fallback);
  if(Array.isArray(stored))for(const j of stored)if(ownerOK(j?.owner)&&valid(j.data)){
   const k=id(j.owner,j.data),prev=map.get(k);
   if(!prev||j.data.time_ms<prev.data.time_ms)map.set(k,j);
  }
  return map;
 }
 function write(map){
  try{localStorage.setItem(key,JSON.stringify([...map.values()].slice(-128)));fallback.clear()}
  catch{fallback.clear();for(const [k,v] of [...map].slice(-128))fallback.set(k,v)}
 }
 async function flush(){
  if(!actor||busy)return;
  busy=true;
  const attempted=new Set();
  try{
   for(let i=0;i<24&&actor;i++){
    const entry=[...read()].find(([k,j])=>j.owner===actor&&!attempted.has(k+':'+j.data.time_ms));
    if(!entry)break;
    const [k,j]=entry;
    attempted.add(k+':'+j.data.time_ms);
    try{
     const answer=await request('/api/stable-score',{method:'POST',keepalive:true,
      headers:{'Content-Type':'application/json','X-Ekart-Run-Owner':j.owner},body:JSON.stringify(j.data)});
     if(!Number.isInteger(answer?.best)||answer.best<1||answer.best>j.data.time_ms)throw Error('Неверный ответ таблицы.');
     const pending=read(),latest=pending.get(k);
     best.set(k,Math.min(best.get(k)??Infinity,answer.best));
     if(latest&&latest.data.time_ms>=answer.best){pending.delete(k);write(pending)}
     if(actor===j.owner)report({status:answer.improved?'saved':'unchanged',best:answer.best,data:j.data});
    }catch(error){
     if(error?.status===400&&['score_out_of_bounds','score_invalid_config'].includes(error.code)){
      const pending=read(),latest=pending.get(k);
      if(latest?.data.time_ms===j.data.time_ms){pending.delete(k);write(pending);}
      if(actor===j.owner)report({status:'rejected',data:j.data,code:error.code});
      continue;
     }
     if(actor===j.owner)report({status:'pending',data:j.data});
     else if(actor)continue;
     break;
    }
   }
  }finally{busy=false}
 }
 function stage(data,owner=actor){
  if(!ownerOK(owner)||!valid(data))return false;
  const pending=read(),k=id(owner,data),old=pending.get(k);
  if(data.time_ms<Math.min(best.get(k)??Infinity,old?.data.time_ms??Infinity)){
   pending.set(k,{owner,data});write(pending);
  }
  flush();
  return true;
 }
 function profile(p){actor=p?.signedIn&&ownerOK(p.syncKey)?p.syncKey:null;return flush()}
 return {stage,profile,flush};
}
window.EkartStableRank={create};
})();
