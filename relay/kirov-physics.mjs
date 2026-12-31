/** Server-only adapter for trusted checked-in game track and physics.
 * Kirov + exact game Kazan v2/v3, Shikana and Paris beta reconstructed geometry. No client pose, DOM, audio,
 * browser storage or code evaluation from network packets.
 */
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const html=readFileSync(new URL('../public/index.html',import.meta.url),'utf8');
const read=f=>readFileSync(new URL('../public/'+f,import.meta.url),'utf8');
const cut=(a,b)=>{const i=html.indexOf(a),j=html.indexOf(b,i);if(i<0||j<0)throw Error('physics source extraction failed');return html.slice(i,j)};
const walls=JSON.parse(html.split('const walls=')[1].split(',kirovRoute=')[0]);
const freezeRoute=points=>Object.freeze(Array.from(points,p=>Object.freeze(Array.from(p))));
export const route=freezeRoute(JSON.parse(html.split(',kirovRoute=')[1].split(';')[0]));
export const N=route.length;
const wallContext=vm.createContext({walls});
vm.runInContext(cut('const finishRail=[]','for(let W of raceWalls)')+';this.result=raceWalls',wallContext);
const segments=wallContext.result.flatMap(W=>W.slice(1).map((b,i)=>[W[i],b])).concat([[[-1,77.7],[38,77.7]],[[0,62],[0,78]],[[37.4,60],[37.4,78]]]);
export const barriers=Object.freeze(segments.map(([a,b])=>{const [x,z]=a,dx=b[0]-x,dz=b[1]-z;return Object.freeze([x,z,dx,dz,dx*dx+dz*dz])}).filter(b=>b[4]>=.0001));
const columnContext=vm.createContext({route,H:Math.hypot});
vm.runInContext(cut('function kirovColumnCenters(route)','let pi=0;')+';this.result=kirovColumnCenters(route)',columnContext);
export const solidColumns=freezeRoute(columnContext.result);
export const DT=1/180;
function access(points,multi){
 const n=points.length,wrap=i=>((Math.round(i)%n)+n)%n,at=i=>points[wrap(i)],theta=(i,d=1,k=5)=>{const a=at(i-d*k),b=at(i+d*k);return Math.atan2(b[1]-a[1],b[0]-a[0])},levelAt=i=>multi?at(i)[2]+.025:0;
 return {at,theta,levelAt};
}
const kirov=Object.freeze({track:'kirov',layout_revision:'legacy',route,N,barriers,columns:solidColumns,multi:false,...access(route,false)});
export const theta=kirov.theta;
export function getTrack(track='kirov',layout='legacy'){if(track!=='kirov'||layout!=='legacy')throw Error('unsupported demo track layout');return kirov;}
export const sodiClasses=Object.freeze({'kazan-lrx':6,'kazan-rsx-teen':6,'kazan-rsx':6,'kazan-sport':9,'kazan-2drive':6});
// Only near-grid samples are requested by makeContactGrid; the same lane
// calculation as the game is evaluated lazily instead of scanning the whole
// circuit when a room starts.
const gridSource=cut('const laneCache=new Map();','function refreshBot(');
const lazyBounds=`function buildLaneBounds(){
 const cache=new Map();
 function sample(i){
  if(cache.has(i))return cache.get(i);
  const [X,Z]=at(i),hd=theta(i),nx=-S(hd),nz=C(hd);let low=-3.2,high=3.2;
  for(const [bx,bz,dx,dz,,alt] of barriers){
   if(isKazan&&abs(alt-levelAt(i))>.78)continue;
   const qx=bx-X,qz=bz-Z,det=nx*dz-nz*dx;if(abs(det)<1e-8)continue;
   const along=(qx*dz-qz*dx)/det,segment=(qx*nz-qz*nx)/det;if(segment<0||segment>1)continue;
   if(along>=0&&along<high)high=along;else if(along<0&&along>low)low=along;
  }
  const v=[Math.fround(max(-1.16,min(0,low+.94))),Math.fround(min(1.16,max(0,high-.94)))];cache.set(i,v);return v;
 }
 return {lows:new Proxy({}, {get:(_,i)=>sample(Number(i))[0]}),highs:new Proxy({}, {get:(_,i)=>sample(Number(i))[1]})};
}
`;
const actualGridSource=gridSource.slice(0,gridSource.indexOf('function buildLaneBounds'))+lazyBounds+gridSource.slice(gridSource.indexOf('function laneBounds'));
const gridScript=new vm.Script(`
 const {PI,cos:C,sin:S,atan2:A,hypot:H,min,max,abs,sqrt,floor}=Math;
 const clamp=(n,lo,hi)=>min(hi,max(lo,n)),isShikana=false,isParis=false;
 const sodiKart=()=>null,garage=[],selectedKart=0,packModelIndex=()=>0;
 function pose(p){let k=floor(p),u=p-k,b=at(k*dir),c=at((k+1)*dir);return [b[0]+u*(c[0]-b[0]),b[1]+u*(c[1]-b[1]),theta(p*dir,dir)]}
 `+actualGridSource+cut('const kartMass=','const paintedStartGrids=')+';this.grid=makeContactGrid(count)');
