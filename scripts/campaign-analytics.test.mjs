import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync as read} from 'node:fs';
import worker from '../dist/server/index.js';
const origin='https://demo.example',site='https://site.example',secret='test-campaign-key-for-protected-report-012345';
const codes=JSON.parse(read('worker/campaign-ids.js','utf8').match(/new Set\((\[[^]*?\])\)/)[1]);const [campaign,other]=codes;
const env=()=>{const sql=new DatabaseSync(':memory:');sql.exec(read('drizzle/0000_profiles.sql','utf8'));sql.exec(read('drizzle/0001_pin_history.sql','utf8'));sql.exec(read('drizzle/0013_campaign_metrics.sql','utf8'));return {sql,DB:{prepare(q){return {bind(...args){const s=sql.prepare(q);return {run:async()=>s.run(...args),all:async()=>({results:s.all(...args)})}}}}},KARTATLAS_CAMPAIGN_KEY:secret,KARTATLAS_ALLOWED_SITE_ORIGINS:site}};
const api=(e,p,o={})=>worker.fetch(new Request(origin+p,o),e);
const get=async e=>(await api(e,'/api/campaign-report',{headers:{Authorization:'Bearer '+secret}})).json();
const evt=(e,c,id,seconds,laps)=>api(e,'/api/campaign-event',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify({campaign:c,id,seconds,laps})});
test('52 opaque campaign links, raw GET vs consented sessions, signed report and idempotent time/laps',async()=>{
 assert.equal(codes.length,52);assert.equal(new Set(codes).size,52);assert.ok(codes.every(c=>/^[a-f0-9]{32}$/.test(c)));
 const e=env();const id='a'.repeat(32);
 const r=await api(e,'/c/'+campaign+'?lang=kk');assert.equal(r.status,302);const u=new URL(r.headers.get('Location'));assert.equal(u.searchParams.get('lang'),'kk');assert.equal(u.searchParams.get('campaign'),campaign);assert.equal(u.searchParams.get('src'),'email');
 assert.equal((await api(e,'/c/'+campaign,{method:'HEAD'})).status,302);
 await api(e,'/c/'+campaign+'?lang=xx');assert.equal((await api(e,'/c/'+'f'.repeat(32))).status,404);
 assert.equal((await api(e,'/api/campaign-report')).status,401);
 assert.equal((await evt(e,campaign,id,0,0)).status,200);
 await evt(e,campaign,id,125,2);await evt(e,campaign,id,110,1);await evt(e,other,id,255,4);
 assert.equal((await evt(e,campaign,'b'.repeat(32),-1,0)).status,400);
 await evt(e,campaign,'b'.repeat(32),30,3);
 const rpt=await get(e),row=rpt.rows.find(x=>x.campaign===campaign);assert.deepEqual(row,{campaign,link_requests:2,visits:2,race_seconds:155,laps:5,interested_sessions:2});
 assert.equal(rpt.rows.find(x=>x.campaign===other).visits,0);assert.ok(!JSON.stringify(rpt).includes(id));
});
test('site and application counts separate; unauthorized origin and kind rejected; report private',async()=>{
 const e=env(),post=(body,from)=>api(e,'/api/public-count',{method:'POST',headers:{Origin:from,'Content-Type':'text/plain'},body});
 assert.equal((await post('site_open',site)).status,204);assert.equal((await post('site_demo_click',site)).status,204);assert.equal((await post('app_open',origin)).status,204);assert.equal((await post('app_open',origin)).status,204);
 assert.equal((await post('site_open','https://unrelated.invalid')).status,403);assert.equal((await post('app_open',site)).status,400);
 assert.deepEqual((await get(e)).traffic,[{kind:'app_open',hits:2},{kind:'site_demo_click',hits:1},{kind:'site_open',hits:1}]);
});
test('client measures only opted-in elapsed time and completed laps',async()=>{
 const requests=[],nodes={};const node=id=>nodes[id]??={hidden:true,checked:false,listeners:{},addEventListener(e,cb){this.listeners[e]=cb},removeAttribute(k){delete this[k]}};
 const context={window:{},document:{getElementById:node},location:{search:'?src=email&campaign='+campaign,origin},URL,URLSearchParams,crypto:globalThis.crypto,fetch:async(path,init)=>{requests.push([path,init]);return {ok:true,json:async()=>({mode:'demo'})}}};
 vm.runInNewContext(read('public/club-funnel.js','utf8'),context);let c=context.window.KartatlasClub;const drain=async()=>{for(let i=0;i<60;i++)await Promise.resolve();await new Promise(r=>setImmediate(r));};
 c.start();for(let i=0;i<20;i++)c.tick(.5);c.lap();await drain();assert.equal(requests.filter(x=>x[0]==='/api/campaign-event').length,0);
 nodes.clubAnalytics.checked=true;nodes.clubAnalytics.listeners.change();c.start();for(let i=0;i<40;i++)c.tick(.5);c.tick(100);c.lap();c.results(false,1);await drain();
 const evt=requests.filter(x=>x[0]==='/api/campaign-event').map(x=>JSON.parse(x[1].body));assert.equal(evt[0].seconds,0);assert.equal(evt.at(-1).seconds,20);assert.equal(evt.at(-1).laps,1);assert.equal(evt.at(-1).campaign,campaign);
 nodes.clubAnalytics.checked=false;nodes.clubAnalytics.listeners.change();c.tick(.5);c.lap();await drain();assert.equal(requests.filter(x=>x[0]==='/api/campaign-event').length,evt.length);
});
test('public-count bounded stream rejects omitted/false Content-Length oversize and strict malformed JSON; ordinary text beacon survives',async()=>{
 const e=env(),headers={Origin:origin,'Content-Type':'text/plain'};
 let cancelled=false;
 const stream=new ReadableStream({start(c){c.enqueue(new TextEncoder().encode('app_open'+ 'x'.repeat(100)));},cancel(){cancelled=true;}});
 const r=await api(e,'/api/public-count',{method:'POST',headers,body:stream,duplex:'half'});
 assert.equal(r.status,400);assert.equal(cancelled,true);
 assert.equal((await api(e,'/api/public-count',{method:'POST',headers:{...headers,'Content-Length':'3'},body:'x'.repeat(60)})).status,400);
 assert.equal((await api(e,'/api/public-count',{method:'POST',headers:{...headers,'Content-Length':'99'},body:'app_open'})).status,400);
 const json=(body)=>api(e,'/api/public-count',{method:'POST',headers:{...headers,'Content-Type':'application/json'},body});
 assert.equal((await json('{"kind":"app_open"}')).status,204);
 assert.equal((await json('"app_open"')).status,204);
 for(const body of ['{"kind":"app_open","x":1}','{"kind":"site_open"}','{"kind":"app_open"}xxx'])assert.equal((await json(body)).status,400);
 assert.equal((await api(e,'/api/public-count',{method:'POST',headers,body:'app_open'})).status,204);
 assert.deepEqual((await get(e)).traffic,[{kind:'app_open',hits:3}]);
});
test('per-source burst, anonymous fallback and expired scope cleanup without persisted IP or fingerprint',async()=>{
 const e=env(),send=(ip,body='app_open',from=origin)=>api(e,'/api/public-count',{method:'POST',headers:{Origin:from,'Content-Type':'text/plain',...(ip?{'CF-Connecting-IP':ip}:{})},body});
 const ip='192.0.2.7';
 for(let i=0;i<60;i++)assert.equal((await send(ip)).status,204);
 let over=await send(ip);assert.equal(over.status,429);assert.equal(over.headers.get('retry-after'),'60');assert.equal(over.headers.get('access-control-allow-origin'),origin);
 assert.equal((await send('192.0.2.8')).status,204);
 // Same shared source across landing and app uses independent origin-family budget.
 assert.equal((await send(ip,'site_open',site)).status,204);
 const now=Date.now(),bucket=Math.floor(now/60000),scope='traffic:v1:'+bucket+':app:anonymous';
 e.sql.prepare('INSERT INTO pin_limits(scope,until_at,hits) VALUES(?,?,?)').run(scope,(bucket+2)*60000,600);
 e.sql.prepare('INSERT INTO pin_limits(scope,until_at,hits) VALUES(?,?,?)').run('traffic:v1:old:app:source:expired',now-1,1);
 assert.equal((await send(null)).status,429);
 assert.equal((await send('192.0.2.9')).status,204);
 const scopes=e.sql.prepare("SELECT scope,until_at FROM pin_limits WHERE scope LIKE 'traffic:v1:%'").all();
 assert.ok(scopes.some(x=>/:source:[0-9a-f]{64}$/.test(x.scope)));
 assert.ok(scopes.every(x=>!x.scope.includes('192.0.2.')&&x.until_at<=now+120000));
 assert.ok(!scopes.some(x=>x.scope.includes('expired')));
 const report=await get(e);assert.match(report.traffic_metric,/not unique people/);
 assert.equal(report.traffic.find(x=>x.kind==='app_open').hits,62);
 // Missing key cannot create linkable unkeyed-address hashes; still works via bounded anonymous budget.
 const noKey=env();delete noKey.KARTATLAS_CAMPAIGN_KEY;
 let r=await api(noKey,'/api/public-count',{method:'POST',headers:{Origin:origin,'Content-Type':'text/plain','CF-Connecting-IP':ip},body:'app_open'});assert.equal(r.status,204);
 assert.ok(noKey.sql.prepare("SELECT scope FROM pin_limits WHERE scope LIKE 'traffic:v1:%'").all().every(x=>!x.scope.includes(':source:')));
});

test('standalone defaults reject production or unrelated cross-origin counts',async()=>{const e=env();delete e.KARTATLAS_ALLOWED_SITE_ORIGINS;const res=await api(e,'/api/public-count',{method:'POST',headers:{Origin:site,'Content-Type':'text/plain'},body:'site_open'});assert.equal(res.status,403);});
