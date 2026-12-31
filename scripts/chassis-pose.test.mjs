import {readFileSync as read,writeFileSync as write} from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import test from 'node:test';
const ctx=vm.createContext({});vm.runInContext(read('public/chassis-pose.js','utf8'),ctx);
const api=ctx.EkartChassisPose,html=read('public/index.html','utf8');
const dt=1/180;
function run(side,closing=5,slip=3){
 const s=api.create();api.impact(s,{closing,dSide:side,dForward:-1,slip,mass:175,enabled:true});
 let max=0,roll=0,minFlux=1;for(let i=0;i<180;i++){api.tick(s,dt,0,0,true);const p=api.pose(s);if(p.wheelLift>max){max=p.wheelLift;roll=p.roll;}minFlux=Math.min(minFlux,api.grip(s));}
 return {s,max,roll,minFlux};
}
test('stationary and minor glancing impacts never lift the kart; strong sliding impulse unloads inside edge and settles',()=>{
 const idle=api.create();for(let i=0;i<180;i++)api.tick(idle,dt,0,0,true);
 assert.equal(api.pose(idle).wheelLift,0);
 const turning=api.create();for(let i=0;i<180;i++)api.tick(turning,dt,8.5,-4,true);assert.equal(api.pose(turning).wheelLift,0);assert.ok(api.pose(turning).insideLoad>0);
 assert.equal(run(.7,1.4,1.5).max,0);assert.equal(run(.7,7,.1).max,0);assert.ok(run(6,7,.1).max>.08);
 const left=run(6),right=run(-6);
 console.log('side-contact peak',left.max,left.roll,left.minFlux);
 assert.ok(left.max>.12&&left.max<.30);assert.equal(left.max,right.max);assert.equal(left.roll,-right.roll);
 assert.ok(left.minFlux<1&&left.minFlux>=.70);
 assert.ok(api.pose(left.s).wheelLift===0);assert.ok(Math.abs(left.s.lean)<.001);assert.ok(Math.abs(left.s.pitch)<.001);
});
test('support edge remains grounded, opposite wheel rises; no fake ballistic heave, rotation energy limited',()=>{
 const s=api.create();s.roll=.14;
 const p=api.pose(s),b=api.constants.supportHalf;
 const a=api.rotate([0,0,b],p.roll),z=api.rotate([0,0,-b],p.roll);
 assert.ok(Math.abs(Math.min(a[1],z[1])+p.lift)<1e-10);
 assert.ok(Math.max(a[1],z[1])+p.lift>.12);
 const q=api.create();api.impact(q,{closing:8,dSide:8,slip:4,mass:175});
 const omega=q.omega;api.impact(q,{closing:8,dSide:8,slip:4,mass:175});
 assert.equal(q.omega,omega);assert.ok(Math.abs(omega)<=4.1);
});
test('pilot leans outward and forward on braking, does not alter chassis when experiment disabled, deterministic',()=>{
 const a=api.create(),b=api.create();for(let i=0;i<360;i++)for(const p of [a,b])api.tick(p,dt,6,-5,false);
 assert.equal(api.pose(a,false).wheelLift,0);assert.ok(a.lean<-.04&&a.pitch<-.03);
 assert.deepEqual(JSON.stringify(a),JSON.stringify(b));
 for(let i=0;i<180;i++)api.tick(a,dt,0,0,false);assert.ok(Math.abs(a.lean)<.001&&Math.abs(a.pitch)<.001);
});
test('runtime default active in ordinary offline Kirov, solo and race, separate ranking namespace; impacts carry actual solved impulse',()=>{
 assert.match(html,/function physicalChassisOn\(\).*\!isMultilevel.*\!.*onlineRace.*gripModel==='stable'\|\|fidelityOn\(\)/);
 assert.match(html,/let chassisContactEnabled=true/);assert.match(html,/localStorage.getItem\('ek-chassis-contact-v2'\)!=='off'/);assert.match(html,/cameraRoll=.*liveKartPose.roll/);
 assert.match(html,/ek-fidelity-contact3d-v2:/);
 assert.match(html,/impactChassisPose\(-contact,\(j\*f-tang\*g\)\/m,\(j\*g\+tang\*f\)\/m,lateralSpeed,m\)/);
 assert.match(read('public/pilots.js','utf8'),/rigMark\(from,verts.length,-1\)/); // supplied by pilots.js below? main source imports it
});
test('full rider affine transform: steering-wheel rim, gloves, boots and pedals share chassis pose; only body/head and upper arms sway',()=>{
 const source=html.slice(html.indexOf('function softwareRigJoint'),html.indexOf('function softwareRigLayout'));
 const matrix=new Function(source+';return softwareRigMatrix')();
 const m=[.35,-.1,-.8,-.4,-.14,-.2],p=[-.08,.05,-.10,-.04],p0=[-.08,.05,0,0];
 const point=(M,v)=>[0,4,8].map(i=>M[i]*v[0]+M[i+1]*v[1]+M[i+2]*v[2]+M[i+3]);
 for(const key of [0,1,3,4,5,6,7,8,9,255]){
  const a=matrix(key,m,p),b=matrix(key,m,p0);assert.deepEqual(a,b,'anchor '+key);
 }
 for(const key of [2,16,128]){
  const x=point(matrix(key,m,p),[-.3,.80,.14]),y=point(matrix(key,m,p0),[-.3,.80,.14]);
  assert.ok(Math.hypot(...x.map((v,i)=>v-y[i]))>.01,'driver movement '+key);
 }
 assert.ok(matrix(4,m,[0,0,0,0]));assert.equal(matrix(16,m,[0,0,0,0]),null);
});
test('replay stores physical poses and interpolates without integrating an extra collision; bounds legacy data',()=>{
 const a=[-.05,.032,-.10,-.02],b=[0,0,-.02,0],v=api.replay(a,b,.5);
 for(const [x,y] of [[v.roll,-.025],[v.lift,.016],[v.lean,-.06],[v.pitch,-.01]])assert.ok(Math.abs(x-y)<1e-12);
 assert.equal(api.replay(null,b,.5).roll,0);
 assert.match(html,/snap\.chassisPose=\[pose.roll,pose.lift,pose.lean,pose.pitch\]/);
 const recorder=read('public/replay-video.js','utf8');assert.match(recorder,/next.chassisPose=end.chassisPose/);
});
test('actual drive solver applies default chassis load in normal race as well as solo, weak impacts and network unaffected',()=>{
 const spec=html.split('// Planar rigid body.')[1].split('</script>')[0];
 function run(beta,side=6,online=false,mode='stable',isRace=false){
  const c=vm.createContext({window:{},beta,side,online,mode,isRace});
  for(const name of ['fidelity.js','chassis-pose.js'])vm.runInContext(read('public/'+name,'utf8'),c);
  vm.runInContext(`
   const {PI,cos:C,sin:S,atan2:A,hypot:H,min,max,abs,sqrt}=Math;
   const clamp=(n,lo,hi)=>min(hi,max(lo,n)),isKazan=false,isMultilevel=false,isShikana=false,isParis=false,barriers=[[-10,1,20,0,400,0]];
   function slopeAt(){return 0}function driverHeight(){return 0}function steeringInput(){return .4}function touchPedal(){return false}function $(){return {value:100}}
   let keys={gas:true},controlMode='wheel',x=0,z=.137,a=0,v=8,steer=0,onlineRace=online,race=isRace,contactMode=isRace,impacts=0;
   function kartImpact(speed){impacts++;}const state='go';
   // Planar rigid body.`+spec+`
   gripModel=mode;if(beta!==null)chassisContactEnabled=beta;conditions.startHeat=55;resetTyres();resetForces();lateralSpeed=side;fidelityPack=fidelityApi.pack();charge=fidelityPack.soc;
   const samples=[];for(let i=0;i<180;i++){drive(1/180);samples.push({x,z,a,v,lateralSpeed,roll:playerKartPose().roll,lift:playerKartPose().lift,lean:playerKartPose().lean,pitch:playerKartPose().pitch,traction:physicalChassisOn()?chassisPoseApi.grip(kartPoseState):1,impacts});}
   this.result=samples;
  `,c);return JSON.parse(JSON.stringify(c.result));
 }
 const enabled=run(null),legacy=run(false);const raceEnabled=run(null,6,false,"stable",true);assert.ok(raceEnabled.some(p=>p.lift>.06&&p.traction<.90));
 assert.ok(enabled.some(p=>p.impacts>0));assert.ok(enabled.some(p=>p.lift>.06&&p.traction<.90));
 assert.equal(enabled[0].x,legacy[0].x);assert.equal(enabled[0].v,legacy[0].v);
 assert.ok(enabled.some((p,i)=>Math.abs(p.v-legacy[i].v)>1e-4));
 const weak=run(true,.4),weakOld=run(false,.4);assert.deepEqual(weak,weakOld);
 assert.deepEqual(run(true,6,true),run(false,6,true));
 if(process.env.EKART_POSE_PROOF){const peak=enabled.reduce((a,b)=>a.lift>b.lift?a:b);const q=p=>[p.roll,p.lift,p.lean,p.pitch??0];const mid=enabled[Math.min(enabled.length-1,enabled.indexOf(peak)+14)];const neutral=[0,0,0,0];write(process.env.EKART_POSE_PROOF,JSON.stringify({"pose-neutral":neutral,"pose-corner":q(mid),"pose-impact":q(peak),"pose-recovered":q(enabled.at(-1))}));}
 console.log('actual solver wall', {peakLift:Math.max(...enabled.map(p=>p.lift)),minGrip:Math.min(...enabled.map(p=>p.traction)),vDelta:enabled.at(-1).v-legacy.at(-1).v});
});

test('default 3D runs use independent local records and do not enter legacy remote rankings',()=>{
 const first=html.indexOf("function stageRankedLap(seconds)"),part=html.slice(first,first+3500);
 assert.ok(part.indexOf('physicalChassisOn()')>0&&part.indexOf('physicalChassisOn()')<part.indexOf("rankLap"));
 assert.match(html,/localKey='ek-kirov-contact3d-v2:'/);
 assert.match(html,/current.chassisRevision='contact3d-v2'/);
 assert.match(html,/latest.chassisRevision==='contact3d-v2'\?chassisV2Key/);
 assert.match(html,/if\(data.chassisRevision==='contact3d-v2'\|\|data.physics_revision==='fidelity-v1'\)return/);
});
