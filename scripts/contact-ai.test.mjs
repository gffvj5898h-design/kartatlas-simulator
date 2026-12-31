import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const window={};
vm.runInNewContext(readFileSync('public/contact-ai.js','utf8'),{window});
const {contact,strategy}=window.EkartContactAI;
const html=readFileSync('public/index.html','utf8');
test('nose-to-tail transfers equal momentum using the mass on each side, without a reward for separating',()=>{
 const A={vx:12,vz:0,a:0,yaw:0,mass:175,inertia:63};
 const B={...A,vx:5,mass:181};
 const h=contact(A,B,-1,0,.3,-.3);
 assert.ok(h.j>500&&h.j<800&&h.closing===7);
 assert.ok(12-h.j/175<9&&5+h.j/181>8);
 assert.ok(Math.abs((12-h.j/175)*175+(5+h.j/181)*181-(12*175+5*181))<1e-8);
 assert.equal(contact(B,A,-1,0,.3,-.3).j,0);
 const side=contact({...A,vx:0,vz:-4},{...B,vx:0},0,1,.3,-.3);
 assert.ok(side.j>0&&Math.abs(side.r*side.j/B.inertia)>.5);
});
test('bot attacks a slower human or bot only through a free lane; avoids blind lunges in bends',()=>{
 const spec={bot:{lane:-.8,p:300,index:2,speed:9,attack:null},rivals:[{gap:4,lane:-.80,speed:7}],lo:-1.16,hi:1.16,turn:.05,t:7,level:'hard',pace:11};
 const side=strategy(spec);
 assert.ok(side.attack&&side.lane>.65&&side.speed<spec.pace);
 assert.equal(strategy({...spec,lo:-.41,hi:.42}).attack,null);
 assert.equal(strategy({...spec,rivals:[...spec.rivals,{gap:-1,lane:.80,speed:8}]}).attack,null);
 assert.equal(strategy({...spec,turn:.95}).attack,null);
 assert.equal(strategy({...spec,level:'easy',rivals:[{gap:8,lane:-.8,speed:7}]}).attack,null);
 assert.ok(strategy({...spec,bot:{...spec.bot,attack:side.attack},t:7.4,rivals:[]}).attack);
 assert.match(html,/pack\.concat\(player\)/);
 assert.match(html,/!isKazan\|\|abs\(altitude-driverHeight\(\)\)<=\.74/);
});
test('simulation retains bot lateral velocity and yaw across frames, then damps them without jumping levels',()=>{
 const script=html.split('function refreshBot(b){')[1].split('function packPlace(){')[0];
 const ctx=vm.createContext({window});
 vm.runInContext(`
 const {sin:S,cos:C,hypot:H,min,max,abs,floor,PI}=Math;
 const clamp=(n,lo,hi)=>max(lo,min(hi,n)),routeStep=.18;
 const laneBounds=()=>[-1.16,1.16], gridPose=(p,l)=>({x:p*routeStep,z:l,a:0});
 const theta=()=>0,diff=a=>a,levelAt=()=>0,driverHeight=()=>0;
 const tune={pace:1,accel:1,brake:1},botTune=()=>tune,botLevel='hard';
 const driveController=()=>null;
 const available=()=>1,conditions={startHeat:55},motor={hp:6},target=()=>11;
 let progress=50,dir=1,N=2333,total=1,x=9,z=.75,a=0,v=8,yaw=0,lateralSpeed=-6,isKazan=false;
 let sounds=0,kartImpact=()=>sounds++;
 let pack=[{x:9,z:0,p:50,a:0,lane:0,laneMotion:0,side:0,heading:0,spin:0,course:0,speed:5,index:0,mass:181,inertia:63,planAt:0,plan:null,attack:null}];
 function refreshBot(b){`+script,ctx);
 const r=vm.runInContext(`packContacts();let b=pack[0];const impact=[b.side,b.spin,b.lane,sounds];
 x=1000;progress=5000;
 for(let i=0;i<32;i++){total+=1/180;advancePack(1/180);}
 const drift=[b.side,b.heading,b.lane];
 for(let i=0;i<512;i++){total+=1/180;advancePack(1/180);}
 ({impact,drift,rest:[b.side,b.heading,b.lane]})`,ctx);
 assert.ok(r.impact[0]<-1&&r.impact[3]===1);
 assert.ok(Math.abs(r.drift[2])>Math.abs(r.impact[2])+.15,JSON.stringify(r));
 assert.ok(Math.abs(r.rest[0])<.01&&Math.abs(r.rest[1])<.025&&Math.abs(r.rest[2])<=1.16);
});
