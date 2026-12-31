import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync as read} from 'node:fs';
import {getTrack} from '../relay/kirov-physics.mjs';
const html=read('public/index.html','utf8');
const source=read('public/fidelity.js','utf8')+read('public/tuning.js','utf8')+read('public/contact-ai.js','utf8')+read('public/weekend.js','utf8');
function factory(page){
 const cut=(a,b)=>{const i=page.indexOf(a),j=page.indexOf(b,i);assert.ok(i>=0&&j>=0,a);return page.slice(i,j)};
 const spec='// Planar rigid body.'+page.split('// Planar rigid body.')[1].split('</script>')[0];
 return new Function('trackData','opts',`
 const window={};
 `+source+`
 const {PI,cos:C,sin:S,atan2:A,hypot:H,min,max,abs,sqrt,floor}=Math;
 const clamp=(n,lo,hi)=>min(hi,max(lo,n)),diff=a=>A(S(a),C(a));
 const {at,theta,levelAt,route,N,barriers}=trackData;
 const isKazan=trackData.track.startsWith('kazan'),isKazanV3=trackData.track==='kazan-v3',isKazanV3Wide=trackData.layout_revision==='wide',isShikana=trackData.track==='shikana',isParis=trackData.track==='paris',isMultilevel=trackData.multi;
 const garage=isKazan?[{id:'kazan-rsx'},{id:'kazan-sport'}]:[{id:'test'}],selectedKart=isKazan?1:0,dir=opts.dir;
 let progress=0,x=0,z=0,a=0,v=0,camA=0,steer=0,total=0,op=0,os=0,laps=[],race=true,contactMode=true,contactCount=6,pack=[],onlineRace=false,weekendTail=false,weekendSession=null,weekendBotClock=0,state='go',ready=0,t=0,penalty=0,cut=0;
 function cancelBoost(){}function resetRig(){}function ekTLog(){}function sample(){}function msg(){}
 function slopeAt(i){return isMultilevel?(levelAt(i+5)-levelAt(i-5))/1.8:0}
 function driverHeight(){return levelAt(progress*dir)}
 function kartImpact(){}
 const botLevels={easy:{pace:.82,accel:.78,brake:.88},normal:{pace:1,accel:1,brake:1},hard:{pace:1.10,accel:1.17,brake:1.09}};
 const botLevel=opts.level??'normal',botTune=()=>botLevels[botLevel];
 `+spec+`
 const bend=route.map((p,i)=>abs(diff(theta(i+9)-theta(i-9)))/3.24);
 function packModelIndex(i){return selectedKart}
 const weekendApi=window.EkartWeekend,weekendState=weekendApi.create({track:trackData.track,layout:trackData.layout_revision,hp:9,dir,difficulty:botLevel,participants:contactCount},1);
 weekendState.phase=opts.phase;if(opts.phase==='race')weekendState.qualifying=weekendState.drivers.map((id,i)=>({id,best:30+i}));weekendSession=weekendApi.begin(weekendState);
 const els=new Map(),$=id=>{if(!els.has(id))els.set(id,{textContent:''});return els.get(id)};
 let schedule=[],committed=false,wallTime=0;
 const setTimeout=fn=>schedule.push(fn),performance={now:()=>wallTime+=opts.yieldCost??0};
 const finalRaceActive=()=>false,saveFinalAttempt=()=>false,commitWeekend=s=>{committed=true;s.finished=true;};
 `+cut('function pose(p){','function packPlace(){')+cut('function weekendBotLap(', 'function weekendResult(')+cut('function recover(){','function stop(finish=')+cut('function stepWeekendRivals(',' // Pace applies in both race modes')+`
 gripModel='stable';conditions.startHeat=55;conditions.trackGrip=100;motor=motors[9];resetTyres();startContactGrid();
 const dt=1/180;
 function step(){
  // Deliberately impede the lead rival in its own lane, without contact.
  if(opts.block){const b=pack[0];progress=b.p+14;const pos=gridPose(progress,b.lane);x=pos.x;z=pos.z;v=0;}
  else{progress=-1e6;x=z=-1e6;v=0;}
  total=weekendBotClock+dt;advancePack(dt);if(opts.phase==='race')packContacts();
 }
 for(let i=0;i<180*5;i++)step();
 const split=weekendBotClock,playerTotal=total;
 if(opts.recover){if(opts.recover==='actual')recover();else{weekendTail=true;for(let i=0;i<360;i++)step();weekendTail=false;}return {delta:weekendBotClock-split,penalty,cut,t,total,playerTotal,pack};}
 if(opts.tail){state='finish';if(opts.phase==='race')weekendSession.playerRetired=true;finishWeekend();let callbacks=0;while(schedule.length&&callbacks++<30000)schedule.shift()();if(!committed||schedule.length)throw Error('tail did not commit');}
 else {weekendTail=opts.phase==='race';while(weekendBotClock<weekendApi.tailDeadline(weekendState,split,N*.18)&&!pack.every(b=>b.finish))step();}
 return {playerTotal,total,split,simClock:weekendBotClock,rows:pack.map(b=>({id:b.index,time:b.finish,p:b.p,laps:weekendSession.laps['bot-'+b.index],side:b.side,heading:b.heading})),title:$('title').textContent};
 `);
}
const run=factory(html);
test('actual Kirov qualifying: player and ghost traffic do not block simulated flying laps',()=>{
 const track=getTrack('kirov'),opts={dir:1,phase:'qualifying'};
 const clean=run(track,opts),blocked=run(track,{...opts,block:true});
 assert.deepEqual(blocked.rows,clean.rows);
 assert.ok(clean.rows.every(b=>b.time>0&&b.laps.length===3&&b.laps.every(l=>l.clean)));
 console.log('Kirov independent qualification',clean.rows.map(b=>b.time));
});
test('actual Kirov qualifying tail uses same 180Hz state as uninterrupted ghost session (both callback budgets)',()=>{
 const track=getTrack('kirov'),opts={dir:-1,phase:'qualifying'};
 const ref=run(track,opts),fast=run(track,{...opts,tail:true}),slow=run(track,{...opts,tail:true,yieldCost:9});
 assert.deepEqual(fast.rows,ref.rows);assert.deepEqual(slow.rows,ref.rows);
 assert.equal(fast.total,fast.playerTotal);assert.equal(slow.total,slow.playerTotal);
 assert.match(fast.title,/Квалификация/);assert.ok(fast.rows.every(b=>b.time>0&&b.laps.length===3));
 console.log('Kirov qualification final times',fast.rows.map(b=>b.time));
});
test('actual Paris beta long non-tour final: early player exit does not truncate rivals, fixed tail equals reference',()=>{
 const track=getTrack('paris'),opts={dir:1,phase:'race',level:'easy'};
 const ref=run(track,opts),tail=run(track,{...opts,tail:true});
 assert.deepEqual(tail.rows,ref.rows);assert.equal(tail.total,tail.playerTotal);
 assert.ok(tail.rows.every(b=>b.time>110&&b.laps.length===3),JSON.stringify(tail.rows));
 console.log('Paris early tail actual finishes',tail.rows.map(b=>b.time));
});

