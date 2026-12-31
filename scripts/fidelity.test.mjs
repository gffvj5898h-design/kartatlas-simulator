import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const ctx=vm.createContext({});
vm.runInContext(readFileSync(new URL('../public/fidelity.js',import.meta.url),'utf8'),ctx);
const F=ctx.EkartFidelity;
const html=readFileSync(new URL('../public/index.html',import.meta.url),'utf8');
test('battery draws only actual charge, accounts for all electrical energy, no regen',()=>{
 const p=F.pack();
 for(let i=0;i<600*10;i++)F.advance(p,.1,2800);
 assert.ok(p.soc>60&&p.soc<85);
 assert.ok(p.temp>22&&p.temp<65);
 assert.ok(p.voltage<F.ocv(p));
 assert.ok(Math.abs(p.drawWh-p.mechanicalWh-p.lossWh-p.auxWh)<1e-8);
 const before=p.soc,mechanical=p.mechanicalWh;F.advance(p,.5,-6000);assert.ok(p.soc<before);assert.equal(p.mechanicalWh,mechanical);
});
test('pack thermal, cold and low-SOC limits reduce available mechanical watts',()=>{
 const p=F.pack(),low=F.pack(5),hot=F.pack(),cold=F.pack(100,0);
 hot.temp=60;
 assert.ok(F.available(p)>5805);
 assert.ok(F.available(low)<F.available(p)*.5);
 assert.ok(F.available(hot)<F.available(p)*.4);
 assert.ok(F.available(cold)<F.available(p)*.7);
 const empty=F.pack(0);assert.equal(F.available(empty),0);assert.equal(F.advance(empty,1,1000),0);assert.equal(empty.soc,0);
});
test('wear is monotone, slip sensitive, and soft compound wears faster than hard',()=>{
 const easy={temp:55,wear:0},hard={temp:55,wear:0},soft={temp:55,wear:0},hot={temp:100,wear:0},pressure={temp:55,wear:0};
 for(let i=0;i<300;i++){
  F.wear(easy,1,10,40);
  F.wear(hard,1,10,1500,'hard');
  F.wear(soft,1,10,1500,'soft');
  F.wear(hot,1,10,1500,'soft');
  F.wear(pressure,1,10,1500,'soft',80);
 }
 assert.ok(easy.wear<hard.wear&&hard.wear<soft.wear&&soft.wear<hot.wear&&soft.wear<pressure.wear);
 assert.ok(F.grip(soft)<F.grip(hard));assert.equal(F.grip({wear:0}),1);
 F.wear(soft,1,100,1e9,'soft');assert.equal(soft.wear,1);assert.equal(F.grip(soft),.72);
});
test('fidelity has an isolated record, telemetry, cache and replay guard',()=>{
 assert.match(html,/data-grip-model="fidelity"/);
 assert.match(html,/if\(typeof fidelityOn[^\n]*отдельный локальный зачёт/);
 assert.match(html,/ek-fidelity-v1:/);
 assert.match(html,/data\.physics_revision==='fidelity-v1'\)return/);
 assert.match(html,/fidelityRows/);
 assert.match(html,/front_tyre_remaining_pct/);
 assert.match(html,/state!=='go'\|\|typeof demo/);
 assert.match(readFileSync(new URL('../public/sw.js',import.meta.url),'utf8'),/fidelity\.js/);
});
test('actual live physics consumes pack charge and limits acceleration with low charge; legacy state untouched',()=>{
 const spec=html.split('// Planar rigid body.')[1].split('</script>')[0];
 function run(mode,soc=100,online=false){
  const c=vm.createContext({window:{},mode,soc,online});
  vm.runInContext(readFileSync(new URL('../public/fidelity.js',import.meta.url),'utf8'),c);
  return vm.runInContext(`
   const {PI,cos:C,sin:S,atan2:A,hypot:H,min,max,abs,sqrt}=Math;
   const clamp=(n,lo,hi)=>min(hi,max(lo,n)),isKazan=false,barriers=[];
   function slopeAt(){return 0}function driverHeight(){return 0}function steeringInput(){return cmd}function touchPedal(){return false}function $(){return {value:100}}
   let keys={gas:true},controlMode='wheel',x=0,z=100,a=0,v=0,steer=0,cmd=0,onlineRace=online;
   // Planar rigid body.`+spec+`
   motor=motors[9];conditions.startHeat=55;resetTyres();gripModel=mode;charge=soc;fidelityPack=fidelityApi.pack(soc);
   for(let i=0;i<180*10;i++)drive(1/180);
   const straight=v;
   for(let i=0;i<180*10;i++){cmd=.8;drive(1/180)}
   ({straight,charge,f:fronts.wear,r:rears.wear,mechanicalWh:fidelityPack.mechanicalWh,voltage:fidelityPack.voltage})
  `,c);
 }
 const stable=run('stable'),full=run('fidelity'),low=run('fidelity',3),online=run('fidelity',100,true);
 console.log({stable,full,low,online});
 assert.equal(stable.f,0);assert.equal(stable.r,0);assert.equal(stable.mechanicalWh,0);
 assert.ok(full.f>0&&full.r>0&&full.charge<100&&full.mechanicalWh>0&&full.voltage<54);
 assert.ok(full.straight>low.straight+2);
 assert.equal(online.f,0);assert.equal(online.mechanicalWh,0);
});
test('shared opponent consumes electrical energy, tire work, pressure and pack limits independently',()=>{
 const make=(soc=100,remaining=100)=>F.opponent(55,{soc,remaining});
 function sprint(initial,curve=0,pressure=100,compound='medium',skill=1){
  const o=make(...initial);let speed=0;
  for(let i=0;i<180*120;i++){
   const force=Math.min(906,5805/Math.max(1,speed))*Math.max(0,Math.min(1,(15.55-speed)*2));
   const gf=F.grip(o.front),gr=F.grip(o.rear);
   const p=F.opponentStep(o,1/180,{speed,targetSpeed:curve?9:15.55,motorForce:force,mass:175,lf:.57,lr:.48,frontGrip:gf,rearGrip:gr,curvature:curve,accelSkill:skill,brakeSkill:skill,frontPressure:pressure,rearPressure:pressure,compound});
   speed=p.speed;
   assert.ok(p.traction>=0&&p.traction<=force+1e-8);
   assert.ok(Math.hypot(p.frontLong,Math.sqrt(Math.max(0,p.frontCap*p.frontCap-p.frontLong*p.frontLong)))<=p.frontCap+1e-8);
  }
  assert.ok(Math.abs(o.pack.drawWh-o.pack.mechanicalWh-o.pack.lossWh-o.pack.auxWh)<1e-7);
  return {o,speed};
 }
 const full=sprint([100,100]),low=sprint([8,100]),worn=sprint([100,40],.13),corner=sprint([100,100],.13),hard=sprint([100,100],.13,100,'hard'),soft=sprint([100,100],.13,80,'soft');
 assert.ok(full.speed>14&&full.o.pack.soc<100&&full.o.pack.soc>75);
 assert.ok(low.speed<full.speed&&low.o.pack.soc<8);
 assert.ok(corner.o.front.wear>full.o.front.wear);
 assert.ok(soft.o.front.wear>hard.o.front.wear);
 assert.ok(worn.o.front.wear>.60&&F.grip(worn.o.front)<F.grip(corner.o.front));
 assert.equal(F.opponent(55,{soc:4,remaining:12}).pack.soc,100);
});
test('opponent braking consumes auxiliary energy only, has finite load and cannot accelerate empty pack',()=>{
 const o=F.opponent(55,{soc:100,remaining:70});
 let speed=10;
 for(let i=0;i<180*2;i++)speed=F.opponentStep(o,1/180,{speed,targetSpeed:0,frontGrip:F.grip(o.front),rearGrip:F.grip(o.rear),motorForce:5805/Math.max(1,speed),brakeForce:1250,mass:175,curvature:.05}).speed;
 assert.ok(speed<.1);assert.equal(o.pack.mechanicalWh,0);assert.ok(o.pack.auxWh>0&&o.pack.soc<100);
 assert.ok(o.front.wear>.3&&o.rear.wear>=.3&&Number.isFinite(o.loadShift));
 o.pack.soc=0;
 const r=F.opponentStep(o,.05,{speed:0,targetSpeed:10,motorForce:500,mass:175,frontGrip:1,rearGrip:1});
 assert.equal(r.speed,0);assert.equal(r.traction,0);
});
test('simulation race uses same class and starting settings; separate local record and excludes public rank',()=>{
 assert.match(html,/resources:fidelityApi\.opponent\(conditions\.startHeat,fidelitySetup\)/);
 assert.match(html,/aiFidelity=fidelityApi\.opponent\(conditions\.startHeat,fidelitySetup\)/);
 assert.match(html,/function fidelityBotStep/);assert.match(html,/if\(sim\)\{/);
 assert.match(html,/ek-fidelity-v2:/);assert.match(html,/fidelityOpponents=fidelityOpponentRows\(\)/);
 assert.match(html,/function canBoost\(\)\{return .*fidelityOn\(\).*race\|\|contactMode/);
 assert.match(html,/function simRivalSkin/);
});