const gridCache=new Map();
export function grid(count,dir,trackData=kirov){
 if(!Number.isInteger(count)||count<2||count>6||![1,-1].includes(dir))throw Error('invalid grid');
 const key=trackData.track+':'+trackData.layout_revision+':'+count+':'+dir;
 if(!gridCache.has(key)){
  const c=vm.createContext({barriers:trackData.barriers,N:trackData.N,at:trackData.at,theta:trackData.theta,levelAt:trackData.levelAt,isKazan:trackData.multi,dir,count});gridScript.runInContext(c);
  gridCache.set(key,c.grid.map(p=>({x:p.x,z:p.z,a:p.a,p:p.p})));
 }
 return gridCache.get(key).map(p=>({...p}));
}
const gamePhysics='// Planar rigid body.'+html.split('// Planar rigid body.')[1].split('</script>')[0];
if(!gamePhysics.includes('function drive(dt)'))throw Error('missing drive');
const playerScript=new vm.Script(`
 const window={};
 `+read('fidelity.js')+`
 const {PI,cos:C,sin:S,atan2:A,hypot:H,min,max,abs,sqrt}=Math;
 const clamp=(n,lo,hi)=>min(hi,max(lo,n)),isKazan=trackData.track==='kazan'||trackData.track==='kazan-v3',isKazanV3=trackData.track==='kazan-v3',isShikana=trackData.track==='shikana',isParis=trackData.track==='paris';
 const {N,at,theta,levelAt,barriers}=trackData,solidColumns=trackData.columns||[],dir=spawn.dir,diff=a=>A(S(a),C(a));
 let progress=spawn.p,wallImpacts=0;
 function kartImpact(){wallImpacts++}
 function slopeAt(i){return trackData.multi?(levelAt(i+5)-levelAt(i-5))/1.8:0}
 function driverHeight(){return levelAt(progress*dir)}
 function steeringInput(){return cmd}function touchPedal(){return false}
 function $(){return {value:100}}
 const garage=[{id:modelId}],selectedKart=0;
 let keys={},controlMode='wheel',x=spawn.x,z=spawn.z,a=spawn.a,v=0,steer=0,cmd=0,onlineRace=false;
 `+gamePhysics+`
 motor=motors[hp];conditions.startHeat=55;conditions.trackGrip=100;speedLimiter=true;
 if(scenario){gripModel='fidelity';fidelitySetup=scenario;fidelityPack=fidelityApi.pack(scenario.soc);charge=fidelityPack.soc;}
 resetTyres();
 const profile=sodiKart(),chassis=playerChassis(profile);
 this.api={
  step(input,dt){keys={gas:input.gas,brake:input.brake,reverse:input.reverse};cmd=input.steer;stick=abs(cmd)<.999&&abs(cmd)>0?cmd:null;drive(dt);},
  snapshot(){return {x,z,a,v,steer,lateralSpeed,yaw,charge,frontTemp:fronts.temp,rearTemp:rears.temp,motorWatts,mass:chassis.mass,inertia:chassis.inertia,halfSegment:profile?.halfSegment??.30,contactRadius:profile?.contactRadius??.65,height:driverHeight(),wallImpacts,vx:v*C(a)-lateralSpeed*S(a),vz:v*S(a)+lateralSpeed*C(a),...(scenario?{fidelity:{values:fidelityApi.snapshot(fidelityPack,fronts,rears),grips:[bumpScale(x+.57*C(a),z+.57*S(a))*playerGrip(fronts.temp,true),playerGrip(rears.temp,false)]}}:{})};},
  resourceMetrics(){
   if(!scenario)return null;
   // Cumulative simulated energy at the open-circuit battery, not a
   // manufacturer measurement. Sample only at lap/terminal boundaries.
   const r=x=>Math.round(x*1000)/1000;
   return {soc:r(fidelityPack.soc),frontRemaining:r(100*(1-fronts.wear)),rearRemaining:r(100*(1-rears.wear)),
    batteryWh:r(fidelityPack.drawWh),mechanicalWh:r(fidelityPack.mechanicalWh),lossWh:r(fidelityPack.lossWh),auxWh:r(fidelityPack.auxWh),
    packTemp:r(fidelityPack.temp),frontTemp:r(fronts.temp),rearTemp:r(rears.temp),wallImpacts};
  },
  // Internal, lossless state for a trusted persistent server-side room only.
  // Never deserialize a client message into this structure.
  checkpoint(){
   return {version:1,dynamic:[x,z,a,v,steer,lateralSpeed,yaw,charge,loadShift,driveDemand,motorWatts,slip,wallImpacts,progress],
    tyres:[fronts.temp,fronts.core,fronts.wear,rears.temp,rears.core,rears.wear],
    pack:scenario?[fidelityPack.soc,fidelityPack.temp,fidelityPack.ambient,fidelityPack.voltage,fidelityPack.current,fidelityPack.drawWh,fidelityPack.lossWh,fidelityPack.mechanicalWh,fidelityPack.auxWh]:null};
  },
  restore(q){
   const finite=(v,n)=>Array.isArray(v)&&v.length===n&&v.every(x=>Number.isFinite(x)&&Math.abs(x)<1e7);
   if(!q||q.version!==1||!finite(q.dynamic,14)||!finite(q.tyres,6)||(scenario?!finite(q.pack,9):q.pack!==null))throw Error('invalid kart checkpoint');
   const d=q.dynamic,t=q.tyres;
   if(d[7]<0||d[7]>100||!Number.isSafeInteger(d[12])||d[12]<0||!Number.isSafeInteger(d[13])||
    t.some((v,i)=>v<0||v>(i%3===2?1:150))||(scenario&&(q.pack.some(v=>v<0)||q.pack[0]>100)))throw Error('invalid kart checkpoint limits');
   [x,z,a,v,steer,lateralSpeed,yaw,charge,loadShift,driveDemand,motorWatts,slip,wallImpacts,progress]=d;
   fronts={temp:t[0],core:t[1],wear:t[2]};rears={temp:t[3],core:t[4],wear:t[5]};
   if(scenario){const [soc,temp,ambient,voltage,current,drawWh,lossWh,mechanicalWh,auxWh]=q.pack;
    fidelityPack={soc,temp,ambient,voltage,current,drawWh,lossWh,mechanicalWh,auxWh};}
   return progress;
  },
  setProgress(p){progress=p;},
  impulse(nx,nz,shift,j,arm){
   x+=nx*shift;z+=nz*shift;const fwd=nx*C(a)+nz*S(a),side=-nx*S(a)+nz*C(a);
   v+=j*fwd/chassis.mass;lateralSpeed+=j*side/chassis.mass;yaw=clamp(yaw+arm*j/chassis.inertia,-4.5,4.5);
  }
 };
 `);
