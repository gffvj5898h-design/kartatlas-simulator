// Same-origin, bounded, unranked HTTP multiplayer beta; concatenated by the site build.
const EK_ONLINE_LOBBY_MS=5*60e3, EK_ONLINE_RACE_MS=6*60e3, EK_ONLINE_STALE_MS=25e3, EK_ONLINE_START_FRESH_MS=5e3;
const EK_ONLINE_MAX_ROOMS=2, EK_ONLINE_DAILY_ROOMS=6, EK_ONLINE_RATE_MS=333;
const ekOnCode=v=>typeof v==='string'&&/^[A-F0-9]{8}$/.test(v.toUpperCase())?v.toUpperCase():null;
const ekOnTrack=v=>v==='kirov';
const ekOnRevision=(track,v)=>v===undefined||v==='legacy'?'legacy':track==='kazan-v3'&&v==='wide'?'wide':null;
const ekOnFinite=(v,min,max)=>typeof v==='number'&&Number.isFinite(v)&&v>=min&&v<=max;
const ekOnFail=(error,status=400,definitive=false)=>json(definitive?{error,definitive:true}:{error},status);
async function ekOnCleanup(db,now){
 // Bounded by MAX_ROOMS and six slots per room; no access to driver/account data.
 await db.prepare('DELETE FROM ekart_online_rooms WHERE expires_at<=?').bind(now).run();
}
async function ekOnView(db,code,now){
 const r=await db.prepare('SELECT code,host,track,layout_revision,hp,dir,starts_at,expires_at FROM ekart_online_rooms WHERE code=? AND expires_at>?').bind(code,now).first();
 if(!r)return null;
 const rows=(await db.prepare('SELECT id,nick,slot,state_json,state_at,finish_at,last_seen FROM ekart_online_members WHERE room=? ORDER BY slot LIMIT 6').bind(code).all()).results||[];
 // A disconnected racer is no longer drawn; keep finished racers in the session until it expires.
 const players=rows.filter(p=>p.last_seen>=now-EK_ONLINE_STALE_MS||p.finish_at!=null).map(p=>({id:p.id,nick:p.nick,slot:p.slot,state:p.state_json?JSON.parse(p.state_json):null,stateAt:p.state_at??null,finishAt:p.finish_at??null,lastSeen:p.last_seen}));
 return {code:r.code,host:r.host,config:{track:r.track,layout_revision:r.layout_revision,hp:r.hp,dir:r.dir,laps:3},startAt:r.starts_at??null,expiresAt:r.expires_at,players};
}
// Recover an initial create/join after the POST committed but its HTTP reply
// was lost. This does not allocate another member, slot, room, or quota.
async function ekOnRecoverConnect(db,body,now){
 const token=body.token,intent=body.intent,track=body.track,revision=ekOnRevision(track,body.layout_revision),expected=ekOnCode(body.code);
 if(typeof token!=='string'||!/^[a-f0-9]{48}$/.test(token)||!['create','join'].includes(intent)||!ekOnTrack(track)||!revision||(intent==='join'&&!expected))return ekOnFail('Некорректное восстановление подключения.',400);
 const hash=await digest('online:'+token);
 const p=await db.prepare(`SELECT m.room,m.id,m.last_seen,r.host,r.track,r.layout_revision FROM ekart_online_members m JOIN ekart_online_rooms r ON r.code=m.room
  WHERE m.token_hash=? AND m.last_seen>0 AND r.expires_at>?`).bind(hash,now).first();
 if(!p)return ekOnFail('Первоначальное подключение пока не найдено.',404);
 if(p.track!==track||p.layout_revision!==revision||(intent==='create'?p.host!==p.id:p.room!==expected||p.host===p.id))return ekOnFail('Конфигурация сохранённого подключения не совпадает.',409);
 // A read-only recovery preserves the slot; touch only the proven member.
 const changed=await db.prepare(`UPDATE ekart_online_members SET last_seen=? WHERE room=? AND token_hash=? AND last_seen=? AND EXISTS(SELECT 1 FROM ekart_online_rooms WHERE code=? AND expires_at>?)`).bind(now,p.room,hash,p.last_seen,p.room,now).run();
 if(!changed.meta?.changes)return ekOnFail('Повторите восстановление через секунду.',429);
 const room=await ekOnView(db,p.room,now);
 return room?json({id:p.id,room,server:Date.now()}):ekOnFail('Комната закрыта.',404);
}
async function ekOnJoin(db,body,now,isCreate){
 const nick=nicknameOf(body.nick),track=body.track,revision=ekOnRevision(track,body.layout_revision);
 if(!nick||!ekOnTrack(track)||!revision||![6,9].includes(body.hp)||![1,-1].includes(body.dir))return ekOnFail('Проверьте ник, трассу и настройки.');
 const first=body.connectToken!==undefined;
 if(first&&(typeof body.connectToken!=='string'||!/^[a-f0-9]{48}$/.test(body.connectToken)))return ekOnFail('Некорректный ключ подключения.',400);
 const token=first?body.connectToken:random(24),tokenHash=await digest('online:'+token);
 if(first){
  const existing=await db.prepare('SELECT room FROM ekart_online_members WHERE token_hash=?').bind(tokenHash).first();
  if(existing)return ekOnRecoverConnect(db,{token,intent:isCreate?'create':'join',track,layout_revision:revision,code:body.code},now);
 }
 // Independent digest; public room identifier exposes neither the secret nor its
 // authentication hash. Duplicate in-flight create cannot allocate two room codes.
 const claim=first?await digest('online-claim:'+token):null;
 const id=claim?claim.slice(8,24):random(8);
 let code=ekOnCode(body.code);
 if(isCreate){
  await ekOnCleanup(db,now);
  const day=Math.floor(now/86400000);
  await db.prepare('DELETE FROM ekart_online_daily WHERE day_utc<?').bind(day-2).run();
  code=claim?claim.slice(0,8).toUpperCase():random(4).toUpperCase();
  // Allocate a provisional room before quota reservation; it has no host
  // membership and cannot be joined or started. A duplicate deterministic
  // room code cannot consume another daily reservation.
  const created=await db.prepare(`INSERT OR IGNORE INTO ekart_online_rooms(code,host,track,layout_revision,hp,dir,expires_at,created_at)
   SELECT ?,?,?,?,?,?,?,? WHERE (SELECT COUNT(*) FROM ekart_online_rooms WHERE expires_at>?)<?
    AND COALESCE((SELECT created FROM ekart_online_daily WHERE day_utc=?),0)<?`).bind(code,id,track,revision,body.hp,body.dir,now+EK_ONLINE_LOBBY_MS,now,now,EK_ONLINE_MAX_ROOMS,day,EK_ONLINE_DAILY_ROOMS).run();
  if(!created.meta?.changes){
   if(first){
    const same=await db.prepare('SELECT host FROM ekart_online_rooms WHERE code=? AND expires_at>?').bind(code,now).first();
    if(same?.host===id)return ekOnFail('Подключение уже обрабатывается. Восстановите его.',503);
   }
   return ekOnFail('Бета: комнаты заняты или исчерпан лимит на сегодня. Обычная игра доступна.',503,true);
  }
  // Reserve the daily quota with an independent atomic fence. If another
  // creation won the final quota entry, remove only this empty room.
  const quota=await db.prepare(`INSERT INTO ekart_online_daily(day_utc,created)
   SELECT ?,1 WHERE EXISTS(SELECT 1 FROM ekart_online_rooms WHERE code=? AND host=? AND expires_at>?)
   ON CONFLICT(day_utc) DO UPDATE SET created=created+1 WHERE created<? RETURNING created`).bind(day,code,id,now,EK_ONLINE_DAILY_ROOMS).first();
  if(!quota){
   await db.prepare('DELETE FROM ekart_online_rooms WHERE code=? AND host=? AND NOT EXISTS(SELECT 1 FROM ekart_online_members WHERE room=?)').bind(code,id,code).run();
   return ekOnFail('Бета: исчерпан лимит на сегодня. Обычная игра доступна.',503,true);
  }
  const inserted=await db.prepare('INSERT OR IGNORE INTO ekart_online_members(room,id,token_hash,nick,slot,last_seen) VALUES(?,?,?,?,0,?)').bind(code,id,tokenHash,nick,now).run();
  if(!inserted.meta?.changes){
   // The new room has no valid host membership. Never remove another room or
   // any existing membership, score or account. Expiry remains a backstop.
   await db.prepare('DELETE FROM ekart_online_rooms WHERE code=? AND host=? AND NOT EXISTS(SELECT 1 FROM ekart_online_members WHERE room=?)').bind(code,id,code).run();
   return ekOnFail('Не удалось создать комнату.',503);
  }
 }else{
  if(!code)return ekOnFail('Введите 8-значный код комнаты.');
  const room=await db.prepare('SELECT track,layout_revision,starts_at,host,created_at FROM ekart_online_rooms WHERE code=? AND expires_at>?').bind(code,now).first();
  if(!room)return ekOnFail('Комната не найдена или истекла.',404);
  if(room.track!==track||room.layout_revision!==revision)return ekOnFail('Откройте точную конфигурацию трассы из ссылки организатора.',409);
  if(room.starts_at!==null)return ekOnFail('Заезд уже начался.',409);
  // Reclaim stale guest slots only while waiting, never during a race.
  await db.prepare(`DELETE FROM ekart_online_members WHERE room=? AND last_seen<? AND id<>(SELECT host FROM ekart_online_rooms WHERE code=?) AND EXISTS(SELECT 1 FROM ekart_online_rooms WHERE code=? AND starts_at IS NULL)`).bind(code,now-EK_ONLINE_STALE_MS,code,code).run();
  // Bound slot churn (at most twelve memberships including host) per room, even with repeated joins/leaves.
  const reserved=await db.prepare(`UPDATE ekart_online_rooms SET join_reservations=join_reservations+1 WHERE code=? AND track=? AND layout_revision=? AND starts_at IS NULL AND expires_at>? AND join_reservations<12 AND (SELECT COUNT(*) FROM ekart_online_members WHERE room=?)<6 AND EXISTS(SELECT 1 FROM ekart_online_members h WHERE h.room=? AND h.id=ekart_online_rooms.host AND h.last_seen>=?)`).bind(code,track,revision,now,code,code,now-EK_ONLINE_STALE_MS).run();
  if(!reserved.meta?.changes){
   if(first){const prior=await db.prepare('SELECT room FROM ekart_online_members WHERE token_hash=?').bind(tokenHash).first();if(prior?.room===code)return ekOnRecoverConnect(db,{token,intent:'join',track,layout_revision:revision,code},now);}
   return ekOnFail('Комната заполнена, закрыта или исчерпан лимит подключений.',409);
  }
  // D1 compatibility: no compound six-slot UNION or INSERT ORDER BY.
  // Read only occupied slot indices, then attempt at most six simple atomic
  // conditional inserts. A concurrent claimant loses via UNIQUE(room,slot).
  let joined=false;
  try{
   const occupied=new Set(((await db.prepare('SELECT slot FROM ekart_online_members WHERE room=?').bind(code).all()).results||[]).map(row=>Number(row.slot)));
   for(let slot=0;slot<6;slot++){
    if(occupied.has(slot))continue;
    const result=await db.prepare(`INSERT OR IGNORE INTO ekart_online_members(room,id,token_hash,nick,slot,last_seen)
     SELECT ?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM ekart_online_rooms WHERE code=? AND track=? AND layout_revision=? AND starts_at IS NULL AND expires_at>? AND EXISTS(SELECT 1 FROM ekart_online_members h WHERE h.room=ekart_online_rooms.code AND h.id=ekart_online_rooms.host AND h.last_seen>=?))`).bind(code,id,tokenHash,nick,slot,now,code,track,revision,now,now-EK_ONLINE_STALE_MS).run();
    if(result.meta?.changes){joined=true;break;}
   }
  }catch(e){
   const note=String(e?.message||'');
   const kind=/constraint/i.test(note)?'constraint':/bind|parameter/i.test(note)?'bind':/syntax|near /i.test(note)?'syntax':/no such (?:column|table)/i.test(note)?'missing-schema':/timeout|busy|locked/i.test(note)?'busy':'other';
   console.error('E-Kart online join insert',e?.name,kind);
   return ekOnFail('Ошибка подключения к комнате. Код: ONLINE_JOIN_INSERT.',503);
  }
  if(!joined){
   if(first){
    const prior=await db.prepare('SELECT room FROM ekart_online_members WHERE token_hash=?').bind(tokenHash).first();
    if(prior?.room===code){
     // This exact request won a reservation but not a member: refund only
     // its duplicate reservation, while preserving the original member and
     // previous history of legitimate joins/leaves in the very same room.
     await db.prepare('UPDATE ekart_online_rooms SET join_reservations=join_reservations-1 WHERE code=? AND host=? AND created_at=? AND join_reservations>2').bind(code,room.host,room.created_at).run();
     return ekOnRecoverConnect(db,{token,intent:'join',track,layout_revision:revision,code},now);
    }
   }
   return ekOnFail('Комната заполнена, закрыта или организатор не в сети.',409);
  }
 }
 return json({id,token,room:await ekOnView(db,code,now),server:Date.now()},201);
}
function ekOnState(q){
 if(!q||typeof q!=='object'||Array.isArray(q)||!ekOnFinite(q.x,-30,300)||!ekOnFinite(q.z,-30,300)||!ekOnFinite(q.a,-1000,1000)||!ekOnFinite(q.progress,-200,8000)||!ekOnFinite(q.speed,0,20)||!ekOnFinite(q.height,-1,10)||!Number.isInteger(q.lap)||q.lap<0||q.lap>3)return null;
 return {x:q.x,z:q.z,a:q.a,progress:q.progress,speed:q.speed,height:q.height,lap:q.lap};
}
// The client reports *unwrapped route sample indices*, not metres. These counts
// are audited against the actual legacy/wide route arrays in regression tests.
const EK_ONLINE_ROUTE_POINTS=Object.freeze({kirov:1164,kazan:2333,'kazan-v3':2333});
function ekOnRaceProgress(q,old,track,startsAt,now,stateAt){
 const n=EK_ONLINE_ROUTE_POINTS[track];
 if(!n)return false;
 // A stationary grid pose during countdown cannot claim any lap or advance.
 if(now<startsAt)return q.lap===0&&q.progress<=0;
 // Conservative checks, not an authoritative anti-cheat simulation: allow
 // corner-cutting, reverse gear, sample quantisation and irregular delivery.
 const elapsed=Math.max(0,(now-startsAt)/1000);
 const floorTime=Math.max(0,q.lap*n*.18/35-1.5);
 if(q.lap>0&&elapsed<floorTime)return false;
 if(q.lap>(old?.lap??0)&&q.progress<q.lap*n-165)return false;
 if(q.progress>3*n+13||q.progress>(q.lap+1)*n+13)return false;
 // Progress itself is used for online position and therefore needs a jump
 // bound in addition to the existing Cartesian-distance bound.
 const dt=old?Math.max(.24,(now-stateAt)/1000):elapsed;
 const before=old?.progress??0;
 return old?Math.abs(q.progress-before)<=dt*35/.18+85:q.progress<=dt*35/.18+85;
}
async function ekOnApi(r,url,db){
 if(r.method!=='POST')return ekOnFail('Метод не поддерживается.',405);
 if(r.headers.get('Origin')!==url.origin)return ekOnFail('Откройте игру по её обычной ссылке.',403);
 const body=await smallJson(r,2048),now=Date.now();
 if(!body)return ekOnFail('Некорректный запрос.');
 if(body.action==='create'||body.action==='join')return ekOnJoin(db,body,now,body.action==='create');
 if(body.action==='recoverConnect')return ekOnRecoverConnect(db,body,now);
 if(!['poll','start','leave','resume'].includes(body.action))return ekOnFail('Неизвестное действие.');
 const code=ekOnCode(body.code);
 if(!code||typeof body.token!=='string'||!/^[a-f0-9]{48}$/.test(body.token))return ekOnFail('Войдите в комнату.',401);
 const th=await digest('online:'+body.token);
 const lookup=hash=>db.prepare(`SELECT m.id,m.nick,m.slot,m.last_seen,m.state_json,m.state_at,m.finish_at,r.host,r.track,r.layout_revision,r.starts_at,r.expires_at FROM ekart_online_members m JOIN ekart_online_rooms r ON r.code=m.room WHERE m.room=? AND m.token_hash=? AND m.last_seen>0 AND r.expires_at>?`).bind(code,hash,now).first();
 let p=await lookup(th);
 if(body.action==='resume'){
  if(typeof body.nextToken!=='string'||!/^[a-f0-9]{48}$/.test(body.nextToken)||body.nextToken===body.token)return ekOnFail('Некорректное восстановление.',400);
  const next=await digest('online:'+body.nextToken),revision=ekOnRevision(body.track,body.layout_revision);
  const matches=q=>q&&q.track===body.track&&q.layout_revision===revision;
  if(!p){
   // Identical retry after a committed but lost response proves the new secret.
   const retried=await lookup(next);
   if(!matches(retried))return ekOnFail('Сессия комнаты закончилась.',401);
   return json({id:retried.id,room:await ekOnView(db,code,now),server:Date.now()});
  }
  if(!matches(p))return ekOnFail('Откройте точную конфигурацию трассы из приглашения.',409);
  if(p.last_seen>now-900)return ekOnFail('Повторите восстановление через секунду.',429);
  // CAS rotation revokes the old tab's token and preserves its slot.
  const changed=await db.prepare('UPDATE ekart_online_members SET token_hash=?,last_seen=? WHERE room=? AND token_hash=? AND last_seen=? AND EXISTS(SELECT 1 FROM ekart_online_rooms WHERE code=? AND expires_at>?)').bind(next,now,code,th,p.last_seen,code,now).run();
  if(!changed.meta?.changes){
   const retried=await lookup(next);
   if(!matches(retried)){if(await lookup(th))return ekOnFail('Повторите восстановление через секунду.',429);return ekOnFail('Сессия комнаты изменилась. Повторите восстановление.',401);}
  }
  return json({id:p.id,room:await ekOnView(db,code,now),server:Date.now()});
 }
 if(!p)return ekOnFail('Сессия комнаты закончилась.',401);
 if(body.action==='leave'){
  if(p.id===p.host&&p.starts_at===null)await db.prepare('DELETE FROM ekart_online_rooms WHERE code=? AND host=? AND starts_at IS NULL').bind(code,p.id).run();
  else {
   // Finished guests may exit the UI while others are still racing. Retain their
   // received result, invalidate their token via last_seen=0, and release the room
   // as soon as the last active member leaves. No persistent leaderboard.
   if(p.finish_at!=null)await db.prepare('UPDATE ekart_online_members SET last_seen=0 WHERE room=? AND token_hash=?').bind(code,th).run();
   else await db.prepare('DELETE FROM ekart_online_members WHERE room=? AND token_hash=?').bind(code,th).run();
   await db.prepare('DELETE FROM ekart_online_rooms WHERE code=? AND NOT EXISTS(SELECT 1 FROM ekart_online_members WHERE room=? AND last_seen>0)').bind(code,code).run();
  }
  return json({ok:true});
 }
 if(body.action==='start'){
  if(p.id!==p.host||p.starts_at!==null)return ekOnFail('Общий старт доступен только организатору.',409);
  const started=await db.prepare(`UPDATE ekart_online_rooms SET starts_at=?,expires_at=? WHERE code=? AND host=? AND starts_at IS NULL AND expires_at>? AND (SELECT COUNT(*) FROM ekart_online_members WHERE room=? AND last_seen>=?)>=2`).bind(now+8000,now+EK_ONLINE_RACE_MS,code,p.id,now,code,now-EK_ONLINE_START_FRESH_MS).run();
  if(!started.meta?.changes)return ekOnFail('Для старта оба игрока должны быть на экране игры. Подождите обновления и повторите.',409);
  return json({room:await ekOnView(db,code,now),server:Date.now()});
 }
 const raw=body.state;
 if(p.last_seen>now-(p.starts_at===null||p.finish_at!=null||raw==null?900:EK_ONLINE_RATE_MS))return ekOnFail('Слишком частые обновления.',429);
 let state=p.state_json,stateAt=p.state_at,finishAt=p.finish_at;
 if(raw!=null){
  const q=ekOnState(raw);
  if(!q||p.starts_at===null||(now<p.starts_at&&q.speed>.1))return ekOnFail('Некорректное состояние карта.',422);
  if(!ekOnRaceProgress(q,state?JSON.parse(state):null,p.track,p.starts_at,now,stateAt))return ekOnFail('Недопустимый прогресс заезда.',422);
  if(state){const old=JSON.parse(state),dt=Math.max(.24,(now-stateAt)/1000);
   if(Math.hypot(q.x-old.x,q.z-old.z)>25*dt+8||q.lap<old.lap||q.lap>old.lap+1)return ekOnFail('Недопустимый скачок состояния.',422);
  }else if(q.lap!==0)return ekOnFail('Недопустимый первый круг.',422);
  if(!finishAt){const next=JSON.stringify(q);if(next!==state){state=next;stateAt=now;}if(q.lap===3)finishAt=now;}
 }
 // CAS rate fence: concurrent requests with the same token cannot double-write.
 // Finished players need no new position writes, but their view stays alive at lower polling cadence.
 if(state===p.state_json&&finishAt===p.finish_at&&p.last_seen>now-1000){const view=await ekOnView(db,code,now);return view?json({room:view,server:Date.now()}):ekOnFail('Комната закрыта.',401)}
 const updated=await db.prepare(`UPDATE ekart_online_members SET last_seen=?,state_json=?,state_at=?,finish_at=? WHERE room=? AND token_hash=? AND last_seen=? AND EXISTS(SELECT 1 FROM ekart_online_rooms WHERE code=? AND expires_at>?)`).bind(now,state,stateAt,finishAt,code,th,p.last_seen,code,now).run();
 if(!updated.meta?.changes)return ekOnFail('Слишком частые обновления.',429);
 const room=await ekOnView(db,code,now);
 return room?json({room,server:Date.now()}):ekOnFail('Комната закрыта.',401);
}
