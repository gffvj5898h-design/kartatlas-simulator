// Opaque campaign codes have no identity, address, email or IP in storage.
// GET counts requests including link preview/crawlers. Consented page sessions only
// supply bounded aggregate race time/laps; no nick or account ever enters this table.
const kaCampaignLangs=new Set(['ru','en','zh','kk','uz','be','hy','az','ky','tg']);
const kaCampaignCode=x=>typeof x==='string'&&kaCampaignIds.has(x);
// Bounded streaming read: Content-Length is only an early rejection hint.
// Accept historical plain-text beacons or strict JSON string/single kind field.
async function kaPublicCountKind(r){
 const rawLen=r.headers.get('Content-Length');
 if(rawLen!==null&&(!/^\d+$/.test(rawLen)||Number(rawLen)>40))return null;
 const type=(r.headers.get('Content-Type')||'text/plain').split(';')[0].trim().toLowerCase();
 if(type!=='text/plain'&&type!=='application/json')return null;
 const rd=r.body?.getReader();if(!rd)return null;
 const bytes=new Uint8Array(40);let pos=0;
 try{
  for(;;){const {done,value}=await rd.read();if(done)break;if(pos+value.length>40){await rd.cancel();return null;}bytes.set(value,pos);pos+=value.length;}
  const text=new TextDecoder('utf-8',{fatal:true}).decode(bytes.subarray(0,pos));
  if(type==='text/plain')return text;
  const parsed=JSON.parse(text);
  if(typeof parsed==='string')return parsed;
  return parsed&&typeof parsed==='object'&&!Array.isArray(parsed)&&Object.keys(parsed).length===1&&typeof parsed.kind==='string'?parsed.kind:null;
 }catch{return null;}finally{rd.releaseLock();}
}
// Never persist raw IP or stable fingerprint. An optional pre-existing report
// secret (or separate rate key) HMACs the Cloudflare connection address with
// a rotating minute bucket. If unavailable, global anonymous source budget
// keeps ordinary shared users working and still bounds abuse.
async function kaTrafficSource(env,r,bucket){
 const ip=r.headers.get('CF-Connecting-IP'),key=env.KARTATLAS_TRAFFIC_RATE_KEY??env.KARTATLAS_CAMPAIGN_KEY;
 if(!ip||ip.length>64||!/^[0-9a-f:.]+$/i.test(ip)||typeof key!=='string'||key.length<32)return null;
 const k=await crypto.subtle.importKey('raw',enc.encode(key),{name:'HMAC',hash:'SHA-256'},false,['sign']);
 return hex(new Uint8Array(await crypto.subtle.sign('HMAC',k,enc.encode('atlas-public-traffic-v1:'+bucket+':'+ip))));
}
async function kaTrafficBudget(db,scope,until,now,max){
 // Reuses the existing bounded pin_limits storage; distinct scope and TTL.
 // SQLite upsert atomically handles concurrent writes; no new table needed.
 const result=await db.prepare(`INSERT INTO pin_limits(scope,until_at,hits) VALUES(?,?,1)
 ON CONFLICT(scope) DO UPDATE SET hits=hits+1 WHERE hits<? AND until_at>?`).bind(scope,until,max,now).run();
 return (result.meta?.changes??result.changes??0)>0;
}
async function kaPublicTrafficAllowed(db,r,env,family,now=Date.now()){
 const bucket=Math.floor(now/60000),until=(bucket+2)*60000,base='traffic:v1:'+bucket+':'+family+':';
 await db.prepare("DELETE FROM pin_limits WHERE scope IN (SELECT scope FROM pin_limits WHERE until_at<=? AND scope LIKE 'traffic:v1:%' LIMIT 256)").bind(now).run();
 const source=await kaTrafficSource(env,r,bucket);
 if(source&&!(await kaTrafficBudget(db,base+'source:'+source,until,now,60)))return false;
 if(!source&&!(await kaTrafficBudget(db,base+'anonymous',until,now,600)))return false;
 return kaTrafficBudget(db,base+'aggregate',until,now,1800);
}

