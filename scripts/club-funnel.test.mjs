import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync as read} from 'node:fs';
import worker from '../dist/server/index.js';
const origin='https://demo.example',key='test-key-for-private-funnel-report-1234567';
const env=()=>{const sql=new DatabaseSync(':memory:');sql.exec(read('drizzle/0012_club_funnel.sql','utf8'));const db={prepare(q){return {bind(...args){const s=sql.prepare(q);return {run:async()=>({meta:{changes:s.run(...args).changes}}),all:async()=>({results:s.all(...args)}),first:async()=>s.get(...args)}}}}};return {sql,DB:db,KARTATLAS_REPORT_KEY:key}};
const api=(e,path,opt={})=>worker.fetch(new Request(origin+path,opt),e);
const config=e=>api(e,'/api/club-config').then(r=>r.json());
const id='a'.repeat(32),id2='b'.repeat(32);
const event=(e,id,source,event,headers={})=>api(e,'/api/club-event',{method:'POST',headers:{'Content-Type':'application/json',Origin:origin,...headers},body:JSON.stringify({id,source,event})});
const report=e=>api(e,'/api/club-report?days=7',{headers:{Authorization:'Bearer '+key}}).then(r=>r.json());
test('anonymous demo never claims a connected club; a trusted deployment configuration permits explicit HTTPS partner destination',async()=>{
 const e=env();assert.deepEqual(await config(e),{name:null,bookingUrl:null,mode:'demo'});
 assert.deepEqual(await config({...e,KARTATLAS_CLUB_NAME:'Example',KARTATLAS_BOOKING_URL:'javascript:alert(1)'}),{name:null,bookingUrl:null,mode:'demo'});
 assert.deepEqual(await config({...e,KARTATLAS_CLUB_NAME:'Example',KARTATLAS_BOOKING_URL:'https://example.org/reservations?utm_source=kartatlas'}),{name:'Example',bookingUrl:'https://example.org/reservations?utm_source=kartatlas',mode:'club'});
});
test('real Worker and SQLite: unique consenting visits, ordered stages, clicks not bookings, protected aggregate-only report',async()=>{
 const e={...env(),KARTATLAS_CLUB_NAME:'Test track',KARTATLAS_BOOKING_URL:'https://example.org/book'};
 assert.equal((await api(e,'/api/club-report')).status,401);
 assert.equal((await api({...e,KARTATLAS_REPORT_KEY:undefined},'/api/club-report',{headers:{Authorization:'Bearer '+key}})).status,401);
 assert.equal((await event(e,id,'qr','visit',{Origin:'https://other.invalid'})).status,403);
 assert.equal((await event(e,id,'my-phone','visit')).status,400);
 assert.equal((await event(e,[id],'qr','visit')).status,400);
 assert.equal((await event(e,id,'qr','visit')).status,200);
 await event(e,id,'email','visit');await event(e,id,'qr','booking_click');await event(e,id,'qr','finish');
 await event(e,id,'qr','start');await event(e,id,'qr','lap');await event(e,id,'qr','lap');
 await event(e,id,'qr','finish');await event(e,id,'qr','booking_click');await event(e,id,'qr','booking_click');
 await event(e,id2,'social','visit');await event(e,id2,'social','start');
 const r=await report(e);assert.match(r.metric,/clicks are not bookings/);
 assert.equal(r.rows.length,2);
 assert.deepEqual(r.rows[0],{source:'qr',visits:1,starts:1,first_laps:1,finishes:1,booking_clicks:1});
 assert.deepEqual(r.rows[1],{source:'social',visits:1,starts:1,first_laps:0,finishes:0,booking_clicks:0});
 assert.ok(!JSON.stringify(r).includes(id));
 assert.equal((await event({...e,KARTATLAS_BOOKING_URL:''},id,'qr','booking_click')).status,409);
});
function fixture(config,query='?src=qr',handle=async()=>({ok:true})){
 const requests=[],nodes={};const node=id=>nodes[id]??={hidden:true,checked:false,textContent:'',listeners:{},addEventListener(e,cb){this.listeners[e]=cb},removeAttribute(k){delete this[k]}};
 const listeners={};const context={window:{addEventListener(e,cb){listeners[e]=cb}},document:{getElementById:node},location:{search:query},URL,URLSearchParams,crypto:globalThis.crypto,fetch:async(path,init)=>{requests.push([path,init]);return path==='/api/club-event'?handle(JSON.parse(init.body)):{ok:true,json:async()=>config}}};
 vm.runInNewContext(read('public/club-funnel.js','utf8'),context);
 return {nodes,api:context.window.KartatlasClub,requests,listeners,toggle(on){nodes.clubAnalytics.checked=on;nodes.clubAnalytics.listeners.change()},async drain(){for(let i=0;i<20;i++)await Promise.resolve();await new Promise(r=>setImmediate(r));}};
}
test('consent is optional, no anonymous event before opt-in; verified result CTA, no fictional booking, reset on new run',async()=>{
 const d=fixture({mode:'demo',bookingUrl:null,name:null});await d.drain();
 d.api.start();d.api.lap();d.api.results(true,1);assert.equal(d.nodes.clubAfterRun.hidden,false);assert.equal(d.nodes.clubBooking.hidden,true);
 assert.equal(d.requests.filter(([p])=>p==='/api/club-event').length,0);
 d.api.reset();assert.equal(d.nodes.clubAfterRun.hidden,true);
 const c=fixture({mode:'club',bookingUrl:'https://example.org/book',name:'Test Track'});await c.drain();
 c.toggle(true);c.api.start();c.api.results(false,0);assert.equal(c.nodes.clubAfterRun.hidden,true);c.api.lap();c.api.results(true,1);
 c.nodes.clubBooking.listeners.click();await c.drain();assert.equal(c.nodes.clubBooking.href,'https://example.org/book');
 const events=c.requests.filter(([p])=>p==='/api/club-event').map(([,i])=>JSON.parse(i.body));
 assert.deepEqual(events.map(x=>x.event),['visit','start','lap','finish','booking_click']);
 assert.ok(events.every(x=>x.source==='qr'&&x.id===events[0].id&&Object.keys(x).sort().join(',')==='event,id,source'));
 c.api.start();assert.equal(c.nodes.clubAfterRun.hidden,true);
 c.toggle(false);c.api.lap();c.api.results(true,1);await c.drain();assert.equal(c.requests.filter(([p])=>p==='/api/club-event').length,5);
});