// Strict scenario boundary; the server must not silently normalize arbitrary inputs.
export function resourceScenario(raw){
 if(!raw||typeof raw!=='object'||Array.isArray(raw)||Object.keys(raw).length!==2||!Object.hasOwn(raw,'soc')||!Object.hasOwn(raw,'remaining')||![100,50,20,8].includes(raw.soc)||![100,70,40].includes(raw.remaining))throw Error('invalid resource scenario');
 return Object.freeze({soc:raw.soc,remaining:raw.remaining});
}
export function createKart(spawn,hp,trackData=kirov,modelId=null,scenario=null){
 if(![6,9].includes(hp)||![1,-1].includes(spawn.dir)||![spawn.x,spawn.z,spawn.a,spawn.p].every(Number.isFinite))throw Error('invalid kart');
 if(trackData.track==='kazan-v3'&&sodiClasses[modelId]!==hp)throw Error('invalid model and power');
 if(scenario!==null)scenario=resourceScenario(scenario);
 const c=vm.createContext({trackData,hp,modelId,scenario,spawn:Object.freeze({...spawn})});playerScript.runInContext(c);
 let progress=spawn.p;
 return {step(input){c.api.step(input,DT)},snapshot(){return {...c.api.snapshot(),progress,lap:Math.max(0,Math.min(3,Math.floor(progress/trackData.N))) }},
  impulse(...a){c.api.impulse(...a)},
  resourceMetrics(){return c.api.resourceMetrics()},
  checkpoint(){return c.api.checkpoint()},
  restore(state){progress=c.api.restore(state);return progress;},
  locate(){const {x,z}=c.api.snapshot();let near=progress,dist=Infinity;
   for(let i=progress-13;i<=progress+13;i++){const p=trackData.at(i*spawn.dir),d=(p[0]-x)**2+(p[1]-z)**2;if(d<dist){dist=d;near=i}}
   progress=near;c.api.setProgress(progress);return progress;
  }
 };
}
const contactContext=vm.createContext({window:{}});
vm.runInContext(read('contact-ai.js'),contactContext);
const contact=contactContext.window.EkartContactAI.contact;
/** Actual game capsule endpoints and equal/opposite mass impulse.
 * Deck separation is server-derived, not client-reported. */
