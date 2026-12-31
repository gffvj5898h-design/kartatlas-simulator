import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';

const html=readFileSync(process.env.EKART_CONTROL_SOURCE||'public/index.html','utf8');
const body=html.slice(html.indexOf("const pad=$('pad')"),html.indexOf("function pose(p)"));
const connection=html.slice(html.indexOf("connection(n){")+ "connection(n){".length,html.indexOf("},error(m){$('onlineRoom')"));
function fixture(saved=null,savedProfile=null,oldCache=false){
 const c=vm.createContext({console,clearTimeout,setTimeout,performance: {now:()=>1234},saved,savedProfile});
 vm.runInContext(`
  const events={},starts=[];
  const data=new Map();
  function element(id){const classes=new Set();return {
   id,children:[],dataset:{},hidden:false,style:{setProperty(){}},classList:{add:x=>classes.add(x),remove:x=>classes.delete(x),has:x=>classes.has(x),toggle:(x,on)=>on?classes.add(x):classes.delete(x)},
   setAttribute(){},setPointerCapture(){},getBoundingClientRect:()=>({left:0,top:0,width:100,height:100}),click(){}
  }}
  const $=id=>{if(!data.has(id))data.set(id,element(id));return data.get(id)};
  const pedalEls=['gas','brake','reverse','left','right'].map(id=>{const el=$(id);el.dataset.key=id;return el});
  const document={hidden:false,querySelectorAll:s=>s==='[data-key]'?pedalEls:pedalEls.filter(e=>e.classList.has('down'))};
  const window={screen:{orientation:{angle:0}},addEventListener(){},removeEventListener(){},isSecureContext:true};
  let padList=[];const navigator={getGamepads:()=>padList};
  const addEventListener=(n,f)=>events[n]=f,matchMedia=()=>({matches:false}),profileWrites=new Map(),localStorage={getItem:key=>key==='ek-control'?saved:key==='ek-gamepad-profile-v1'?savedProfile:null,setItem(key,value){profileWrites.set(key,value)}};
  const clamp=(n,lo,hi)=>Math.min(hi,Math.max(lo,n)),{abs}=Math;
  let state='go',keys={},stick=null,onlineRace=false,onlineHidden=false,onlineConnectionFrozen=false,onlineInterrupted=false,lensEdit=null;
  let lateralSpeed=0,tyreFront=[0,0,0],tyreRear=[0,0,0],slip=0;
  const rumbleCalls=[];
  let ready=0,startTractionLock=0,charge=100,v=0,laps=[],total=0,isKazan=true,motor={hp:9},garage=[{id:'kazan-rsx-sport'}],selectedKart=0;
  let boostRemaining=0,boostBudget=15,prev=0,accumulator=0,onlineNetText='';
  function boostEligible(k,h,id,online){return k&&h===9&&!online}
  function activateBoost(){if(boostRemaining)return false;boostRemaining=boostBudget;return true}function cancelBoost(){boostRemaining=0}
  function limiterDisabled(){return false}function kazanPhysicsRevision(){return 'sodi-v1'}
  function startInput(k){starts.push(k)}
  function stop(){state='paused';keys={};clearTouch();cancelBoost()}
  function drawStart(){}function resume(){state='go'}function recover(){}
  function msg(){}function ptr(id=1,x=50,y=50){return {pointerId:id,clientX:x,clientY:y,button:0,preventDefault(){}}}
  function key(code,repeat=false){return {code,repeat,preventDefault(){}}}
 `+readFileSync('public/gamepad.js','utf8')+(oldCache?'\ndelete window.EkartGamepad.profile;delete window.EkartGamepad.createFeedback;\n':'\n')+body+`\nfunction connection(n){`+connection+`}\n
 function snap(){return {gas:!!keys.gas,pedal:touchPedal('gas'),brake:touchPedal('brake'),tilt:tiltAxis,steer:steeringInput(),boost:boostRemaining,budget:boostBudget,source:boostSource,axis:tiltCenter,frozen:onlineConnectionFrozen,hidden:onlineHidden,starts:starts.length,gamepadGas:padAmount('gas'),gamepadBrake:padAmount('brake')}}
 `,c);
 return code=>JSON.parse(JSON.stringify(vm.runInContext(code,c)??null));
}
test('rotating a phone immediately neutralizes steering, pedals and held BOOST, without consuming its credit',()=>{
 const run=fixture();
 const before=run("setMode('tilt');readTilt({beta:0,gamma:0});for(let i=0;i<8;i++)readTilt({beta:0,gamma:25});$('gas').onpointerdown(ptr(1));onkeydown(key('KeyW'));boostInput(2);snap()");
 assert.ok(before.steer>.5&&before.gas&&before.pedal&&before.boost>0);
 const after=run("window.screen.orientation.angle=90;events.orientationchange();snap()");
 assert.equal(after.steer,0);assert.equal(after.tilt,0);assert.equal(after.boost,0);assert.equal(after.budget,15);assert.equal(after.gas,false);assert.equal(after.pedal,false);assert.equal(after.source,null);assert.equal(after.axis,null);
 const next=run("readTilt({beta:12,gamma:0});snap()");
 assert.equal(next.steer,0);assert.notEqual(next.axis,null);
 assert.ok(run("for(let i=0;i<8;i++)readTilt({beta:35,gamma:0});snap()").steer>.4);
});
test('network loss blocks keyboard, pedals, wheel and tilt; recovery requires new input',()=>{
 const run=fixture();
 const before=run("onlineRace=true;setMode('tilt');readTilt({beta:0,gamma:0});for(let i=0;i<8;i++)readTilt({beta:0,gamma:25});$('gas').onpointerdown(ptr(1));onkeydown(key('KeyW'));snap()");
 assert.ok(before.gas&&before.pedal&&before.steer>.5);
 const lost=run("connection({failures:1});readTilt({beta:0,gamma:30});onkeydown(key('KeyW',true));$('gas').onpointerdown(ptr(3));$('brake').onpointerdown(ptr(4));snap()");
 assert.equal(lost.frozen,true);assert.equal(lost.steer,0);assert.equal(lost.gas,false);assert.equal(lost.pedal,false);assert.equal(lost.brake,false);
 assert.equal(run("setMode('wheel');pad.onpointerdown(ptr(5));pad.onpointermove(ptr(5,95,50));snap()").steer,0);
 const recovered=run("connection({failures:0,rtt:50});onkeydown(key('KeyW',true));snap()");
 assert.equal(recovered.frozen,false);assert.equal(recovered.gas,false);assert.equal(recovered.steer,0);
 const fresh=run("onkeydown(key('KeyW'));$('gas').onpointerdown(ptr(6));pad.onpointerdown(ptr(7));pad.onpointermove(ptr(7,95,50));snap()");
 assert.ok(fresh.gas&&fresh.pedal&&fresh.steer>.8);
 assert.equal(run("pad.onpointercancel(ptr(7));$('gas').onpointercancel(ptr(6));onkeyup(key('KeyW'));snap()").steer,0);
});
test('background/foreground blocks new input while hidden and resumes without a latched command',()=>{
 const run=fixture();
 let before=run("onlineRace=true;setMode('tilt');readTilt({beta:0,gamma:0});for(let i=0;i<8;i++)readTilt({beta:0,gamma:25});$('gas').onpointerdown(ptr(1));snap()");
 assert.ok(before.steer>.5);
 let hidden=run("document.hidden=true;document.onvisibilitychange();readTilt({beta:0,gamma:40});$('gas').onpointerdown(ptr(2));onkeydown(key('KeyW'));snap()");
 assert.equal(hidden.hidden,true);assert.equal(hidden.steer,0);assert.equal(hidden.gas,false);assert.equal(hidden.pedal,false);
 const restored=run("document.hidden=false;document.onvisibilitychange();onkeydown(key('KeyW',true));snap()");
 assert.equal(restored.hidden,false);assert.equal(restored.steer,0);assert.equal(restored.gas,false);
 const fresh=run("onkeydown(key('KeyW'));$('gas').onpointerdown(ptr(3));snap()");
 assert.equal(fresh.gas,true);assert.equal(fresh.pedal,true);
 const pagehide=run("events.pagehide();snap()");assert.equal(pagehide.gas,false);assert.equal(pagehide.pedal,false);assert.equal(pagehide.steer,0);
});
test('DualShock standard mapping forwards fresh steer and triggers; focus/network interruptions require neutral before rearming',()=>{
 const run=fixture();
 run("$('ekWelcome').hidden=true;setMode('gamepad');padList=[{id:'DUALSHOCK 4 Wireless Controller',index:0,connected:true,mapping:'standard',axes:[0,0,0,0],buttons:Array.from({length:17},()=>({value:0,pressed:false}))}];pollGamepad(10)");
 const active=run("padList[0].axes[0]=.6;padList[0].buttons[7].value=.5;pollGamepad(20);snap()");
 assert.ok(active.steer>.5&&active.steer<.6);assert.ok(active.gamepadGas>.45&&active.gamepadGas<.5);assert.equal(active.starts,1);
 assert.equal(run("pollGamepad(30);snap()").starts,1);
 const braking=run("padList[0].buttons[6].value=.8;pollGamepad(40);snap()");assert.equal(braking.gamepadGas,0);assert.ok(braking.gamepadBrake>.7);
 const lost=run("onlineRace=true;connection({failures:1});pollGamepad(50);snap()");assert.equal(lost.steer,0);assert.equal(lost.gamepadBrake,0);
 const restored=run("connection({failures:0,rtt:50});pollGamepad(60);snap()");assert.equal(restored.steer,0);assert.equal(restored.gamepadBrake,0);
 run("padList[0].axes[0]=0;padList[0].buttons[7].value=padList[0].buttons[6].value=0;pollGamepad(70)");
 const fresh=run("padList[0].buttons[7].value=.75;pollGamepad(80);snap()");assert.ok(fresh.gamepadGas>.7);
 assert.equal(run("padList=[];pollGamepad(90);snap()").gamepadGas,0);
});
test('new or invalid preference uses buttons by default and existing deliberate selections are preserved',()=>{
 for(const [saved,expected] of [[null,'buttons'],['garbage','buttons'],['wheel','wheel'],['tilt','tilt'],['gamepad','gamepad'],['buttons','buttons']]){
  const run=fixture(saved);assert.equal(run('controlMode'),expected);assert.equal(run("$('touch').dataset.input"),expected);
 }
 assert.match(html,/id="touch" data-input="buttons"/);
});

