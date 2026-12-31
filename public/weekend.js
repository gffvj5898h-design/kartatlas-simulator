/* E-Kart offline race weekend. Independent of stable time-trial leaderboard.
 * Server or account access is not required. A stage is committed only when
 * it completes. Tour finals additionally retain a checkpoint of actual race
 * state; practice/qualifying remain retryable.
 */
(function(root){
'use strict';
const POINTS=[25,18,15,12,10,8];
const KEY='ekart-weekend-v1';
const CAREER_KEY='ekart-tour-career-v1',CAREER_LIMIT=5000,ARCHIVE_PREFIX='ekart-championship-v1:';
const BOT_RATING=Object.freeze({easy:800,normal:1000,hard:1200});
const seriesId=()=>root.crypto?.randomUUID?.()??(Date.now().toString(36)+'-'+Math.random().toString(36).slice(2)+'-'+Math.random().toString(36).slice(2));
const validSeries=s=>typeof s==='string'&&/^[a-z0-9-]{16,80}$/i.test(s);
const PHASES=['practice','qualifying','race','roundComplete','championshipComplete'];
const TOUR=Object.freeze([{track:'kirov',layout:'legacy',label:'Демо-трасса'},{track:'kazan-v3',layout:'wide',label:'Демо-трасса'},{track:'shikana',layout:'legacy',label:'Демо-трасса'}].map(Object.freeze));
function tourCommon(c){return {hp:c.hp,dir:c.dir,difficulty:c.difficulty,participants:c.participants,grip:c.grip,heat:c.heat,trackGrip:c.trackGrip,setup:c.setup,limiter:c.limiter}}
const sameCourse=(c,q)=>!!c&&!!q&&c.track===q.track&&c.layout===q.layout;
const tourKart=c=>c.track==='kazan-v3'?c.kart===(c.hp===9?'kazan-sport':'kazan-rsx'):c.track==='shikana'?/^(?:shikana-[1-4]|shikana-pro-0[56])$/.test(c.kart):!!c.kart;
function tourStock(c){return c.grip==='stable'&&c.setup==='stock'&&c.limiter&&[22,38,55].includes(c.heat)&&[80,90,100].includes(c.trackGrip)&&tourKart(c)}
function tourCourse(s){return s?.tour===true&&s.phase!=='championshipComplete'?TOUR[s.round-1+(s.phase==='roundComplete'?1:0)]??null:null}
function tourMatches(s,raw){
 try{const c=config(raw);return s?.tour===true&&sameCourse(c,tourCourse(s))&&tourStock(c)&&JSON.stringify(tourCommon(c))===JSON.stringify(s.tourRules)}catch{return false}
}
function createTour(raw){
 const c=config(raw);
 if(!sameCourse(c,TOUR[0])||!tourStock(c))throw Error('Тур начинается в демо-зоне: стабильная физика, штатный карт и ограничитель.');
 const s=create(c,3);s.tour=true;s.tourRules=tourCommon(c);s.tourId=seriesId();return s;
}
const clone=v=>JSON.parse(JSON.stringify(v));
const integer=(n,min,max)=>Number.isInteger(n)&&n>=min&&n<=max;
const safeTime=n=>Number.isFinite(n)&&n>0&&n<=3600;
const driverIds=n=>['player',...Array.from({length:n-1},(_,i)=>'bot-'+i)];
function config(raw={}){
 const participants=Number(raw.participants);
 if(!integer(participants,2,6))throw Error('Неверное число участников');
 if(!['kirov','kazan','kazan-v3','shikana','paris'].includes(raw.track))throw Error('Неверная трасса');
 if(![6,9].includes(Number(raw.hp)))throw Error('Неверная мощность');
 if(![1,-1].includes(Number(raw.dir)))throw Error('Неверное направление');
 if(!['easy','normal','hard'].includes(raw.difficulty))throw Error('Неверная сложность');
 if(!Number.isFinite(Number(raw.heat??55))||!Number.isFinite(Number(raw.trackGrip??100)))throw Error('Неверные условия');
 return {track:raw.track,layout:String(raw.layout??'legacy'),hp:Number(raw.hp),dir:Number(raw.dir),difficulty:raw.difficulty,participants,kart:String(raw.kart??''),grip:String(raw.grip??'stable'),heat:Number(raw.heat??55),trackGrip:Number(raw.trackGrip??100),setup:String(raw.setup??'stock'),limiter:raw.limiter!==false};
}
function create(raw,rounds=3){
 const c=config(raw);if(!integer(rounds,1,6))throw Error('Неверное число этапов');
 const ids=driverIds(c.participants);
 return {version:1,championshipId:seriesId(),config:c,rounds,round:1,phase:'practice',drivers:ids,qualifying:[],grid:ids.slice(),results:[],points:Object.fromEntries(ids.map(id=>[id,0])),wins:Object.fromEntries(ids.map(id=>[id,0]))};
}
function validate(s){
 if(!s||s.version!==1||!PHASES.includes(s.phase)||!integer(s.rounds,1,6)||!integer(s.round,1,s.rounds))return false;
 let c;try{c=config(s.config)}catch{return false}
 const ids=driverIds(c.participants);
 if(s.tour===true&& (s.rounds!==3||!sameCourse(c,TOUR[s.round-1])||!tourStock(c)||JSON.stringify(tourCommon(c))!==JSON.stringify(s.tourRules)))return false;
 if(s.tour!==undefined&&s.tour!==true)return false;
 if(s.tourId!==undefined&&(!s.tour||!validSeries(s.tourId)))return false;
 if(s.championshipId!==undefined&&!validSeries(s.championshipId))return false;
 if(s.finalAttempt!==undefined&&!finalValid(s,s.finalAttempt))return false;
 if(s.finalAttemptInvalid!==undefined&&(s.finalAttemptInvalid!==true||!s.tour||s.phase!=='race'||s.finalAttempt!==undefined))return false;
 if(JSON.stringify(ids)!==JSON.stringify(s.drivers)||!Array.isArray(s.grid)||s.grid.length!==ids.length||new Set(s.grid).size!==ids.length||s.grid.some(x=>!ids.includes(x)))return false;
 if(!Array.isArray(s.results)||s.results.length>s.round||!Array.isArray(s.qualifying)||!s.points||!s.wins)return false;
 if(s.qualifying.some(q=>!q||!ids.includes(q.id)||(q.best!==null&&!safeTime(q.best))))return false;
 if((s.phase==='race'||s.phase==='roundComplete'||s.phase==='championshipComplete')&&s.qualifying.length!==ids.length)return false;
 if(s.results.some((r,i)=>!r||r.round!==i+1||s.tour===true&&!sameCourse(r,TOUR[i])||!Array.isArray(r.rows)||r.rows.length!==ids.length||r.rows.some(q=>!q||!ids.includes(q.id)||!integer(q.points,0,25))))return false;
 if(s.tour){
  const n=s.phase==='roundComplete'||s.phase==='championshipComplete'?s.round:s.round-1;
  if(s.results.length!==n)return false;
  const points=Object.fromEntries(ids.map(id=>[id,0])),wins={...points};
  for(const result of s.results){
   if(new Set(result.rows.map(r=>r.id)).size!==ids.length)return false;
   for(const [i,row] of result.rows.entries()){
    if(row.place!==i+1||row.points!==(row.finish===null?0:POINTS[i]??0)||(row.finish!==null&&(!safeTime(row.finish)||row.laps!==3)))return false;
    points[row.id]+=row.points;if(i===0&&row.finish!==null)wins[row.id]++;
   }
  }
  if(ids.some(id=>points[id]!==s.points[id]||wins[id]!==s.wins[id]))return false;
 }
 return ids.every(id=>integer(s.points[id],0,150)&&integer(s.wins[id],0,6));
}
// Only numeric dynamic fields from the trusted game controller are persisted.
// Rebuild static model/mass and geometry from the locked course on recovery.
const botFields=Object.freeze(['p','lane','speed','side','heading','spin','laneMotion','planAt','finish','weekendLastLap']);
const inRange=(v,lo,hi)=>Number.isFinite(v)&&v>=lo&&v<=hi;
const attackValid=a=>a===null||!!a&&inRange(a.lane,-4,4)&&inRange(a.until,0,3610);
function finalValid(s,c){
 if(!s.tour||s.phase!=='race'||!c||c.version!==1||c.round!==s.round||!inRange(c.clock,0,3600)||!c.player||!c.laps||!Array.isArray(c.bots)||c.bots.length!==s.drivers.length-1)return false;
 const p=c.player;
 if(!inRange(p.progress,0,30000)||!inRange(p.elapsed,0,Math.min(3600,c.clock+.15))||!inRange(p.penalty,0,120)||typeof p.retired!=='boolean'||(p.finish!==null&&(!safeTime(p.finish)||p.retired||Math.abs(p.finish-p.elapsed)>.02)))return false;
 if(Object.keys(c.laps).length!==s.drivers.length||s.drivers.some(id=>!Array.isArray(c.laps[id])||c.laps[id].length>3||c.laps[id].some(l=>!l||!safeTime(l.seconds)||typeof l.clean!=='boolean')))return false;
 if(p.finish!==null&&c.laps.player.length!==3)return false;
 if(c.tailStarted!=null&&(!inRange(c.tailStarted,0,c.clock+.001)||p.finish===null&&!p.retired))return false;
 const indexes=new Set();
 for(const b of c.bots){
  if(!b||!integer(b.index,0,s.drivers.length-2)||indexes.has(b.index)||botFields.some(k=>!Number.isFinite(b[k]))||!inRange(b.p,-300,30000)||!inRange(b.lane,-4,4)||!inRange(b.speed,-5,40)||!inRange(b.side,-8,8)||!inRange(b.heading,-1,1)||!inRange(b.spin,-8,8)||!inRange(b.laneMotion,-8,8)||!inRange(b.planAt,0,3610)||!inRange(b.finish,0,c.clock+.1)||!inRange(b.weekendLastLap,0,c.clock+.1)||!attackValid(b.attack))return false;
  if(b.finish>0&&c.laps['bot-'+b.index].length!==3)return false;
  if(b.plan!==null&&(!b.plan||!inRange(b.plan.lane,-4,4)||!inRange(b.plan.speed,0,40)||!attackValid(b.plan.attack)))return false;
  indexes.add(b.index);
 }
 return true;
}
function finalCheckpoint(s,raw){
 if(!validate(s)||!finalValid(s,raw)||s.finalAttemptInvalid)throw Error('Неверная контрольная точка финала');
 if(s.finalAttempt&&raw.clock+.001<s.finalAttempt.clock)throw Error('Устаревшая контрольная точка финала');
 if(s.finalAttempt?.tailStarted!=null&&(raw.tailStarted!==s.finalAttempt.tailStarted||JSON.stringify(raw.player)!==JSON.stringify(s.finalAttempt.player)))throw Error('Классификация игрока уже зафиксирована');
 const c=clone(raw),next=clone(s);
 // Discard fields not used in recovery; never restore a client-provided profile.
 next.finalAttempt={version:1,round:c.round,clock:c.clock,tailStarted:c.tailStarted??null,player:{progress:c.player.progress,elapsed:c.player.elapsed,penalty:c.player.penalty,finish:c.player.finish,retired:c.player.retired},laps:Object.fromEntries(s.drivers.map(id=>[id,c.laps[id].map(l=>({seconds:l.seconds,clean:l.clean}))])),bots:c.bots.map(b=>({index:b.index,...Object.fromEntries(botFields.map(k=>[k,b[k]])),plan:b.plan?{lane:b.plan.lane,speed:b.plan.speed,attack:b.plan.attack?{lane:b.plan.attack.lane,until:b.plan.attack.until}:null}:null,attack:b.attack?{lane:b.attack.lane,until:b.attack.until}:null}))};
 return next;
}
const matching=(a,b)=>{try{return JSON.stringify(config(a))===JSON.stringify(config(b))}catch{return false}};
function load(storage){
 try{const s=JSON.parse(storage.getItem(KEY)||'null');if(validate(s))return s;
 if(s?.tour&&s.phase==='race'&&Object.hasOwn(s,'finalAttempt')){delete s.finalAttempt;s.finalAttemptInvalid=true;if(validate(s))return s;}return null}catch{return null}
}
function save(storage,s){
 if(!validate(s))return false;
 try{storage.setItem(KEY,JSON.stringify(s));return true}catch{return false}
}
// A retired driver must not instantly end a long circuit's race. Keep the
// original 105 s allowance, with a conservative three-lap minimum deadline
// for every championship format (including the Paris beta).
function tailDeadline(s,started,routeMetres){
 const base=started+105;
 return Math.max(base,Math.min(360,Math.ceil(3*routeMetres/4.5)));
}
function stageLength(s){return s.phase==='practice'?2:s.phase==='qualifying'?3:s.phase==='race'?3:0}
function begin(s){
 if(!validate(s)||!stageLength(s))throw Error('Сессия не готова');
 return {round:s.round,phase:s.phase,drivers:s.drivers.slice(),laps:Object.fromEntries(s.drivers.map(id=>[id,[]])),finished:false};
}
function lap(session,id,seconds,clean=true){
 if(!session||session.finished||!session.drivers.includes(id)||!safeTime(seconds))return false;
 const a=session.laps[id];if(a.length>=6)return false;
 a.push({seconds:Math.round(seconds*1000)/1000,clean:!!clean});return true;
}
function qualify(s,session){
 const order=s.drivers.map((id,seed)=>{
  // First lap is out-lap from grid; only subsequent valid flying laps count.
  const values=session.laps[id].slice(1).filter(x=>x.clean).map(x=>x.seconds);
  return {id,best:values.length?Math.min(...values):null,valid:values.length,seed};
 }).sort((a,b)=>(a.best??Infinity)-(b.best??Infinity)||a.seed-b.seed);
 return order;
}
function classify(s,entries){
 if(!Array.isArray(entries))throw Error('Нет классификации');
 const ids=s.drivers;const seen=new Set();
 const rows=entries.map(e=>{
  if(!ids.includes(e.id)||seen.has(e.id)||!Number.isFinite(e.progress)||e.progress<0||!integer(e.laps,0,3))throw Error('Неверный результат');
  seen.add(e.id);
  const penalty=Number(e.penalty??0);if(!Number.isFinite(penalty)||penalty<0||penalty>120)throw Error('Неверный штраф');
  const finish=!e.retired&&safeTime(e.finish)&&e.laps===3?Math.round((e.finish+(e.penaltyIncluded?0:penalty))*1000)/1000:null;
  return {id:e.id,finish,progress:e.progress,laps:e.laps,penalty,...(e.penaltyIncluded?{penaltyIncluded:true}:{}),...(e.retired?{retired:true}:{}),points:0};
 });
 if(seen.size!==ids.length)throw Error('Не все участники классифицированы');
 rows.sort((a,b)=>a.finish!==null&&b.finish!==null?a.finish-b.finish:a.finish!==null?-1:b.finish!==null?1:b.laps-a.laps||b.progress-a.progress||s.grid.indexOf(a.id)-s.grid.indexOf(b.id));
 rows.forEach((r,i)=>{r.place=i+1;r.points=r.finish===null?0:POINTS[i]??0});
 return rows;
}
function complete(s,session,entries=[]){
 if(!validate(s)||session.finished||session.round!==s.round||session.phase!==s.phase)throw Error('Сессия уже закрыта или устарела');
 const next=clone(s),phase=s.phase;
 if(s.finalAttemptInvalid)throw Error('Повреждённая контрольная точка финала');
 delete next.finalAttempt;
 if(phase==='practice')next.phase='qualifying';
 else if(phase==='qualifying'){
  next.qualifying=qualify(s,session);next.grid=next.qualifying.map(x=>x.id);next.phase='race';
 }else if(phase==='race'){
  const rows=classify(s,entries);next.results.push({round:s.round,...(s.tour?{track:s.config.track,layout:s.config.layout,kart:s.config.kart,hp:s.config.hp}:{}),grid:s.grid.slice(),qualifying:clone(s.qualifying),rows});
  for(const row of rows){next.points[row.id]+=row.points;if(row.place===1&&row.finish!==null)next.wins[row.id]++;}
  next.phase=s.round===s.rounds?'championshipComplete':'roundComplete';
 }else throw Error('Этап уже завершён');
 session.finished=true;return next;
}
function nextRound(s,raw){
 if(!validate(s)||s.phase!=='roundComplete')throw Error('Этап ещё не закончен');
 if(s.tour&&!tourMatches(s,raw))throw Error('Неверная трасса, карт или параметры тура');
 const next=clone(s);next.round++;if(s.tour)next.config=config(raw);
 next.phase='practice';next.qualifying=[];next.grid=next.drivers.slice();return next;
}
function standings(s){
 const rows=s.drivers.map((id,seed)=>{
  const countback=Array(s.drivers.length).fill(0);
  for(const result of s.results)for(const r of result.rows)if(r.id===id&&r.finish!==null&&integer(r.place,1,s.drivers.length))countback[r.place-1]++;
  return {id,points:s.points[id],wins:s.wins[id],seed,countback};
 });
 const order=(a,b)=>{if(a.points!==b.points)return b.points-a.points;for(let i=0;i<a.countback.length;i++)if(a.countback[i]!==b.countback[i])return b.countback[i]-a.countback[i];return 0;};
 rows.sort((a,b)=>order(a,b)||a.seed-b.seed);
 let place=1;return rows.map((r,i)=>{if(i&&order(rows[i-1],r)!==0)place=i+1;return {...r,place,tied:(i>0&&order(rows[i-1],r)===0)||(i+1<rows.length&&order(r,rows[i+1])===0)}});
}
// Completed offline championship records have individual storage keys, so
// independent completed series from two tabs cannot overwrite one another.
function completedSeriesValid(s){
 if(!validate(s)||s.phase!=='championshipComplete'||s.round!==s.rounds||s.results.length!==s.rounds)return false;
 const ids=s.drivers,points=Object.fromEntries(ids.map(id=>[id,0])),wins={...points};
 for(const [i,result] of s.results.entries()){
  if(result.round!==i+1||!Array.isArray(result.rows)||result.rows.length!==ids.length||new Set(result.rows.map(r=>r.id)).size!==ids.length)return false;
  let previous=null;
  for(const [j,r] of result.rows.entries()){
   if(!ids.includes(r.id)||r.place!==j+1||!integer(r.laps,0,3)||!inRange(r.penalty,0,120)||!Number.isFinite(r.progress)||r.progress<0||r.points!==(r.finish===null?0:POINTS[j]??0))return false;
   if(r.finish!==null&&(!safeTime(r.finish)||r.laps!==3||r.retired||previous===null&&j>0||previous!==null&&r.finish<previous))return false;
   previous=r.finish;points[r.id]+=r.points;if(j===0&&r.finish!==null)wins[r.id]++;
  }
 }
 return ids.every(id=>points[id]===s.points[id]&&wins[id]===s.wins[id]);
}
function archiveId(s){
 if(s.tourId)return s.tourId;if(s.championshipId)return s.championshipId;
 // Migrate only the current completed legacy series if it has no ID.
 // Fingerprint exact saved content; collisions fail closed on comparison.
 const raw=JSON.stringify(s),hash=(seed)=>{let h=seed;for(let i=0;i<raw.length;i++)h=Math.imul(h^raw.charCodeAt(i),16777619)>>>0;return h.toString(16).padStart(8,'0')};
 return 'legacy-'+hash(2166136261)+hash(0x9e3779b9)+'-'+raw.length.toString(16);
}
function validArchiveEntry(entry,key){
 return !!entry&&entry.version===1&&validSeries(entry.id)&&key===ARCHIVE_PREFIX+entry.id&&Number.isSafeInteger(entry.savedAt)&&entry.savedAt>0&&completedSeriesValid(entry.series)&&archiveId(entry.series)===entry.id;
}
function syncChampionship(storage,s,now=Date.now()){
 if(!s||s.phase!=='championshipComplete')return {saved:false,error:null};
 if(!completedSeriesValid(s)||!Number.isSafeInteger(now)||now<=0)return {saved:false,error:'Неверный протокол чемпионата; сохранение не изменено.'};
 const id=archiveId(s),key=ARCHIVE_PREFIX+id;
 try{
  const raw=storage.getItem(key);
  if(raw!==null&&raw!==undefined){
   const old=JSON.parse(raw);
   if(!validArchiveEntry(old,key)||JSON.stringify(old.series)!==JSON.stringify(s))throw Error('conflicting series');
   return {saved:true,added:false,error:null};
  }
  const entry={version:1,id,savedAt:now,series:clone(s)};
  storage.setItem(key,JSON.stringify(entry));
  if(storage.getItem(key)!==JSON.stringify(entry))throw Error('archive readback');
  return {saved:true,added:true,error:null};
 }catch{return {saved:false,error:'Не удалось сохранить протокол чемпионата. Текущая серия оставлена без изменений.'}}
}
function loadChampionships(storage){
 const entries=[];let unreadable=0;
 try{
  for(let i=0;i<storage.length;i++){
   const k=storage.key(i);if(typeof k!=='string'||!k.startsWith(ARCHIVE_PREFIX))continue;
   try{const entry=JSON.parse(storage.getItem(k));if(!validArchiveEntry(entry,k))throw Error('bad archive');entries.push(entry);}catch{unreadable++}
  }
 }catch{return {entries:[],error:'Архив чемпионатов недоступен.'}}
 entries.sort((a,b)=>b.savedAt-a.savedAt||a.id.localeCompare(b.id));
 return {entries,error:unreadable?'Не прочитано протоколов: '+unreadable+'. Исходные данные не изменены.':null};
}
// Private device-only progression benchmark against simulated opponents.
// Each verified tour stage is recorded once. No account IDs or internet ranks.
function careerEntry(s,result){
 if(!validate(s)||!s.tour||!validSeries(s.tourId)||!s.results.includes(result))throw Error('Неверные данные зачётного этапа');
 const rows=result.rows,player=rows.find(r=>r.id==='player'),n=s.config.participants;
 if(!player||rows.length!==n||rows.some(r=>!integer(r.laps,0,3)||!inRange(r.penalty,0,120)))throw Error('Неверная классификация');
 const dnf=player.finish===null;
 const score2=dnf?0:rows.filter(r=>r!==player).reduce((sum,r)=>sum+(r.finish===null||r.finish>player.finish?2:r.finish===player.finish?1:0),0);
 return {id:s.tourId+':'+result.round,series:s.tourId,round:result.round,track:result.track,hp:s.config.hp,difficulty:s.tourRules.difficulty,participants:n,place:player.place,dnf,score2,points:player.points};
}
function validCareerEntry(e){
 return !!e&&validSeries(e.series)&&integer(e.round,1,3)&&e.id===e.series+':'+e.round&&e.track===TOUR[e.round-1].track&&[6,9].includes(e.hp)&&Object.hasOwn(BOT_RATING,e.difficulty)&&integer(e.participants,2,6)&&integer(e.place,1,e.participants)&&typeof e.dnf==='boolean'&&integer(e.score2,0,2*(e.participants-1))&&e.points===(e.dnf?0:POINTS[e.place-1]??0)&&(!e.dnf||e.score2===0);
}
function loadCareer(storage){
 try{
  const raw=storage.getItem(CAREER_KEY);if(raw===null||raw===undefined)return {entries:[],error:null};
  const data=JSON.parse(raw);
  if(data?.version!==1||!Array.isArray(data.entries)||data.entries.length>CAREER_LIMIT||!data.entries.every(validCareerEntry)||new Set(data.entries.map(e=>e.id)).size!==data.entries.length)throw Error('invalid career');
  return {entries:data.entries,error:null};
 }catch{return {entries:[],error:'Локальный рейтинг не прочитан; сохранение оставлено без изменений.'}}
}
function syncCareer(storage,s){
 const prior=loadCareer(storage);if(prior.error||!s?.tour||!s.tourId)return {...prior,added:0};
 if(!validate(s))return {...prior,added:0,error:'Некорректная серия; рейтинг не изменён.'};
 const entries=prior.entries.slice(),seen=new Map(entries.map(e=>[e.id,e]));
 let added=0;
 try{
  for(const result of s.results){
   const e=careerEntry(s,result),old=seen.get(e.id);
   if(old){if(JSON.stringify(old)!==JSON.stringify(e))throw Error('conflicting stage');continue;}
   if(entries.length>=CAREER_LIMIT)throw Error('career full');
   seen.set(e.id,e);entries.push(e);added++;
  }
  if(added)storage.setItem(CAREER_KEY,JSON.stringify({version:1,entries}));
  return {entries,added,error:null};
 }catch{return {...prior,added:0,error:'Не удалось сохранить рейтинг; результаты серии не удалены.'}}
}
function careerSummary(entries,hp){
 const rows=entries.filter(e=>e.hp===hp&&validCareerEntry(e));
 let rating=1000,wins=0,podiums=0,dnfs=0,points=0,latest=[];
 for(const e of rows){
  const before=rating,actual=e.score2/(2*(e.participants-1)),expected=1/(1+10**((BOT_RATING[e.difficulty]-before)/400));
  rating=Math.max(300,Math.min(2500,before+Math.round(40*(actual-expected))));
  if(e.dnf)dnfs++;else{if(e.place===1)wins++;if(e.place<=3)podiums++;}
  points+=e.points;latest.push({...e,rating,delta:rating-before});
 }
 const license=!rows.length?'Старт':rating<900?'Новичок':rating<1100?'Клубный':rating<1300?'Продвинутый':'Эксперт';
 return {hp,rating,license,starts:rows.length,wins,podiums,dnfs,points,recent:latest.slice(-5).reverse()};
}
root.EkartWeekend={KEY,POINTS,TOUR,create,createTour,tourCourse,tourMatches,sameCourse,validate,matching,load,save,stageLength,begin,lap,qualify,classify,complete,nextRound,standings,finalCheckpoint,tailDeadline,CAREER_KEY,loadCareer,syncCareer,careerSummary,ARCHIVE_PREFIX,syncChampionship,loadChampionships,completedSeriesValid};
})(typeof window==='undefined'?globalThis:window);
