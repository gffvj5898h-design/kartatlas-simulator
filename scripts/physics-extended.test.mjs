import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync as read} from 'node:fs';

const html=read('public/index.html','utf8'),mod=read('public/tuning.js','utf8');
const spec=html.split('// Planar rigid body.')[1].split('</script>')[0];
const target=html.slice(html.indexOf('function target(p,grip,top='),html.indexOf('function fidelityBotGrip('));
function rig(hp=9){
 const c=vm.createContext({window:{},hp});
 vm.runInContext(mod,c);vm.runInContext(`
 const {PI,cos:C,sin:S,atan2:A,hypot:H,min,max,abs,sqrt}=Math;
 const clamp=(n,lo,hi)=>min(hi,max(lo,n)),isKazan=false,barriers=[];
 function slopeAt(){return 0}function driverHeight(){return 0}function steeringInput(){return cmd}function touchPedal(){return false}function $(){return {value:100}}
 function diff(v){return A(S(v),C(v))}
 let keys={gas:true},controlMode='wheel',x=0,z=100,a=0,v=0,steer=0,cmd=0,onlineRace=false,ready=0,progress=0,dir=1;
 const routeStep=.18,N=300,bend=Array(N).fill(.16);
 function at(i){return [8*S(i*routeStep/8),100+8*(1-C(i*routeStep/8))]}
 // Planar rigid body.`+spec+'\n'+target+`
 motor=motors[hp];conditions.startHeat=55;resetTyres();`,c);
 return expr=>vm.runInContext(expr,c);
}
function run(setup, body){const r=rig();return JSON.parse(JSON.stringify(r('raceTune='+ (setup===null?'null':'tuningApi.normalize('+JSON.stringify(setup)+')')+';'+body)))}
const accel=`let t30=null;for(let i=0;i<180*10;i++){drive(1/180);if(t30===null&&v>=30/3.6)t30=(i+1)/180}({t30,speed:v*3.6,charge})`;
const brake=`v=30/3.6;keys={brake:true};let t=0;while(v>.12&&t<12){drive(1/180);t+=1/180}({t,distance:x,speed:v})`;
test('absolute kart and driver mass and ballast independently affect inertia, launch and real braking',()=>{
 const stock=run(null,accel),light=run({kartMass:65,driverMass:45},accel),heavy=run({kartMass:180,driverMass:110},accel);
 const driverOnly=run({driverMass:125},accel),kartOnly=run({kartMass:150},accel);
 const a=run({kartMass:100,driverMass:75},brake),b=run({kartMass:200,driverMass:110},brake);
 const r=rig(),m=r('tuningApi.chassis(tuningApi.normalize({kartMass:120,driverMass:90,mass:10}),175,63,.57,.48)');
 console.log({stock,light,heavy,driverOnly,kartOnly,brakingStock:a,brakingHeavy:b,mass:m.mass});
 assert.equal(m.mass,220);assert.ok(light.t30<stock.t30&&heavy.t30>stock.t30&&kartOnly.t30>stock.t30&&driverOnly.t30>stock.t30);
 assert.ok(b.distance>a.distance);
 assert.equal(r("tuningApi.fieldValue(tuningApi.defaults,tuningApi.fields.find(f=>f.id==='kartMass'),{mass:261,chassis:186,driver:75})"),186);
 assert.equal(r("tuningApi.fieldValue(tuningApi.defaults,tuningApi.fields.find(f=>f.id==='driverMass'),{mass:261,chassis:186,driver:75})"),75);
 assert.equal(r("tuningApi.chassis(tuningApi.normalize({}),261,100,.57,.48,186,75).mass"),261);
});
test('global grip and brake settings change real stopping distance; lateral grip changes actual cornering',()=>{
 const low=run({grip:.3},brake),mid=run({grip:1},brake),high=run({grip:1.75,brake:200},brake);
 const turn=`v=9;cmd=.55;keys={};let peak=0;for(let i=0;i<36;i++){drive(1/180);peak=max(peak,abs(yaw))}({yaw,heading:a,lateral:lateralSpeed,peak})`;
 const loose=run({lateralGrip:.4},turn),sticky=run({lateralGrip:1.6},turn);
 console.log({low,mid,high,loose,sticky});
 assert.ok(low.distance>mid.distance*1.8&&high.distance<mid.distance);
 assert.ok(sticky.peak>loose.peak*1.3);
});
test('drag, center of mass, inertia and tyre heat demonstrably change driving quantities',()=>{
 const coast=`v=12;keys={};for(let i=0;i<180*2;i++)drive(1/180);({v,charge})`;
 const lowDrag=run({rolling:0,aero:0},coast),highDrag=run({rolling:300,aero:300},coast);
 const steer=`v=9;cmd=.55;keys={};for(let i=0;i<24;i++)drive(1/180);({yaw,steer})`;
 const lowI=run({inertia:50},steer),highI=run({inertia:200},steer);
 const load=`for(let i=0;i<50;i++)drive(1/180);({load:loadShift})`;
 const lowCG=run({cgHeight:12},load),highCG=run({cgHeight:55},load);
 const heat=`cmd=.7;v=9;for(let i=0;i<180;i++)drive(1/180);({front:fronts.temp,rear:rears.temp})`;
 const cool=run({heatRate:25},heat),hot=run({heatRate:250},heat);
 console.log({lowDrag,highDrag,lowI,highI,lowCG,highCG,cool,hot});
 assert.ok(lowDrag.v>highDrag.v+2);assert.ok(lowI.yaw>highI.yaw);
 assert.ok(highCG.load>lowCG.load*2);assert.ok(hot.rear>cool.rear&&hot.front>cool.front);
});
test('wide limits normalize hostile input, preserve legacy signatures, extremes remain finite',()=>{
 const r=rig();const norm=r('tuningApi.normalize({kartMass:9999,driverMass:-200,grip:999,lateralGrip:0,rolling:9999,cgHeight:99,inertia:-2,autoThrottle:999,steerAssist:-10})');
 assert.equal(norm.kartMass,300);assert.equal(norm.driverMass,30);assert.equal(norm.grip,2);assert.equal(norm.lateralGrip,.3);assert.equal(norm.rolling,300);assert.equal(norm.cgHeight,55);assert.equal(norm.inertia,50);assert.equal(norm.autoThrottle,100);assert.equal(norm.steerAssist,0);
 assert.equal(r("tuningApi.signature({power:120})"),'120,100,100,0,0,100,100,100,0,medium,100,100');
 assert.notEqual(r("tuningApi.signature({power:120,driverMass:90})"),r("tuningApi.signature({power:120})"));
 const extreme=r(`let cases=[];for(const end of ['min','max']){raceTune=tuningApi.normalize(Object.fromEntries(tuningApi.fields.filter(f=>!f.options).map(f=>[f.id,f[end]])));resetForces();resetTyres();x=0;z=100;a=0;v=5;cmd=.8;keys={gas:true};for(let i=0;i<180*4;i++)drive(1/180);cases.push({x,z,a,v,yaw,lateralSpeed,temp:fronts.temp})}cases`);
 console.log({extreme});for(const row of extreme){assert.ok(Object.values(row).every(Number.isFinite));assert.ok(Math.abs(row.v)<75&&Math.abs(row.yaw)<75)}
 assert.deepEqual(run(null,accel),run({},accel));
});
test('autogas and autobrake act against actual route curvature, never on a manual override',()=>{
 const idle=`keys={};for(let i=0;i<180;i++)drive(1/180);({v,gas:ekTGas,brake:ekTBrake})`;
 const free=run({},idle),auto=run({autoThrottle:100},idle);
 const approach=`keys={};v=12;for(let i=0;i<36;i++)drive(1/180);({v,gas:ekTGas,brake:ekTBrake})`;
 const coast=run({},approach),stop=run({autoBrake:100},approach);
 const manual=run({autoBrake:100},'v=12;keys={gas:true};drive(1/180);({gas:ekTGas,brake:ekTBrake})');
 const reverse=run({autoThrottle:100,autoBrake:100},'v=-1;keys={reverse:true};drive(1/180);({gas:ekTGas,brake:ekTBrake})');
 const lock=run({autoThrottle:100},'keys={};startTractionLock=1;drive(1/180);({v,gas:ekTGas,brake:ekTBrake})');
 const online=run({autoThrottle:100},'keys={};onlineRace=true;drive(1/180);({v,gas:ekTGas})');
 console.log({free,auto,coast,stop,manual,reverse,lock,online});
 assert.equal(free.v,0);assert.ok(auto.v>1&&auto.gas>0);assert.ok(stop.v<coast.v-1&&stop.brake>0);
 assert.equal(manual.brake,0);assert.equal(manual.gas,1);assert.equal(reverse.gas,0);assert.equal(reverse.brake,0);assert.equal(lock.v,0);assert.equal(online.v,0);
});
test('line help blends steering, TC trims real manual traction, ESC counters yaw without reversal',()=>{
 const approach=`keys={};v=6;cmd=0;for(let i=0;i<20;i++)drive(1/180);({steer,a})`;
 const off=run({},approach),on=run({steerAssist:100},approach);
 assert.equal(off.steer,0);assert.ok(on.steer>.02&&on.a>.001);
 const full=`v=6;cmd=1;keys={};drive(1/180);({steer})`;
 assert.deepEqual(run({},full),run({steerAssist:100},full));
 const tc=`v=7;lateralSpeed=3;slip=.8;keys={gas:true};drive(1/180);({gas:ekTGas,motorWatts})`;
 const tcOff=run({},tc),tcOn=run({tractionAssist:100},tc);
 const esc=`v=8;yaw=3;keys={};cmd=0;for(let i=0;i<16;i++)drive(1/180);({yaw})`;
 const escOff=run({},esc),escOn=run({stabilityAssist:100},esc);
 console.log({off,on,tcOff,tcOn,escOff,escOn});
 assert.ok(tcOn.gas<tcOff.gas&&tcOn.motorWatts<tcOff.motorWatts);
 assert.ok(escOn.yaw>=0&&escOn.yaw<escOff.yaw);
 const rr=rig();assert.equal(rr('tuningApi.hasAssists(tuningApi.defaults)'),false);
 assert.notEqual(rr('tuningApi.signature({steerAssist:100})'),rr('tuningApi.signature({})'));
 assert.match(html,/if\(weekendMode&&menuTuneEnabled&&tuningApi.hasAssists\(menuTune\)\)/);
 assert.match(html,/function captureTune\(\)\{\s*if\(!tuningApi\|\|onlineRace/);
});
