/* Local anonymous contact-race history, distinct from ranked driver data.
 * Stores only final server result and optional receipt, never credentials.
 * It remains editable by the device owner and is not proof of identity.
 */
(function(root){
'use strict';
const KEY='ekart-contact-history-v1',PREFIX='ekart-contact-history-v2:',LIMIT=24,MAX_BYTES=512000,MAX_ENTRY=32000;
const finite=(n,min,max)=>typeof n==='number'&&Number.isFinite(n)&&n>=min&&n<=max;
const id=x=>typeof x==='string'&&/^[a-f0-9]{32}$/.test(x);
const keys=(v,allowed)=>!!v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).every(k=>allowed.includes(k));
function validConfig(c){
 return keys(c,['hp','dir','track','layout_revision','kartId','laps','protocol','physics','initial','identity'])&&(c.identity===undefined||c.identity==='verified-v1')&&['legacy','wide'].includes(c.layout_revision)&&c.laps===3&&c.protocol==='ekart-authority-v1'&&(c.kartId===null||typeof c.kartId==='string'&&c.kartId.length<=32)&&
  (c.physics===undefined&&c.initial===undefined||c.physics==='fidelity-v1'&&keys(c.initial,['soc','remaining'])&&[100,50,20,8].includes(c.initial.soc)&&[100,70,40].includes(c.initial.remaining));
}
function validResourceSample(p){
 return keys(p,['elapsedMs','soc','frontRemaining','rearRemaining','batteryWh','mechanicalWh','lossWh','auxWh','packTemp','frontTemp','rearTemp','wallImpacts'])&&Number.isInteger(p.elapsedMs)&&finite(p.elapsedMs,0,480000)&&[p.soc,p.frontRemaining,p.rearRemaining].every(x=>finite(x,0,100))&&[p.batteryWh,p.mechanicalWh,p.lossWh,p.auxWh].every(x=>finite(x,0,2400))&&Math.abs(p.batteryWh-p.mechanicalWh-p.lossWh-p.auxWh)<.005&&finite(p.packTemp,0,100)&&[p.frontTemp,p.rearTemp].every(x=>finite(x,0,108))&&Number.isInteger(p.wallImpacts)&&finite(p.wallImpacts,0,1000000);
}
function validResource(driver,r){
 const v=driver.resources;
 if(v===undefined)return true; // legacy v87 result remains readable
 if(r.config.physics!=='fidelity-v1'||!keys(v,['version','laps','terminal'])||v.version!=='ekart-resource-samples-v1'||!Array.isArray(v.laps)||v.laps.length!==driver.lapTimes.length||!validResourceSample(v.terminal)||!v.laps.every(validResourceSample))return false;
 let sum=0,previous={elapsedMs:0,soc:r.config.initial.soc,frontRemaining:r.config.initial.remaining,rearRemaining:r.config.initial.remaining,batteryWh:0,mechanicalWh:0,lossWh:0,auxWh:0,wallImpacts:0};
 for(let i=0;i<v.laps.length;i++){
  sum+=driver.lapTimes[i];const p=v.laps[i];if(p.elapsedMs!==sum||!nondecreasing(previous,p))return false;previous=p;
 }
 return v.terminal.elapsedMs<=r.simulationMs&&nondecreasing(previous,v.terminal)&&(driver.status!=='finished'||v.terminal.elapsedMs===driver.finishMs&&canonical(previous)===canonical(v.terminal));
}
function nondecreasing(a,b){
 return b.elapsedMs>=a.elapsedMs&&b.soc<=a.soc&&b.frontRemaining<=a.frontRemaining&&b.rearRemaining<=a.rearRemaining&&['batteryWh','mechanicalWh','lossWh','auxWh','wallImpacts'].every(k=>b[k]>=a[k]);
}
function validResult(r){
 return keys(r,['version','raceId','roomCode','config','startAt','closedAt','simulationMs','status','drivers'])&&validConfig(r.config)&&r.version==='ekart-race-result-v1'&&id(r.raceId)&&typeof r.roomCode==='string'&&/^[A-F0-9]{8}$/.test(r.roomCode)&&['final','cancelled'].includes(r.status)&&['kirov','kazan','kazan-v3','shikana','paris'].includes(r.config?.track)&&[6,9].includes(r.config?.hp)&&[1,-1].includes(r.config?.dir)&&finite(r.simulationMs,0,480000)&&finite(r.startAt,0,1e15)&&finite(r.closedAt,0,1e15)&&Array.isArray(r.drivers)&&r.drivers.length>=2&&r.drivers.length<=6&&new Set(r.drivers.map(p=>p?.id)).size===r.drivers.length&&r.drivers.every(p=>
  keys(p,['id','nick','slot','status','position','finishMs','lapTimes','penaltyMs','progress','resources'])&&typeof p.id==='string'&&/^[a-f0-9]{16}$/.test(p.id)&&typeof p.nick==='string'&&p.nick.length>=2&&p.nick.length<=24&&Number.isInteger(p.slot)&&p.slot>=0&&p.slot<6&&['finished','withdrawn','timeout'].includes(p.status)&&Array.isArray(p.lapTimes)&&p.lapTimes.length<=3&&p.lapTimes.every(t=>finite(t,0,480000))&&validResource(p,r)&&finite(p.penaltyMs,0,2000)&&finite(p.progress,-1e8,1e8)&&
  (p.status==='finished'?r.status==='final'&&Number.isInteger(p.position)&&p.position>=1&&p.position<=6&&finite(p.finishMs,1,480000)&&p.lapTimes.length===3&&p.lapTimes.reduce((a,b)=>a+b,0)===p.finishMs:p.position===null&&p.finishMs===null));
}
function canonical(v){
 if(v===null||typeof v==='string'||typeof v==='boolean')return JSON.stringify(v);
 if(typeof v==='number'&&Number.isFinite(v))return JSON.stringify(v);
 if(Array.isArray(v))return '['+v.map(canonical).join(',')+']';
 if(v&&typeof v==='object')return '{'+Object.keys(v).sort().map(k=>JSON.stringify(k)+':'+canonical(v[k])).join(',')+'}';
 throw Error('invalid value');
}
function validEntry(e){
 if(!keys(e,['result','meId','receipt'])||!validResult(e.result)||typeof e.meId!=='string'||!e.result.drivers.some(p=>p.id===e.meId))return false;
 if(e.receipt==null)return true;
 return keys(e.receipt,['version','kid','result','signature'])&&e.receipt.version==='ekart-race-receipt-v1'&&typeof e.receipt.kid==='string'&&/^[a-f0-9]{32}$/.test(e.receipt.kid)&&typeof e.receipt.signature==='string'&&/^[A-Za-z0-9_-]{86}$/.test(e.receipt.signature)&&canonical(e.receipt.result)===canonical(e.result);
}
const entryKey=e=>PREFIX+e.result.raceId+'|'+e.meId;
function readAll(storage){
 const raw=storage.getItem(KEY);let legacy=[];
 if(raw!==null){
  if(raw.length>MAX_BYTES)throw Error('oversize');
  const data=JSON.parse(raw);
  if(data?.version!==1||!Array.isArray(data.entries)||data.entries.length>LIMIT||!data.entries.every(validEntry)||new Set(data.entries.map(entryKey)).size!==data.entries.length)throw Error('invalid legacy');
  legacy=data.entries;
 }
 const keys=[];for(let i=0;i<storage.length;i++){const k=storage.key(i);if(typeof k==='string'&&k.startsWith(PREFIX))keys.push(k);}
 if(keys.length>64)throw Error('oversize');
 const merged=new Map(legacy.map(e=>[entryKey(e),e])),individual=new Set();
 for(const k of keys){
  const packed=storage.getItem(k);if(packed===null)continue; // another tab pruned only a retained-old entry
  if(packed.length>MAX_ENTRY)throw Error('oversize');
  const e=JSON.parse(packed);if(!validEntry(e)||entryKey(e)!==k)throw Error('invalid entry');
  const old=merged.get(k);
  if(old&&canonical(old.result)!==canonical(e.result))throw Error('conflicting entry');
  if(old?.receipt&&e.receipt&&canonical(old.receipt)!==canonical(e.receipt))throw Error('conflicting receipt');
  merged.set(k,old?.receipt&&!e.receipt?old:e);individual.add(k);
 }
 const entries=[...merged.values()].sort((a,b)=>b.result.closedAt-a.result.closedAt||b.result.raceId.localeCompare(a.result.raceId)||b.meId.localeCompare(a.meId));
 return {entries,individual};
}
function load(storage){
 try{return {entries:readAll(storage).entries.slice(0,LIMIT),error:null};}
 catch{return {entries:[],error:'История контактных гонок недоступна на этом устройстве.'};}
}
function save(storage,result,meId,receipt=null){
 try{
  // Write one unique race+participant key, not a read-modify-write array:
  // two tabs finishing simultaneously cannot overwrite another driver's row.
  const e={result,meId,receipt:receipt?{version:receipt.version,kid:receipt.kid,result:receipt.result,signature:receipt.signature}:null};
  if(!validEntry(e))return {saved:false,error:'Неверный протокол гонки.'};
  const key=entryKey(e),existing=readAll(storage),match=existing.entries.find(x=>entryKey(x)===key);
  if(match){
   if(canonical(match.result)!==canonical(result)||(match.receipt&&receipt&&canonical(match.receipt)!==canonical(e.receipt)))return {saved:false,error:'Конфликт протокола гонки.'};
   if(match.receipt||!e.receipt)return {saved:true,error:null};
  }
  const packed=JSON.stringify(e);if(packed.length>MAX_ENTRY)throw Error('oversize');
  storage.setItem(key,packed);
  // Prune only separately written, verified older entries after a successful
  // write. Keep the old v1 archive untouched for backward compatibility.
  const refreshed=readAll(storage),keep=new Set(refreshed.entries.slice(0,LIMIT).map(entryKey));
  for(const k of refreshed.individual)if(!keep.has(k))storage.removeItem(k);
  return {saved:true,error:null};
 }catch{return {saved:false,error:'Не удалось сохранить протокол на устройстве.'};}
}
root.EkartRaceHistory={KEY,PREFIX,LIMIT,validResult,load,save};
})(typeof window!=='undefined'?window:globalThis);