export function collide(left,right){
 const L=left.snapshot(),R=right.snapshot();
 const reach=L.halfSegment+R.halfSegment+L.contactRadius+R.contactRadius+.15;
 if(Math.abs(L.height-R.height)>.74||Math.abs(L.x-R.x)>reach||Math.abs(L.z-R.z)>reach)return false;
 let best=Infinity,dx=0,dz=0,l=0,r=0;
 for(const u of [-L.halfSegment,L.halfSegment])for(const w of [-R.halfSegment,R.halfSegment]){
  const X=L.x+u*Math.cos(L.a)-R.x-w*Math.cos(R.a),Z=L.z+u*Math.sin(L.a)-R.z-w*Math.sin(R.a),d=X*X+Z*Z;
  if(d<best){best=d;dx=X;dz=Z;l=u;r=w}
 }
 const radius=L.contactRadius+R.contactRadius;
 if(best>=radius*radius)return false;
 const h=Math.sqrt(best),cx=L.x-R.x,cz=L.z-R.z,center=Math.hypot(cx,cz);
 const usable=h>1e-6&&dx*cx+dz*cz>0;
 const nx=usable?dx/h:center>1e-6?cx/center:Math.cos(L.a+Math.PI/2);
 const nz=usable?dz/h:center>1e-6?cz/center:Math.sin(L.a+Math.PI/2);
 const hit=contact(L,R,nx,nz,l,r),move=Math.min(.105,Math.max(0,radius-h-.009)*.40),part=R.mass/(L.mass+R.mass);
 left.impulse(nx,nz,move*part,hit.j,hit.l);right.impulse(-nx,-nz,move*(1-part),hit.j,-hit.r);
 return true;
}
