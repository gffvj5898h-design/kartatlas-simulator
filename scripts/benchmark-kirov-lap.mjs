/** Offline rigid-body diagnostic only. Never submits a score or changes game physics.
 * The controller uses route preview and ordinary discrete pedals/analog steering.
 */
import {getTrack,createKart,DT} from '../relay/kirov-physics.mjs';
import {pathToFileURL} from 'node:url';
import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
const clamp=(v,l,h)=>Math.max(l,Math.min(h,v)),diff=a=>Math.atan2(Math.sin(a),Math.cos(a));
const q=getTrack('kirov');
const len=q.route.reduce((n,p,i)=>n+Math.hypot(p[0]-q.at(i+1)[0],p[1]-q.at(i+1)[1]),0);
const kappa=(p,d)=>Math.abs(diff(q.theta((p+9)*d,d)-q.theta((p-9)*d,d)))/3.24;
function speedPlan(dir,lat,brake,top){
 const v=Array.from({length:q.N},(_,p)=>Math.min(top,Math.sqrt(lat/Math.max(.0001,kappa(p,dir)))));
 // Backward pass around cyclic track, so the first crossing has a valid preview.
 for(let i=2*q.N-1;i>=0;i--){let j=i%q.N;v[j]=Math.min(v[j],Math.sqrt(v[(j+1)%q.N]**2+2*brake*.18));}
 return v;
}
const wrap=i=>(i%q.N+q.N)%q.N;
// Minimum post-step geometric clearance of the two collision capsule circles.
// Positive gap is a sampled geometric margin, separate from impact counter.
function clearance(s){
 let nearest=Infinity;
 for(const arm of [-.29,.29]){
  const X=s.x+arm*Math.cos(s.a),Z=s.z+arm*Math.sin(s.a);
  for(const [x,z,dx,dz,d2] of q.barriers){
   if(Math.abs(X-x)>5+Math.abs(dx)||Math.abs(Z-z)>5+Math.abs(dz))continue;
   const h=clamp(((X-x)*dx+(Z-z)*dz)/d2,0,1);
   nearest=Math.min(nearest,Math.hypot(X-x-h*dx,Z-z-h*dz)-.86);
  }
 }
 return nearest;
}
function command(s,d,plan,opts){
 const speed=Math.max(0,s.v),look=opts.look+speed*opts.gain;
 const aim=q.at((s.progress+Math.round(look/.18))*d);
 const angle=diff(Math.atan2(aim[1]-s.z,aim[0]-s.x)-s.a);
 const dist=Math.max(.6,Math.hypot(aim[0]-s.x,aim[1]-s.z));
 const turn=Math.atan(2*1.05*Math.sin(angle)/dist)-opts.yawDamp*s.yaw;
 const gain=1/(1+.012*Math.max(0,speed-4)**2);
 const maxAngle=Math.min(.51*gain,1.76*Math.atan(1.05*9.81*1.17/Math.max(4,speed*speed)));
 const c=clamp(turn/maxAngle,-1,1);
 const steer=Math.sign(c)*(-.68+Math.sqrt(.68**2+1.28*Math.abs(c)))/.64;
 // Preview brake slightly before reaching the computed speed constraint.
 const goal=plan[wrap(s.progress+Math.round(speed*.13/.18))];
 return {steer:clamp(steer,-1,1),gas:speed<goal-.18,brake:!opts.coast&&speed>goal+.30,reverse:false};
}
export function runLap({dir=1,hp=6,lat=7,brake=3,look=1.5,gain=.19,yawDamp=.025,coast=false,fidelity=false,laps=2,top=hp===6?12.5:15.55}={}){
 const opts={look,gain,yawDamp,coast},plan=speedPlan(dir,lat,brake,top),p=q.at(0),kart=createKart({x:p[0],z:p[1],a:q.theta(0,dir),p:0,dir},hp,q,null,fidelity?{soc:100,remaining:100}:null);
 let totalClearance=Infinity,lapClearance=Infinity;let s=kart.snapshot(),input=command(s,dir,plan,opts),distance=0,steps=0,maxDev=0,maxKmh=0,minKmh=Infinity,gas=0,braked=0,lastCross=0,lastDistance=0,lastGas=0,lastBrake=0,results=[];
 for(;steps<180*240&&results.length<laps;steps++){
  if(steps%6===0)input=command(s,dir,plan,opts);
  const old=s;kart.step(input);kart.locate();s=kart.snapshot();
  distance+=Math.hypot(s.x-old.x,s.z-old.z);gas+=+input.gas;braked+=+input.brake;
  const gap=clearance(s);lapClearance=Math.min(lapClearance,gap);totalClearance=Math.min(totalClearance,gap);
  const near=q.at(s.progress*dir);maxDev=Math.max(maxDev,Math.hypot(s.x-near[0],s.z-near[1]));
  const kmh=Math.hypot(s.v,s.lateralSpeed)*3.6;maxKmh=Math.max(maxKmh,kmh);minKmh=Math.min(minKmh,kmh);
  const crossing=(results.length+1)*q.N;
  if(s.progress>=crossing&&old.progress<crossing){
   // Sampled nearest-point checkpoint; timing resolution is 1/180 s.
   const count=steps+1-lastCross,meters=distance-lastDistance;
   results.push({seconds:count*DT,meters,avgKmh:meters/(count*DT)*3.6,maxKmh,minKmh,maxDev,clearance:lapClearance,gasPct:100*(gas-lastGas)/count,brakePct:100*(braked-lastBrake)/count,wallImpacts:s.wallImpacts,resources:kart.resourceMetrics()});
   lastCross=steps+1;lastDistance=distance;lastGas=gas;lastBrake=braked;maxKmh=0;minKmh=Infinity;maxDev=0;lapClearance=Infinity;
  }
 }
 return {dir,hp,lat,brake,look,gain,yawDamp,coast,fidelity,top,centerlineMetres:len,completed:results.length,results,progress:s.progress,wallImpacts:s.wallImpacts,clearance:totalClearance};
}
export function physicsFingerprint(){
 const read=name=>readFileSync(new URL(name,import.meta.url),'utf8');
 const h=read('../public/index.html'),body=h.split('// Planar rigid body.')[1].split('</script>')[0];
 return createHash('sha256').update(JSON.stringify([q.route,q.barriers,body,read('../public/fidelity.js'),read('../public/chassis-pose.js'),read('../relay/kirov-physics.mjs'),read('./benchmark-kirov-lap.mjs')])).digest('hex');
}
export function benchmarkCases(){
 const rows=[];
 for(const fidelity of [false,true])for(const dir of [1,-1])for(const hp of [6,9])for(const coast of [false,true])
  rows.push({dir,hp,lat:10.5,brake:coast?1:3,look:1.4,gain:.21,yawDamp:.022,coast,fidelity});
 return rows;
}
export function benchmarkData(){
 return {version:1,source:physicsFingerprint(),centerlineMetres:len,step:DT,initial:{soc:100,remaining:100,heat:55,grip:100,stock:true,limiter:true},rows:benchmarkCases().map(runLap)};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 if(process.argv.includes('--write')){
  const data=benchmarkData();
  if(!data.rows.every(r=>r.completed===2&&r.wallImpacts===0&&r.clearance>.10))throw Error('benchmark not clean');
  writeFileSync(new URL('../public/kirov-benchmark.js',import.meta.url),'/* Generated by node scripts/benchmark-kirov-lap.mjs --write; game-model data only. */\nwindow.EkartKirovBenchmark='+JSON.stringify(data)+';\n');
  console.log('Wrote '+data.rows.length+' verified two-lap model runs, source '+data.source);
  process.exit(0);
 }
 const combos=process.argv.includes('--explore')?[4.5,6,7.5,9].flatMap(lat=>[1.4,1.9,2.4].map(look=>({lat,look,gain:.21,yawDamp:.022,laps:1}))):[1,-1].flatMap(dir=>[6,9].map(hp=>({dir,hp})));
 for(const opts of combos){const r=runLap(opts);console.log(JSON.stringify(r));}
}
