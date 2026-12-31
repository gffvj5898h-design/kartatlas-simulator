import test from 'node:test';
import assert from 'node:assert/strict';
import '../public/weekend.js';
const W=globalThis.EkartWeekend;
const cfg={track:'kirov',hp:6,dir:1,difficulty:'normal',participants:4,kart:'11'};
const practice=()=>W.create(cfg,2);
function toRace(){
 let s=practice(),p=W.begin(s); W.lap(p,'player',21);s=W.complete(s,p);
 p=W.begin(s);
 for(const [id,t] of [['bot-0',22],['player',20],['bot-1',21],['bot-2',23]]){W.lap(p,id,17);W.lap(p,id,t);W.lap(p,id,t-.1,id!=='bot-2');}
 return W.complete(s,p);
}
test('weekend practice, qualification and grid use actual clean flying laps',()=>{
 const s=toRace();assert.equal(s.phase,'race');assert.deepEqual(s.grid,['player','bot-1','bot-0','bot-2']);
 assert.equal(s.qualifying[0].best,19.9);assert.equal(s.qualifying[3].best,23);
});
test('no valid flying lap means back of grid; ties are deterministic',()=>{
 let s=practice(),p=W.begin(s);s=W.complete(s,p);p=W.begin(s);
 for(const id of s.drivers)W.lap(p,id,15);
 W.lap(p,'player',19,false);W.lap(p,'bot-0',20);W.lap(p,'bot-1',20);
 s=W.complete(s,p);assert.deepEqual(s.grid,['bot-0','bot-1','player','bot-2']);
});
test('race classifications include real elapsed plus penalty; DNF never scores; duplicate commit rejected',()=>{
 let s=toRace(),p=W.begin(s);
 const result=[{id:'player',finish:61,penalty:2,progress:300,laps:3},{id:'bot-0',finish:62,progress:300,laps:3},{id:'bot-1',finish:null,progress:270,laps:2},{id:'bot-2',finish:65,progress:300,laps:3}];
 const next=W.complete(s,p,result);assert.equal(next.phase,'roundComplete');assert.equal(next.points['bot-0'],25);assert.equal(next.points.player,18);assert.equal(next.points['bot-1'],0);
 assert.throws(()=>W.complete(next,p,result));assert.deepEqual(W.standings(next).map(x=>x.id),['bot-0','player','bot-2','bot-1']);
 assert.equal(W.nextRound(next).phase,'practice');assert.equal(W.nextRound(next).round,2);
});
test('storage safely resumes checkpoint without partial session scores',()=>{
 let s=toRace(),p=W.begin(s);W.lap(p,'player',20);
 const map=new Map(),storage={getItem:k=>map.get(k),setItem:(k,v)=>map.set(k,v)};
 assert.ok(W.save(storage,s));assert.deepEqual(W.load(storage),s);assert.equal(W.begin(W.load(storage)).laps.player.length,0);
 assert.ok(W.matching(s.config,cfg));assert.ok(!W.matching(s.config,{...cfg,dir:-1}));
 storage.setItem(W.KEY,'{"version":1,"phase":"race"}');assert.equal(W.load(storage),null);
});
test('retired player cannot score even with a claimed finish; already served penalty is only displayed once',()=>{
 const s=toRace(),p=W.begin(s);
 const result=[{id:'player',finish:50,retired:true,penalty:2,penaltyIncluded:true,progress:250,laps:2},{id:'bot-0',finish:62,penalty:2,penaltyIncluded:true,progress:300,laps:3},{id:'bot-1',finish:63,progress:300,laps:3},{id:'bot-2',finish:61,penalty:3,progress:300,laps:3}];
 const next=W.complete(s,p,result),rows=next.results[0].rows;
 assert.equal(rows[0].id,'bot-0');assert.equal(rows[0].finish,62);assert.equal(rows[0].penalty,2);
 assert.equal(rows[2].finish,64);assert.equal(rows.at(-1).id,'player');assert.equal(rows.at(-1).finish,null);assert.equal(rows.at(-1).points,0);assert.equal(rows.at(-1).retired,true);
});
test('tour across Kirov, Kazan wide and Shikana preserves settings and standings, rejects wrong course',()=>{
 const first={...cfg,kart:'pulse',grip:'stable',setup:'stock',limiter:true};
 let s=W.createTour(first);assert.equal(s.rounds,3);assert.equal(W.tourCourse(s).track,'kirov');
 function round(s,playerFinish){
  s=W.complete(s,W.begin(s));let q=W.begin(s);
  for(const [i,id] of s.drivers.entries()){W.lap(q,id,30);W.lap(q,id,25+i)}
  s=W.complete(s,q);const rows=s.drivers.map((id,i)=>({id,finish:i===0?playerFinish:60+i,progress:300,laps:3}));
  return W.complete(s,W.begin(s),rows);
 }
 s=round(s,58);assert.equal(s.points.player,25);assert.equal(W.tourCourse(s).track,'kazan-v3');
 const kaz={...first,track:'kazan-v3',layout:'wide',kart:'kazan-rsx'};
 assert.throws(()=>W.nextRound(s,{...kaz,layout:'legacy'}));assert.throws(()=>W.nextRound(s,{...kaz,kart:'kazan-rsx-teen'}));assert.throws(()=>W.nextRound(s,{...kaz,hp:9,kart:'kazan-sport'}));assert.throws(()=>W.nextRound(s,{...kaz,setup:'tuned'}));
 s=W.nextRound(s,kaz);assert.equal(s.round,2);assert.equal(s.config.track,'kazan-v3');assert.equal(s.points.player,25);
 s=round(s,64);assert.equal(W.tourCourse(s).track,'shikana');const shi={...first,track:'shikana',layout:'legacy',kart:'shikana-2'};
 for(const kart of ['shikana-pro-05','shikana-pro-06']){const next=W.nextRound(s,{...shi,kart});assert.equal(next.config.kart,kart);assert.ok(W.validate(next));}
 for(const kart of ['shikana-5','shikana-6','shikana-pro-07'])assert.throws(()=>W.nextRound(s,{...shi,kart}));
 s=W.nextRound(s,shi);s=round(s,57);assert.equal(s.phase,'championshipComplete');assert.equal(W.tourCourse(s),null);
 assert.deepEqual(s.results.map(q=>q.track),['kirov','kazan-v3','shikana']);assert.equal(s.points.player,62);assert.ok(W.validate(s));const corrupted=JSON.parse(JSON.stringify(s));corrupted.points.player++;assert.equal(W.validate(corrupted),false);
 const map=new Map(),storage={getItem:k=>map.get(k),setItem:(k,v)=>map.set(k,v)};assert.ok(W.save(storage,s));assert.deepEqual(W.load(storage),s);
});
test('tour final checkpoint preserves real progress, forbids rewind, and consumes interrupted final once',()=>{
 const first={...cfg,kart:'pulse',grip:'stable',setup:'stock',limiter:true};
 let s=W.createTour(first);s=W.complete(s,W.begin(s));let q=W.begin(s);
 for(const id of s.drivers){W.lap(q,id,30);W.lap(q,id,25);}
 s=W.complete(s,q);
 const raw={version:1,round:1,clock:30,player:{progress:157,elapsed:30,penalty:2,finish:null,retired:false},
  laps:Object.fromEntries(s.drivers.map(id=>[id,[{seconds:25,clean:true}]])),bots:s.drivers.slice(1).map((_,index)=>({index,p:160-index*4,lane:0,speed:8,side:0,heading:0,spin:0,laneMotion:0,planAt:30.1,finish:0,weekendLastLap:25,plan:{lane:0,speed:8,attack:null},attack:null,profile:{mass:1}}))};
 s=W.finalCheckpoint(s,raw);assert.ok(W.validate(s));assert.ok(!('profile' in s.finalAttempt.bots[0]));
 assert.throws(()=>W.finalCheckpoint(s,{...raw,clock:20}));assert.throws(()=>W.finalCheckpoint(s,{...raw,bots:raw.bots.map(b=>({...b,speed:999}))}));
 const map=new Map(),storage={getItem:k=>map.get(k),setItem:(k,v)=>map.set(k,v)};
 assert.ok(W.save(storage,s));assert.deepEqual(W.load(storage),s);
 const interrupted=W.load(storage),session=W.begin(interrupted);
 const completed=W.complete(interrupted,session,[{id:'player',finish:null,progress:157,laps:1,retired:true,penalty:2,penaltyIncluded:true},...s.drivers.slice(1).map((id,i)=>({id,finish:61+i,progress:300,laps:3}))]);
 assert.equal(completed.points.player,0);assert.equal(completed.points['bot-0'],25);assert.equal(completed.phase,'roundComplete');assert.ok(!completed.finalAttempt);
 assert.throws(()=>W.complete(completed,session,[]));
 const corrupt=JSON.parse(JSON.stringify(s));corrupt.finalAttempt.bots[0].speed=null;storage.setItem(W.KEY,JSON.stringify(corrupt));
 const blocked=W.load(storage);assert.ok(blocked.finalAttemptInvalid);assert.equal(blocked.phase,'race');assert.throws(()=>W.complete(blocked,W.begin(blocked),[]));
});
test('a started tail cannot be rewound or change an already classified player',()=>{
 const first={...cfg,kart:'pulse',grip:'stable',setup:'stock',limiter:true};
 let s=W.createTour(first);s=W.complete(s,W.begin(s));s=W.complete(s,W.begin(s));
 const raw={version:1,round:1,clock:30,tailStarted:30,player:{progress:157,elapsed:30,penalty:2,finish:null,retired:true},laps:Object.fromEntries(s.drivers.map(id=>[id,[]])),bots:s.drivers.slice(1).map((_,index)=>({index,p:160-index*4,lane:0,speed:8,side:0,heading:0,spin:0,laneMotion:0,planAt:30.1,finish:0,weekendLastLap:0,plan:null,attack:null}))};
 s=W.finalCheckpoint(s,raw);
 assert.throws(()=>W.finalCheckpoint(s,{...raw,clock:40,tailStarted:40}));
 assert.throws(()=>W.finalCheckpoint(s,{...raw,clock:40,player:{...raw.player,retired:false}}));
 const updated=W.finalCheckpoint(s,{...raw,clock:40});assert.equal(updated.finalAttempt.tailStarted,30);assert.equal(updated.finalAttempt.player.retired,true);
});
test('all championship formats have a distance-aware minimum tail budget',()=>{
 assert.equal(W.tailDeadline({tour:true},12,420),280);
 assert.equal(W.tailDeadline({tour:true},150,420),280);
 assert.equal(W.tailDeadline({tour:true},210,420),315);
 assert.equal(W.tailDeadline({},12,420),280);
 assert.equal(W.tailDeadline({},0,460.08),307);
 assert.equal(W.tailDeadline({},60,217.49),165);
});
test('private tour career tracks unique stage IDs, separate power classes, relative difficulty and DNF',()=>{
 const map=new Map(),storage={getItem:k=>map.get(k)??null,setItem:(k,v)=>map.set(k,v)};
 function series(hp,difficulty,place,dnf=false){
  let s=W.createTour({...cfg,hp,difficulty,kart:'pulse'});
  s=W.complete(s,W.begin(s));s=W.complete(s,W.begin(s));
  const others=s.drivers.slice(1).map((id,i)=>({id,finish:60+i,progress:300,laps:3}));
  const player={id:'player',finish:dnf?null:place===1?59:place===2?60.5:63,progress:dnf?120:300,laps:dnf?1:3,retired:dnf};
  return W.complete(s,W.begin(s),[player,...others]);
 }
 const a=series(6,'normal',1),b=series(9,'hard',1),d=series(6,'normal',4,true);
 assert.notEqual(a.tourId,b.tourId);
 let result=W.syncCareer(storage,a);assert.equal(result.added,1);
 assert.equal(W.syncCareer(storage,a).added,0);
 result=W.syncCareer(storage,b);assert.equal(result.added,1);
 const easy=W.careerSummary(result.entries,6),hard=W.careerSummary(result.entries,9);
 assert.equal(easy.rating,1020);assert.ok(hard.rating>easy.rating);assert.equal(hard.starts,1);
 result=W.syncCareer(storage,d);assert.equal(result.added,1);
 const rental=W.careerSummary(result.entries,6);assert.ok(rental.rating<easy.rating);assert.equal(rental.starts,2);assert.equal(rental.dnfs,1);assert.equal(rental.wins,1);
 assert.equal(W.careerSummary(result.entries,9).rating,hard.rating);
 const before=storage.getItem(W.CAREER_KEY);const conflicting=JSON.parse(JSON.stringify(d));conflicting.results[0].rows[3].finish=100; // invalid result, do not edit original
 assert.ok(W.syncCareer(storage,conflicting).error);assert.equal(storage.getItem(W.CAREER_KEY),before);
 storage.setItem(W.CAREER_KEY,'bad');assert.ok(W.syncCareer(storage,a).error);assert.equal(storage.getItem(W.CAREER_KEY),'bad');
});
test('career re-import of completed tour is idempotent and prior stages carry across next track',()=>{
 const map=new Map(),storage={getItem:k=>map.get(k)??null,setItem:(k,v)=>map.set(k,v)};
 const first={...cfg,kart:'pulse',grip:'stable',setup:'stock',limiter:true};
 function round(s,finishes){
  s=W.complete(s,W.begin(s));s=W.complete(s,W.begin(s));
  return W.complete(s,W.begin(s),s.drivers.map((id,i)=>({id,finish:finishes[i],progress:300,laps:3})));
 }
 let s=round(W.createTour(first),[59,60,61,62]);
 const id=s.tourId,old=JSON.parse(JSON.stringify(s));delete old.tourId;
 assert.equal(W.syncCareer(storage,old).added,0);
 assert.equal(W.syncCareer(storage,s).added,1);
 s=round(W.nextRound(s,{...first,track:'kazan-v3',layout:'wide',kart:'kazan-rsx'}),[60,60,61,62]);
 assert.equal(s.tourId,id);
 const result=W.syncCareer(storage,s);assert.equal(result.added,1);
 assert.equal(result.entries.length,2);assert.equal(result.entries[1].score2,5);
 assert.equal(W.syncCareer(storage,s).added,0);
 assert.equal(W.syncCareer(storage,old).added,0);
 assert.equal(W.careerSummary(result.entries,6).starts,2);
 assert.equal(map.size,1);assert.ok(map.has(W.CAREER_KEY));
});
