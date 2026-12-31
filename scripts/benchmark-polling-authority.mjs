import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {buildStatic} from '../relay/polling-prototype/build-static.mjs';
import {exportRoom,restoreRoom} from '../relay/polling-prototype/checkpoint.mjs';
const dir=mkdtempSync(join(tmpdir(),'ekart-poll-bench-'));
try{
const made=buildStatic(join(dir,'fast')),baseline=buildStatic(join(dir,'baseline'),{optimized:false});
const {AuthorityRoom}=await import(pathToFileURL(made.portable).href);
const {createKart}=await import(pathToFileURL(made.physics).href);
const {AuthorityRoom:SlowRoom}=await import(pathToFileURL(baseline.portable).href);
const {createKart:slowKart}=await import(pathToFileURL(baseline.physics).href);
const all=process.argv.includes('--all');
const configs=all?[{track:'kirov'},{track:'kazan-v3',layout_revision:'wide',kartId:'kazan-sport'},{track:'shikana'},{track:'paris'}]:[{track:'kirov'}];
const intervals=all?[17,33,100,200,500]:[100,200,500],samples=all?100:200;
async function scenario(config){
const a=new AuthorityRoom({hp:9,dir:1,physics:'fidelity-v1',initial:{soc:50,remaining:70},...config});
const drivers=[];
for(let i=0;i<6;i++)drivers.push(await a.join('Driver '+i,100+i,null,true));
for(const p of drivers)await a.setReady(p.token,p.lease,true,110);
const g=(await a.start(drivers[0].token,drivers[0].lease,120)).startAt;
for(let i=0;i<30;i++){
 const now=g+i*100;
 for(const p of drivers)await a.input(p.token,p.lease,{seq:i,gas:true,brake:false,steer:0,reverse:false},now);
}
const cp=JSON.stringify(exportRoom(a));
const report={config,checkpointBytes:Buffer.byteLength(cp),runtime:process.version,measurements:[]};
for(const interval of intervals){
 const variants=[{name:'baseline',room:SlowRoom,kart:slowKart,cpu:[],wall:[]},{name:'fast',room:AuthorityRoom,kart:createKart,cpu:[],wall:[]}];
 for(let i=0;i<samples;i++){
  // Alternate execution order to reduce systematic warm-up/host drift.
  const order=i%2?variants.slice().reverse():variants,checks={};
  for(const v of order){
   const c=process.cpuUsage(),start=performance.now();
   const b=restoreRoom(JSON.parse(cp),v.room,v.kart);
   await b.input(drivers[0].token,drivers[0].lease,{seq:30,gas:true,brake:false,steer:0,reverse:false},b.now+interval);
   const x=JSON.stringify(exportRoom(b));checks[v.name]=x;
   let u=process.cpuUsage(c);
   v.cpu.push((u.user+u.system)/1000);v.wall.push(performance.now()-start);
  }
  if(checks.fast!==checks.baseline)throw Error('physics drift in benchmark');
 }
 function stats(v){v.sort((a,b)=>a-b);return {p50:v[Math.floor(v.length*.5)],p95:v[Math.floor(v.length*.95)],max:v.at(-1)}}
 report.measurements.push({interval,variants:variants.map(v=>({name:v.name,cpu:stats(v.cpu.slice(20)),wall:stats(v.wall.slice(20))}))});
}
return report;
}
const results=[];
for(const config of configs)results.push(await scenario(config));
const report=all?{samplesPerVariant:samples,warmupDropped:20,results}:results[0];
console.log(JSON.stringify(report,null,2))

}finally{rmSync(dir,{recursive:true,force:true});}