test('Worker reports an unrecorded stage as conflict; retries after prerequisites are idempotent and source-bound',async()=>{
 const e=env();
 assert.equal((await event(e,id,'qr','start')).status,409);
 assert.equal((await event(e,id,'qr','visit')).status,200);
 assert.equal((await event(e,id,'qr','visit')).status,200);
 assert.equal((await event(e,id,'email','visit')).status,409);
 assert.equal((await event(e,id,'email','start')).status,409);
 assert.equal((await event(e,id,'qr','lap')).status,409);
 assert.equal((await event(e,id,'qr','start')).status,200);
 assert.equal((await event(e,id,'qr','lap')).status,200);
 assert.equal((await event(e,id,'qr','lap')).status,200);
 assert.equal((await report(e)).rows[0].first_laps,1);
});
test('failed visit stops dependent events and online recovery replays opted-in stages in order, exactly once',async()=>{
 let offline=true;
 const d=fixture({mode:'demo'},'?src=qr',async()=>({ok:!offline}));
 await d.drain();d.toggle(true);d.api.start();d.api.lap();d.api.results(true,1);await d.drain();
 const events=()=>d.requests.filter(([p])=>p==='/api/club-event').map(([,i])=>JSON.parse(i.body));
 assert.ok(events().length>0);assert.ok(events().every(x=>x.event==='visit'));
 offline=false;d.listeners.online();await d.drain();
 assert.deepEqual(events().filter(x=>x.event!=='visit').map(x=>x.event),['start','lap','finish']);
 assert.ok(events().every(x=>x.id===events()[0].id));
 const n=events().length;d.listeners.online();await d.drain();assert.equal(events().length,n);
});
test('revoked consent discards pending events and consent mid-run does not fabricate earlier stages',async()=>{
 let offline=true;
 const d=fixture({mode:'demo'},'?src=qr',async()=>({ok:!offline}));
 await d.drain();d.toggle(true);d.api.start();await d.drain();d.toggle(false);
 const count=()=>d.requests.filter(([p])=>p==='/api/club-event').length;
 const n=count();offline=false;d.listeners.online();await d.drain();assert.equal(count(),n);
 d.api.start();d.toggle(true);d.api.lap();d.api.results(true,1);await d.drain();
 assert.deepEqual(d.requests.filter(([p])=>p==='/api/club-event').slice(n).map(([,i])=>JSON.parse(i.body).event),['visit']);
});
