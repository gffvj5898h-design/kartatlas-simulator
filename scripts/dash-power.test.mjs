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
 const clamp=(n,lo,hi)=>min(hi,max(lo,n)),isKazan=false,barriers=[];
 function slopeAt(){return 0}
 function driverHeight(){return 0}
 function steeringInput(){return 0}
 function touchPedal(){return false}
 function $(){return {value:100}}
 let keys={gas:true},controlMode='wheel',x=0,z=0,a=0,v=0,steer=0;
 \n// Planar rigid body.`+spec+'\nmotor=motors[hp];',c);
 return (s)=>vm.runInContext(s,c);
}
test('traction power tracks physics, zero while coasting or braking, not electric draw',()=>{
 for(const hp of [6,9]){
  const run=rig(hp);
  assert.equal(run('rearAxleWatts(250,10)'),2500);
  assert.equal(run('rearAxleWatts(-250,10)'),0);
  assert.equal(run('rearAxleWatts(-250,-2)'),500);
  assert.equal(run('drive(1/180);motorWatts'),0);
  const a=run('let peak=0;for(let i=0;i<430;i++){drive(1/180);peak=max(peak,motorWatts)}({peak,charge})');
  assert.ok(a.charge<100&&a.peak>1600&&a.peak<=3870*hp/6+.01,JSON.stringify(a));
  assert.equal(run('keys={};drive(1/180);motorWatts'),0);
  assert.equal(run('keys={gas:true,brake:true};drive(1/180);motorWatts'),0);
  assert.equal(run('charge=0;keys={gas:true};drive(1/180);motorWatts'),0);
  assert.equal(run('motorWatts=1395;resetForces();motorWatts'),0);
 }
});
test('captured power has a known index; older replays show unavailable rather than stale data',()=>{
 assert.match(html,/rears\.temp,charge,motor\.hp,motorWatts\]/);
 assert.match(html,/Number\.isFinite\(a0\[18\]\)&&Number\.isFinite\(b\[18\]\)\?p\[18\]:null/);
 assert.match(html,/watts==null\?'—':/);
});
