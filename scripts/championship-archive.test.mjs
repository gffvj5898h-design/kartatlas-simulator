import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync as read} from 'node:fs';
import '../public/weekend.js';
const W=globalThis.EkartWeekend,html=read('public/index.html','utf8');
const cfg={track:'kirov',hp:6,dir:1,difficulty:'normal',participants:4,kart:'11'};
const storage=()=>{const map=new Map();return {map,get length(){return map.size},key:i=>[...map.keys()][i]??null,getItem:k=>map.get(k)??null,setItem:(k,v)=>map.set(k,v)}};
const round=(s,order,dnf=[])=>{
 s=W.complete(s,W.begin(s));let q=W.begin(s);
 for(const [i,id] of s.drivers.entries()){W.lap(q,id,30);W.lap(q,id,25+i);W.lap(q,id,26+i);}
 s=W.complete(s,q);
 return W.complete(s,W.begin(s),s.drivers.map(id=>({id,finish:dnf.includes(id)?null:60+order.indexOf(id),progress:dnf.includes(id)?100:300,laps:dnf.includes(id)?1:3,retired:dnf.includes(id)})));
};
function full(c=cfg){
 let s=W.create(c,3);
 s=round(s,['bot-1','bot-0','bot-2','player']);
 s=round(W.nextRound(s),['bot-1','bot-2','player','bot-0']);
 return round(W.nextRound(s),['bot-1','bot-2','player','bot-0']);
}
test('championship countback: equal points/wins but more second places wins, exact ties share rank',()=>{
 const s=full(),r=W.standings(s);assert.equal(s.points.player,42);assert.equal(s.points['bot-0'],42);
 assert.equal(r[2].id,'bot-0');assert.equal(r[3].id,'player');assert.equal(r[2].place,3);assert.equal(r[3].place,4);assert.deepEqual(r[2].countback,[0,1,0,2]);assert.equal(r[2].tied,false);
 let q=W.create({...cfg,participants:2},2);q=round(q,['player','bot-0']);q=round(W.nextRound(q),['bot-0','player']);
 assert.deepEqual(W.standings(q).map(r=>[r.place,r.tied]),[[1,true],[1,true]]);
 q=W.create(cfg,1);q=round(q,['player','bot-0','bot-1','bot-2'],['player','bot-0','bot-1','bot-2']);
 assert.deepEqual(W.standings(q).map(r=>r.place),[1,1,1,1]);assert.ok(W.standings(q).every(r=>r.countback.every(n=>n===0)));
});
test('completed series only: private immutable per-series storage, preserved across new series/reload, idempotent and isolates classes',()=>{
 const db=storage(),s=full(),b=full({...cfg,hp:9,dir:-1});
 assert.notEqual(s.championshipId,b.championshipId);
 assert.equal(W.syncChampionship(db,W.create(cfg)).saved,false);assert.equal(db.length,0);
 assert.equal(W.completedSeriesValid(s),true);assert.deepEqual(W.syncChampionship(db,s,1000),{saved:true,added:true,error:null});
 assert.deepEqual(W.syncChampionship(db,s,2000),{saved:true,added:false,error:null});
 assert.equal(W.syncChampionship(db,b,3000).saved,true);assert.equal(db.length,2);
 const later=W.create(cfg);W.save(db,later);assert.deepEqual(W.load(db),later);
 const archive=W.loadChampionships(db);assert.equal(archive.error,null);assert.equal(archive.entries.length,2);assert.equal(archive.entries[0].series.config.hp,9);
 assert.deepEqual(archive.entries[1].series,s);assert.equal(archive.entries[1].savedAt,1000);
 // Different results with same ID must not replace the first original.
 const conflict=JSON.parse(JSON.stringify(b));conflict.championshipId=s.championshipId;
 assert.ok(W.syncChampionship(db,conflict,4000).error);assert.equal(W.loadChampionships(db).entries[1].series.config.hp,6);
 const invalid=JSON.parse(JSON.stringify(s));invalid.results[1].rows[2].finish=null;assert.equal(W.completedSeriesValid(invalid),false);assert.ok(W.syncChampionship(db,invalid).error);
});
test('tour across all 3 venues, legacy single snapshot is recoverable, corrupt archive is preserved',()=>{
 const db=storage(),first={...cfg,kart:'pulse',grip:'stable',setup:'stock',limiter:true};
 let s=W.createTour(first);s=round(s,s.drivers);s=round(W.nextRound(s,{...first,track:'kazan-v3',layout:'wide',kart:'kazan-rsx'}),s.drivers);
 s=round(W.nextRound(s,{...first,track:'shikana',layout:'legacy',kart:'shikana-2'}),s.drivers);
 assert.ok(W.syncChampionship(db,s,4000).saved);assert.deepEqual(W.loadChampionships(db).entries[0].series.results.map(r=>r.track),['kirov','kazan-v3','shikana']);
 const old=full();delete old.championshipId;assert.ok(W.syncChampionship(db,old,5000).saved);assert.equal(W.syncChampionship(db,old,6000).added,false);
 const k=W.ARCHIVE_PREFIX+'invalid-archive-1234567';db.setItem(k,'bad');const a=W.loadChampionships(db);assert.equal(a.entries.length,2);assert.match(a.error,/1/);assert.equal(db.getItem(k),'bad');
 const bad=storage();bad.setItem=()=>{throw Error('quota')};assert.ok(W.syncChampionship(bad,s).error);
});
test('profile renders exact saved results and safely exports all local protocols; reset guards prior archive',()=>{
 const db=storage(),s=full();W.save(db,s);
 const elem=tag=>({tag,children:[],style:{},hidden:false,textContent:'',append(...el){this.children.push(...el)},replaceChildren(...e){this.children=e},click(){this.clicked=true},remove(){}});
 const ids={championshipRows:elem('div'),championshipExport:elem('button')},body=elem('body');
 let blob=null;
 const sandbox={$:id=>ids[id],weekendApi:W,localStorage:db,weekendDriver:id=>id==='player'?'Вы':id,clock:n=>n.toFixed(3),document:{createElement:elem,body},URL:{createObjectURL:v=>(blob=v,'blob:test'),revokeObjectURL(){}},Blob,setTimeout:fn=>fn()};
 const code=html.slice(html.indexOf('function renderChampionshipArchive(){'),html.indexOf('function syncWeekend(){'));
 vm.runInNewContext(code+'\nrenderChampionshipArchive();',sandbox);
 assert.equal(ids.championshipExport.hidden,false);assert.equal(W.loadChampionships(db).entries.length,1);
 const box=ids.championshipRows.children.find(x=>x.tag==='details');assert.ok(box);assert.match(box.children[0].textContent,/4 \/ 4 место · 42 очк\./);
 assert.equal(box.children.filter(x=>x.tag==='strong').length,3);assert.equal(box.children.filter(x=>x.tag==='ul').length,4);
 ids.championshipExport.onclick();assert.ok(blob instanceof Blob);assert.ok(body.children[0].clicked);assert.equal(body.children[0].download,'ekart-championships.json');
 assert.doesNotMatch(code,/fetch\(|WebSocket|driverRequest/);
 const reset=html.slice(html.indexOf('function resetWeekendSeries(){'),html.indexOf('function prepareWeekend(){'));
 assert.ok(reset.indexOf('syncChampionship')<reset.indexOf('newWeekend()'));assert.match(reset,/if\(!archive.saved\)/);assert.ok(reset.indexOf('save(localStorage,created)')<reset.indexOf('weekendState=created'));
});
