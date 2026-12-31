import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync as read} from 'node:fs';
const html=read('public/index.html','utf8');
const cut=(a,b)=>html.slice(html.indexOf(a),html.indexOf(b,html.indexOf(a)));
test('actual weekend grid assigns player to qualifying slot and preserves bot identity',()=>{
 const window={},ctx=vm.createContext({window});
 vm.runInContext(read('public/weekend.js','utf8'),ctx);
 vm.runInContext(`
 const {hypot:H,min,max,floor,cos:C,sin:S,abs}=Math;
 const clamp=(n,lo,hi)=>max(lo,min(hi,n)),isKazan=false,isShikana=false,isParis=false;
 const laneBounds=()=>[-1.16,1.16],gridPose=(p,l)=>({x:.18*p,z:l,a:0});
 let contactCount=4,contactMode=true,pack=[],x,z,a,camA,progress,dir=1;
 let weekendState=window.EkartWeekend.create({track:'kirov',hp:6,dir:1,difficulty:'normal',participants:4},1),weekendSession;
 let p=window.EkartWeekend.begin(weekendState);weekendState=window.EkartWeekend.complete(weekendState,p);
 p=window.EkartWeekend.begin(weekendState);
 for(const id of weekendState.drivers){window.EkartWeekend.lap(p,id,25);window.EkartWeekend.lap(p,id,id==='player'?20:22);}
 weekendState=window.EkartWeekend.complete(weekendState,p);weekendSession=window.EkartWeekend.begin(weekendState);
 `+cut('const kartMass=','function advancePack(dt)')+`
 const slot=makeContactGrid(contactCount)[0];startContactGrid();
 this.answer={player:{x,z},slot,botIds:pack.map(q=>q.index),botP:pack.map(q=>q.p)};
 `,ctx);
 assert.equal(ctx.answer.player.x,ctx.answer.slot.x);assert.equal(ctx.answer.player.z,ctx.answer.slot.z);
 assert.deepEqual(Array.from(ctx.answer.botIds),[0,1,2]);
 assert.match(html,/if\(weekendSession\?laps.length===weekendApi.stageLength\(weekendState\)/);
 assert.match(html,/if\(n&&typeof weekendSession!==.undefined.&&weekendSession\)return/);
 assert.match(html,/stageRankedLap\(seconds\)\{[^]*?if\(typeof weekendSession!==.undefined.&&weekendSession\)return/);
 assert.match(read('public/sw.js','utf8'),/weekend\.js/);
});
test('existing bot controller records timed laps from actual crossing events, qualifying ties and race DNF safe',()=>{
 const window={},ctx=vm.createContext({window});
 vm.runInContext(read('public/weekend.js','utf8'),ctx);
 vm.runInContext(read('public/contact-ai.js','utf8'),ctx);
 vm.runInContext(`
 const {sin:S,cos:C,hypot:H,min,max,abs,floor,PI}=Math;
 const clamp=(n,lo,hi)=>max(lo,min(hi,n)),routeStep=.18;
 const laneBounds=()=>[-1.16,1.16],gridPose=(p,lane)=>({x:p*routeStep,z:lane,a:0});
 const theta=()=>0,diff=a=>a,levelAt=()=>0,driverHeight=()=>0,botTune=()=>({pace:1,accel:1,brake:1}),botLevel='normal';
 const driveController=()=>null,available=()=>1,conditions={startHeat:55},motor={hp:6},target=()=>11;
 const isKazan=false,isShikana=false,isParis=false,N=1200;
 let contactMode=true,contactCount=4,progress=0,dir=1,total=0,x=0,z=.75,a=0,v=0,yaw=0,lateralSpeed=0,camA=0;
 let weekendBotClock=0,weekendTail=true,weekendApi=window.EkartWeekend,weekendState=weekendApi.create({track:'kirov',hp:6,dir:1,difficulty:'normal',participants:4},1),weekendSession=weekendApi.begin(weekendState);
 weekendState=weekendApi.complete(weekendState,weekendSession);weekendSession=weekendApi.begin(weekendState);
 let pack=[];const kartImpact=()=>{throw Error('spectator should be silent')};
 `+cut('function weekendBotLap(', 'function weekendResult(')+cut('function refreshBot(b){','function packPlace(){')+`
 startContactGrid();for(let i=0;i<2400&&!pack.every(b=>b.finish);i++){total+=.05;advancePack(.05);}
 this.finish=pack.map(b=>b.finish);this.laps=weekendSession.laps;this.state=weekendApi.complete(weekendState,weekendSession);
 `,ctx);
 assert.equal(ctx.finish.length,3);assert.ok(ctx.finish.every(n=>n>0&&n<120),JSON.stringify(ctx.finish));
 for(const b of ['bot-0','bot-1','bot-2'])assert.equal(ctx.laps[b].length,3);
 assert.equal(ctx.state.qualifying.at(-1).id,'player');assert.equal(ctx.state.qualifying.at(-1).best,null);
});
test('paused final requires two explicit clicks to retire, preserves progress and served penalties',()=>{
 const els=new Map(),$=id=>{if(!els.has(id))els.set(id,{});return els.get(id)};
 const c=vm.createContext({$,window:{EkartStartLights:{penalty:2}},Math,session:null});
 vm.runInContext(`
 const min=Math.min,clamp=(v,l,h)=>Math.max(l,Math.min(h,v)),N=100;
 let state='paused',weekendRetireArmed=false,progress=157,laps=[25],penalty=4,weekendSession={phase:'race',finished:false,laps:{'bot-0':[22,22,22]}},pack=[{index:0,p:300,finish:66}];
 const startSequence={result:()=>({kind:'false'})};
 const finishWeekend=()=>{session=weekendResult(weekendSession);};
 `+cut('function weekendResult(session){','function commitWeekend')+cut("$('weekendRetire').onclick=()=>{","$('resume').onclick=resume;")+`
 $('weekendRetire').onclick();if(state!=='paused'||session)throw Error('retired before confirmation');
 $('weekendRetire').onclick();if(state!=='finish'||!session)throw Error('retirement not committed');
 `,c);
 assert.equal(c.session[0].progress,157);assert.equal(c.session[0].laps,1);assert.equal(c.session[0].finish,null);assert.equal(c.session[0].retired,true);assert.equal(c.session[0].penalty,6);assert.equal(c.session[0].penaltyIncluded,true);assert.equal(c.session[1].finish,66);
});
test('Kazan tour has the same selected physical class for all bots, not mixed rental/Sport power',()=>{
 const window={},ctx=vm.createContext({window});
 vm.runInContext(read('public/weekend.js','utf8'),ctx);
 vm.runInContext(`
 const {hypot:H,min,max,floor,cos:C,sin:S,abs}=Math;
 const clamp=(n,lo,hi)=>max(lo,min(hi,n)),isKazan=true,isShikana=false,isParis=false;
 const laneBounds=()=>[-1.16,1.16],gridPose=(p,l)=>({x:.18*p,z:l,a:0});
 let contactCount=4,contactMode=true,pack=[],x,z,a,camA,progress,dir=1;
 const garage=[{id:'rental'},{id:'sport'}],selectedKart=1,packModelIndex=()=>0;
 const sodiKart=(id=garage[selectedKart].id)=>id==='sport'?{hp:9,mass:261,inertia:90,id}:{hp:6,mass:193,inertia:65,id};
 let weekendState={tour:true,grid:['player','bot-0','bot-1','bot-2'],drivers:['player','bot-0','bot-1','bot-2']},weekendSession={phase:'race'};
 `+cut('const kartMass=','function advancePack(dt)')+`
 startContactGrid();this.profiles=pack.map(q=>[q.profile.hp,q.mass,q.profile.id]);
 `,ctx);
 assert.equal(JSON.stringify(ctx.profiles),JSON.stringify([[9,261,'sport'],[9,261,'sport'],[9,261,'sport']]));
 assert.match(html,/function matchedKazanField\(\)[^]*?weekendState\?\.tour/);
});
test('career UI stays device-only: separate profile card, sync after saved finals, no legacy ranked write',()=>{
 for(const id of ['weekendCareer','weekendCareerRows','careerProfileRows'])assert.ok(html.includes('id="'+id+'"'));
 assert.match(html,/if\(saved&&phase==='race'&&weekendState\.tourId\)\{\s*const career=weekendApi\.syncCareer\(localStorage,weekendState\)/);
 assert.match(html,/if\(name==='profile'&&typeof renderTourCareer==='function'&&weekendApi\)\{renderTourCareer\(\);renderChampionshipArchive\(\)/);
 assert.doesNotMatch(cut('function savedTourCareer(){','function syncWeekend(){'),/fetch\(|EkartDriver|websocket/i);
});
test('a saved tour can navigate to its next track even if last offline preferences use fidelity',()=>{
 const start=cut('function start(){','function paintOnlineFinish(){');
 assert.ok(start.indexOf('if(next&&!tourCurrent(next)){tourLocation(next);return;}')<start.indexOf("fidelityOn()&&weekendMode"));
 assert.match(html,/if\(!course\|\|\(!tourCurrent\(course\)&&!\(s\.phase==='roundComplete'&&weekendApi\.sameCourse\(weekendConfig\(\),s\.config\)\)\)\)return false/);
});
