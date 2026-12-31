import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import worker from '../dist/server/index.js';
const source=readFileSync('public/online.js','utf8');
const html=readFileSync('public/index.html','utf8');
function client(response) {
 const errors=[], rooms=[], calls=[];
 const window={addEventListener(){}};
 const ctx=vm.createContext({window,Date,performance,AbortController,TypeError,
  setTimeout:()=>1,clearTimeout(){},fetch:async(url,options)=>{calls.push({url,options});return response}});
 vm.runInContext(source,ctx);window.EkartOnline.listen({error:m=>errors.push(m),room:r=>rooms.push(r)});
 return {api:window.EkartOnline,errors,rooms,calls};
}
test('online client handles HTML and malformed JSON without leaking raw document',async()=>{
 for(const r of [
  new Response('<!DOCTYPE html><body>test</body>',{status:403,headers:{'Content-Type':'text/html'}}),
  new Response('<html>',{status:200,headers:{'Content-Type':'application/json'}})
 ]){
  const c=client(r);await c.api.join({nick:'QA',code:'00000000',track:'kirov',hp:6,dir:1});
  assert.equal(c.errors.length,1);assert.match(c.errors[0],/сервер|Сервер/);
  assert.doesNotMatch(c.errors[0],/DOCTYPE|Unexpected token|<html>/);
  assert.equal(c.calls[0].url,'/api/online');assert.equal(c.calls[0].options.credentials,'omit');
  assert.equal(c.api.room,null);
 }
});
test('online client preserves understood JSON errors and accepts successful room',async()=>{
 const no=client(Response.json({error:'Комната не найдена или истекла.'},{status:404}));
 await no.api.join({nick:'QA',code:'00000000'});assert.deepEqual(no.errors,['Комната не найдена или истекла.']);
 const ok=client(Response.json({id:'a',token:'test',server:Date.now(),room:{code:'ABCD1234',players:[{id:'a',nick:'QA',slot:0}],host:'a',startAt:null}},{status:201}));
 await ok.api.create({nick:'QA'});assert.equal(ok.rooms.length,1);assert.equal(ok.api.room.code,'ABCD1234');
});
test('updated game shell and online assets bypass HTTP cache, invite includes fresh version',async()=>{
 for(const path of ['/go','/online.js?v=123','/sw.js']){
  const r=await worker.fetch(new Request('https://e-kart.test'+path),{});assert.equal(r.status,200);assert.equal(r.headers.get('cache-control'),'no-store');
 }
 assert.match(html,/online\.js\?v=123/);assert.match(html,/set\('v','123'\)/);
 assert.match(html,/function onlineInputValid\(join\)/);
 const sw=readFileSync('public/sw.js','utf8');assert.match(sw,/skipWaiting\(\)/);assert.match(sw,/if\(req\.method!=='GET'/);
});
test('one-time beta reset removes only rooms, memberships and quota; player and ranking data untouched',async()=>{
 const {DatabaseSync}=await import('node:sqlite');const {readdirSync}=await import('node:fs');
 const sq=new DatabaseSync(':memory:');
 const reset='0007_reset_beta_rooms_20261223.sql';
 for(const f of readdirSync('drizzle').sort())if(f!==reset)sq.exec(readFileSync('drizzle/'+f,'utf8'));
 sq.exec("CREATE TABLE protected_probe(value TEXT NOT NULL); INSERT INTO protected_probe VALUES ('keep'); INSERT INTO ekart_online_rooms(code,host,track,hp,dir,expires_at,created_at) VALUES ('ABCD1234','host','kirov',6,1,999,1); INSERT INTO ekart_online_members(room,id,token_hash,nick,slot,last_seen) VALUES ('ABCD1234','host','hashed','QA',0,1); INSERT INTO ekart_online_daily(day_utc,created) VALUES (123,6)");
 const migration=readFileSync('drizzle/'+reset,'utf8');
 assert.deepEqual([...migration.matchAll(/DELETE FROM ([a-z_]+)/g)].map(m=>m[1]),['ekart_online_members','ekart_online_rooms','ekart_online_daily']);
 sq.exec("INSERT INTO profiles VALUES ('qa-private','QA-keep',1); INSERT INTO pin_accounts VALUES ('qa-keep','qa-private','salt','verifier'); INSERT INTO stable_scores VALUES ('qa-private','kirov','sport','forward',21000,'solo',1); INSERT INTO scores VALUES ('qa-private','sport','forward',22000,1); INSERT INTO driver_runs(user_id,stamp,duration_ms,hp,dir,kind,finished,max_speed,telemetry) VALUES ('qa-private',1,22000,9,1,'solo',1,12,'[]');");
 sq.exec(migration);
 for(const t of ['ekart_online_members','ekart_online_rooms','ekart_online_daily'])assert.equal(sq.prepare('SELECT COUNT(*) AS n FROM '+t).get().n,0);
 assert.equal(sq.prepare('SELECT value FROM protected_probe').get().value,'keep');
 for(const t of ['profiles','pin_accounts','stable_scores','scores','driver_runs'])assert.equal(sq.prepare('SELECT COUNT(*) AS n FROM '+t).get().n,1);
 sq.close();
});