test('gamepad settings persist and reset through actual menu handlers; cannot edit during a race',()=>{
 const run=fixture('gamepad','{"zone":0.14,"curve":1.5}');
 assert.deepEqual(run('gamepadProfile'),{zone:.14,curve:1.5});assert.equal(run("$('gamepadDeadzone').value"),'14');
 assert.deepEqual(run("state='menu';$('gamepadDeadzone').value='20';$('gamepadDeadzone').oninput();$('gamepadCurve').value='2';$('gamepadCurve').onchange();JSON.parse(profileWrites.get(gamepadProfileKey))"),{zone:.2,curve:2});
 assert.deepEqual(run("state='go';$('gamepadDeadzone').value='7';$('gamepadDeadzone').oninput();gamepadProfile"),{zone:.2,curve:2});
 assert.deepEqual(run("state='menu';$('gamepadDefaults').onclick();gamepadProfile"),{zone:.08,curve:1});
 assert.deepEqual(fixture('buttons','bad JSON')('gamepadProfile'),{zone:.08,curve:1});
});

test('mixed browser cache with old gamepad script keeps original controls operational',()=>{
 const run=fixture('gamepad',null,true);assert.equal(run('controlMode'),'gamepad');assert.equal(run("$('gamepadDeadzone').disabled"),true);assert.equal(run("$('gamepadCurve').disabled"),true);
});

