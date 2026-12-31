import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const html=readFileSync('public/index.html','utf8');
const spec=html.split('// Planar rigid body.')[1].split('</script>')[0];
function capture(input,model,hp=9){
 const c=vm.createContext({window:{},input,model,hp});
 vm.runInContext(`
 const {PI,cos:C,sin:S,atan2:A,hypot:H,min,max,abs,sqrt}=Math;
 const clamp=(n,lo,hi)=>min(hi,max(lo,n)),isKazan=false,barriers=[];
 function slopeAt(){return 0}
 function driverHeight(){return 0}
 function steeringInput(){return hand}
 function touchPedal(){return false}
 function $(){return {value:100}}
 let onlineRace=input.legacy===true,keys={},controlMode='wheel',x=0,z=0,a=0,v=input.kmh/3.6,steer=0,hand=0;
 \n// Planar rigid body.`+spec,c);
 return vm.runInContext(`
 gripModel=model;conditions.trackGrip=input.track??100;conditions.startHeat=input.temp??55;
 motor=motors[hp];resetTyres();resetForces();lateralSpeed=input.side??0;yaw=input.rotation??0;
 if(input.analog)stick=0;
 const trace=[];
 for(let i=0;i<Math.round(180*(input.seconds??2));i++){
  const t=i/180;
  hand=t<(input.release??1)?(input.hand??.65):0;
  keys={gas:t>=(input.gasAt??1e5)&&t<(input.lift??1e5)};
  drive(1/180);
  trace.push({t,beta:abs(A(lateralSpeed,max(.15,v)))*180/PI,v:v*3.6,z,x,a:a*180/PI,angle:steer*180/PI,temp:rears.temp});
 }
 const maxOf=(key)=>Math.max(...trace.map(r=>Math.abs(r[key])));
 ({beta:maxOf('beta'),wheel:maxOf('angle'),a:maxOf('a'),delta:trace.at(-1),heat:[22,38,46,55,72,78,95].map(compound)})`,c);
}
const scenarios=[
 ['30 km/h warm, 65% steering + gas',{kmh:30,analog:true,gasAt:.16,release:1.04,lift:1.04,side:.24,rotation:.1}],
 ['43 km/h warm, full key steering',{kmh:43,temp:55,hand:1,gasAt:.18,release:.73,lift:.88}],
 ['34 km/h warm, corner exit while steering unwinds',{kmh:34,temp:55,hand:.51,analog:true,gasAt:.48,release:.81,lift:1.4}],
 ['12 km/h warm hairpin',{kmh:12,temp:55,hand:1,release:1,seconds:1}],
 ['47 km/h warm, tight corner with reduced track grip',{kmh:47,temp:55,track:80,hand:1,gasAt:.2,release:1}]
];
test('warm-tyre stability improves on turn-in and on power, with steering left at hairpin speed',()=>{
 for(const [name,input] of scenarios){
  for(const hp of [6,9]){
   const old=capture(input,'classic',hp),next=capture(input,'stable',hp);
   console.log(hp,name,JSON.stringify({peakSlip:[old.beta,next.beta].map(x=>+x.toFixed(2)),angle:[old.wheel,next.wheel].map(x=>+x.toFixed(1)),heading:[old.a,next.a].map(x=>+x.toFixed(1)),vEnd:[old.delta.v,next.delta.v].map(x=>+x.toFixed(1))}));
   if(input.kmh<15){
    assert.ok(next.wheel>=27&&next.a>=30);
   }else{
    assert.ok(next.beta<old.beta*.84,name);
    assert.ok(next.a>Math.min(34,old.a*.55),name);
   }
  }
 }
 const dry=capture({kmh:34,hand:.7,gasAt:.1},'stable');
 const loose=capture({kmh:34,hand:.7,gasAt:.1,track:80},'stable');
 assert.ok(dry.heat[0]<dry.heat[3]&&dry.heat[3]===dry.heat[4]&&dry.heat[4]>dry.heat[6]);
 assert.ok(loose.a<dry.a);
});
test('standing, high-speed straight and full-lock hairpin remain safe and distinct',()=>{
 const straight={kmh:0,hand:0,gasAt:0,seconds:8,legacy:true};
 const a=capture(straight,'classic'),b=capture(straight,'stable');
 assert.equal(a.beta,0);assert.equal(b.beta,0);
 assert.ok(Math.abs(a.delta.v-b.delta.v)<.6);
 const wide=capture({kmh:47,hand:1,release:1.2,track:80},'stable');
 assert.ok(wide.wheel<8&&wide.beta>1&&wide.a>20);
});
