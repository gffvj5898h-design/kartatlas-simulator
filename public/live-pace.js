/* Local, measured live lap delta. First crossing of the same directed
 * distance stations, using controller time, never predicted lap time. */
((root)=>{
'use strict';
const finite=Number.isFinite,wrap=(i,n)=>(i%n+n)%n;
function stations(route,dir){
 if(!Array.isArray(route)||route.length<30||route.length>10000||![1,-1].includes(dir))return null;
 const n=route.length,dist=[0];
 for(let i=0;i<n;i++){
  const a=route[wrap(i*dir,n)],b=route[wrap((i+1)*dir,n)];
  if(!a||!b)return null;
  const d=Math.hypot(b[0]-a[0],b[1]-a[1],(b[2]??0)-(a[2]??0));
  if(!finite(d)||d<=0)return null;dist.push(dist[i]+d);
 }
 const length=dist[n],count=Math.min(48,Math.floor(n/4)),bounds=[0];let k=1;
 for(let j=1;j<count;j++){
  const target=length*j/count;while(dist[k]<target)k++;
  const b=Math.ceil(k-1+(target-dist[k-1])/(dist[k]-dist[k-1])-1e-9);
  // Timing uses the first controller tick reaching this route position.
  // Distinct stations must not share the same integer progress index.
  if(b<=bounds.at(-1)||b>=n)return null;
  bounds.push(b);
 }
 bounds.push(n);return {n,length,count,bounds};
}
function begin(route,dir,p=0,cut=0){
 const g=stations(route,dir);
 if(!g||!Number.isInteger(p)||p>0||p< -300||!Number.isInteger(cut)||cut<0)return null;
 return {...g,lap:1,start:0,station:0,lastT:0,lastP:p,maxP:p,lastCut:cut,dirty:false,points:[],best:null,disabled:false,ghostRows:[],ghostValid:true};
}
// Up to 20 Hz of measured coordinates, plus exact lap endpoints.
// A missing pose or large time gap invalidates only the ghost, never the timing.
const validPose=pose=>Array.isArray(pose)&&(pose.length===2||pose.length===4)&&pose.every(finite);
function ghostSample(s,t,pose,force=false){
 if(!s.ghostValid||s.dirty)return;
 if(!validPose(pose)){s.ghostValid=false;s.ghostRows=[];return;}
 const elapsed=t-s.start,rows=s.ghostRows,last=rows.at(-1);
 if(!last||last.length!==pose.length+1||elapsed<0||elapsed-last[0]>.25||rows.length>=6001){s.ghostValid=false;s.ghostRows=[];return;}
 if(elapsed===last[0]){if(force)rows[rows.length-1]=[elapsed,...pose];return;}
 if(force||elapsed-last[0]>=.05)rows.push([elapsed,...pose]);
}
function ghostAt(s){
 if(!s||s.disabled||s.dirty||s.lap<3||!s.best?.ghost?.length)return null;
 const rows=s.best.ghost,t=Math.min(s.best.seconds,Math.max(0,s.lastT-s.start));
 let lo=0,hi=rows.length-1;
 while(hi-lo>1){let mid=(lo+hi)>>1;if(rows[mid][0]<=t)lo=mid;else hi=mid;}
 const a=rows[lo],b=rows[hi],f=Math.min(1,Math.max(0,(t-a[0])/(b[0]-a[0])));
 const g={x:a[1]+(b[1]-a[1])*f,z:a[2]+(b[2]-a[2])*f,lap:s.best.lap,finished:s.lastT-s.start>=s.best.seconds};
 if(a.length===5&&b.length===5){const d=b[3]-a[3];g.a=a[3]+Math.atan2(Math.sin(d),Math.cos(d))*f;g.y=a[4]+(b[4]-a[4])*f;}
 return g;
}
function tick(s,t,p,cut,blocked=false,pose=null){
 if(!s||s.disabled)return null;
 if(blocked||!finite(t)||t<s.lastT||!Number.isInteger(p)||Math.abs(p-s.lastP)>13||!Number.isInteger(cut)||cut<s.lastCut){
  s.disabled=true;s.best=null;s.ghostRows=[];return {kind:'disabled'};
 }
 let event=null;
 if(cut!==s.lastCut||p<s.maxP-3){
  if(!s.dirty)event={kind:'dirty',lap:s.lap};
  s.dirty=true;
 }
 s.lastT=t;s.lastP=p;s.lastCut=cut;s.maxP=Math.max(s.maxP,p);
 const base=(s.lap-1)*s.n;
 let target=base+s.bounds[s.station+1];
 if(p<target){if(s.lap>=2)ghostSample(s,t,pose);return event;}
 let next=s.station+1;
 while(next<s.count&&p>=base+s.bounds[next+1])next++;
 // A jump over two stations gives no independent measurement at either.
 // Drop the lap, without making up intermediate crossing times.
 if(next!==s.station+1||t<=s.start||(s.points.length&&t-s.start<=s.points.at(-1))){
  if(!s.dirty)event={kind:'dirty',lap:s.lap};
  s.dirty=true;
 }
 s.station=next;
 const elapsed=t-s.start;
 if(s.lap>=2)ghostSample(s,t,pose,next===s.count);
 if(!s.dirty)s.points.push(elapsed);
 if(!s.dirty&&s.lap>=3&&s.best&&s.points.length===next){
  event={kind:'delta',lap:s.lap,station:next,count:s.count,referenceLap:s.best.lap,referenceSeconds:s.best.seconds,delta:elapsed-s.best.points[next-1]};
 }
 if(next===s.count){
  const valid=s.lap>=2&&!s.dirty&&s.points.length===s.count;
  if(valid&&(!s.best||elapsed<s.best.seconds)){
   s.best={lap:s.lap,seconds:elapsed,points:s.points.slice(),ghost:s.ghostValid&&s.ghostRows.length>=2?s.ghostRows:null};
   if(!event||event.kind!=='delta')event={kind:'reference',referenceLap:s.lap,referenceSeconds:elapsed};
  }else if(!event||event.kind==='dirty')event={kind:s.best?'ready':'waiting',referenceLap:s.best?.lap};
  s.lap++;s.start=t;s.station=0;s.points=[];s.dirty=false;s.maxP=p;
  s.ghostValid=validPose(pose);
  s.ghostRows=s.ghostValid?[[0,...pose]]:[];
 }
 return event;
}
// Do not render a world ghost over the real driver; no fake pose is inferred.
function worldVisible(g,x,z,y){return !!g&&[g.x,g.z,g.a,g.y,x,z,y].every(finite)&&Math.hypot(g.x-x,g.z-z)<28&&(Math.hypot(g.x-x,g.z-z)>1.65||Math.abs(g.y-y)>.8);}
root.EkartLivePace={stations,begin,tick,ghostAt,worldVisible};
})(typeof window==='undefined'?globalThis:window);
