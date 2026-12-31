import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const html=readFileSync('public/index.html','utf8');
test('Shikana cannot send new records to either old track, cannot rank classic or unlimited runs',()=>{
 const script=html.slice(html.indexOf('function stageRankedLap'),html.indexOf('function recentLapData'));
 const calls=[],button={},ctx=vm.createContext({URLSearchParams,$:()=>button,window:{EkartTelemetry:{rankLap:d=>calls.push(JSON.parse(JSON.stringify(d)))}}});
 vm.runInContext(script+`
 let state='go',demo=null,lensEdit=false,onlineRace=false,cut=0,penalty=0,gripModel='stable',motor={hp:6},dir=1,isKazan=false,isShikana=true,contactMode=false,race=false,unlimited=false,boostUsed=false,conditions={startHeat:55,trackGrip:100},falseStart=false;
 function kirovPowerRevision(){return false}
 function limiterDisabled(){return unlimited}
 const startSequence={result:()=>falseStart?{kind:'false'}:null};
 stageRankedLap(42);race=true;stageRankedLap(41);contactMode=true;motor.hp=9;stageRankedLap(40);
 cut=1;stageRankedLap(37);cut=0;penalty=1;stageRankedLap(37);penalty=0;falseStart=true;stageRankedLap(37);falseStart=false;unlimited=true;stageRankedLap(37);unlimited=false;onlineRace=true;stageRankedLap(37);onlineRace=false;gripModel='classic';stageRankedLap(37);
 `,ctx);
 assert.deepEqual(calls.map(x=>[x.kind,x.track,x.mode,x.time_ms]),[['solo','shikana-v1','rental',42000],['race','shikana-v1','rental',41000],['contact','shikana-v1','sport',40000]]);
 assert.ok(calls.every(x=>x.clean===true&&x.play==='offline'&&x.physics_revision==='shikana-v1'));
});
test('Shikana own scores pending queue does not overwrite Kirov/Kazan',async()=>{
 const source=readFileSync('public/stable-rank.js','utf8'),window={},values=new Map(),calls=[];
 vm.runInNewContext(source,{window,localStorage:{getItem:k=>values.get(k),setItem:(k,v)=>values.set(k,v)}});
 const rank=window.EkartStableRank.create({request:async(path,o)=>{calls.push(JSON.parse(o.body));return {best:JSON.parse(o.body).time_ms,improved:true}}});
 await rank.profile({signedIn:true,syncKey:'a'.repeat(64)});
 const data={track:'shikana-v1',physics_revision:'shikana-v1',mode:'rental',direction:'reverse',kind:'solo',time_ms:39000,play:'offline',clean:true,unlimited:false,heat:55,grip:100};
 assert.equal(rank.stage({...data,unlimited:true}),false);
 rank.stage(data);rank.stage({...data,track:'kirov',time_ms:24000});await new Promise(r=>setImmediate(r));await rank.flush();
 assert.deepEqual(calls.map(c=>c.track),['shikana-v1','kirov']);
});
