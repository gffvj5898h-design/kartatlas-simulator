(()=>{
'use strict';
let room=null,id=null,secret=null,offset=0,bestRtt=Infinity,snapshot=[],pending=null,timer=null,epoch=0,busy=false,failures=0,connecting=false,paused=false,lastPoll=-Infinity,latency=null,pollBackoff=0;
const interval=()=>room?.startAt&&pending&&(pending.lap!==3||!room.players.some(p=>p.id===id&&p.finishAt))?350:1000;
let listeners={}; const emit=(key,...args)=>listeners[key]?.(...args);
const sessionKey='ekart-online-tab-v1',initialKey='ekart-online-initial-v1';let resumeContext=null,resumeOnly=false,pageSuspended=false;
const validToken=t=>typeof t==='string'&&/^[a-f0-9]{48}$/.test(t);
function saved(){
 try{const x=JSON.parse(sessionStorage.getItem(sessionKey)||'null');
  return x&&/^[A-F0-9]{8}$/.test(x.code)&&validToken(x.token)&&['kirov','kazan','kazan-v3'].includes(x.track)&&['legacy','wide'].includes(x.revision)?x:null;
 }catch{return null}
}
function saveSession(x){try{sessionStorage.setItem(sessionKey,JSON.stringify(x));return true}catch{return false}}
function forget(){try{sessionStorage.removeItem(sessionKey)}catch{}}
function remember(){if(room&&validToken(secret))saveSession({code:room.code,token:secret,track:room.config.track,revision:room.config.layout_revision??'legacy'});}
function newToken(){return Array.from(crypto.getRandomValues(new Uint8Array(24)),v=>v.toString(16).padStart(2,'0')).join('')}
function initialSaved(){
 try{
  const x=JSON.parse(sessionStorage.getItem(initialKey)||'null');
  return x&&validToken(x.token)&&['create','join'].includes(x.intent)&&['kirov','kazan','kazan-v3'].includes(x.track)&&['legacy','wide'].includes(x.revision)&&(x.intent==='create'||/^[A-F0-9]{8}$/.test(x.code))?x:null;
 }catch{return null}
}
function saveInitial(x){try{sessionStorage.setItem(initialKey,JSON.stringify(x));return true}catch{return false}}
function forgetInitial(){try{sessionStorage.removeItem(initialKey)}catch{}}
function initialAttempt(intent,m){
 try{const x={intent,token:newToken(),track:m.track,revision:m.layout_revision??'legacy',code:intent==='join'?String(m.code||'').toUpperCase():null};return saveInitial(x)?x:null}catch{return null}
}
function recoverRequest(x){return {action:'recoverConnect',token:x.token,intent:x.intent,track:x.track,layout_revision:x.revision,code:x.code}}
async function recoverInitial(x,e){
 try{
  const response=await request(recoverRequest(x));if(e!==epoch)return false;
  secret=x.token;lastPoll=performance.now();resumeOnly=!!response.room.startAt&&response.room.startAt<=Date.now()+offset+300;
  accept(response);forgetInitial();if(!resumeOnly)emit('connection',net());schedule();return true;
 }catch(err){
  if(e!==epoch)return false;
  // Do not create a replacement room on a missing/ambiguous response.
  // Leave cancels the tentative session explicitly; otherwise try recovery again.
  emit('recovery',err.message+' Нажмите «Обновить / восстановить». Для новой комнаты сначала выйдите из сохранённого подключения.');
  return false;
 }
}


async function request(m){
 const t0=Date.now(),ctl=new AbortController(),timeout=setTimeout(()=>ctl.abort(),['create','join','resume','recoverConnect'].includes(m.action)?10000:4500);
 try{
  const r=await fetch('/api/online',{method:'POST',headers:{'Content-Type':'application/json'},credentials:'omit',cache:'no-store',body:JSON.stringify(m),signal:ctl.signal});
  const type=r.headers.get('content-type')||'';
  if(!type.toLowerCase().includes('application/json'))throw Object.assign(new Error('Сервер вернул страницу вместо данных (HTTP '+r.status+'). Откройте свежую ссылку в обычном браузере.'),{status:r.status,nonJson:true});
  let data;
  try{data=await r.json()}catch{throw Object.assign(new Error('Некорректный ответ сервера (HTTP '+r.status+'). Попробуйте позже.'),{status:r.status,nonJson:true});}
  if(!data||typeof data!=='object')throw new Error('Пустой ответ сервера комнаты.');
  if(!r.ok)throw Object.assign(new Error((window.KartatlasLanguage?.translateServerMessage(data.error)??data.error)||'Ошибка сервера комнаты'),{status:r.status,definitive:data.definitive===true});
  if(!data.room&&m.action!=='leave')throw new Error('Сервер не вернул данные комнаты.');
  const rtt=Math.max(0,Date.now()-t0);latency=latency===null?rtt:latency*.75+rtt*.25;
  if(typeof data.server==='number'&&(rtt<bestRtt+30||!room)){bestRtt=Math.min(bestRtt,rtt);offset=data.server-(t0+Date.now())/2;}
  return data;
 }catch(err){
  if(err.name==='AbortError')throw new Error('Сервер не ответил вовремя. Проверьте интернет и повторите.');
  if(err instanceof TypeError)throw new Error('Не удалось подключиться к серверу. Проверьте интернет и откройте общую ссылку в браузере.');
  throw err;
 }finally{clearTimeout(timeout)}
}
function accept(data){
 if(!data.room)return;
 if(data.id)id=data.id;if(data.token)secret=data.token;
 const old=room; room=data.room;remember();
 // A room event is emitted only when roster/configuration changes, not for each packet.
 const roster=r=>JSON.stringify([r?.code,r?.host,r?.startAt,r?.players?.map(p=>[p.id,p.nick,p.slot])]);
 if(roster(old)!==roster(room)||failures>0)emit('room',room,id);
 if(room.startAt&&!old?.startAt){if(room.startAt<Date.now()+offset-1500)resumeOnly=true;if(resumeOnly)emit('resumeRace',room,id);else emit('start',room,id,room.startAt-offset);}
 if(!room)return;
 const previous=snapshot,received=Date.now()+offset;
 snapshot=room.players.map(p=>{
  const prior=previous.find(v=>v.id===p.id),samples=prior?.samples||[];
  if(!p.state||!Number.isFinite(p.stateAt))return {...p,samples};
  if(samples.at(-1)?.t===p.stateAt)return {...p,samples};
  // Keep the most recent timestamped states rather than a fixed-duration lerp.
  // stateAt is generated by the relay. Sampling against a delayed server clock
  // smooths uneven delivery and prevents repeated unchanged packets resetting motion.
  return {...p,samples:[...samples.filter(s=>s.t<p.stateAt),{t:p.stateAt,...p.state}].filter(s=>s.t>received-5000).slice(-12)};
 });
 emit('status',room.players,id);
}
function disconnect(message){
 epoch++;clearTimeout(timer);forget();forgetInitial();resumeOnly=false;room=null;id=null;secret=null;pending=null;snapshot=[];connecting=false;busy=false;paused=false;failures=0;lastPoll=-Infinity;latency=null;pollBackoff=0;emit('disconnect');if(message)emit('error',message);
}
function schedule(){clearTimeout(timer);if(room&&!paused&&!resumeOnly&&!pageSuspended)timer=setTimeout(poll,Math.max(0,interval()-(performance.now()-lastPoll),pollBackoff))}
function net(){return {rtt:latency==null?null:Math.round(latency),failures}}

async function poll(){
 if(!room||busy||paused||resumeOnly||pageSuspended)return schedule();
 busy=true;lastPoll=performance.now();const e=epoch;
 try{const response=await request({action:'poll',code:room.code,token:secret,state:room.startAt?pending:null});if(e!==epoch)return;
  accept(response);failures=0;pollBackoff=0;emit('connection',net());
 }catch(err){if(e!==epoch)return;if(err.status===401||err.status===404){disconnect(err.message);return}
  if(err.status===422){emit('error',err.message);pollBackoff=450}
  else if(err.status===429){pollBackoff=400}
  else {
   failures=Math.min(20,failures+1);pollBackoff=Math.min(5000,350*2**Math.min(failures,4));
   if(room.expiresAt&&Date.now()+offset>room.expiresAt+2000){disconnect('Время комнаты закончилось.');return}
   emit('connection',net());
  }
 }finally{if(e===epoch){busy=false;schedule()}}
}
async function connect(action,m){
 if(room||connecting||saved()||initialSaved())return emit('recovery','Сначала восстановите сохранённую комнату или выйдите из неё.');
 connecting=true;const e=++epoch;bestRtt=Infinity;offset=0;failures=0;
 resumeContext={track:m.track,layout_revision:m.layout_revision??'legacy',code:action==='join'?String(m.code||'').toUpperCase():null};
 const first=initialAttempt(action,m);
 try{const response=await request({action,...m,...(first?{connectToken:first.token}:{})});if(e!==epoch)return;lastPoll=performance.now();
  // Sequential duplicate initial POST may return recovery without token.
  if(first&&!response.token)secret=first.token;
  accept(response);forgetInitial();emit('connection',net());schedule()}
 catch(err){
  if(e!==epoch)return;
  // Explicit client/validation error proves the join did not succeed. A network,
  // malformed or server error is ambiguous; recover via the precommitted secret.
  if(first&&!err.definitive&&(!err.status||err.status>=500||err.status===429||err.nonJson)){await recoverInitial(first,e);return}
  forgetInitial();emit('error',err.message||'Нет подключения к серверу.');
 }
 finally{if(e===epoch)connecting=false}
}

async function start(){
 if(!room||paused||resumeOnly||failures)return;
 paused=true;clearTimeout(timer);const e=epoch;
 // Do not race a poll; its stale reply could overwrite the new start.
 while(busy&&e===epoch)await new Promise(r=>setTimeout(r,30));
 if(e!==epoch)return;
 try{const response=await request({action:'start',code:room.code,token:secret});if(e===epoch)accept(response)}catch(err){if(e===epoch)emit('error',err.message)}finally{if(e===epoch){paused=false;schedule()}}
}
async function restore(config){
 resumeContext=config;if(room||connecting)return;
 const initial=initialSaved();
 if(initial){
  if(initial.track!==config.track||initial.revision!==config.layout_revision||(config.code&&initial.intent==='join'&&config.code.toUpperCase()!==initial.code)){emit('recovery','Сохранено подключение к другой трассе или комнате. Сначала выйдите из него.');return}
  connecting=true;const e=++epoch;bestRtt=Infinity;offset=0;failures=0;
  emit('recovery','Восстанавливаем первоначальное подключение…');
  try{await recoverInitial(initial,e)}finally{if(e===epoch)connecting=false}
  return;
 }
 const x=saved();if(!x)return;
 if(x.track!==config.track||x.revision!==config.layout_revision||(config.code&&config.code.toUpperCase()!==x.code)){
  emit('recovery','В этой вкладке сохранена другая комната. Выйдите из неё перед новым подключением.');return;
 }
 connecting=true;const e=++epoch;bestRtt=Infinity;offset=0;failures=0;
 emit('recovery','Восстанавливаем комнату '+x.code+'…');
 try {
  const replacement=validToken(x.replacement)?x.replacement:newToken();
  // Persist the replacement before sending. If reply is lost, retry the same pair.
  if(!saveSession({...x,replacement}))throw Error('Браузер не сохраняет вход. Выйдите из комнаты и войдите снова.');
  for(let n=0;n<3;n++){
   try{
    const response=await request({action:'resume',code:x.code,token:x.token,nextToken:replacement,track:x.track,layout_revision:x.revision});
    if(e!==epoch)return;
    secret=replacement;lastPoll=performance.now();
    // A full reload after green cannot safely recreate physics from a pose.
    resumeOnly=!!response.room.startAt&&response.room.startAt<=Date.now()+offset+300;
    accept(response);if(!resumeOnly)emit('connection',net());schedule();return;
   }catch(err){
    if(e!==epoch)return;
    if(err.status===429&&n<2){await new Promise(r=>setTimeout(r,1050));continue}
    if(err.status===401||err.status===404){disconnect('Сохранённая сессия истекла или уже восстановлена в другой вкладке.');return}
    throw err;
   }
  }
 }catch(err){if(e===epoch)emit('recovery',err.message+' Нажмите «Обновить / восстановить» или выйдите из комнаты.');}
 finally{if(e===epoch)connecting=false}
}
function leave(){
 const first=initialSaved(),x=saved(),code=room?.code||x?.code,token=secret||x?.replacement||x?.token,old=x?.token;
 disconnect();
 if(!code&&first){
  const send=m=>fetch('/api/online',{method:'POST',headers:{'Content-Type':'application/json'},credentials:'omit',body:JSON.stringify(m),keepalive:true});
  send(recoverRequest(first)).then(async r=>{if(r.ok){const d=await r.json();if(d.room?.code)return send({action:'leave',code:d.room.code,token:first.token})}}).catch(()=>{});
  return;
 }
 if(code&&validToken(token)){
  const send=t=>fetch('/api/online',{method:'POST',headers:{'Content-Type':'application/json'},credentials:'omit',body:JSON.stringify({action:'leave',code,token:t}),keepalive:true});
  send(token).then(r=>{if(r.status===401&&validToken(old)&&old!==token)return send(old)}).catch(()=>{});
 }
}
function positions(now,withAudio=false){return snapshot.filter(p=>p.id!==id&&p.state&&!p.finishAt&&Date.now()+offset-(p.lastSeen??p.stateAt)<8000).map(p=>{
 const s=p.samples,latest=s.at(-1);
 const audio=(pose,v)=>{if(withAudio)pose.audio={v,side:0,fresh:Date.now()+offset-(p.stateAt??0)<=1600};return pose};
 if(!latest)return audio([p.state.x,p.state.z,p.state.a,0,p.state.height,p.slot],p.state.speed);
 // Typically 500–800 ms delay. Extrapolate at most 180ms from actual recent
 // movement, then stop; never extrapolate from stale/finished racers.
 const target=Date.now()+offset-Math.max(520,Math.min(1200,350+(latency||0)));
 let a=s[0],b=a;
 for(let i=1;i<s.length;i++){a=s[i-1];b=s[i];if(target<=b.t)break}
 const dt=b.t-a.t,limit=dt>0&&dt<1200&&!p.finishAt&&latest.speed>.1?1+Math.min(.5,180/dt):1;
 const u=dt>0?Math.max(0,Math.min(limit,(target-a.t)/dt)):1;
 const angle=a.a+u*Math.atan2(Math.sin(b.a-a.a),Math.cos(b.a-a.a));
 return audio([a.x+u*(b.x-a.x),a.z+u*(b.z-a.z),angle,0,a.height+Math.min(1,u)*(b.height-a.height),p.slot],a.speed+Math.min(1,u)*(b.speed-a.speed));
})}
window.addEventListener('offline',()=>{if(room&&!resumeOnly){failures=Math.max(1,failures);emit('connection',net())}});
window.addEventListener('online',()=>{if(room&&!busy&&!paused){pollBackoff=0;schedule()}else if(!room&&resumeContext&&!connecting&&(saved()||initialSaved()))restore(resumeContext)});
window.addEventListener('pagehide',()=>{pageSuspended=true;clearTimeout(timer)}); // Close vs reload indistinguishable: expiry bounds abandoned slots.
window.addEventListener('pageshow',e=>{pageSuspended=false;if(e.persisted&&!busy)schedule()});
window.EkartOnline={listen:h=>listeners=h,create:data=>connect('create',data),join:data=>connect('join',data),start,leave,restore,get hasSaved(){return !!(saved()||initialSaved())},positions,publish(state){pending=state;if(state?.lap===3&&!busy&&!paused)schedule()},get network(){return net()},get room(){return room},get slot(){return room?.players?.find(p=>p.id===id)?.slot??null}};
})();
