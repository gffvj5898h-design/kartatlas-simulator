import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync as read} from 'node:fs';
import {getTrack} from '../relay/kirov-physics.mjs';
const html=read('public/index.html','utf8');
const cut=(a,b)=>{const i=html.indexOf(a),j=html.indexOf(b,i);assert.ok(i>=0&&j>=0,a);return html.slice(i,j)};
const spec='// Planar rigid body.'+html.split('// Planar rigid body.')[1].split('</script>')[0];
const source=read('public/fidelity.js','utf8')+read('public/tuning.js','utf8')+read('public/contact-ai.js','utf8')+read('public/weekend.js','utf8');
const factory=new Function('trackData','finished',`
const window={addEventListener(){},EkartStartLights:{penalty:2}};
`+source+`
const {PI,cos:C,sin:S,atan2:A,hypot:H,min,max,abs,sqrt,floor}=Math;
const clamp=(n,lo,hi)=>min(hi,max(lo,n)),diff=a=>A(S(a),C(a));
const {at,theta,levelAt,route,N,barriers}=trackData;
const isKazan=trackData.multi,isKazanV3=trackData.track==='kazan-v3',isKazanV3Wide=trackData.layout_revision==='wide',isShikana=false,isParis=false,isMultilevel=isKazan;
const garage=isKazan?[{id:'kazan-rsx'},{id:'kazan-sport'}]:[{id:'test'}],selectedKart=isKazan?1:0,dir=1;
let progress=0,x=0,z=0,a=0,v=0,camA=0,steer=0,total=0,op=0,os=0,laps=[],race=true,contactMode=true,contactCount=4,pack=[],onlineRace=false,weekendTail=true,weekendSession=null,weekendBotClock=0;
let state='go',ready=0,penalty=2;
const startSequence={result:()=>null},els=new Map(),$=id=>{if(!els.has(id))els.set(id,{});return els.get(id)},clock=n=>String(n);
const memory=new Map(),localStorage={getItem:k=>memory.get(k),setItem:(k,v)=>memory.set(k,v)},document={addEventListener(){}};
function slopeAt(i){return isMultilevel?(levelAt(i+5)-levelAt(i-5))/1.8:0}
function driverHeight(){return levelAt(progress*dir)}
function kartImpact(){}
const botLevels={easy:{pace:.82,accel:.78,brake:.88},normal:{pace:1,accel:1,brake:1},hard:{pace:1.10,accel:1.17,brake:1.09}};
const botLevel='normal',botTune=()=>botLevels[botLevel];
`+spec+`
const weekendApi=window.EkartWeekend,first={track:'kirov',layout:'legacy',kart:'test',hp:9,dir,difficulty:botLevel,participants:4,grip:'stable',heat:55,trackGrip:100,setup:'stock',limiter:true};
let weekendState=weekendApi.createTour(first);
function advanceToRace(s){s=weekendApi.complete(s,weekendApi.begin(s));let q=weekendApi.begin(s);for(const id of s.drivers){weekendApi.lap(q,id,30);weekendApi.lap(q,id,25+s.drivers.indexOf(id));}return weekendApi.complete(s,q)}
if(isKazan){weekendState=advanceToRace(weekendState);weekendState=weekendApi.complete(weekendState,weekendApi.begin(weekendState),weekendState.drivers.map((id,i)=>({id,finish:60+i,progress:300,laps:3})));weekendState=weekendApi.nextRound(weekendState,{...first,track:'kazan-v3',layout:'wide',kart:'kazan-sport'});}
weekendState=advanceToRace(weekendState);weekendSession=weekendApi.begin(weekendState);weekendApi.save(localStorage,weekendState);
const bend=route.map((p,i)=>abs(diff(theta(i+9)-theta(i-9)))/3.24);
function packModelIndex(i){return selectedKart}
`+cut('function pose(p){','function packPlace(){')+cut('function finalRaceActive(){','function weekendLap(seconds){')+cut('function weekendBotLap(', 'function commitWeekend')+`
function init(){pack=[];laps=[];total=progress=0;penalty=0;}
let recovered=false;function finishWeekend(){recovered=true;}
gripModel='stable';conditions.startHeat=55;conditions.trackGrip=100;motor=motors[9];
startContactGrid();
function step(){total=weekendBotClock+.05;advancePack(.05);packContacts();}
for(let i=0;i<(finished?1200:200);i++)step(); // exact actual bots: 60 or 10 s
const savedClock=weekendBotClock;
progress=157;total=finished?57:10;penalty=2;
if(finished){weekendSession.laps.player=[{seconds:19,clean:true},{seconds:19,clean:true},{seconds:19,clean:true}];weekendSession.playerFinish=57;progress=3*N;}
if(!saveFinalAttempt(true))throw Error('checkpoint failed');
const saved=weekendApi.load(localStorage).finalAttempt;
function tail(){const deadline=weekendApi.tailDeadline(weekendState,saved.tailStarted??saved.clock,N*routeStep);while(weekendBotClock<deadline&&!pack.every(b=>b.finish))step();return pack.map(b=>({id:b.index,time:b.finish,p:b.p,laps:weekendSession.laps['bot-'+b.index]}))}
const uninterrupted=tail();
weekendState=weekendApi.load(localStorage);restoreFinalTail(saved);
if(!recovered||weekendBotClock!==savedClock)throw Error('not restored');
const player=weekendResult(weekendSession)[0],playerElapsed=total;
if(!saveFinalAttempt(true))throw Error('recovery checkpoint failed');
const tailStarted=weekendState.finalAttempt.tailStarted;
const continued=tail();total=playerElapsed;
if(!saveFinalAttempt(true))throw Error('tail checkpoint failed');
const earlierPoints=weekendState.points.player,stored=weekendState.finalAttempt;
const result=weekendApi.complete(weekendState,weekendSession,weekendResult(weekendSession));
return {player,uninterrupted,continued,stored,earlierPoints,tailStarted,result};
`);
test('actual Kirov circuit: tour final restores each bot and computes same tail, interrupted player DNF',()=>{
 const r=factory(getTrack('kirov'),false);
 assert.deepEqual(r.continued,r.uninterrupted);
 assert.ok(r.continued.every(b=>b.time>0&&b.laps.length===3));
 assert.equal(r.player.finish,null);assert.equal(r.player.retired,true);assert.equal(r.player.progress,157);assert.equal(r.player.penalty,2);assert.equal(r.result.points.player,0);assert.equal(r.result.phase,'roundComplete');assert.equal(r.stored.tailStarted,r.tailStarted);assert.ok(!r.result.finalAttempt);
 console.log('Kirov recovered actual AI times',r.continued.map(b=>b.time));
});
test('actual wide Kazan circuit: saved player finish and earlier points survive reload, rivals resume exact tail',()=>{
 const r=factory(getTrack('kazan-v3','wide'),true);
 assert.deepEqual(r.continued,r.uninterrupted);
 assert.ok(r.continued.every(b=>b.time>0&&b.laps.length===3));
 assert.equal(r.player.finish,57);assert.equal(r.player.laps,3);assert.equal(r.player.retired,false);
 assert.equal(r.earlierPoints,25);assert.equal(r.player.penalty,2);assert.equal(r.player.penaltyIncluded,true);assert.equal(r.result.points.player,50);assert.equal(r.stored.tailStarted,r.tailStarted);assert.ok(!r.result.finalAttempt);
 console.log('Kazan recovered actual AI times',r.continued.map(b=>b.time));
});
test('early Kazan DNF preserves real rivals and allows them enough time for three laps',()=>{
 const r=factory(getTrack('kazan-v3','wide'),false);
 assert.deepEqual(r.continued,r.uninterrupted);
 assert.ok(r.continued.every(b=>b.time>115&&b.laps.length===3));
 assert.equal(r.result.points.player,25);assert.equal(r.result.phase,'roundComplete');
 console.log('Kazan early DNF actual AI finish',r.continued.map(b=>b.time));
});
