import test from 'node:test';import assert from 'node:assert/strict';import vm from 'node:vm';import {readFileSync as read} from 'node:fs';
const ctx={};vm.runInNewContext(read('public/gamepad.js','utf8'),ctx);const G=ctx.EkartGamepad;
function pad(id='DUALSHOCK 4 Wireless Controller',index=0){return {id,index,connected:true,mapping:'standard',axes:[0,0,0,0],buttons:Array.from({length:17},()=>({value:0,pressed:false}))}}
const button=(p,i,v)=>p.buttons[i].value=v;
test('standard axes and individual R2/L2, D-pad, PS4 buttons, dead zone and untrusted layout',()=>{let p=pad();p.axes[0]=.04;assert.equal(G.map(p).steer,0);p.axes[0]=-.6;assert.ok(G.map(p).steer<-.5);button(p,7,.6);button(p,6,.25);assert.ok(G.map(p).gas>.55&&G.map(p).brake>.2);button(p,15,1);assert.equal(G.map(p).steer,1);button(p,0,1);button(p,3,1);button(p,2,1);button(p,9,1);assert.ok(G.map(p).reverse&&G.map(p).camera&&G.map(p).recover&&G.map(p).pause);p.mapping='';assert.equal(G.map(p),null);});
test('no movement when held on connect, no repeat for actions; brake precedence; disconnect and replacement rearm only fresh neutral',()=>{let p=pad(),q=pad('Other',1),list=[p,q],g=G.create(()=>list);button(p,7,1);assert.equal(g.poll(true).input.gas,0);button(p,7,0);g.poll(true);button(p,7,.75);let active=g.poll(true);assert.ok(active.input.gas>.7&&active.edges.gas);assert.equal(g.poll(true).edges.gas,false);button(p,6,.5);assert.equal(g.poll(true).input.gas,0);button(p,6,0);button(p,7,0);button(p,9,1);assert.equal(g.poll(true).edges.pause,true);assert.equal(g.poll(true).edges.pause,false);list=[q];button(q,7,1);assert.equal(g.poll(true).lost,true);assert.equal(g.poll(true).input.gas,0);button(q,7,0);g.poll(true);button(q,7,1);assert.equal(g.poll(true).input.gas,1);assert.equal(g.poll(false).input.gas,0);assert.equal(g.poll(true).input.gas,0);assert.equal(g.disconnect(1),true);assert.equal(g.poll(true).input.gas,0);});
test('missing or blocked Gamepad API is nonfatal, unsupported mapping does not steer',()=>{assert.equal(G.create(()=>{throw Error()}).poll(true).status,'unavailable');const p=pad();p.mapping='';assert.equal(G.create(()=>[p]).poll(true).status,'mapping');});

test('controller profiles remove drift and offer precision without reducing full steering, pedals or D-pad range',()=>{
 const p=pad();p.axes[0]=.12;assert.ok(G.map(p).steer>0);assert.equal(G.map(p,{zone:.14,curve:1}).steer,0);
 p.axes[0]=.5;const linear=G.map(p,{zone:.08,curve:1}).steer,precise=G.map(p,{zone:.08,curve:1.5}).steer,soft=G.map(p,{zone:.08,curve:2}).steer;
 assert.ok(linear>precise&&precise>soft&&soft>0);assert.equal(soft,linear**2);
 p.axes[0]=-.5;assert.equal(G.map(p,{zone:.08,curve:2}).steer,-soft);
 for(const a of [-1,1]){p.axes[0]=a;assert.equal(G.map(p,{zone:.25,curve:2}).steer,a)}
 button(p,7,.6);button(p,6,.25);button(p,14,1);const tuned=G.map(p,{zone:.25,curve:2});assert.equal(tuned.steer,-1);assert.equal(tuned.gas,G.map(p).gas);assert.equal(tuned.brake,G.map(p).brake);
 for(const invalid of [null,{}, {zone:1,curve:99},{zone:'0.1',curve:'2'}, {zone:NaN,curve:NaN}])assert.equal(JSON.stringify(G.profile(invalid)),JSON.stringify({zone:.08,curve:1}));
 assert.equal(G.profile({zone:.149,curve:1.5}).zone,.15);
});
test('changing calibration cannot arm a held stick or trigger even when precision curve makes it appear small',()=>{
 const p=pad(),g=G.create(()=>[p]);g.poll(true);p.axes[0]=.2;g.poll(true);let r=g.poll(true,{zone:.08,curve:2});assert.equal(r.status,'neutral');assert.equal(r.input.steer,0);assert.equal(r.physicalSteer,.2);
 p.axes[0]=0;button(p,7,1);assert.equal(g.poll(true,{zone:.08,curve:2}).status,'neutral');button(p,7,0);g.poll(true,{zone:.08,curve:2});p.axes[0]=.5;r=g.poll(true,{zone:.08,curve:2});assert.ok(r.input.steer>.2&&r.input.steer<.22);assert.equal(r.physicalSteer,.5);
});

