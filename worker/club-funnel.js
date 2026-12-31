// Configuration is deployment-controlled, not query-controlled. Anonymous
// demonstration has no live club identity or external booking destination.
const kaSources=new Set(['direct','qr','social','club','email','other']);
const kaEvents=new Set(['visit','start','lap','finish','booking_click']);
function kaConfig(env){
 let booking=null;
 try{
  const u=new URL(String(env.KARTATLAS_BOOKING_URL||''));
  if(u.protocol==='https:'&&u.hostname.includes('.')&&!u.username&&!u.password&&u.hostname!=='localhost'&&!/^\d+\.\d+\.\d+\.\d+$/.test(u.hostname))booking=u.href;
 }catch{}
 const name=typeof env.KARTATLAS_CLUB_NAME==='string'?env.KARTATLAS_CLUB_NAME.normalize('NFKC').trim().slice(0,80):'';
 return name&&booking?{name,bookingUrl:booking,mode:'club'}:{name:null,bookingUrl:null,mode:'demo'};
}
async function kaFunnelApi(r,url,env){
 const path=url.pathname,db=env.DB,config=kaConfig(env),today=new Date().toISOString().slice(0,10);
 if(path==='/api/club-config')return r.method==='GET'?json(config):json({error:'Метод не поддерживается.'},405);
 if(path==='/api/club-report'){
  if(r.method!=='GET')return json({error:'Метод не поддерживается.'},405);
  const key=env.KARTATLAS_REPORT_KEY,provided=r.headers.get('Authorization')||'';
  if(typeof key!=='string'||key.length<32||!provided.startsWith('Bearer ')||provided.length>300||!fixedEqual(await digest(provided.slice(7)),await digest(key)))return json({error:'Нет доступа.'},401);
  if(!db)return json({error:'Статистика недоступна.'},503);
  const days=url.searchParams.get('days')==='7'?7:30,cut=new Date(Date.now()-(days-1)*86400000).toISOString().slice(0,10);
  const rows=await db.prepare(`SELECT source,COUNT(*) AS visits,SUM(started) AS starts,SUM(lap) AS first_laps,SUM(finished) AS finishes,SUM(booking) AS booking_clicks
    FROM club_funnel WHERE day>=? GROUP BY source ORDER BY source`).bind(cut).all();
  return json({days,metric:'consenting browser-page sessions; clicks are not bookings',rows:rows.results||[]});
 }
 if(r.method!=='POST')return json({error:'Метод не поддерживается.'},405);
 if(r.headers.get('Origin')!==url.origin)return json({error:'Недопустимый источник.'},403);
 if(!db)return json({error:'Статистика недоступна.'},503);
 const x=await smallJson(r,300);
 if(!x||Object.keys(x).sort().join(',')!=='event,id,source'||typeof x.id!=='string'||!(/^[a-f0-9]{32}$/.test(x.id))||!kaSources.has(x.source)||!kaEvents.has(x.event))return json({error:'Некорректное событие.'},400);
 if(x.event==='booking_click'&&!config.bookingUrl)return json({error:'Бронирование не подключено.'},409);
 // Store no nick, account, IP, fingerprint, URL, precise timestamp or payload.
 // Date-level retention, opportunistic deletion, aggregate-only reports.
 if(x.event==='visit'){
  const row=await db.prepare('INSERT OR IGNORE INTO club_funnel(id,day,source) VALUES(?,?,?)').bind(x.id,today,x.source).run();
  if(row.meta?.changes===0&&!await db.prepare('SELECT 1 AS recorded FROM club_funnel WHERE id=? AND source=?').bind(x.id,x.source).first())return json({error:'Не зарегистрирован предыдущий этап.'},409);
  if(Math.random()<.05){const expired=new Date(Date.now()-29*86400000).toISOString().slice(0,10);await db.prepare('DELETE FROM club_funnel WHERE day<?').bind(expired).run();}
 }else{
  const [col,requires]=x.event==='start'?['started','1']:x.event==='lap'?['lap','started=1']:x.event==='finish'?['finished','lap=1']:['booking','lap=1'];
  const result=await db.prepare(`UPDATE club_funnel SET ${col}=1 WHERE id=? AND source=? AND ${requires}`).bind(x.id,x.source).run();
  if(result.meta?.changes===0)return json({error:'Не зарегистрирован предыдущий этап.'},409);
 }
 return json({ok:true});
}
