/** Deterministic CPU-only render-query microbenchmark on exported actual scene. */
import vm from 'node:vm';
import {readFileSync as read} from 'node:fs';
import {performance} from 'node:perf_hooks';
const base=read(process.argv[2],'utf8'),next=read(process.argv[3],'utf8');
const {neon,mirrorBars,route}=JSON.parse(read(process.argv[4],'utf8'));
const get=(h,a,b)=>h.slice(h.indexOf(a),h.indexOf(b,h.indexOf(a)));
const old=vm.createContext({neon,mirrorBars,performance,route});
vm.runInContext('const max=Math.max,clamp=(n,a,b)=>Math.max(a,Math.min(b,n));'+get(base,'function localNeon(','function draw(m,'),old);
const cur=vm.createContext({neon,mirrorBars,performance,route});
vm.runInContext('const max=Math.max,clamp=(n,a,b)=>Math.max(a,Math.min(b,n));'+get(next,'const neonTiles=new Map()','function draw(m,'),cur);
const points=route.flatMap(([x,z],i)=>[[x,z,0],[x-.4,z+.5,0],[x+.6,z-.52,0],[x+.25,z+.15,.04]]);
function verify(c){return vm.runInContext('({localNeon,closestKartStrips})',c)}
const a=verify(old),b=verify(cur);
let nCandidates=0,sCandidates=0;
const nc=vm.runInContext('neonCandidates',cur),sc=vm.runInContext('stripCandidates',cur);
for(const [x,z,y] of points){
 if(a.localNeon(x,z).some((p,i)=>p!==b.localNeon(x,z)[i])||a.closestKartStrips(x,z,y).some((p,i)=>p!==b.closestKartStrips(x,z,y)[i]))throw Error('Different light selection');
 nCandidates+=nc(x,z).length;sCandidates+=sc(x,z,y).length;
}
function bench(c){
 c.points=points;
 return vm.runInContext(`
 (()=>{let total=0;const start=performance.now();for(let i=0;i<8;i++)for(const [x,z,y] of points){const a=localNeon(x,z),b=closestKartStrips(x,z,y);total+= +(a[0]!=null)+ +(b[0]!=null)}return {ms:performance.now()-start,total}})()
 `,c);
}
bench(old);bench(cur);
const oldMs=[],newMs=[];
for(let i=0;i<5;i++){if(i%2){newMs.push(bench(cur).ms);oldMs.push(bench(old).ms)}else{oldMs.push(bench(old).ms);newMs.push(bench(cur).ms)}}
const median=a=>a.slice().sort((a,b)=>a-b)[Math.floor(a.length/2)];
console.log(JSON.stringify({queries:points.length*8,verifiedPoints:points.length,neonTotal:neon.length,meanNeonCandidates:nCandidates/points.length,stripTotal:mirrorBars.length,meanStripCandidates:sCandidates/points.length,oldMs,newMs,oldMedianMs:median(oldMs),newMedianMs:median(newMs),speedup:median(oldMs)/median(newMs)},null,2));
