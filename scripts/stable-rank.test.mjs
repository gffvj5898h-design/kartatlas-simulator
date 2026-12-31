import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const html=readFileSync('public/index.html','utf8');
const source=readFileSync('public/stable-rank.js','utf8');
const A='a'.repeat(64),B='b'.repeat(64);
const data={track:'kirov',mode:'rental',direction:'reverse',time_ms:26000,kind:'solo'};
test('failed pending best survives reload and can only sync using its driver',async()=>{
 const window={},values=new Map(),reports=[],calls=[];
 vm.runInNewContext(source,{window,localStorage:{getItem:k=>values.get(k),setItem:(k,v)=>values.set(k,v)}});
 let offline=true;
 const request=async(path,o)=>{
  calls.push({path,owner:o.headers['X-Ekart-Run-Owner'],data:JSON.parse(o.body)});
  if(offline)throw Error('offline');return {best:JSON.parse(o.body).time_ms,improved:true};
 };
 let rank=window.EkartStableRank.create({request,report:r=>reports.push(r.status)});
 assert.equal(rank.stage(data),false);
 await rank.profile({signedIn:true,syncKey:A});
 rank.stage(data);rank.stage({...data,time_ms:27000});rank.stage({...data,time_ms:24000,kind:'race'});
 await new Promise(resolve=>setImmediate(resolve));
 assert.deepEqual(reports,['pending']);
 assert.equal(JSON.parse([...values.values()][0])[0].data.time_ms,24000);
 offline=false;rank=window.EkartStableRank.create({request,report:r=>reports.push(r.status)});
 await rank.profile({signedIn:true,syncKey:B});assert.equal(calls.length,1);
 await rank.profile({signedIn:true,syncKey:A});assert.equal(calls.length,2);
 assert.equal(calls[1].owner,A);assert.equal(calls[1].data.time_ms,24000);
 rank.stage(data);await rank.flush();assert.equal(calls.length,2);
 assert.deepEqual(JSON.parse([...values.values()][0]),[]);
 assert.deepEqual(reports,['pending','saved']);
});
test('completed race hook counts any live format on stable physics without bypassing classic rules',()=>{
 const script=html.slice(html.indexOf('function stageRankedLap'),html.indexOf('function recentLapData'));
 const calls=[],button={},store=new Map();
 const c=vm.createContext({limiterDisabled:()=>false,$:()=>button,URLSearchParams,window:{EkartTelemetry:{rankLap:d=>calls.push(JSON.parse(JSON.stringify(d)))}},localStorage:{getItem:k=>store.get(k),setItem:(k,v)=>store.set(k,v)}});
 vm.runInContext(script+`
 let state='go',demo=null,lensEdit=false,gripModel='stable',motor={hp:6},dir=1,isKazan=false,contactMode=false,race=false,cut=1,penalty=2,conditions={startHeat:55,trackGrip:92};
 const kirovPowerRevision=()=>false,startSequence={result:()=>null};
 stageRankedLap(29);race=true;stageRankedLap(28);contactMode=true;isKazan=true;dir=-1;motor.hp=9;stageRankedLap(46);
 demo={};stageRankedLap(22);demo=null;state='replay';stageRankedLap(22);
 state='go';gripModel='classic';stageRankedLap(24);
 contactMode=false;isKazan=false;cut=penalty=0;conditions={startHeat:22,trackGrip:100};stageRankedLap(24);
 `,c);
 assert.deepEqual(calls.map(x=>[x.kind,x.track,x.direction,x.mode,x.time_ms]),[['solo','kirov','reverse','rental',29000],['race','kirov','reverse','rental',28000],['contact','kazan-v2','forward','sport',46000]]);
 assert.match(store.get('ek-ranked-pending-v1'),/24000/);
});
