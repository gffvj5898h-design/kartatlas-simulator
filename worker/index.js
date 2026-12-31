const types={html:'text/html; charset=utf-8',js:'application/javascript; charset=utf-8',webmanifest:'application/manifest+json',png:'image/png',jpg:'image/jpeg',webp:'image/webp',mp3:'audio/mpeg'};
const scoreTable=track=>track==='kazan-v2'?'stable_scores_kazan_v2':'stable_scores';
const sodiKartHp={'kazan-lrx':6,'kazan-rsx-teen':6,'kazan-rsx':6,'kazan-sport':9,'kazan-2drive':6,'sport-boost':9};
const validSodi=(width,kart)=>['wide','legacy'].includes(width)&&Object.hasOwn(sodiKartHp,kart);
const validTrack=v=>v==='kirov';
const validKind=v=>v==='solo'||v==='race'||v==='contact';
const validMode=v=>v==='rental'||v==='sport';
const validDir=v=>v==='reverse'||v==='forward';
const json=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
// Client-submitted records remain an amateur/time-attack board, not verified
// competition results. This is a plausibility gate, NOT an anti-cheat proof.
// Deliberately conservative floors: Kirov 209 m, Kazan versions 420 m,
// Shikana 321 m; allow generous line shortening and governor tolerance.
const scoreVerification='client-unverified';
const scoreBounds=Object.freeze({
 kirov:Object.freeze({rental:13000,sport:13000}),
 'kirov-v2':Object.freeze({rental:13000,sport:13000}),
 kazan:Object.freeze({rental:22000,sport:20000}),
 'kazan-v2':Object.freeze({rental:22000,sport:20000}),
 'shikana-v1':Object.freeze({rental:18000,sport:16000}),
 'kazan-v3':Object.freeze({'kazan-lrx':27000,'kazan-rsx-teen':23000,'kazan-rsx':20000,'kazan-sport':20000,'kazan-2drive':22000,'sport-boost':18000}),
});
const scoreRange=(track,cls)=>({min_ms:scoreBounds[track]?.[cls]??null,max_ms:600000});
const timePlausible=(track,cls,ms)=>{const b=scoreRange(track,cls);return b.min_ms!==null&&Number.isSafeInteger(ms)&&ms>=b.min_ms&&ms<=b.max_ms;};
const allowedFields=(data,fields)=>Object.keys(data).every(k=>fields.includes(k));
const scoreError=code=>json({error:'Некорректный результат.',code,verification:scoreVerification},400);
function amateurReply(data){const r=json(data);r.headers.set('X-Ekart-Score-Verification',scoreVerification);return r;}
function amateurBoard(rows,track,cls){return amateurReply({scores:rows||[],verification:scoreVerification,bounds:scoreRange(track,cls)});}
const legacyFields=['track','mode','direction','kind','time_ms','physics_revision','play','clean','unlimited','boosted','heat','grip'];
const optional=(d,k,values)=>!Object.hasOwn(d,k)||values.includes(d[k]);
const legacyConfig=d=>allowedFields(d,legacyFields)&&optional(d,'physics_revision',['stable'])&&optional(d,'play',['offline'])&&
 optional(d,'clean',[true])&&optional(d,'unlimited',[false])&&optional(d,'boosted',[false])&&optional(d,'heat',[22,38,55])&&optional(d,'grip',[80,90,100]);
const modernFields=['track','mode','direction','kind','time_ms','physics_revision','play','clean','unlimited','heat','grip','boosted'];
const modernConfig=d=>allowedFields(d,modernFields)&&optional(d,'boosted',[false]);
const sodiFields=['track','width','kart_id','direction','kind','time_ms','physics_revision','play','boosted','clean','unlimited','heat','grip'];

