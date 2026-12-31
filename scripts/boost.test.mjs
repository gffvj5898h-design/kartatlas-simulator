import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const html=readFileSync('public/index.html','utf8');
const spec=html.split('// Planar rigid body.')[1].split('</script>')[0];
function rig(hp){
 const c=vm.createContext({window:{},hp});
 vm.runInContext(`
 const {PI,cos:C,sin:S,atan2:A,hypot:H,min,max,abs,sqrt}=Math;
 const clamp=(n,lo,hi)=>min(hi,max(lo,n)),isKazan=true,barriers=[]; const progress=0,dir=1,diff=x=>x,theta=()=>0;
 function slopeAt(){return 0}
 function driverHeight(){return 0}
 function steeringInput(){return 0}
 function touchPedal(){return false}
 function $(){return {value:100}}
 let keys={gas:true},controlMode='wheel',x=0,z=0,a=0,v=8,steer=0,onlineRace=false;
 \n// Planar rigid body.`+spec+'\nmotor=motors[hp];',c);
 return s=>vm.runInContext(s,c);
}
test('BOOST only Kazan RSX Sport offline, session credit can be reused on the same lap',()=>{
 const run=rig(9);
 assert.equal(run("boostEligible(true,9,'kazan-sport',false)"),true);
 for(const args of ["false,9,'kazan-sport',false","true,6,'kazan-rsx',false","true,9,'kazan-sport',true","true,9,'kazan-rsx',false"])
  assert.equal(run('boostEligible('+args+')'),false);
 assert.equal(run('activateBoost(0,1)'),true);
 assert.equal(run('activateBoost(0,2)'),false);
 assert.equal(run('cancelBoost();boostUsed'),true);
 assert.equal(run('activateBoost(0,2)'),true);
 assert.ok(run('for(let i=0;i<180;i++)drive(1/180);boostBudget')<15);
 const remaining=run('cancelBoost();boostBudget');assert.ok(remaining>13.9&&remaining<14.1);
 assert.equal(run('activateBoost(0,3)'),true);assert.equal(run('boostRemaining'),remaining);
 assert.equal(run('cancelBoost();boostBudget=0;activateBoost(1,30)'),false);
 assert.equal(run('resetBoost();boostAvailable(0,0)&&!boostUsed'),true);
});
test('drive demand, higher governor and battery use increase; brake preserves reserve',()=>{
 const base=rig(9),pulse=rig(9);
 const standard=base('motorForce(10)');
 assert.equal(pulse('activateBoost(0,0);motorForce(10)'),standard*1.25);
 assert.equal(base('motorForce(15)'),0);assert.ok(pulse('motorForce(15)')>0);
 const a=base('for(let i=0;i<180;i++)drive(1/180);({v,charge})');
 const b=pulse('for(let i=0;i<180;i++)drive(1/180);({v,charge})');
 assert.ok(b.v>a.v&&b.charge<a.charge,JSON.stringify({a,b}));
 assert.equal(pulse('keys={gas:true,brake:true};drive(1/180);boostRemaining'),0);
 assert.equal(pulse('motorWatts'),0);
 assert.equal(pulse('boostUsed'),true);assert.ok(pulse('boostBudget')>13.9);
});
test('15-second credit expires, held BOOST supplies gas, legacy boards remain protected',()=>{
 const run=rig(9);
 assert.ok(run('activateBoost(0,0);keys={};for(let i=0;i<180;i++)drive(1/180);v')>8);
 assert.equal(run('for(let i=0;i<2521;i++)drive(1/180);boostRemaining'),0);
 assert.equal(run('boostBudget'),0);
 assert.equal(run('motorWatts'),0);
 assert.match(html,/if\(n&&boosted&&!sodi\)return/);
 assert.match(html,/if\(typeof boostUsed!==.*&&boostUsed\)return;/);
 assert.match(html,/if\(data.layout!==3&&data.boosted\)return;/);
 assert.match(html,/latest.boosted\?boostKey:key/);
 assert.match(html,/boostButton.onpointerdown=.*boostInput\(e.pointerId\)/);
 assert.match(html,/onpointerup=boostButton.onpointercancel=boostButton.onlostpointercapture=e=>boostRelease\(e.pointerId\)/);
 assert.match(html,/onkeyup=e=>\{if\(e.code==='KeyB'\)boostRelease\('B'\)/);
 assert.match(html,/e.code==='KeyB'&&state==='go'/);
 assert.doesNotMatch(html,/cancelBoost\(\);ekTLog\(true\);if\(!onlineRace\)window.EkartTelemetry\?\.save\(false\)/);
});
test('optional unlimited mode removes software governor offline only and excludes shared scores',()=>{
 const run=rig(9);
 assert.equal(run('motorForce(16)'),0);
 assert.ok(run('speedLimiter=false;motorForce(16)')>0);
 assert.equal(run('onlineRace=true;motorForce(16)'),0);
 assert.ok(run('onlineRace=false;motorForce(16)')>0);
 assert.match(html,/if\(limiterDisabled\(\)\)\{[^\n]+вне общего зачёта/);
 assert.match(html,/limiterDisabled\(\)\?\x27ek-unlimited:/);
});
