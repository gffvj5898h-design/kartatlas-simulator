/** Optional, opt-in profile-bound contact competition. No secret is embedded.
 * Ticket and ingest keys are separate server-only 256-bit hex values; Ed25519
 * public key is pinned in the Worker. If unconfigured, guest rooms stay intact.
 */
const EK_CONTACT_VERSION='ekart-contact-ticket-v1',EK_REPORT_VERSION='ekart-verified-report-v1';
const ekHex64=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const ekBase64url=v=>typeof v==='string'&&/^[A-Za-z0-9_-]+$/.test(v);
function ekB64(bytes){return btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');}
function ekUnB64(s){if(!ekBase64url(s)||s.length>2048)throw Error('invalid key encoding');return Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0));}
function ekKey(s){return Uint8Array.from(s.match(/../g),v=>parseInt(v,16));}
function ekConfigured(e){
 if(!ekHex64(e.EKART_CONTACT_TICKET_KEY)||!ekHex64(e.EKART_CONTACT_INGEST_KEY)||e.EKART_CONTACT_TICKET_KEY===e.EKART_CONTACT_INGEST_KEY||!ekBase64url(e.EKART_CONTACT_RESULT_PUBLIC_KEY)||e.EKART_CONTACT_RESULT_PUBLIC_KEY.length!==59)return false;
 try{const key=ekUnB64(e.EKART_CONTACT_RESULT_PUBLIC_KEY);return key.length===44&&hex(key.slice(0,12))==='302a300506032b6570032100';}catch{return false;}
}
async function ekHmac(secret,value){
 const key=await crypto.subtle.importKey('raw',ekKey(secret),{name:'HMAC',hash:'SHA-256'},false,['sign']);
 return new Uint8Array(await crypto.subtle.sign('HMAC',key,enc.encode(value)));
}
function ekCanonical(v){
 if(v===null||typeof v==='string'||typeof v==='boolean')return JSON.stringify(v);
 if(typeof v==='number'){if(!Number.isFinite(v))throw Error('invalid number');return JSON.stringify(v);}
 if(Array.isArray(v))return '['+v.map(ekCanonical).join(',')+']';
 if(v&&typeof v==='object'&&(Object.getPrototypeOf(v)===Object.prototype||Object.getPrototypeOf(v)===null))return '{'+Object.keys(v).sort().map(k=>JSON.stringify(k)+':'+ekCanonical(v[k])).join(',')+'}';
 throw Error('invalid canonical data');
}
const ekRoomOK=v=>typeof v==='string'&&/^[A-F0-9]{8}$/.test(v);
async function ekTicket(r,db,env){
 const uid=await visitor(r,db);if(!uid)return json({error:'Войдите в профиль, чтобы создать проверенную гонку.'},401);
 const data=await smallJson(r,512);
 if(!data||Object.keys(data).some(k=>!['scope','room'].includes(k))||!['create','join'].includes(data.scope)||(data.scope==='create'?data.room!==null:!ekRoomOK(data.room)))return json({error:'Некорректное приглашение.'},400);
 const profile=await db.prepare('SELECT nickname FROM profiles WHERE user_id=?').bind(uid).first();
 if(!profile||!nicknameOf(profile.nickname))return json({error:'Профиль недоступен.'},401);
 const sub=hex(await ekHmac(env.EKART_CONTACT_TICKET_KEY,'ekart-contact-subject-v1:'+uid));
 if(!await limit(db,'contact-ticket:'+sub,60))return json({error:'Слишком много попыток. Попробуйте позже.'},429);
 // Only a private mapping is stored; the ticket and public room do not expose
 // the internal account ID. Subject rotation needs an explicit migration.
 await db.prepare('INSERT OR IGNORE INTO contact_subjects(subject,user_id) VALUES(?,?)').bind(sub,uid).run();
 const mapping=await db.prepare('SELECT user_id FROM contact_subjects WHERE subject=?').bind(sub).first();
 if(mapping?.user_id!==uid)return json({error:'Ключ профиля требует восстановления.'},503);
 const now=Date.now(),payload={v:EK_CONTACT_VERSION,aud:'ekart-authority-v1',sub,nick:profile.nickname,scope:data.scope,room:data.room,iat:now,exp:now+45000,nonce:random(16)};
 const body=ekB64(enc.encode(JSON.stringify(payload))),mac=ekB64(await ekHmac(env.EKART_CONTACT_TICKET_KEY,EK_CONTACT_VERSION+'.'+body));
 return json({ticket:body+'.'+mac,expiresAt:payload.exp,nickname:profile.nickname});
}
function ekReportShape(report){
 const r=report?.result,drivers=r?.drivers,c=r?.config,b=report?.bindings;
 if(report?.version!==EK_REPORT_VERSION||!r||r.version!=='ekart-race-result-v1'||!(/^[a-f0-9]{32}$/).test(r.raceId??'')||!ekRoomOK(r.roomCode)||r.status!=='final'||c?.identity!=='verified-v1'||!['kirov','kazan','kazan-v3','shikana','paris'].includes(c.track)||!['legacy','wide'].includes(c.layout_revision)||(c.track!=='kazan-v3'&&c.layout_revision!=='legacy')||![6,9].includes(c.hp)||![1,-1].includes(c.dir)||c.laps!==3||c.protocol!=='ekart-authority-v1'||(c.physics!==undefined&&!['stable','fidelity-v1'].includes(c.physics))||!Number.isSafeInteger(r.startAt)||!Number.isSafeInteger(r.closedAt)||r.closedAt<r.startAt||!Number.isInteger(r.simulationMs)||r.simulationMs<1||r.simulationMs>480000||!Array.isArray(drivers)||drivers.length<2||drivers.length>6||!Array.isArray(b)||b.length!==drivers.length)return false;
 const ids=new Set(),subs=new Set(),slots=new Set();
 const done=drivers.filter(p=>p?.status==='finished');
 for(let i=0;i<drivers.length;i++){
  const p=drivers[i],binding=b[i];
  if(!p||!(/^[a-f0-9]{16}$/).test(p.id??'')||ids.has(p.id)||!nicknameOf(p.nick)||!Number.isInteger(p.slot)||p.slot<0||p.slot>=drivers.length||slots.has(p.slot)||!['finished','withdrawn','timeout'].includes(p.status)||!Array.isArray(p.lapTimes)||p.lapTimes.length>3||!p.lapTimes.every(t=>Number.isInteger(t)&&t>0&&t<=480000)||!binding||binding.id!==p.id||!ekHex64(binding.subject)||subs.has(binding.subject))return false;
  ids.add(p.id);slots.add(p.slot);subs.add(binding.subject);
  if(p.status==='finished'){
   if(!Number.isInteger(p.finishMs)||p.finishMs<1||p.finishMs>r.simulationMs||p.lapTimes.length!==3||p.lapTimes.reduce((a,t)=>a+t,0)!==p.finishMs||p.position!==1+done.filter(q=>q.finishMs<p.finishMs).length)return false;
  }else if(p.position!==null||p.finishMs!==null)return false;
 }
 return true;
}
async function ekVerifyReport(report,env){
 try{
  if(!report||Object.keys(report).sort().join(',')!=='bindings,kid,result,signature,version'||typeof report.signature!=='string'||!(/^[A-Za-z0-9_-]{86}$/).test(report.signature)||!ekReportShape(report))return false;
  const spki=ekUnB64(env.EKART_CONTACT_RESULT_PUBLIC_KEY),kid=hex(await crypto.subtle.digest('SHA-256',spki)).slice(0,32);
  if(report.kid!==kid)return false;
  const key=await crypto.subtle.importKey('spki',spki,{name:'Ed25519'},false,['verify']);
  return await crypto.subtle.verify('Ed25519',key,ekUnB64(report.signature),enc.encode(ekCanonical({version:report.version,kid:report.kid,result:report.result,bindings:report.bindings})));
 }catch{return false;}
}
const ekPoints=[10,6,4,3,2,1];
async function ekIngest(r,db,env){
 const auth=r.headers.get('Authorization')??'';
 if(!auth.startsWith('Bearer ')||!fixedEqual(auth.slice(7),env.EKART_CONTACT_INGEST_KEY))return json({error:'Неавторизованный сервер.'},401);
 const report=await smallJson(r,48000);
 if(!await ekVerifyReport(report,env))return json({error:'Неверный подписанный протокол.'},400);
 const result=report.result,hash=await digest(ekCanonical(report)),id=result.raceId;
 const prior=await db.prepare('SELECT report_hash FROM contact_races WHERE race_id=?').bind(id).first();
 if(prior)return prior.report_hash===hash?json({saved:true,duplicate:true}):json({error:'Конфликт протокола.'},409);
 const users=[];
 for(const p of report.bindings){const row=await db.prepare('SELECT p.user_id FROM contact_subjects s JOIN profiles p ON p.user_id=s.user_id WHERE s.subject=?').bind(p.subject).first();if(!row)return json({error:'Один из профилей больше недоступен.'},409);users.push(row.user_id);}
 if(new Set(users).size!==users.length)return json({error:'Повтор профиля.'},400);
 // No points when only one finisher or all participants withdraw/timeout.
 // Store all classified drivers in a single transaction, not client uploads.
 const eligible=result.drivers.filter(d=>d.status==='finished').length>=2?1:0,c=result.config;
 const stmts=[db.prepare('INSERT INTO contact_races(race_id,report_hash,track,layout,hp,physics,direction,closed_at,eligible) VALUES(?,?,?,?,?,?,?,?,?)').bind(id,hash,c.track,c.layout_revision,c.hp,c.physics??'stable',c.dir,result.closedAt,eligible)];
 for(let i=0;i<users.length;i++){const p=result.drivers[i];stmts.push(db.prepare('INSERT INTO contact_results(race_id,user_id,status,place,finish_ms,points) VALUES(?,?,?,?,?,?)').bind(id,users[i],p.status,p.position,p.finishMs,eligible&&p.status==='finished'?ekPoints[p.position-1]:0));}
 try{await db.batch(stmts);}catch(e){const next=await db.prepare('SELECT report_hash FROM contact_races WHERE race_id=?').bind(id).first();if(next)return next.report_hash===hash?json({saved:true,duplicate:true}):json({error:'Конфликт протокола.'},409);throw e;}
 return json({saved:true,duplicate:false,eligible:!!eligible});
}
async function ekStandings(url,db){
 const hp=Number(url.searchParams.get('hp')),physics=url.searchParams.get('physics');
 if(![6,9].includes(hp)||!['stable','fidelity-v1'].includes(physics))return json({error:'Выберите класс и физику.'},400);
 const rows=await db.prepare(`SELECT p.nickname,SUM(v.points) points,COUNT(*) starts,SUM(CASE WHEN v.status='finished' THEN 1 ELSE 0 END) finishes,
  SUM(CASE WHEN v.place=1 AND r.eligible=1 THEN 1 ELSE 0 END) wins,SUM(CASE WHEN v.status!='finished' THEN 1 ELSE 0 END) dnfs
  FROM contact_results v JOIN contact_races r ON r.race_id=v.race_id JOIN profiles p ON p.user_id=v.user_id
  WHERE r.hp=? AND r.physics=? GROUP BY p.user_id ORDER BY points DESC,wins DESC,finishes DESC,p.nickname LIMIT 50`).bind(hp,physics).all();
 return json({standings:rows.results??[],rule:'10/6/4/3/2/1; минимум два финишировавших, DNF 0; отдельные класс и физика.'});
}
async function ekProfile(r,db){
 const uid=await visitor(r,db);if(!uid)return json({error:'Войдите в профиль.'},401);
 const profile=await db.prepare('SELECT nickname FROM profiles WHERE user_id=?').bind(uid).first();if(!profile)return json({error:'Профиль недоступен.'},401);
 const rows=await db.prepare(`SELECT r.track,r.layout,r.hp,r.physics,r.direction,r.closed_at,r.eligible,v.status,v.place,v.finish_ms,v.points
  FROM contact_results v JOIN contact_races r ON r.race_id=v.race_id WHERE v.user_id=? ORDER BY r.closed_at DESC,r.race_id LIMIT 24`).bind(uid).all();
 return json({nickname:profile.nickname,races:rows.results??[]});
}
async function ekVerifiedApi(r,url,env){
 const path=url.pathname;
 if(path==='/api/contact-capabilities'&&r.method==='GET')return json({verified:ekConfigured(env)});
 if(!ekConfigured(env))return json({error:'Проверенные гонки ещё не настроены.'},503);
 if(path==='/api/contact-ingest'&&r.method==='POST')return ekIngest(r,env.DB,env);
 if(r.method!=='GET'&&r.headers.get('origin')!==url.origin)return json({error:'Откройте игру по её обычной ссылке.'},403);
 if(path==='/api/contact-ticket'&&r.method==='POST')return ekTicket(r,env.DB,env);
 if(path==='/api/contact-standings'&&r.method==='GET')return ekStandings(url,env.DB);
 if(path==='/api/contact-profile'&&r.method==='GET')return ekProfile(r,env.DB);
 return json({error:'Метод не поддерживается.'},405);
}
