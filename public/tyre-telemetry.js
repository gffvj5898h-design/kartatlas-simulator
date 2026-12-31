/* Local sampled diagnostics of the actual two-mass tyre simulation. */
((root)=>{
'use strict';
const round=x=>Math.round(x*1000)/1000;
const log=()=>({version:1,samples:[],laps:[]});
function row(t,f,r){return [t,f.temp,r.temp,f.core,r.core,100*(1-f.wear),100*(1-r.wear)].map(round)}
const validRow=r=>Array.isArray(r)&&r.length===7&&r.every(Number.isFinite)&&r[0]>=0&&r[0]<=1200&&r.slice(1,5).every(v=>v>=22&&v<=108)&&r.slice(5).every(v=>v>=0&&v<=100);
function sample(l,t,f,r){
 if(!l||!f||!r)return false;
 const a=row(t,f,r),s=l.samples,b=s.at(-1);
 if(!validRow(a)||!b&&a[0]!==0||b&&(a[0]<b[0]||a[5]>b[5]||a[6]>b[6]))return false;
 if(b&&a[0]===b[0]){if(l.laps.at(-1)?.[1]!==a[0])s[s.length-1]=a;return true}
 if(s.length>=1200)return false;s.push(a);return true;
}
function mark(l,n,t){
 const a=l?.samples.at(-1),b=l?.laps.at(-1);
 if(!a||!Number.isInteger(n)||n!==(b?.[0]??0)+1||a[0]!==round(t)||a[0]<=(b?.[1]??0)||l.laps.length>=200)return false;
 l.laps.push([n,a[0]]);return true;
}
function valid(l){
 if(l?.version!==1||!Array.isArray(l.samples)||!l.samples.length||l.samples.length>1200||!Array.isArray(l.laps)||l.laps.length>200)return false;
 const s=l.samples;
 if(!validRow(s[0])||s[0][0]!==0||!s.every((a,i)=>validRow(a)&&(!i||a[0]>s[i-1][0]&&a[5]<=s[i-1][5]&&a[6]<=s[i-1][6])))return false;
 const times=new Set(s.map(a=>a[0]));
 return l.laps.every((a,i)=>Array.isArray(a)&&a.length===2&&a[0]===i+1&&a[1]>(i?l.laps[i-1][1]:0)&&times.has(a[1]));
}
function at(s,t){
 if(!s?.length||!Number.isFinite(t)||t<s[0][0])return null;
 let lo=0,hi=s.length-1;while(lo<hi){const m=Math.ceil((lo+hi)/2);if(s[m][0]<=t)lo=m;else hi=m-1}return s[lo];
}
function view(l,selected='all'){
 if(!valid(l))return null;
 const n=selected==='all'?0:Number(selected);
 if(!Number.isInteger(n)||n<0||n>l.laps.length+1)return null;
 const start=n>1?l.laps[n-2][1]:0,end=n&&n<=l.laps.length?l.laps[n-1][1]:l.samples.at(-1)[0];
 const points=l.samples.filter(a=>a[0]>=start&&a[0]<=end);
 if(!points.length)return null;
 const first=points[0],last=points.at(-1);
 const axle=(t,c,w)=>({treadStart:first[t],treadEnd:last[t],treadMin:Math.min(...points.map(a=>a[t])),treadMax:Math.max(...points.map(a=>a[t])),coreEnd:last[c],wear:round(first[w]-last[w]),remaining:last[w]});
 return {start,end,complete:n>0&&n<=l.laps.length,points,front:axle(1,3,5),rear:axle(2,4,6)};
}
function snapshot(l){return {version:1,samples:l.samples.map(a=>a.slice()),laps:l.laps.map(a=>a.slice())}}
root.EkartTyreTelemetry=Object.freeze({log,row,sample,mark,valid,at,view,snapshot});
})(typeof window==='undefined'?globalThis:window);
