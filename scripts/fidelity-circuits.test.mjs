import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync as read} from 'node:fs';
import {getTrack} from '../relay/kirov-physics.mjs';
const html=read('public/index.html','utf8');
const cut=(a,b)=>{const i=html.indexOf(a),j=html.indexOf(b,i);assert.ok(i>=0&&j>=0,a);return html.slice(i,j)};
const spec='// Planar rigid body.'+html.split('// Planar rigid body.')[1].split('</script>')[0];
const source=read('public/fidelity.js','utf8')+read('public/tuning.js','utf8')+read('public/contact-ai.js','utf8');
const factory=new Function('trackData','opts','performance',`
const window={};
`+source+`
const {PI,cos:C,sin:S,atan2:A,hypot:H,min,max,abs,sqrt,floor}=Math;
const clamp=(n,lo,hi)=>min(hi,max(lo,n)),diff=a=>A(S(a),C(a));
const {at,theta,levelAt,route,N,barriers}=trackData;
const isKazan=trackData.multi,isKazanV3=trackData.track==='kazan-v3',isKazanV3Wide=trackData.layout_revision==='wide',isShikana=false,isParis=false,isMultilevel=isKazan;
const garage=isKazan?[{id:'kazan-rsx'},{id:'kazan-sport'}]:[{id:'test'}],selectedKart=isKazan?1:0;
const functionUnused=0,dir=opts.dir;
let activeRaceLaps=opts.raceLaps??3;
let progress=0,x=0,z=0,a=0,v=0,camA=0,steer=0,total=0,op=0,os=0,laps=[],race=true,contactMode=true,contactCount=6,pack=[],onlineRace=false,weekendTail=true,weekendSession=null,weekendBotClock=0;
function slopeAt(i){return isMultilevel?(levelAt(i+5)-levelAt(i-5))/1.8:0}
function driverHeight(){return levelAt(progress*dir)}
function kartImpact(){}
const botLevels={easy:{pace:.82,accel:.78,brake:.88},normal:{pace:1,accel:1,brake:1},hard:{pace:1.10,accel:1.17,brake:1.09}};
const botLevel=opts.level??'normal',botTune=()=>botLevels[botLevel];
`+spec+`
const bend=route.map((p,i)=>abs(diff(theta(i+9)-theta(i-9)))/3.24);
function packModelIndex(i){return selectedKart}
`+cut('function pose(p){','function packPlace(){')+`
gripModel='fidelity';fidelitySetup=fidelityApi.setup(opts.initial);conditions.startHeat=55;conditions.trackGrip=100;motor=motors[9];
raceTune=opts.tune?tuningApi.normalize(opts.tune):null;
resetTyres();fidelityPack=fidelityApi.pack(fidelitySetup.soc);charge=fidelityPack.soc;
startContactGrid();
const initial=pack.map(b=>({id:b.index,soc:b.resources.pack.soc,wear:b.resources.front.wear,mass:b.mass,profile:b.profile?.id??null}));
const start=performance.now();
for(let i=0;i<180*(activeRaceLaps===3?240:480)&&!pack.every(b=>b.finish);i++){total+=1/180;advancePack(1/180);packContacts();}
return {initial,total,elapsed:performance.now()-start,finish:pack.map(b=>({id:b.index,seconds:b.finish,progress:b.p,soc:b.resources.pack.soc,voltage:b.resources.pack.voltage,wearF:b.resources.front.wear,wearR:b.resources.rear.wear,tF:b.resources.front.temp,tR:b.resources.rear.temp,mechanicalWh:b.resources.pack.mechanicalWh,energyError:Math.abs(b.resources.pack.drawWh-b.resources.pack.lossWh-b.resources.pack.mechanicalWh-b.resources.pack.auxWh)}))};
`);
test('real Kirov route: five independent simulated-resource bots complete three laps, low starting SOC and tyre condition matter',()=>{
 const track=getTrack('kirov');
 const fresh=factory(track,{dir:1,initial:{soc:100,remaining:100}},performance);
 const depleted=factory(track,{dir:1,initial:{soc:8,remaining:40}},performance);
 console.log('Kirov fresh',JSON.stringify(fresh));console.log('Kirov low/worn',JSON.stringify(depleted));
 for(const [run,soc,wear] of [[fresh,100,0],[depleted,8,.6]]){
  assert.equal(run.initial.length,5);assert.ok(run.initial.every(b=>b.soc===soc&&Math.abs(b.wear-wear)<1e-8&&b.mass===175));
  assert.ok(run.finish.every(b=>b.seconds>0&&b.progress>=track.N*3&&b.soc<soc&&b.wearF>wear&&b.wearR>wear&&b.energyError<1e-7));
  assert.ok(new Set(run.finish.map(b=>b.soc.toFixed(5))).size>1);
 }
 assert.ok(depleted.finish.reduce((m,b)=>m+b.seconds,0)>fresh.finish.reduce((m,b)=>m+b.seconds,0)*1.07);
});
test('real Kazan wide grade/route: equal Sport profile and tuned mass, five independent packs',()=>{
 const track=getTrack('kazan-v3','wide'),run=factory(track,{dir:-1,initial:{soc:100,remaining:70},tune:{mass:-10,compound:'soft',rearPressure:90,power:115}},performance);
 console.log('Kazan tuned',JSON.stringify(run));
 assert.ok(run.initial.every(b=>b.profile==='kazan-sport'&&b.mass===251&&Math.abs(b.wear-.3)<1e-8));
 assert.ok(run.finish.every(b=>b.seconds>0&&b.progress>=track.N*3&&b.soc<100&&b.wearF>.3&&b.wearR>.3&&b.energyError<1e-7));
});

test('actual Kirov endurance: five distinct resources persist for five and ten full laps, no early bot finish',()=>{
 const track=getTrack('kirov');
 const five=factory(track,{dir:1,initial:{soc:100,remaining:100},raceLaps:5},performance);
 const ten=factory(track,{dir:1,initial:{soc:100,remaining:100},raceLaps:10},performance);
 console.log('actual Kirov distance',JSON.stringify({five,ten}));
 for(const [run,length] of [[five,5],[ten,10]]){
   assert.equal(run.finish.length,5);
   assert.ok(run.finish.every(b=>b.seconds>0&&b.progress>=track.N*length&&b.progress<track.N*length+10&&b.soc<100&&b.wearF>0&&b.wearR>0&&b.energyError<1e-6));
 }
 for(const [i,b] of ten.finish.entries()){
   assert.ok(b.seconds>five.finish[i].seconds);
   assert.ok(b.soc<five.finish[i].soc&&b.wearF>five.finish[i].wearF&&b.wearR>five.finish[i].wearR);
 }
});
