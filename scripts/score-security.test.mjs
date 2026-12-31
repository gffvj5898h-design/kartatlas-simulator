import {DatabaseSync} from 'node:sqlite';
import {readFileSync,readdirSync} from 'node:fs';import {test} from 'node:test';import assert from 'node:assert/strict';import vm from 'node:vm';
import worker from '../dist/server/index.js';
const DEMO=true,origin='https://isolated-score-test.invalid';
function env(){
 const sq=new DatabaseSync(':memory:');
 for(const f of readdirSync('drizzle').sort())sq.exec(readFileSync('drizzle/'+f,'utf8'));
 const stmt=(sql,args=[])=>({bind:(...a)=>stmt(sql,a),all:async()=>({results:sq.prepare(sql).all(...args)}),first:async()=>sq.prepare(sql).get(...args),run:async()=>({meta:{changes:sq.prepare(sql).run(...args).changes}})});
 return {sq,DB:{prepare:sql=>stmt(sql),batch:async xs=>{sq.exec('BEGIN');try{const r=await Promise.all(xs.map(x=>x.run()));sq.exec('COMMIT');return r}catch(e){sq.exec('ROLLBACK');throw e}}}};
}
function request(e,path,{method='GET',body,cookie,headers={}}={}){
 const h={...(method==='GET'?{}:{Origin:origin}),...(cookie?{Cookie:cookie}:{}),...(body===undefined?{}:{'Content-Type':'application/json'}),...headers};
 return worker.fetch(new Request(origin+path,{method,headers:h,body:body===undefined?undefined:JSON.stringify(body)}),e);
}
async function actor(e,nickname='AuditSynthetic'){const r=await request(e,'/api/register',{method:'POST',body:{nickname,pin:'210987'}});assert.equal(r.status,201);const data=await r.json();return {cookie:r.headers.get('set-cookie').split(';')[0],owner:data.syncKey};}
const legacy={track:'kirov',mode:'rental',direction:'reverse',kind:'solo',time_ms:26000};
const modern={...legacy,track:'kirov-v2',physics_revision:'kirov-power-v2',play:'offline',clean:true,unlimited:false,heat:55,grip:100};
const shikana={...modern,track:'shikana-v1',physics_revision:'shikana-v1',time_ms:39000};
const sodi={track:'kazan-v3',width:'wide',kart_id:'kazan-rsx',physics_revision:'sodi-v1',direction:'reverse',kind:'solo',time_ms:39000,play:'offline',clean:true,unlimited:false,boosted:false,heat:55,grip:100};
const save=(e,a,body,override={})=>request(e,'/api/stable-score',{method:'POST',body,cookie:a.cookie,headers:{'X-Ekart-Run-Owner':a.owner,...override}});
const classic=(e,a,body)=>request(e,'/api/score',{method:'POST',body,cookie:a.cookie});
const board=(e,track='kirov',mode='rental')=>request(e,'/api/leaderboard?'+new URLSearchParams({track,mode,physics:'stable',direction:'reverse'}));
test('impossible fabricated no-history submissions rejected without touching DB; plausible client result remains explicitly unverified',async()=>{
 const e=env(),a=await actor(e),b=await actor(e,'AuditSyntheticB');
 const stableTables=['stable_scores','stable_scores_kirov_v2','stable_scores_kazan_v2','stable_scores_kazan_v3','stable_scores_shikana_v1','scores'];
 for(const payload of [{...legacy,time_ms:1},{...legacy,time_ms:700000},{...legacy,time_ms:0},{...legacy,time_ms:12999},{...legacy,time_ms:26000.5},{...modern,time_ms:1}]){let r=await save(e,a,payload);assert.equal(r.status,400);assert.equal((await r.json()).code,'score_out_of_bounds');}
 for(const payload of [{...legacy,verified:true},{...legacy,physics_revision:'kirov-power-v2'},{...legacy,play:'online'},{...legacy,boosted:true},{...legacy,unlimited:true},{...legacy,clean:false},{...legacy,track:'adm1'},{...modern,verified:true},{...modern,unlimited:true}])assert.equal((await save(e,a,payload)).status,400);
 assert.equal((await save(e,a,legacy,{'X-Ekart-Run-Owner':b.owner})).status,403);
 assert.equal((await save(e,a,legacy,{Origin:'https://cross-site.invalid'})).status,403);
 assert.equal((await classic(e,a,{mode:'rental',direction:'reverse',time_ms:1000})).status,400);
 assert.equal((await classic(e,a,{mode:'rental',direction:'reverse',time_ms:26000,verified:true})).status,400);
 for(const t of stableTables)assert.equal(e.sq.prepare('SELECT COUNT(*) AS n FROM '+t).get().n,0);
 assert.equal(e.sq.prepare('SELECT COUNT(*) AS n FROM driver_runs').get().n,0);
 const ok=await save(e,a,legacy);
 assert.equal(ok.status,200);assert.equal(ok.headers.get('X-Ekart-Score-Verification'),'client-unverified');assert.deepEqual(await ok.json(),{best:26000,improved:true});
 const response=await board(e),result=await response.json();assert.equal(result.verification,'client-unverified');assert.equal(response.headers.get('X-Ekart-Score-Verification'),'client-unverified');assert.equal(result.scores[0].time_ms,26000);assert.deepEqual(result.bounds,{min_ms:13000,max_ms:600000});
 assert.equal(e.sq.prepare('SELECT COUNT(*) AS n FROM driver_runs').get().n,0);
 assert.equal(e.sq.prepare('SELECT COUNT(*) AS n FROM contact_results').get().n,0);
 const cap=await request(e,'/api/contact-capabilities');assert.equal((await cap.json()).verified,false);
});
test('conservative bounds by track/class, unsupported demo tracks still unavailable, preserve legal old client shapes',async()=>{
 const e=env(),a=await actor(e);
 for(const [payload,min] of [[legacy,13000],[modern,13000],...(DEMO?[]:[[shikana,18000],[{...shikana,mode:'sport'},16000],[{...legacy,track:'kazan'},22000],[{...legacy,track:'kazan-v2',mode:'sport'},20000],[sodi,20000],[{...sodi,kart_id:'kazan-lrx'},27000],[{...sodi,kart_id:'kazan-rsx-teen'},23000],[{...sodi,kart_id:'sport-boost',boosted:true},18000]])]){
  assert.equal((await save(e,a,{...payload,time_ms:min-1})).status,400);
  assert.equal((await save(e,a,{...payload,time_ms:min})).status,200);
  assert.equal((await save(e,a,{...payload,time_ms:600001})).status,400);
 }
 if(DEMO){for(const d of [shikana,sodi,{...legacy,track:'kazan'}]){const r=await save(e,a,d);assert.equal(r.status,400);assert.equal((await r.json()).code,'score_invalid_config');}}
 else {for(const d of [{...sodi,unlimited:'false'},{...sodi,mode:'rental'},{...sodi,width:'foo'},{...sodi,boosted:true}])assert.equal((await save(e,a,d)).status,400);}
 const ok=await classic(e,a,{mode:'rental',direction:'forward',time_ms:25000});assert.equal(ok.status,200);assert.equal(ok.headers.get('X-Ekart-Score-Verification'),'client-unverified');
 const b=await request(e,'/api/leaderboard?mode=rental&direction=forward'),j=await b.json();assert.equal(j.verification,'client-unverified');assert.equal(j.scores[0].time_ms,25000);
});
test('historic suspicious row is not reset or deleted, carries current bounds/provenance, UI warning exists',async()=>{
 const e=env(),a=await actor(e);const uid=e.sq.prepare('SELECT user_id FROM profiles WHERE nickname=?').get('AuditSynthetic').user_id;
 e.sq.prepare('INSERT INTO stable_scores VALUES(?,?,?,?,?,?,?)').run(uid,'kirov','rental','reverse',10,'solo',1);
 const r=await board(e),j=await r.json();assert.equal(j.verification,'client-unverified');assert.equal(j.scores[0].time_ms,10);assert.ok(j.scores[0].time_ms<j.bounds.min_ms);
 const next=await save(e,a,legacy);assert.equal(next.status,200);assert.equal((await next.json()).best,10);assert.equal(e.sq.prepare('SELECT time_ms FROM stable_scores WHERE user_id=?').get(uid).time_ms,10);
 const html=await (await request(e,'/leaders')).text();assert.match(html,/Любительский зачёт/);assert.match(html,/не верифицирован сервером/);
 const js=readFileSync('public/leaders.js','utf8');assert.match(js,/Вне текущего диапазона · архив/);
});
test('bad permanent pending result does not block later valid queue; network errors still retry',async()=>{
 const window={},m=new Map(),events=[],seen=[];
 vm.runInNewContext(readFileSync('public/stable-rank.js','utf8'),{window,localStorage:{getItem:k=>m.get(k),setItem:(k,v)=>m.set(k,v)}});
 const owner='a'.repeat(64);let online=false;
 let rank=window.EkartStableRank.create({request:async(path,o)=>{const d=JSON.parse(o.body);seen.push(d.time_ms);if(!online)throw Object.assign(new Error('offline'),{status:503});if(d.time_ms<13000)throw Object.assign(new Error('range'),{status:400,code:'score_out_of_bounds'});return {best:d.time_ms,improved:true};},report:r=>events.push(r.status)});
 await rank.profile({signedIn:true,syncKey:owner});
 rank.stage({...legacy,time_ms:1});rank.stage({...legacy,mode:'sport',time_ms:22000});
 await new Promise(r=>setImmediate(r));assert.ok(events.includes('pending'));
 online=true;await rank.flush();assert.ok(events.includes('rejected'));assert.ok(events.includes('saved'));assert.ok(seen.includes(22000));
 assert.deepEqual(JSON.parse([...m.values()][0]),[]);
});