async function kaCampaignRoute(r,url,env){
 const db=env.DB,day=new Date().toISOString().slice(0,10),path=url.pathname,cut=new Date(Date.now()-29*86400000).toISOString().slice(0,10);
 if(path.startsWith('/c/')){
  const code=path.slice(3);if(!kaCampaignCode(code))return new Response('Not found',{status:404});
  if(!['GET','HEAD'].includes(r.method))return new Response(null,{status:405});
  const u=new URL('/go',url.origin),lang=url.searchParams.get('lang');u.searchParams.set('lang',kaCampaignLangs.has(lang)?lang:'en');u.searchParams.set('src','email');u.searchParams.set('campaign',code);
  // Do not block a customer if metrics storage is temporarily unavailable.
  if(r.method==='GET'&&db)try{await db.prepare('INSERT INTO campaign_hits(campaign,day,hits) VALUES(?,?,1) ON CONFLICT(campaign,day) DO UPDATE SET hits=hits+1').bind(code,day).run();if(Math.random()<.03){await db.prepare('DELETE FROM campaign_hits WHERE day<?').bind(cut).run();await db.prepare('DELETE FROM campaign_engagement WHERE day<?').bind(cut).run();}}catch(e){console.error('Campaign click storage unavailable',e?.name);}
  return new Response(null,{status:302,headers:{Location:u.href,'Cache-Control':'no-store','Referrer-Policy':'same-origin'}});
 }
 if(path==='/api/public-count'){
  const origin=r.headers.get('Origin')||'',siteOrigins=new Set(String(env.KARTATLAS_ALLOWED_SITE_ORIGINS||'').split(',').map(v=>v.trim()).filter(v=>{try{const u=new URL(v);return u.protocol==='https:'&&u.origin===v}catch{return false}})),isSite=siteOrigins.has(origin),isApp=origin===url.origin;
  const headers={'Cache-Control':'no-store','Access-Control-Allow-Origin':origin,'Vary':'Origin'};
  if(!isSite&&!isApp)return json({error:'Invalid origin'},403);
  if(r.method!=='POST'||!db)return new Response(null,{status:405,headers});
  const kind=await kaPublicCountKind(r);
  if(!((isSite&&['site_open','site_demo_click'].includes(kind))||(isApp&&kind==='app_open')))return new Response(null,{status:400,headers});
  if(!(await kaPublicTrafficAllowed(db,r,env,isSite?'site':'app')))return new Response(null,{status:429,headers:{...headers,'Retry-After':'60'}});
  await db.prepare('INSERT INTO public_traffic(day,kind,hits) VALUES(?,?,1) ON CONFLICT(day,kind) DO UPDATE SET hits=hits+1').bind(day,kind).run();
  if(Math.random()<.03)await db.prepare('DELETE FROM public_traffic WHERE day<?').bind(cut).run();
  return new Response(null,{status:204,headers});
 }
 if(path==='/api/campaign-report'){
  if(r.method!=='GET')return json({error:'Method not allowed'},405);
  const key=env.KARTATLAS_CAMPAIGN_KEY,provided=r.headers.get('Authorization')||'';
  if(typeof key!=='string'||key.length<32||!provided.startsWith('Bearer ')||provided.length>300||!fixedEqual(await digest(provided.slice(7)),await digest(key)))return json({error:'Unauthorized'},401);
  if(!db)return json({error:'Unavailable'},503);
  const h=await db.prepare('SELECT campaign,SUM(hits) AS link_requests FROM campaign_hits WHERE day>=? GROUP BY campaign').bind(cut).all();
  const e=await db.prepare('SELECT campaign,COUNT(*) AS visits,SUM(seconds) AS race_seconds,SUM(laps) AS laps,SUM(CASE WHEN seconds>=120 OR laps>=3 THEN 1 ELSE 0 END) AS interested_sessions FROM campaign_engagement WHERE day>=? GROUP BY campaign').bind(cut).all();
  const table=new Map([...kaCampaignIds].map(c=>[c,{campaign:c,link_requests:0,visits:0,race_seconds:0,laps:0,interested_sessions:0}]));
  for(const rows of [h.results||[],e.results||[]])for(const x of rows)if(table.has(x.campaign))Object.assign(table.get(x.campaign),x);
  const traffic=await db.prepare('SELECT kind,SUM(hits) AS hits FROM public_traffic WHERE day>=? GROUP BY kind').bind(cut).all();
  return json({days:30,metric:'GET redirect requests include previews; race data are opted-in browser-page sessions, estimates not identities',traffic_metric:'Accepted technical event counts (not unique people); older totals were unthrottled; current per-source/anonymous burst limits reduce repeated traffic but cannot guarantee deduplication or bot exclusion',traffic:traffic.results||[],rows:[...table.values()]});
 }
 if(path!=='/api/campaign-event'||r.method!=='POST')return json({error:'Method not allowed'},405);
 if(r.headers.get('Origin')!==url.origin)return json({error:'Invalid origin'},403);
 if(!db)return json({error:'Unavailable'},503);
 const x=await smallJson(r,300);
 if(!x||Object.keys(x).sort().join(',')!=='campaign,id,laps,seconds'||!kaCampaignCode(x.campaign)||typeof x.id!=='string'||!(/^[a-f0-9]{32}$/.test(x.id))||!Number.isInteger(x.seconds)||x.seconds<0||x.seconds>7200||!Number.isInteger(x.laps)||x.laps<0||x.laps>250)return json({error:'Invalid event'},400);
 await db.prepare('INSERT INTO campaign_engagement(id,campaign,day,seconds,laps) VALUES(?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET seconds=MAX(seconds,excluded.seconds), laps=MAX(laps,excluded.laps) WHERE campaign=excluded.campaign').bind(x.id,x.campaign,day,x.seconds,x.laps).run();
 return json({ok:true});
}
