import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync as read} from 'node:fs';
const html=read('public/index.html','utf8'),authority=read('public/authority-game.js','utf8');
const clip=(a,b)=>{const i=html.indexOf(a),j=html.indexOf(b,i);assert.ok(i>=0&&j>i);return html.slice(i,j);};
const controls=clip('const touchReverseWait=.65;','function steeringInput(){');
const spec=html.split('// Planar rigid body.')[1].split('</script>')[0];
function rig(hp=9){
 const context=vm.createContext({window:{},hp});
 vm.runInContext(`
 const {PI,cos:C,sin:S,atan2:A,hypot:H,min,max,abs,sqrt}=Math;
 const clamp=(n,lo,hi)=>min(hi,max(lo,n)),isKazan=false,barriers=[];
 function slopeAt(){return 0}function driverHeight(){return 0}function steeringInput(){return 0}
 const elements=new Map(),events=[];
 function $(id){if(!elements.has(id))elements.set(id,{value:100,dataset:{},setAttribute(){}});return elements.get(id);}
 const document={hidden:false,querySelector(){return null},querySelectorAll(){return []}};
 const pedalPointers=new Map();let padState={};
 function padAmount(k){return Number(padState[k])||0;}
 function pedalFraction(k){return controlMode!=='gamepad'||keys[k]||pedalPointers.has(k)?1:padAmount(k);}
 function startInput(key){events.push(key)}
 let keys={},controlMode='buttons',x=0,z=100,a=0,v=0,steer=0,onlineRace=false,ready=0,onlineHidden=false,onlineConnectionFrozen=false,lensEdit=false,state='go',steeringPointer=null,rimDrag=null;
 // Planar rigid body.`+spec+'\n'+controls+`
 motor=motors[hp];conditions.startHeat=55;resetTyres();
 function step(){updateTouchReverse(1/180);drive(1/180);}
 function steps(n){for(let i=0;i<n;i++)step();return v;}
 function press(key){pedalPointers.set(key,key);if(key==='brake'||key==='gas')resetTouchReverse();}
 function release(key){pedalPointers.delete(key);if(key==='brake'||key==='gas')resetTouchReverse();}
 function snap(){return {v,lateralSpeed,yaw,braking,gas:ekTGas,brake:ekTBrake,held:touchReverseHeld,reverse:touchReverseActive,rawReverse:touchPedal('reverse'),rawBrake:touchPedal('brake'),motorWatts,driveDemand,events:events.slice()};}
 `,context);
 return code=>JSON.parse(JSON.stringify(vm.runInContext(code,context)??null));
}
test('real local solver: moving kart brakes, only sustained stationary touch hold reverses',()=>{
 const run=rig();
 const a=run(`v=30/3.6;press('brake');let moving=[];while(v>.055){step();moving.push(snap());if(moving.length>2000)throw Error('failed to stop')}({first:moving[0],last:moving.at(-1),minimum:Math.min(...moving.map(s=>s.v)),allBrake:moving.every(s=>s.braking&&!s.reverse&&!s.rawReverse),n:moving.length})`);
 assert.ok(a.allBrake);assert.ok(a.minimum>=-.055);assert.ok(a.first.brake===1&&a.first.gas===0);assert.ok(a.last.held===0);
 // A normal brake tap/release does not reverse.
 const short=run("steps(45);release('brake');steps(100);snap()");
 assert.equal(short.reverse,false);assert.ok(Math.abs(short.v)<.055);assert.ok(short.driveDemand===0);
 const wait=run("press('brake');steps(116);snap()");
 assert.equal(wait.reverse,false);assert.equal(wait.rawBrake,true);
 const reverse=run("steps(60);snap()");
 assert.ok(reverse.v<-.2);assert.equal(reverse.reverse,true);assert.equal(reverse.rawBrake,false);assert.equal(reverse.rawReverse,true);assert.equal(reverse.gas,0);assert.equal(reverse.brake,0);assert.deepEqual(reverse.events,['reverse']);
 const released=run("release('brake');step();snap()");
 assert.equal(released.reverse,false);assert.equal(released.rawReverse,false);assert.equal(released.driveDemand,0);
 const forward=run("press('gas');let initial=v;step();let brakingFirst=braking;steps(360);({initial,brakingFirst,...snap()})");
 assert.ok(forward.initial<0&&forward.brakingFirst&&forward.v>1&&forward.gas===1&&!forward.braking);
});
test('holding brake cannot arm on a sliding or spinning kart, penalty lock, prestart, lost focus, or simultaneous gas',()=>{
 const run=rig();
 for(const init of ['lateralSpeed=.2','yaw=.2','ready=1','startTractionLock=1','onlineHidden=true','state="paused"','document.hidden=true','charge=0','keys.gas=true','keys.brake=true']){
  const out=run(`v=0;resetForces();ready=0;onlineHidden=false;state='go';document.hidden=false;charge=100;keys={};resetTouchReverse();press('brake');${init};for(let i=0;i<200;i++)updateTouchReverse(1/180);snap()`);
  assert.equal(out.reverse,false,init);assert.equal(out.held,0,init);assert.equal(out.rawReverse,false,init);
 }
 const conflict=run("ready=0;keys={};state='go';press('brake');press('gas');steps(250);snap()");
 assert.ok(Math.abs(conflict.v)<.055);assert.equal(conflict.reverse,false);assert.equal(conflict.braking,true);
});
test('pointer interruptions clear the latch and leave multi-touch steering independent',()=>{
 const run=rig();
 assert.ok(run("press('brake');steps(150);snap()").reverse);
 const after=run("pedalPointers.set('left',1);clearTouch();snap()");
 assert.equal(after.reverse,false);assert.equal(after.rawReverse,false);assert.equal(after.rawBrake,false);assert.equal(run('pedalPointers.size'),0);
 assert.ok(run("press('brake');v=0;lateralSpeed=yaw=0;steps(118);snap()").reverse);
 // New gas touch suppresses reverse even while brake is held; brake wins.
 assert.equal(run("press('gas');step();snap()").reverse,false);
 assert.equal(run('braking'),true);
 assert.equal(run('touchPedal("brake")'),true);
});
test('legacy keyboard and explicit gamepad reverse/brake remain separate, not touch-hold mapped',()=>{
 const run=rig();
 const keyboard=run("keys={brake:true};steps(400);snap()");
 assert.equal(keyboard.reverse,false);assert.ok(Math.abs(keyboard.v)<.055);
 const keyboardReverse=run("keys={reverse:true};steps(100);snap()");
 assert.ok(keyboardReverse.v<-.2);
 const controller=run("keys={};v=0;resetTouchReverse();controlMode='gamepad';padState={brake:.6};steps(200);snap()");
 assert.equal(controller.reverse,false);assert.ok(Math.abs(controller.v)<.055);assert.ok(Math.abs(controller.brake-.6)<1e-8);
 assert.ok(run("padState={reverse:1};steps(140);snap()").v<-.3);
});
test('authority touch reverse accumulates fresh server ticks, not interpolation or stale snapshots, and retains existing protocol keys',()=>{
 const run=rig();
 const stale=run("press('brake');onlineRace=true;let p={v:0,lateralSpeed:0,yaw:0};for(let i=0;i<500;i++)updateTouchReverse(.03,p,20,true);snap()");
 assert.equal(stale.held,0);assert.equal(stale.reverse,false);
 const moving=run("for(let t=30;t<300;t+=10)updateTouchReverse(.03,{v:4,lateralSpeed:0,yaw:0},t,true);snap()");
 assert.equal(moving.held,0);assert.equal(moving.reverse,false);
 const locked=run("for(let t=310;t<600;t+=10)updateTouchReverse(.03,p,t,false);snap()");
 assert.equal(locked.reverse,false);
 const arming=run("for(let t=600;t<=690;t+=10)updateTouchReverse(.03,p,t,true);snap()");
 assert.equal(arming.reverse,false);assert.ok(arming.held<.65);
 const backwards=run("for(let t=700;t<=760;t+=10)updateTouchReverse(.03,p,t,true);snap()");
 assert.equal(backwards.rawReverse,true);assert.equal(backwards.rawBrake,false);
 assert.equal(run("updateTouchReverse(.03,{v:1,lateralSpeed:0,yaw:0},770,true);snap()").reverse,false);
 assert.match(authority,/updateTouchReverse\(dt,s,room.tick,can&&me.finishMs===null&&!me.dnf/);
 assert.match(authority,/const input=\{gas:can&&!brake.*brake:!!brake\|\|!can,reverse:can&&!brake/);
});
test('HUD has labelled icons, only two transparent pedal shapes, arrow-only steering and no separate touch reverse button',()=>{
 const tray=clip('<div id="touch" data-input="buttons">','<section id="end"');
 assert.doesNotMatch(tray,/data-key="reverse"/);
 assert.equal((tray.match(/class="kartPedal"/g)||[]).length,2);
 for(const key of ['brake','gas','left','right'])assert.match(tray,new RegExp('data-key="'+key+'" aria-label="'));
 assert.match(html,/id="reset" aria-label="Вернуть карт на трассу/);
 assert.match(html,/id="pause" data-action="pause" aria-label="Пауза"/);
 assert.match(html,/setPauseButtonMode\(true\)/);assert.match(authority,/setPauseButtonMode\(true,true\)/);
 assert.match(html,/\.pedalPlate\{fill:currentColor;fill-opacity:\.16/);
 assert.match(html,/#touch #pad #turnKeys button\{background:transparent;border:0/);
 assert.match(html,/#touch\.pad-connected,#boostButton\.pad-connected\{display:none!important\}/);
});