test('actual menu preference and game loop send vibration only for active offline driving; background cancels',()=>{
 const run=fixture('gamepad');
 run("$('ekWelcome').hidden=true;state='menu';$('gamepadRumble').checked=true;$('gamepadRumble').onchange();padList=[{id:'DUALSHOCK 4',index:0,connected:true,mapping:'standard',axes:[0,0,0,0],buttons:Array.from({length:17},()=>({value:0})),vibrationActuator:{playEffect(t,e){rumbleCalls.push(e);return new Promise(()=>{})},reset(){rumbleCalls.push('reset')}}}];pollGamepad(10)");
 assert.equal(run("profileWrites.get('ek-gamepad-rumble-v1')"),'1');
 assert.equal(run("state='go';pollGamepad(20);v=12;tyreFront=[.8,.9,0];slip=.8;updatePadFeedback(20);rumbleCalls.length"),1);
 assert.equal(run("document.hidden=true;document.onvisibilitychange();updatePadFeedback(110);rumbleCalls.at(-1)"),'reset');
 assert.equal(run("document.hidden=false;onlineRace=true;pollGamepad(200);updatePadFeedback(200);rumbleCalls.length"),2);
 assert.equal(run("state='menu';$('gamepadRumble').checked=false;$('gamepadRumble').onchange();profileWrites.get('ek-gamepad-rumble-v1')"),'0');
});
