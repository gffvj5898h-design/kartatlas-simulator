/* Local measured timing sectors. No ranking or network protocol changes. */
((root)=>{
'use strict';
const CAP=600,PACE_PARTS=12,wrap=(i,n)=>(i%n+n)%n;
const finite=Number.isFinite,zeroTiny=v=>Math.abs(v)<1e-8?0:v;
function geometry(route,dir){
 if(!Array.isArray(route)||route.length<30||![1,-1].includes(dir))return null;
 const n=route.length,points=Array.from({length:n},(_,i)=>route[wrap(i*dir,n)]),dist=[0];
 for(let i=0;i<n;i++){
  const a=points[i],b=points[(i+1)%n],m=Math.hypot(b[0]-a[0],b[1]-a[1],(b[2]??0)-(a[2]??0));
  if(!finite(m)||m<=0)return null;dist.push(dist[i]+m);
 }
 const length=dist[n],paceBounds=[0];
 for(let s=1;s<PACE_PARTS;s++){const target=length*s/PACE_PARTS;let i=1;while(dist[i]<target)i++;paceBounds.push(i-1+(target-dist[i-1])/(dist[i]-dist[i-1]));}
 paceBounds.push(n);const bounds=[0,paceBounds[4],paceBounds[8],n];return {n,length,bounds,paceBounds};
}
function begin(route,dir,p=0,cut=0){
 const g=geometry(route,dir);
 if(!g||!Number.isInteger(p)||p>0||p< -300||!Number.isInteger(cut)||cut<0)return null;
 const {paceBounds,...base}=g;
 return {version:1,dir,...base,marks:[],last:[0,p,cut],initialCut:cut,falseStart:false,pace:{bounds:paceBounds,marks:[]}};
}
function tick(log,t,p,cut,falseStart=false){
 if(!log||log.invalid||log.marks.length>=CAP)return;
 if(!finite(t)||t<log.last[0]||!Number.isInteger(p)||p<log.last[1]-13||p>log.last[1]+13||!Number.isInteger(cut)||cut<log.last[2]){
  log.invalid=true;return;
 }
 if(falseStart)log.falseStart=true;
 // Independent, optional twelve-split timer. If one controller tick skips more
 // than one split, do not invent sub-tick crossing times.
 const pace=log.pace;
 if(pace&&!pace.invalid&&pace.marks.length<CAP*4){
  const i=pace.marks.length,target=Math.floor(i/PACE_PARTS)*log.n+pace.bounds[i%PACE_PARTS+1];
  if(p>=target&&log.last[1]<target){
   const next=Math.floor((i+1)/PACE_PARTS)*log.n+pace.bounds[(i+1)%PACE_PARTS+1];
   if(p>=next||t<=(pace.marks.at(-1)?.[1]??0))pace.invalid=true;
   else pace.marks.push([i+1,t,cut]);
  }
 }
 const index=log.marks.length,lap=Math.floor(index/3),target=lap*log.n+log.bounds[index%3+1];
 // Store the actual controller tick crossing, not an interpolation of telemetry
 // points, and never time the same boundary a second time after reversing.
 if(p>=target&&log.last[1]<target){
  if(t<= (log.marks.at(-1)?.[1]??0)){log.invalid=true;return;}
  log.marks.push([index+1,t,cut]);
 }
 log.last[0]=t;log.last[1]=p;log.last[2]=cut;
}
function snapshot(log){
 return log?{...log,bounds:log.bounds.slice(),marks:log.marks.map(m=>m.slice()),last:log.last.slice(),...(log.pace?{pace:{...log.pace,bounds:log.pace.bounds.slice(),marks:log.pace.marks.map(m=>m.slice())}}:{})}:null;
}
function valid(log){
 if(!log||log.version!==1||log.invalid||![1,-1].includes(log.dir)||!Number.isInteger(log.n)||log.n<30||log.n>10000||!finite(log.length)||log.length<=0||!Array.isArray(log.bounds)||log.bounds.length!==4||!log.bounds.every(finite)||log.bounds[0]!==0||log.bounds[3]!==log.n||!(log.bounds[0]<log.bounds[1]&&log.bounds[1]<log.bounds[2]&&log.bounds[2]<log.bounds[3])||!Number.isInteger(log.initialCut)||log.initialCut<0||typeof log.falseStart!=='boolean'||!Array.isArray(log.marks)||log.marks.length>CAP||!Array.isArray(log.last)||log.last.length!==3||!log.last.every(finite)||log.last[0]<0||!Number.isInteger(log.last[1])||!Number.isInteger(log.last[2]))return false;
 let prevT=0,prevCut=log.initialCut;
 for(const [i,m] of log.marks.entries()){
  if(!Array.isArray(m)||m.length!==3||m[0]!==i+1||!finite(m[1])||m[1]<=prevT||!Number.isInteger(m[2])||m[2]<prevCut)return false;
  prevT=m[1];prevCut=m[2];
 }
 return log.last[0]>=prevT&&log.last[2]>=prevCut;
}
function view(log,lap){
 if(!valid(log)||!Number.isInteger(lap)||lap<1||lap>200)return null;
 const offset=(lap-1)*3,prev=offset?log.marks[offset-1]:[0,0,log.initialCut];
 if(!prev||prev[1]>log.last[0])return null;
 const marks=log.marks.slice(offset,offset+3),full=marks.length===3,last=full?marks[2]:[0,log.last[0],log.last[2]];
 if(!full&&!marks.length&&last[1]<=prev[1])return null;
 const clean=last[2]===prev[2]&&!(lap===1&&log.falseStart);
 const rows=[];let start=prev[1];
 for(let i=0;i<3;i++){
  const m=marks[i];
  if(m){rows.push({sector:i+1,start,end:m[1],seconds:m[1]-start,complete:true,delta:null});start=m[1];}
  else if(i===marks.length&&last[1]>start)rows.push({sector:i+1,start,end:last[1],seconds:last[1]-start,complete:false,delta:null});
  else rows.push({sector:i+1,start:null,end:null,seconds:null,complete:false,delta:null});
 }
 // First lap may start from a grid behind the line. Never compare with a
 // flying lap; compare only with the immediately previous clean flying lap.
 let compared=null;
 if(lap>=3&&clean){
  const before=log.marks[offset-4],prior=log.marks.slice(offset-3,offset);
  if(before&&prior.length===3&&prior[2][2]===before[2]){
   compared=lap-1;for(let i=0;i<3;i++)if(rows[i].complete)rows[i].delta=rows[i].seconds-(prior[i][1]-(i?prior[i-1][1]:before[1]));
  }
 }
 return {lap,full,clean,compared,length:log.length,rows};
}
function validPace(log){
 if(!valid(log))return false;
 const p=log.pace;
 if(!p||p.invalid||!Array.isArray(p.bounds)||p.bounds.length!==PACE_PARTS+1||p.bounds[0]!==0||p.bounds[PACE_PARTS]!==log.n||p.bounds.some((v,i)=>!finite(v)||(i>0&&v<=p.bounds[i-1]))||p.bounds[4]!==log.bounds[1]||p.bounds[8]!==log.bounds[2]||!Array.isArray(p.marks)||p.marks.length>CAP*4)return false;
 let prevT=0,prevCut=log.initialCut;
 for(const [i,m] of p.marks.entries()){
  if(!Array.isArray(m)||m.length!==3||m[0]!==i+1||!finite(m[1])||m[1]<=prevT||!Number.isInteger(m[2])||m[2]<prevCut)return false;
  if((i+1)%4===0){const s=log.marks[(i+1)/4-1];if(!s||s[1]!==m[1]||s[2]!==m[2])return false;}
  prevT=m[1];prevCut=m[2];
 }
 return Math.floor(p.marks.length/4)===log.marks.length&&log.last[0]>=prevT&&log.last[2]>=prevCut;
}
function paceView(log,lap){
 if(!validPace(log)||!Number.isInteger(lap)||lap<2||lap>200)return null;
 const marks=log.pace.marks,offset=(lap-1)*PACE_PARTS,base=marks[offset-1];
 if(!base)return null;
 const selected=marks.slice(offset,offset+PACE_PARTS);
 // Only a clean flying lap against the fastest previous complete clean flying
 // lap in THIS run. Never compare a start-grid lap or an invalid current lap.
 if((selected.length===PACE_PARTS?selected.at(-1)[2]:log.last[2])!==base[2])return null;
 let best=null,ref=0;
 for(let n=2;n<lap;n++){
  const start=marks[(n-1)*PACE_PARTS-1],end=marks[n*PACE_PARTS-1];
  if(!start||!end||start[2]!==end[2])continue;
  const seconds=end[1]-start[1];
  if(!best||seconds<best.seconds){best={seconds,start:start[1],offset:(n-1)*PACE_PARTS};ref=n;}
 }
 if(!best||!selected.length)return null;
 const parts=selected.map((m,i)=>{
  const prior=marks[best.offset+i],start=i?selected[i-1][1]:base[1],priorStart=i?marks[best.offset+i-1][1]:best.start;
  return {part:i+1,start,end:m[1],referenceStart:priorStart,referenceEnd:prior[1],seconds:m[1]-start,delta:zeroTiny((m[1]-start)-(prior[1]-priorStart)),cumulative:zeroTiny((m[1]-base[1])-(prior[1]-best.start))};
 });
 const worst=parts.reduce((a,b)=>a.delta>=b.delta?a:b);
 return {lap,ref,referenceSeconds:best.seconds,full:selected.length===PACE_PARTS,partLength:log.length/PACE_PARTS,parts,worst:worst.delta>0?worst:null};
}
// Local, observed input comparison at the SAME directed track interval.
// Timing comes from the controller marks; speed and inputs from ~30Hz samples.
// Never infer why a driver lost time, interpolate across a reset, or extend
// a missing endpoint. Recorded effective input levels (0–100%) are held
// between samples; active time and mean command are distinct quantities.
const SAMPLE_GAP=.12,EPS=1e-7;
function sampleWindow(rows,start,end){
 if(!finite(start)||!finite(end)||end-start<.05||rows.length<2||rows[0][0]>start+.00051||rows.at(-1)[0]<end-.00051)return null;
 // Telemetry timestamps are rounded to 1 ms; tolerate at most half a
 // millisecond at the ends, clip to available samples and do not extrapolate.
 start=Math.max(start,rows[0][0]);end=Math.min(end,rows.at(-1)[0]);
 let lo=0,hi=rows.length-1;
 while(lo<hi){const m=Math.ceil((lo+hi)/2);if(rows[m][0]<=start+EPS)lo=m;else hi=m-1;}
 let i=lo,entry=null,exit=null,dt=0,speed=0,gas=0,brake=0,gasIntegral=0,brakeIntegral=0,coast=0,both=0,distance=0,min=Infinity,max=0;
 const cut=rows[i][8];
 for(;i<rows.length-1&&rows[i][0]<end-EPS;i++){
  const a=rows[i],b=rows[i+1],gap=b[0]-a[0],left=Math.max(a[0],start),right=Math.min(b[0],end);
  if(right-left<=EPS)continue;
  if(gap<=0||gap>SAMPLE_GAP+EPS||a[8]!==cut||b[8]!==cut)return null;
  const u=(left-a[0])/gap,v=(right-a[0])/gap,w=right-left;
  const A=a[3]+(b[3]-a[3])*u,B=a[3]+(b[3]-a[3])*v;
  if(entry===null)entry=A;exit=B;dt+=w;speed+=(A+B)/2*w;
  min=Math.min(min,A,B);max=Math.max(max,A,B);
  distance+=Math.hypot(b[1]-a[1],b[2]-a[2])*(v-u);
  if(a[4]>0)gas+=w;if(a[5]>0)brake+=w;
  gasIntegral+=a[4]*w;brakeIntegral+=a[5]*w;
  if(!a[4]&&!a[5])coast+=w;if(a[4]>0&&a[5]>0)both+=w;
 }
 if(entry===null||Math.abs(dt-(end-start))>.001)return null;
 return {entry,exit,average:speed/dt,min,max,distance,gas,brake,gasMean:gasIntegral/dt,brakeMean:brakeIntegral/dt,coast,both,duration:dt};
}
function telemetryValid(rows){
 if(!Array.isArray(rows)||rows.length<2||rows.length>18000)return false;
 return rows.every((p,i)=>Array.isArray(p)&&p.length===9&&p.every(finite)&&p[0]>=0&&(!i||p[0]>=rows[i-1][0])&&p[3]>=0&&p[3]<=250&&p[4]>=0&&p[4]<=100&&p[5]>=0&&p[5]<=100&&Number.isInteger(p[7])&&p[7]>=1&&Number.isInteger(p[8])&&p[8]>=0);
}
function coaching(log,rows,lap){
 const pace=paceView(log,lap);
 if(!pace||!telemetryValid(rows))return null;
 const compare=pace.parts.filter(p=>p.delta>=.05).sort((a,b)=>b.delta-a.delta||a.part-b.part).slice(0,3);
 const parts=compare.map(p=>{
  const current=sampleWindow(rows,p.start,p.end),reference=sampleWindow(rows,p.referenceStart,p.referenceEnd);
  if(!current||!reference)return {...p,current:null,reference:null,check:'missing'};
  // A descriptive hint, not a causal diagnosis: select largest noteworthy
  // difference from the observed input/speed values with conservative thresholds.
  const exit=current.exit-reference.exit,entry=current.entry-reference.entry;
  // Compare pedal time shares, not absolute seconds alone: a slower
  // traversal lasts longer even with unchanged relative pedal use.
  const share=key=>100*(current[key]/current.duration-reference[key]/reference.duration);
  const candidates=[
   ['exit',-exit/1.5],['entry',-entry/1.5],['brake',Math.max(share('brake'),current.brakeMean-reference.brakeMean)/6],['coast',share('coast')/8],['gas',Math.max(-share('gas'),reference.gasMean-current.gasMean)/8]
  ].filter(x=>x[1]>=1).sort((a,b)=>b[1]-a[1]);
  return {...p,current,reference,check:candidates[0]?.[0]??'line'};
 });
 return {lap,ref:pace.ref,referenceSeconds:pace.referenceSeconds,full:pace.full,parts,partLength:pace.partLength};
}
function latestPace(log,lap){
 if(!Number.isInteger(lap)||lap<3)return null;
 // At finish, the last frame can already carry the number of the next lap.
 // Find the latest recorded comparable split, not an empty next lap.
 for(let n=Math.min(200,lap);n>=3;n--){const v=paceView(log,n);if(v)return v;}
 return null;
}
// Whole recorded run: only complete flying laps with no return/reset.
// This is an analytical lower bound from observed split times, never a lap
// record or a prediction: the best sections might not be jointly achievable.
function sessionPace(log){
 if(!validPace(log))return null;
 const marks=log.pace.marks,completed=Math.floor(marks.length/PACE_PARTS),laps=[],parts=Array(PACE_PARTS).fill(null);
 let excluded=0;
 for(let lap=2;lap<=completed;lap++){
  const offset=(lap-1)*PACE_PARTS,start=marks[offset-1],end=marks[offset+PACE_PARTS-1];
  if(end[2]!==start[2]){excluded++;continue;}
  const entry={lap,start:start[1],end:end[1],seconds:end[1]-start[1]};
  laps.push(entry);
  for(let i=0;i<PACE_PARTS;i++){
   const a=marks[offset+i-1],b=marks[offset+i],seconds=b[1]-a[1];
   if(!parts[i]||seconds<parts[i].seconds-1e-8)parts[i]={part:i+1,lap,start:a[1],end:b[1],seconds};
  }
 }
 if(!laps.length)return null;
 const sorted=laps.slice().sort((a,b)=>a.seconds-b.seconds||a.lap-b.lap);
 const best=sorted[0],slowest=sorted.at(-1),middle=(sorted.length-1)/2;
 const median=(sorted[Math.floor(middle)].seconds+sorted[Math.ceil(middle)].seconds)/2;
 const ideal=parts.reduce((sum,p)=>sum+p.seconds,0);
 const spread=zeroTiny(slowest.seconds-best.seconds),potential=Math.max(0,zeroTiny(best.seconds-ideal));
 return {laps,best,median,spread,ideal,potential,parts,excluded,completed};
}
// Compare two complete, same-session flying laps. Use the exact timing
// marks and clipped recorded XY samples; exclude reset/gap/missing endpoints.
// Samples are projected to the map, never matched by invented GPS progress.
function clippedTrace(rows,start,end,cut){
 const stats=sampleWindow(rows,start,end);if(!stats)return null;
 const first=Math.max(start,rows[0][0]),last=Math.min(end,rows.at(-1)[0]),segments=[];
 for(let i=1;i<rows.length;i++){
  const a=rows[i-1],b=rows[i],lo=Math.max(first,a[0]),hi=Math.min(last,b[0]);
  if(hi-lo<=EPS)continue;
  const gap=b[0]-a[0];if(gap<=0||gap>SAMPLE_GAP+EPS||a[8]!==cut||b[8]!==cut)return null;
  const point=t=>{const f=(t-a[0])/gap;return [a[1]+(b[1]-a[1])*f,a[2]+(b[2]-a[2])*f];};
  segments.push({from:point(lo),to:point(hi),brake:a[5]>0});
 }
 return segments.length?{segments,stats}:null;
}
function comparisonLaps(log){
 return (sessionPace(log)?.laps??[]).map(x=>({...x}));
}
function compareTraces(log,rows,lap,reference){
 if(!telemetryValid(rows)||!Number.isInteger(lap)||!Number.isInteger(reference)||lap===reference)return null;
 const laps=comparisonLaps(log),a=laps.find(x=>x.lap===lap),b=laps.find(x=>x.lap===reference);
 if(!a||!b)return null;
 const marks=log.pace.marks,cut=n=>marks[(n-1)*PACE_PARTS-1][2];
 const current=clippedTrace(rows,a.start,a.end,cut(lap)),prior=clippedTrace(rows,b.start,b.end,cut(reference));
 if(!current||!prior)return null;
 const splits=Array.from({length:PACE_PARTS},(_,i)=>{
  const at=(n,j)=>marks[(n-1)*PACE_PARTS-1+j][1];
  return {part:i+1,delta:zeroTiny((at(lap,i+1)-at(lap,i))-(at(reference,i+1)-at(reference,i))),cumulative:zeroTiny((at(lap,i+1)-a.start)-(at(reference,i+1)-b.start))};
 });
 return {lap,reference,seconds:a.seconds,referenceSeconds:b.seconds,delta:zeroTiny(a.seconds-b.seconds),current,prior,splits};
}
function markers(route,log){
 if(!valid(log)||!Array.isArray(route)||route.length!==log.n)return [];
 const g=geometry(route,log.dir);
 if(!g||Math.abs(g.length-log.length)>.001||g.bounds.some((v,i)=>Math.abs(v-log.bounds[i])>.001))return [];
 return log.bounds.slice(0,3).map((b,i)=>{
  const k=Math.floor(b),u=b-k,n=log.n,a=route[wrap(k*log.dir,n)],c=route[wrap((k+1)*log.dir,n)];
  const dx=c[0]-a[0],dz=c[1]-a[1],d=Math.hypot(dx,dz)||1;
  return {sector:i+1,x:a[0]+u*dx,z:a[1]+u*dz,nx:-dz/d,nz:dx/d};
 });
}
root.EkartSectors={geometry,begin,tick,snapshot,valid,view,paceView,validPace,markers,coaching,latestPace,sessionPace,comparisonLaps,compareTraces};
})(typeof window==='undefined'?globalThis:window);
