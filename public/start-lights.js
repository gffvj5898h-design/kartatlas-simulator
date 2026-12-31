(()=>{
'use strict';
const interval=430,lamps=5,penalty=2;
function create(random=Math.random){
 let redAt=null,greenAt=null,pauseAt=null,hold=0,result=null,doneAt=null;
 function reset(now,scheduledMs){
  redAt=now;greenAt=pauseAt=doneAt=null;
  hold=Number.isFinite(scheduledMs)?Math.max(0,scheduledMs):(lamps-1)*interval+550+Math.min(1,Math.max(0,random()))*750;result=null;
 }
 function clear(){redAt=greenAt=pauseAt=doneAt=null;result=null}
 function advance(now){
  if(redAt===null||pauseAt!==null||greenAt!==null||now-redAt<hold)return false;
  greenAt=now;return true;
 }
 function input(now,key){
  if(redAt===null||pauseAt!==null||result||!['gas','reverse'].includes(key))return false;
  if(greenAt===null){result={kind:'false'};return true}
  if(key!=='gas')return false;
  result={kind:'reaction',ms:Math.round(Math.max(0,now-greenAt))};doneAt=now;return true;
 }
 function pause(now){
  if(redAt===null||pauseAt!==null)return;
  pauseAt=now;
  if(greenAt!==null&&!result){result={kind:'interrupted'};doneAt=now}
 }
 function resume(now){
  if(pauseAt===null)return;
  const elapsed=Math.max(0,now-pauseAt);
  if(greenAt===null)redAt+=elapsed;
  else greenAt+=elapsed;
  if(doneAt!==null)doneAt+=elapsed;
  pauseAt=null;
 }
 function snapshot(now){
  if(redAt===null||pauseAt!==null)return {phase:'hidden',count:0};
  if(greenAt===null)return {phase:result?.kind==='false'?'jump':'red',count:Math.max(1,Math.min(lamps,1+Math.floor((now-redAt)/interval)))};
  if(result?.kind==='false')return {phase:now-greenAt<2800?'penalty':'hidden',count:lamps};
  if(result?.kind==='reaction')return {phase:now-doneAt<2250?'reaction':'hidden',count:lamps,ms:result.ms};
  if(result?.kind==='interrupted')return {phase:'hidden',count:0};
  return {phase:now-greenAt<1100?'green':'hidden',count:lamps};
 }
 return {reset,clear,advance,input,pause,resume,snapshot,result:()=>result&&{...result}};
}
window.EkartStartLights={create,lamps,penalty};
})();