async function smallJson(r,max=1024){
 if(!r.headers.get('content-type')?.toLowerCase().startsWith('application/json'))return null;
 const rd=r.body?.getReader();
 if(!rd)return null;
 const bytes=new Uint8Array(max);
 let pos=0;
 try{
  for(;;){
   const {done,value}=await rd.read();if(done)break;
   if(pos+value.length>bytes.length){await rd.cancel();return null}
   bytes.set(value,pos);pos+=value.length;
  }
  const value=JSON.parse(new TextDecoder().decode(bytes.subarray(0,pos)));
  return value&&typeof value==='object'&&!Array.isArray(value)?value:null;
 }catch{return null}
 finally{rd.releaseLock()}
}
const nicknameOf=value=>{
 if(typeof value!=='string')return null;
 const s=value.normalize('NFKC').trim().replace(/ +/g,' ');
 return /^[\p{L}\p{N}][\p{L}\p{N} _.-]{1,23}$/u.test(s)&&s.length<=24?s:null;
};
const hour=3600000,ttl=30*24*hour, cookie='__Host-ekart_driver', attempts=8;
const enc=new TextEncoder();
const hex=bytes=>Array.from(new Uint8Array(bytes),n=>n.toString(16).padStart(2,'0')).join('');
const random=n=>hex(crypto.getRandomValues(new Uint8Array(n)));
async function digest(s){return hex(await crypto.subtle.digest('SHA-256',enc.encode(s)))}
const syncKeyFor=uid=>digest('ekart-history-owner:'+uid);
async function verifier(pin,salt){
 const key=await crypto.subtle.importKey('raw',enc.encode(pin),'PBKDF2',false,['deriveBits']);
 return hex(await crypto.subtle.deriveBits({name:'PBKDF2',salt:enc.encode(salt),iterations:100000,hash:'SHA-256'},key,256));
}
function fixedEqual(a,b){let d=a.length^b.length;for(let i=0;i<64;i++)d|=a.charCodeAt(i)^b.charCodeAt(i);return d===0}
function tokenOf(r){
 const value=(r.headers.get('Cookie')||'').split(';').map(s=>s.trim()).find(s=>s.startsWith(cookie+'='))?.slice(cookie.length+1);
 return value&&/^[a-f0-9]{64}$/.test(value)?value:null;
}
async function visitor(r,db){
 const token=tokenOf(r);
 if(!token)return null;
 return (await db.prepare('SELECT user_id FROM pin_sessions WHERE digest=? AND expires_at>?').bind(await digest(token),Date.now()).first())?.user_id??null;
}
function withCookie(data,token,status=200){
 const result=json(data,status);
 result.headers.set('Set-Cookie',cookie+'='+token+'; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age='+(token?ttl/1000:0));
 return result;
}
async function limit(db,key,max=attempts){
 const now=Date.now();
 const row=await db.prepare(`INSERT INTO pin_limits(scope,until_at,hits) VALUES(?,?,1)
  ON CONFLICT(scope) DO UPDATE SET hits=CASE WHEN until_at<=? THEN 1 ELSE hits+1 END,
  until_at=CASE WHEN until_at<=? THEN excluded.until_at ELSE until_at END
  WHERE until_at<=? OR hits<? RETURNING hits`).bind(key,now+hour,now,now,now,max).first();
 return !!row;
}
async function authenticate(r,db,register){
 const data=await smallJson(r),nickname=nicknameOf(data?.nickname),pin=data?.pin;
 if(!nickname)return json({error:'Ник: от 2 до 24 букв, цифр, пробелов или знаков . _ -'},400);
 if(typeof pin!=='string'||!/^\d{6}$/.test(pin))return json({error:'PIN должен состоять из шести цифр.'},400);
 const nk=nickname.toLowerCase(),ip=r.headers.get('CF-Connecting-IP');
 const tooMany=()=>json({error:'Слишком много попыток. Попробуйте позже.'},429);
 if(ip&&!(await limit(db,'ip:'+(await digest(ip)),40)))return tooMany();
 if(!(await limit(db,'nick:'+nk)))return tooMany();
 const now=Date.now();
 if(Math.random()<.05)await db.prepare('DELETE FROM pin_limits WHERE scope IN (SELECT scope FROM pin_limits WHERE until_at<=? LIMIT 200)').bind(now).run();
 const existing=await db.prepare('SELECT user_id,salt,verifier FROM pin_accounts WHERE nick_key=?').bind(nk).first();
 let uid;
 if(register){
  if(existing)return json({error:'Этот ник уже занят. Войдите или выберите другой.'},409);
  uid='pin:'+crypto.randomUUID();
  const salt=random(16),hash=await verifier(pin,salt);
  try{
   await db.batch([db.prepare('INSERT INTO profiles(user_id,nickname,updated_at) VALUES(?,?,?)').bind(uid,nickname,now),
    db.prepare('INSERT INTO pin_accounts(nick_key,user_id,salt,verifier) VALUES(?,?,?,?)').bind(nk,uid,salt,hash)]);
  }catch(e){if(await db.prepare('SELECT user_id FROM pin_accounts WHERE nick_key=?').bind(nk).first())return json({error:'Этот ник уже занят.'},409);throw e}
 }else{
  const match=fixedEqual(await verifier(pin,existing?.salt??'00000000000000000000000000000000'),existing?.verifier??'0'.repeat(64));
  if(!existing||!match)return json({error:'Неверный ник или PIN.'},401);
  uid=existing.user_id;
 }
 const token=random(32),previous=tokenOf(r);
 if(previous)await db.prepare('DELETE FROM pin_sessions WHERE digest=?').bind(await digest(previous)).run();
 await db.prepare('INSERT INTO pin_sessions(digest,user_id,expires_at) VALUES(?,?,?)').bind(await digest(token),uid,now+ttl).run();
 await db.prepare('DELETE FROM pin_limits WHERE scope=?').bind('nick:'+nk).run();
 await db.prepare('DELETE FROM pin_sessions WHERE digest IN (SELECT digest FROM pin_sessions WHERE expires_at<=? LIMIT 100)').bind(now).run();
 const profile=await db.prepare('SELECT nickname FROM profiles WHERE user_id=?').bind(uid).first();
 return withCookie({signedIn:true,nickname:profile.nickname,syncKey:await syncKeyFor(uid)},token,register?201:200);
}
function telemetryOf(a){
 if(a?.track!=null&&a.track!=='kirov')return null;
 if(!a||a.version!==1||!Number.isSafeInteger(a.stamp)||a.stamp<1577836800000||a.stamp>Date.now()+300000||
    ![6,9].includes(a.hp)||![1,-1].includes(a.dir)||typeof a.race!=='boolean'||typeof a.finished!=='boolean'||
    !Array.isArray(a.rows)||a.rows.length<2||a.rows.length>18000)return null;
 const v3=a.layout===3;
 if(a.track==='shikana'&&(a.layout!==1||!['shikana-v1','classic'].includes(a.physics_revision)||a.play!=='offline'))return null;
 if(v3&&(a.track!=='kazan'||!validSodi(a.width,a.kart_id)||a.kart_id==='sport-boost'||sodiKartHp[a.kart_id]!==a.hp||
  !['sodi-v1','stable','classic'].includes(a.physics_revision)||a.play!=='offline'||
  (a.boosted===true&&a.kart_id!=='kazan-sport')||(a.boosted!==undefined&&typeof a.boosted!=='boolean')))return null;
 let time=-1,top=0;
 for(const p of a.rows){
  if(!Array.isArray(p)||p.length!==9||!p.every(Number.isFinite)||p[0]<0||p[0]<time||p[0]>3600||
     Math.abs(p[1])>2000||Math.abs(p[2])>2000||p[3]<0||p[3]>250||p[4]<0||p[4]>100||p[5]<0||p[5]>100||
     Math.abs(p[6])>=40||!Number.isInteger(p[7])||p[7]<1||p[7]>200||!Number.isInteger(p[8])||p[8]<0||p[8]>1000)return null;
  time=p[0];top=Math.max(top,p[3]);
 }
 if(time<=0)return null;
 const level=['Лёгкая','Средняя','Сложная'].includes(a.level)?a.level:null;
 return {archive:{version:1,...(a.track==='shikana'?{track:'shikana',layout:1,physics_revision:a.physics_revision,play:'offline'}:{}),...(!v3&&a.track!=='shikana'&&a.track!=='kazan'&&a.physics_revision==='kirov-power-v2'&&a.play==='offline'?{physics_revision:'kirov-power-v2',play:'offline'}:{}),...(a.unlimited===true?{unlimited:true}:{}),...(a.track==='kazan'?{track:'kazan',...(v3?{layout:3,width:a.width,kart_id:a.kart_id,physics_revision:a.physics_revision,play:a.play,boosted:a.boosted===true}:a.layout===2?{layout:2}:{})}:{}),...(a.gripModel==='stable'||a.gripModel==='classic'?{gripModel:a.gripModel}:{}),stamp:a.stamp,hp:a.hp,dir:a.dir,race:a.race,contact:a.contact===true,level,finished:a.finished,truncated:a.truncated===true,rows:a.rows},ms:Math.round(time*1000),top};
}
async function history(r,url,db,uid){
 if(!uid)return json({error:'Войдите по нику и PIN.'},401);
 const stamp=url.searchParams.get('id'),id=stamp&&/^\d{13}$/.test(stamp)?Number(stamp):null;
 if(stamp&&!id)return json({error:'Неверный номер заезда.'},400);
 if(r.method==='GET'){
  if(id){
   const row=await db.prepare('SELECT telemetry FROM driver_runs WHERE user_id=? AND stamp=?').bind(uid,id).first();
   return row?json({archive:JSON.parse(row.telemetry)}):json({error:'Заезд не найден.'},404);
  }
  const b=await db.prepare(`SELECT stamp,duration_ms,hp,dir,kind,finished,max_speed,
   json_extract(telemetry,'$.track') AS track,json_extract(telemetry,'$.layout') AS layout,
   json_extract(telemetry,'$.width') AS width,json_extract(telemetry,'$.kart_id') AS kart_id,
   json_extract(telemetry,'$.physics_revision') AS physics_revision,json_extract(telemetry,'$.play') AS play,
   json_extract(telemetry,'$.boosted') AS boosted,json_extract(telemetry,'$.unlimited') AS unlimited FROM driver_runs WHERE user_id=? ORDER BY stamp DESC LIMIT 20`).bind(uid).all();
  return json({runs:b.results||[]});
 }
 if(r.method==='DELETE'&&id){
  await db.prepare('DELETE FROM driver_runs WHERE user_id=? AND stamp=?').bind(uid,id).run();
  return json({ok:true});
 }
 if(r.method!=='POST'||id)return json({error:'Метод не поддерживается.'},405);
 const owner=r.headers.get('X-Ekart-Run-Owner');
 if(owner!==null&&owner!==await syncKeyFor(uid))return json({error:'Этот заезд относится к другому профилю.'},403);
 const raw=await smallJson(r,1100000);
 if((raw?.layout===3||raw?.track==='shikana')&&!owner)return json({error:'Не указан владелец заезда.'},403);
 const data=telemetryOf(raw);
 if(!data)return json({error:'Не удалось сохранить телеметрию: проверьте запись.'},400);
 if(!(await limit(db,'runs:'+uid,120)))return json({error:'Слишком много сохранений. Попробуйте позже.'},429);
 const {archive:a,ms,top}=data;
 await db.batch([db.prepare(`INSERT INTO driver_runs(user_id,stamp,duration_ms,hp,dir,kind,finished,max_speed,telemetry)
  VALUES(?,?,?,?,?,?,?,?,?) ON CONFLICT(user_id,stamp) DO UPDATE SET
  duration_ms=excluded.duration_ms,finished=excluded.finished,max_speed=excluded.max_speed,telemetry=excluded.telemetry
  WHERE excluded.finished>driver_runs.finished OR (excluded.finished=driver_runs.finished AND excluded.duration_ms>=driver_runs.duration_ms)`)
   .bind(uid,a.stamp,ms,a.hp,a.dir,a.contact?'contact':a.race?'race':'solo',+a.finished,top,JSON.stringify(a)),
   db.prepare(`DELETE FROM driver_runs WHERE user_id=? AND stamp NOT IN
   (SELECT stamp FROM driver_runs WHERE user_id=? ORDER BY stamp DESC LIMIT 20)`).bind(uid,uid)]);
 return json({ok:true,id:a.stamp});
}
async function stableScore(r,db,uid){
 if(r.method!=='POST')return json({error:'Метод не поддерживается.'},405);
 if(!uid)return json({error:'Войдите, чтобы сохранить результат.'},401);
 if(r.headers.get('X-Ekart-Run-Owner')!==await syncKeyFor(uid))
  return json({error:'Этот круг относится к другому профилю.'},403);
 const data=await smallJson(r);
 if(!data)return json({error:'Не удалось прочитать результат.'},400);
 const {track,mode,direction,kind,time_ms:ms}=data;
 if(!['kirov','kirov-v2'].includes(track))return json({error:'В демо доступна одна трасса.',code:'score_invalid_config',verification:scoreVerification},400);
 if(track==='shikana-v1'){
  if(data.physics_revision!=='shikana-v1'||!validMode(mode)||!validDir(direction)||!validKind(kind)||!modernConfig(data)||
    data.play!=='offline'||data.clean!==true||data.unlimited!==false||
    ![22,38,55].includes(data.heat)||![80,90,100].includes(data.grip))
   return scoreError('score_invalid_config');
  if(!timePlausible(track,mode,ms))return scoreError('score_out_of_bounds');
  if(!(await limit(db,'stable:'+uid,120)))return json({error:'Слишком много сохранений. Попробуйте позже.'},429);
  const result=await db.prepare(`INSERT INTO stable_scores_shikana_v1(user_id,mode,direction,time_ms,kind,finished_at,heat,grip)
    SELECT user_id,?,?,?,?,?,?,? FROM profiles WHERE user_id=?
    ON CONFLICT(user_id,mode,direction) DO UPDATE SET time_ms=excluded.time_ms,kind=excluded.kind,finished_at=excluded.finished_at,heat=excluded.heat,grip=excluded.grip
    WHERE excluded.time_ms<stable_scores_shikana_v1.time_ms`).bind(mode,direction,ms,kind,Date.now(),data.heat,data.grip,uid).run();
  const row=await db.prepare('SELECT time_ms FROM stable_scores_shikana_v1 WHERE user_id=? AND mode=? AND direction=?').bind(uid,mode,direction).first();
  return row?amateurReply({best:row.time_ms,improved:(result.meta?.changes??0)>0}):json({error:'Сначала создайте профиль.'},409);
 }
 if(track==='kirov-v2'){
  if(data.physics_revision!=='kirov-power-v2'||!validMode(mode)||!validDir(direction)||!validKind(kind)||!modernConfig(data)||
    data.play!=='offline'||data.clean!==true||data.unlimited!==false||
    ![22,38,55].includes(data.heat)||![80,90,100].includes(data.grip))
   return scoreError('score_invalid_config');
  if(!timePlausible(track,mode,ms))return scoreError('score_out_of_bounds');
  if(!(await limit(db,'stable:'+uid,120)))return json({error:'Слишком много сохранений. Попробуйте позже.'},429);
  const result=await db.prepare(`INSERT INTO stable_scores_kirov_v2(user_id,mode,direction,time_ms,kind,finished_at,heat,grip)
    SELECT user_id,?,?,?,?,?,?,? FROM profiles WHERE user_id=?
    ON CONFLICT(user_id,mode,direction) DO UPDATE SET time_ms=excluded.time_ms,kind=excluded.kind,finished_at=excluded.finished_at,heat=excluded.heat,grip=excluded.grip
    WHERE excluded.time_ms<stable_scores_kirov_v2.time_ms`).bind(mode,direction,ms,kind,Date.now(),data.heat,data.grip,uid).run();
  const row=await db.prepare('SELECT time_ms FROM stable_scores_kirov_v2 WHERE user_id=? AND mode=? AND direction=?').bind(uid,mode,direction).first();
  return row?amateurReply({best:row.time_ms,improved:(result.meta?.changes??0)>0}):json({error:'Сначала создайте профиль.'},409);
 }
 if(track==='kazan-v3'){
  const {width,kart_id,physics_revision}=data;
  if(!validSodi(width,kart_id)||physics_revision!=='sodi-v1'||!validDir(direction)||!validKind(kind)||!allowedFields(data,sodiFields)||
   data.play!=='offline'||data.clean!==true||!optional(data,'unlimited',[false])||
   data.boosted!==(kart_id==='sport-boost')||![22,38,55].includes(data.heat)||![80,90,100].includes(data.grip))
   return scoreError('score_invalid_config');
  if(!timePlausible(track,kart_id,ms))return scoreError('score_out_of_bounds');
  if(!(await limit(db,'stable:'+uid,120)))return json({error:'Слишком много сохранений. Попробуйте позже.'},429);
  const result=await db.prepare(`INSERT INTO stable_scores_kazan_v3(user_id,width,kart_id,physics_revision,direction,time_ms,kind,finished_at,heat,grip)
   SELECT user_id,?,?,?,?,?,?,?,?,? FROM profiles WHERE user_id=?
   ON CONFLICT(user_id,width,kart_id,physics_revision,direction) DO UPDATE SET
    time_ms=excluded.time_ms,kind=excluded.kind,finished_at=excluded.finished_at,heat=excluded.heat,grip=excluded.grip
   WHERE excluded.time_ms<stable_scores_kazan_v3.time_ms`).bind(width,kart_id,physics_revision,direction,ms,kind,Date.now(),data.heat,data.grip,uid).run();
  const row=await db.prepare(`SELECT time_ms FROM stable_scores_kazan_v3 WHERE user_id=? AND width=? AND kart_id=? AND physics_revision=? AND direction=?`)
   .bind(uid,width,kart_id,physics_revision,direction).first();
  return row?amateurReply({best:row.time_ms,improved:(result.meta?.changes??0)>0}):json({error:'Сначала создайте профиль.'},409);
 }
 if(!validTrack(track)||!validMode(mode)||!validDir(direction)||!validKind(kind)||!legacyConfig(data))return scoreError('score_invalid_config');
 if(!timePlausible(track,mode,ms))return scoreError('score_out_of_bounds');
 if(!(await limit(db,'stable:'+uid,120)))return json({error:'Слишком много сохранений. Попробуйте позже.'},429);
 const table=scoreTable(track);
 const result=await db.prepare(`INSERT INTO ${table}(user_id,track,mode,direction,time_ms,kind,finished_at)
   SELECT user_id,?,?,?,?,?,? FROM profiles WHERE user_id=?
   ON CONFLICT(user_id,track,mode,direction) DO UPDATE SET
    time_ms=excluded.time_ms,kind=excluded.kind,finished_at=excluded.finished_at
   WHERE excluded.time_ms < ${table}.time_ms`).bind(track,mode,direction,ms,kind,Date.now(),uid).run();
 const row=await db.prepare(`SELECT time_ms FROM ${table} WHERE user_id=? AND track=? AND mode=? AND direction=?`)
  .bind(uid,track,mode,direction).first();
 if(!row)return json({error:'Сначала создайте профиль.'},409);
 return amateurReply({best:row.time_ms,improved:(result.meta?.changes??0)>0});
}
async function api(r,url,db){
 const path=url.pathname;
 const method=r.method;
 if(path==='/api/online')return ekOnApi(r,url,db);
 if(method==='GET'&&path==='/api/leaderboard'){
  if(!['kirov','kirov-v2'].includes(url.searchParams.get('track')??'kirov'))return json({error:'В демо доступна одна трасса.'},400);
  const mode=url.searchParams.get('mode'), direction=url.searchParams.get('direction');
  if(url.searchParams.get('track')==='shikana-v1'){
   if(url.searchParams.get('physics')!=='stable'||!validMode(mode)||!validDir(direction))return json({error:'Выберите режим и направление демо.'},400);
   const a=await db.prepare(`SELECT p.nickname,s.time_ms,s.kind,s.heat,s.grip FROM stable_scores_shikana_v1 s JOIN profiles p ON p.user_id=s.user_id
    WHERE s.mode=? AND s.direction=? ORDER BY s.time_ms,s.finished_at,s.user_id LIMIT 50`).bind(mode,direction).all();
   return amateurBoard(a.results,'shikana-v1',mode);
  }
  if(url.searchParams.get('track')==='kirov-v2'){
   if(url.searchParams.get('physics')!=='stable'||!validMode(mode)||!validDir(direction))return json({error:'Выберите режим и направление демо.'},400);
   const a=await db.prepare(`SELECT p.nickname,s.time_ms,s.kind,s.heat,s.grip FROM stable_scores_kirov_v2 s JOIN profiles p ON p.user_id=s.user_id
    WHERE s.mode=? AND s.direction=? ORDER BY s.time_ms,s.finished_at,s.user_id LIMIT 50`).bind(mode,direction).all();
   return amateurBoard(a.results,'kirov-v2',mode);
  }
  if(url.searchParams.get('track')==='kazan-v3'){
   const width=url.searchParams.get('width'),kart=url.searchParams.get('kart_id'),physics=url.searchParams.get('physics');
   if(physics!=='sodi-v1'||!validSodi(width,kart)||!validDir(direction))return json({error:'Выберите конфигурацию демо v3, карт и направление.'},400);
   const a=await db.prepare(`SELECT p.nickname,s.time_ms,s.kind,s.heat,s.grip FROM stable_scores_kazan_v3 s JOIN profiles p ON p.user_id=s.user_id
    WHERE s.width=? AND s.kart_id=? AND s.physics_revision=? AND s.direction=? ORDER BY s.time_ms,s.finished_at,s.user_id LIMIT 50`)
    .bind(width,kart,physics,direction).all();
   return amateurBoard(a.results,'kazan-v3',kart);
  }
  if(!validMode(mode)||!validDir(direction))return json({error:'Выберите режим и направление.'},400);
  const physics=url.searchParams.get('physics')??'classic',track=url.searchParams.get('track')??'kirov';
  if(!['classic','stable'].includes(physics)||!validTrack(track)||(physics==='classic'&&track!=='kirov'))
   return json({error:'Выберите доступную трассу и физику.'},400);
  if(physics==='stable'){
   const a=await db.prepare(`SELECT p.nickname,s.time_ms,s.kind FROM ${scoreTable(track)} s JOIN profiles p ON p.user_id=s.user_id
    WHERE s.track=? AND s.mode=? AND s.direction=? ORDER BY s.time_ms,s.finished_at,s.user_id LIMIT 50`).bind(track,mode,direction).all();
   return amateurBoard(a.results,track,mode);
  }
  const a=await db.prepare(`SELECT p.nickname,s.time_ms FROM scores s JOIN profiles p ON p.user_id=s.user_id
   WHERE s.mode=? AND s.direction=? ORDER BY s.time_ms,s.finished_at,s.user_id LIMIT 50`).bind(mode,direction).all();
  return amateurBoard(a.results,'kirov',mode);
 }
 if(method!=='GET'&&r.headers.get('origin')!==url.origin)return json({error:'Откройте игру по её обычной ссылке.'},403);
 if(method==='POST'&&(path==='/api/register'||path==='/api/login'))return authenticate(r,db,path==='/api/register');
 if(method==='POST'&&path==='/api/logout'){
  const token=tokenOf(r);
  if(token)await db.prepare('DELETE FROM pin_sessions WHERE digest=?').bind(await digest(token)).run();
  return withCookie({ok:true},'');
 }
 const uid=await visitor(r,db);
 if(path==='/api/stable-score')return stableScore(r,db,uid);
 if(path==='/api/history')return history(r,url,db,uid);
 if(path==='/api/profile'&&method==='GET'){
  if(!uid)return json({signedIn:false,nickname:null});
  const profile=await db.prepare('SELECT nickname FROM profiles WHERE user_id=?').bind(uid).first();
  return json(profile?{signedIn:true,nickname:profile.nickname,syncKey:await syncKeyFor(uid)}:{signedIn:false,nickname:null});
 }
 if(!['/api/profile','/api/score'].includes(path))return json({error:'Страница не найдена.'},404);
 if(!(method==='POST'&&path==='/api/score')&&!(method==='DELETE'&&path==='/api/profile'))return json({error:'Метод не поддерживается.'},405);
 if(!uid)return json({error:'Войдите, чтобы сохранить профиль или результат.'},401);
 if(method==='DELETE'){
  await db.batch([
   db.prepare('DELETE FROM driver_runs WHERE user_id=?').bind(uid),
   db.prepare('DELETE FROM pin_sessions WHERE user_id=?').bind(uid),
   db.prepare('DELETE FROM pin_accounts WHERE user_id=?').bind(uid),
   db.prepare('DELETE FROM stable_scores WHERE user_id=?').bind(uid),
   db.prepare('DELETE FROM stable_scores_kazan_v2 WHERE user_id=?').bind(uid),
   db.prepare('DELETE FROM stable_scores_kazan_v3 WHERE user_id=?').bind(uid),
   db.prepare('DELETE FROM stable_scores_kirov_v2 WHERE user_id=?').bind(uid),
   db.prepare('DELETE FROM stable_scores_shikana_v1 WHERE user_id=?').bind(uid),
   db.prepare('DELETE FROM scores WHERE user_id=?').bind(uid),
   db.prepare('DELETE FROM profiles WHERE user_id=?').bind(uid)]);
  return withCookie({ok:true},'');
 }
 const data=await smallJson(r);
 if(!data)return json({error:'Не удалось прочитать данные.'},400);
 const {mode,direction,time_ms:ms}=data;
 if(!validMode(mode)||!validDir(direction)||!allowedFields(data,['mode','direction','time_ms']))return scoreError('score_invalid_config');
 if(!timePlausible('kirov',mode,ms))return scoreError('score_out_of_bounds');
 if(!(await limit(db,'classic-score:'+uid,120)))return json({error:'Слишком много сохранений. Попробуйте позже.'},429);
 // One best score per driver / class / direction. Update only on a strict improvement.
 const result=await db.prepare(`INSERT INTO scores(user_id,mode,direction,time_ms,finished_at)
   SELECT user_id,?,?,?,? FROM profiles WHERE user_id=?
   ON CONFLICT(user_id,mode,direction) DO UPDATE SET time_ms=excluded.time_ms,finished_at=excluded.finished_at
   WHERE excluded.time_ms < scores.time_ms`).bind(mode,direction,ms,Date.now(),uid).run();
 const row=await db.prepare('SELECT time_ms FROM scores WHERE user_id=? AND mode=? AND direction=?').bind(uid,mode,direction).first();
 if(!row)return json({error:'Сначала создайте профиль.'},409);
 return amateurReply({best:row.time_ms,improved:(result.meta?.changes??0)>0});
}
export default {async fetch(r,env){
 const url=new URL(r.url);
 if(url.pathname.startsWith('/c/')||['/api/campaign-event','/api/campaign-report','/api/public-count'].includes(url.pathname)){try{return await kaCampaignRoute(r,url,env)}catch(e){return json({error:'Unavailable'},503)}}
 if(['/','/go','/go/','/index.html'].includes(url.pathname)&&['GET','HEAD'].includes(r.method)&&['track','layout','width','tourNew','tour'].some(k=>url.searchParams.has(k))){for(const k of ['track','layout','width','tourNew','tour'])url.searchParams.delete(k);return Response.redirect(url,302);}

 if(url.pathname.startsWith('/api/')){
  try{if(['/api/club-config','/api/club-event','/api/club-report'].includes(url.pathname))return await kaFunnelApi(r,url,env);if(['/api/contact-capabilities','/api/contact-ticket','/api/contact-ingest','/api/contact-standings','/api/contact-profile'].includes(url.pathname))return await ekVerifiedApi(r,url,env);return await api(r,url,env.DB)}catch(e){console.error('Leaderboard query failed',e?.name);return json({error:url.pathname==='/api/online'?'Сервер комнат временно недоступен.':'Таблица временно недоступна.'},503)}
 }
 if(url.pathname==='/go/'&&(r.method==='GET'||r.method==='HEAD')){
  url.pathname='/go';return Response.redirect(url,308);
 }
 let file=url.pathname==='/'||url.pathname==='/go'?'index.html':url.pathname==='/leaders'||url.pathname==='/leaders/'?'leaders.html':url.pathname.slice(1);
 const kaLang=url.searchParams.get('lang');
 if(['index.html','leaders.html'].includes(file)&&['en','zh','kk','uz','be','hy','az','ky','tg'].includes(kaLang)){
  const translated=file.replace('.html','-'+kaLang+'.html');
  if(Object.hasOwn(assets,translated))file=translated;
 }
 const asset=Object.hasOwn(assets,file)?assets[file]:null;
 if(!asset)return new Response('Не найдено',{status:404});
 if(r.method!=='GET'&&r.method!=='HEAD')return new Response(null,{status:405});
 const control=file.endsWith('.html')||file==='online.js'||file==='sw.js'?'no-store':file.endsWith('.js')||file.endsWith('.webmanifest')?'no-cache':'public, max-age=3600';
 return new Response(r.method==='HEAD'?null:Uint8Array.from(atob(asset),c=>c.charCodeAt(0)),{headers:{
  'Content-Type':types[file.split('.').at(-1)],'Cache-Control':control,'X-Content-Type-Options':'nosniff',
  'Referrer-Policy':'same-origin'
 }});
}};
