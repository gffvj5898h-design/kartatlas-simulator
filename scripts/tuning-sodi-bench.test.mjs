import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const html=readFileSync('public/index.html','utf8'),mod=readFileSync('public/tuning.js','utf8');
const spec=html.split('// Planar rigid body.')[1].split('</script>')[0];
function rig(id,track,setup,hp){
 const c=vm.createContext({window:{},id,track,setup,hp});
 vm.runInContext(mod,c);
 vm.runInContext(`
 const {PI,cos:C,sin:S,atan2:A,hypot:H,min,max,abs,sqrt}=Math;
 const clamp=(n,lo,hi)=>min(hi,max(lo,n)),isKazan=track==='kazan',isKazanV3=isKazan,isShikana=track==='shikana',isParis=track==='paris',barriers=[];
 function slopeAt(){return 0}function theta(){return 0}const progress=0,dir=1,diff=x=>x;
 function driverHeight(){return 0}function steeringInput(){return 0}function touchPedal(){return false}function $(){return {value:100}}
 let keys={gas:true},controlMode='wheel',x=0,z=100,a=0,v=0,steer=0,onlineRace=false;
 const garage=[{id}],selectedKart=0;
 // Planar rigid body.`+spec+`
 motor=motors[hp];conditions.startHeat=55;resetTyres();raceTune=tuningApi.normalize(setup);
 const k=sodiKart(),ctrl=driveController(),force=k?v=>sodiMotor(k,v,hp,1,true):ctrl?v=>kirovMotor(ctrl,v,true):v=>min(604*hp/6,3870*hp/6/max(1,v))*clamp((14.7-v)*2,0,1);
 const cfg={force,mass:k?.mass??175,inertia:k?.inertia??63,lf:k?.lf??.57,lr:k?.lr??.48,brakeForce:k?.brakeForce??1250,response:ctrl?.response??.066,grip:available(55)*(k?.grip??1),temp:55,stable:true};
 const approx=tuningApi.bench(raceTune,cfg);
 let t30=null,time=0;
 for(let i=0;i<180*45;i++){drive(1/180);time+=1/180;if(t30===null&&v>=30/3.6)t30=time}
 const top=v*3.6;
 resetForces();resetTyres();x=0;z=100;a=0;v=30/3.6;keys={brake:true};time=0;
 while(v>.12&&time<12){drive(1/180);time+=1/180}
 `,c);
 return vm.runInContext('({approx,t30,top,brake:x})',c);
}
test('bench uses each venue and Sodi model mass, motor profile and governor rather than Kirov constants',()=>{
 const cases=[['kazan-lrx','kazan',6],['kazan-rsx-teen','kazan',6],['kazan-rsx','kazan',6],['kazan-sport','kazan',9],['kazan-2drive','kazan',6],['shikana-1','shikana',9],['paris-sr5-study','paris',9],['pulse','kirov',6]];
 const setup={gear:110,power:115,mass:10,compound:'soft',brake:110};
 for(const [id,track,hp] of cases){
  const a=rig(id,track,setup,hp);
  console.log(id,a);assert.ok(Math.abs(a.approx.zero30-a.t30)<.25,JSON.stringify(a));assert.ok(Math.abs(a.approx.top60-a.top)<1.0,JSON.stringify(a));assert.ok(Math.abs(a.approx.brake30-a.brake)<.6,JSON.stringify(a));
 }
});