test('actual weekend return: 2s penalty advances rivals by 360 identical 180Hz steps, not frozen or double counted',()=>{
 const track=getTrack('kirov'),opts={dir:1,phase:'race'};
 const ref=run(track,{...opts,recover:'reference'}),actual=run(track,{...opts,recover:'actual'});
 assert.deepEqual(actual.pack,ref.pack);assert.ok(Math.abs(actual.delta-2)<1e-8);
 assert.equal(actual.total,actual.playerTotal+2);assert.equal(actual.penalty,2);assert.equal(actual.cut,1);assert.equal(actual.t,2);
});
test('actual Kirov bot final: championship commit writes a permanent protocol and survives new series',async()=>{
 const track=getTrack('kirov'),actual=run(track,{dir:1,phase:'race',tail:true,level:'easy'});
 const {readFileSync}=await import('node:fs');const vm=await import('node:vm');
 const sandbox={console,Date,JSON,Math,window:{}};
 vm.runInNewContext(readFileSync('public/weekend.js','utf8'),sandbox);
 const W=sandbox.window.EkartWeekend,db=new Map(),storage={get length(){return db.size},key:i=>[...db.keys()][i],getItem:k=>db.get(k)??null,setItem:(k,v)=>db.set(k,v)};
 let s=W.create({track:'kirov',layout:'legacy',kart:'11',hp:9,dir:1,difficulty:'easy',participants:6},1);
 s=W.complete(s,W.begin(s));s=W.complete(s,W.begin(s));const session=W.begin(s);
 W.save(storage,s);
 const entries=[{id:'player',finish:null,progress:40,laps:0,retired:true,penalty:2,penaltyIncluded:true},...actual.rows.map(r=>({id:'bot-'+r.id,finish:r.time,progress:r.p,laps:r.laps.length,penalty:0}))];
 const elements=new Map(),$=id=>{if(!elements.has(id))elements.set(id,{textContent:''});return elements.get(id)};
 Object.assign(sandbox,{weekendState:s,weekendSession:session,weekendApi:W,localStorage:storage,finalRaceActive:()=>false,weekendResult:()=>entries,weekendDriver:id=>id,clock:v=>v.toFixed(3),$,samples:[],syncWeekend(){}});
 const start=html.indexOf('function commitWeekend(session){'),end=html.indexOf('function stepWeekendRivals(',start);
 vm.runInContext(html.slice(start,end)+'\ncommitWeekend(weekendSession);',sandbox);
 const record=W.loadChampionships(storage).entries[0];
 assert.ok(record);assert.equal(record.series.phase,'championshipComplete');assert.equal(record.series.results[0].rows.length,6);assert.match($('result').textContent,/Протокол сохранён в профиле/);
 const saved=record.series.results[0].rows;assert.ok(saved.slice(0,5).every(r=>r.finish>0));assert.equal(saved.at(-1).id,'player');assert.equal(saved.at(-1).finish,null);assert.equal(saved.at(-1).penalty,2);
 for(const row of saved.slice(0,5))assert.equal(row.finish,Math.round(actual.rows.find(q=>'bot-'+q.id===row.id).time*1000)/1000);
 assert.ok(W.save(storage,W.create({...s.config,hp:6},1)));assert.equal(W.loadChampionships(storage).entries[0].series.config.hp,9);
 console.log('actual Kirov archived final (seconds)',saved.map(r=>[r.id,r.finish,r.points]));
});
