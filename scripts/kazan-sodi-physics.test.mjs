import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const html=readFileSync('public/index.html','utf8');
const spec=html.split('// Planar rigid body.')[1].split('</script>')[0];
const ids=['kazan-lrx','kazan-rsx-teen','kazan-rsx','kazan-sport','kazan-2drive'];
function rig(id,revision=true,kazan=true){
 const c=vm.createContext({window:{},id,revision,kazan});
 vm.runInContext(`
 const {PI,cos:C,sin:S,atan2:A,hypot:H,min,max,abs,sqrt}=Math;
 const clamp=(n,lo,hi)=>min(hi,max(lo,n)),isKazan=kazan,isKazanV3=revision,barriers=[];
 function slopeAt(){return 0}function theta(){return 0}const progress=0,dir=1,diff=x=>x;
 function driverHeight(){return 0}function steeringInput(){return cmd}function touchPedal(){return false}function $(){return {value:100}}
 let keys={gas:true},controlMode='wheel',x=0,z=0,a=0,v=0,steer=0,cmd=0,onlineRace=false;
 const garage=[{id}],selectedKart=0;
 \n// Planar rigid body.`+spec+`
 motor=motors[id==='kazan-sport'?9:6];conditions.startHeat=55;resetTyres();`,c);
 return s=>vm.runInContext(s,c);
}
test('catalog model measurements and explicit assumed load produce distinct body, inertia and drive',()=>{
 const run=rig('kazan-rsx');
 const r=run('Object.fromEntries(Object.entries(sodiProfiles).map(([id,k])=>[id,[k.mass,k.inertia,k.length,k.width,k.driver,k.governor]]))');
 assert.deepEqual(ids.map(id=>r[id][0]),[185,241,261,261,304]);
 assert.ok(r['kazan-2drive'][1]>r['kazan-rsx'][1]&&r['kazan-rsx'][1]>r['kazan-lrx'][1]);
 assert.equal(run("sodiProfiles['kazan-kidracer'].disabled"),true);
 assert.equal(run("kazanPhysicsRevision()"),'sodi-v1');
 assert.equal(run("onlineRace=true;kazanPhysicsRevision()"),'stable');
 assert.equal(run("onlineRace=false;gripModel='classic';kazanPhysicsRevision()"),'classic');
 assert.equal(rig('kazan-rsx',false)('sodiKart()'),null);
 assert.equal(rig('kazan-rsx',false,false)('sodiKart()'),null);
});
test('accelerations, common-speed braking and turn response differ; all are bounded game results',()=>{
 const out={};
 for(const id of ids){
  const run=rig(id);
  out[id]=run(`let seconds=0;
   while(v<30/3.6&&seconds<30){drive(1/180);seconds+=1/180}
   const accel=seconds;
   for(let i=0;i<180*45;i++)drive(1/180);
   const maxKmh=v*3.6;
   resetForces();resetTyres();x=z=a=0;v=30/3.6;keys={brake:true};seconds=0;
   while(v>.12&&seconds<10){drive(1/180);seconds+=1/180}
   const brake=seconds,distance=x;
   resetForces();resetTyres();x=z=a=0;v=25/3.6;keys={};cmd=.6;
   for(let i=0;i<180;i++)drive(1/180);
   ({accel,maxKmh,brake,distance,turnDeg:a*180/Math.PI,lateral:lateralSpeed})`);
 }
 console.log(out);
 assert.ok(out['kazan-sport'].accel<out['kazan-rsx'].accel);
 assert.ok(out['kazan-2drive'].accel>out['kazan-rsx'].accel);
 assert.ok(out['kazan-lrx'].maxKmh<out['kazan-rsx'].maxKmh);
 assert.ok(out['kazan-2drive'].turnDeg<out['kazan-rsx'].turnDeg);
 for(const r of Object.values(out)){assert.ok(r.accel<15&&r.brake<3&&r.distance<15&&r.maxKmh<54);assert.ok(Math.abs(r.lateral)<2);}
});
test('Kazan BOOST increases only sport propulsion; heavier driver/contact model matches actual mass',()=>{
 const run=rig('kazan-sport');
 const f=run('motorForce(10)');
 assert.equal(run('activateBoost(0,0);motorForce(10)'),f*1.25);
 assert.equal(run('sodiKart().mass'),261);
 assert.ok(run("sodiBotAccel(sodiProfiles['kazan-2drive'],5,{accel:1})<sodiBotAccel(sodiProfiles['kazan-sport'],5,{accel:1})"));
 assert.match(html,/profile=isKazan\?sodiKart\(i===count-1\?garage\[selectedKart\]\?\.id:garage\[packModelIndex\(i\)\]\?\.id\)/);
 assert.match(html,/v\+=hit\.j\*fwd\/B\.mass;lateralSpeed\+=hit\.j\*side\/B\.mass/);
});