test('haptic signal is zero when stationary or grip is clean; road speed, actual slip and impact produce bounded dual-rumble',()=>{
 const low=G.feedback(6,[.2,.3,0],[.1,.2,0],.25),high=G.feedback(13,[.2,.3,0],[.1,.2,0],.25),slide=G.feedback(13,[.7,.8,0],[.6,.9,0],.9);
 for(const [speed,f,r,s] of [[0,[1,1,1],[1,1,1],1],[15,[0,0,0],[0,0,0],0],[NaN,[NaN,NaN],[Infinity,Infinity],NaN]]){const z=G.feedback(speed,f,r,s);assert.equal(z.weakMagnitude,0);assert.equal(z.strongMagnitude,0)}
 assert.ok(low.weakMagnitude<high.weakMagnitude&&high.weakMagnitude<slide.weakMagnitude);assert.ok(high.strongMagnitude<slide.strongMagnitude);
 const hit=G.feedback(1,[],[],0,3.8);assert.ok(hit.strongMagnitude>slide.strongMagnitude);assert.ok(hit.duration>95);
 for(const fx of [low,high,slide,hit,G.feedback(99,[2,99],[2,99],10,100)]){assert.ok(fx.weakMagnitude>=0&&fx.weakMagnitude<=1&&fx.strongMagnitude>=0&&fx.strongMagnitude<=1);assert.ok(fx.duration<=195);}
});
test('single selected standard actuator; no engine on unsupported type or lost pad',()=>{
 const p=pad(),q=pad('Other',1),a={effects:['dual-rumble'],playEffect(){}};p.vibrationActuator=a;q.vibrationActuator={effects:['trigger-rumble'],playEffect(){}};let list=[p,q],g=G.create(()=>list);
 g.poll(true);assert.equal(g.actuator(),a);list=[q];g.poll(true);assert.equal(g.actuator(),null);list=[];g.poll(true);assert.equal(g.actuator(),null);
});
test('rumble uses short rate-limited effects, prioritizes local impact and stops on disable or disconnect',async()=>{
 const events=[],a={playEffect(type,e){events.push({type,...e});return new Promise(()=>{})},reset(){events.push('reset');return Promise.resolve()}},b={playEffect(){throw Error('unsupported')}},f=G.createFeedback(),w=[.8,.9,0];
 assert.equal(f.select(a),true);assert.equal(f.update(0,false,12,w,w,.8),false);assert.equal(events.length,0);
 assert.equal(f.update(10,true,12,w,w,.8),true);assert.equal(f.update(30,true,12,w,w,.8),false);assert.equal(events[0].duration,95);
 f.impact(3.5);assert.equal(f.update(95,true,6,w,w,.8),true);assert.ok(events[1].duration>95);
 assert.equal(f.update(180,true,12,w,w,.8),false);assert.equal(f.update(181,false,12,w,w,.8),false);assert.equal(events.at(-1),'reset');
 assert.equal(f.update(182,true,12,w,w,.8),true);f.select(null);assert.equal(events.at(-1),'reset');assert.equal(f.update(300,true,12,w,w,.8),false);
 f.select(b);f.update(301,true,12,w,w,.8);assert.equal(f.supported(),false);assert.equal(f.update(500,true,12,w,w,.8),false);
 const reject={playEffect(){return Promise.reject(Error('unsupported'))}};f.select(reject);f.update(501,true,12,w,w,.8);await new Promise(setImmediate);assert.equal(f.supported(),false);
});
test('only explicit local collision feedback, off by default, disabled outside offline focused race; optional for older browser cache',()=>{
 const h=read('public/index.html','utf8');assert.match(h,/let padRumble=false;/);assert.match(h,/padRumble&&padRumbleActive&&controlMode==='gamepad'&&state==='go'&&!onlineRace&&!ready&&!document.hidden/);
 assert.match(h,/kartImpact\(hit.closing,distance,!b\)/);assert.match(h,/function kartImpact\(closing,distance=0,local=true\)\{\s*if\(local&&typeof padFeedbackImpact/);assert.match(h,/resetGamepad\(\)\{gamepadDriver\?\.reset\(\);padState=null;padRumbleActive=false;padFeedback\?\.cancel\(\);/);
 assert.match(h,/gamepad\.js\?v=3/);assert.match(read('public/sw.js','utf8'),/rumble1/);
});
