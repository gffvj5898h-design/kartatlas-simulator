import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync as read} from 'node:fs';
import vm from 'node:vm';
const html=read('public/index.html','utf8'),game=read('public/authority-game.js','utf8');
test('new contact mode is opt-in via trusted static endpoint, old HTTP/offline modes remain guarded',()=>{
 assert.match(read('public/authority-config.js','utf8'),/window\.EkartAuthorityEndpoint=null/);
 assert.match(html,/src="\.\/authority-config\.js"[^]*?src="\.\/authority-client\.js(?:\?v=(?:\d+|lease2))?"[^]*?src="\.\/authority-game\.js(?:\?v=\d+)?"/);
 assert.match(html,/if\(typeof authorityRace!==.undefined.&&authorityRace&&state===.go.\)authorityFrame\(dt\);else if\(state===.go./);
 assert.match(html,/if\(onlineRace&&state===.go.&&!\(typeof authorityRace!==.undefined.&&authorityRace\)\)onlinePublish\(\)/);
 assert.match(html,/if\(\(typeof onlineRace!==.undefined.&&onlineRace\)\|\|demo/);
 assert.match(game,/if\(!window.EkartAuthorityEndpoint\|\|!window.EkartAuthorityClient\)return false/);
 assert.match(game,/if\(me\.finishMs!==null\|\|me\.dnf\)finishAuthorityRace\(room\)/);
 assert.match(game,/times=Array\.isArray\(me\.lapTimes\)/);
 for(const f of ['authority-config.js','authority-client.js','authority-game.js'])assert.ok(read('public/sw.js','utf8').includes(f));
});
test('authority frame consumes pose and lap times, sends controls, freezes on connection loss without local drive',()=>{
 const ctx=vm.createContext({Date,Math,Number,Array,console});
 vm.runInContext(game+`
 let state='go',onlineConnectionFrozen=false,onlineInterrupted=false,onlineNetText='',onlineHidden=false,keys={gas:true},x=0,z=0,a=0,v=0,steer=0,lateralSpeed=0,yaw=0,progress=0,charge=100,fronts={temp:55},rears={temp:55},motorWatts=0,camA=0,total=0,t=0,laps=[],braking=false,lensEdit=false,ready=0,startPaint='';
 const min=Math.min,clamp=(n,l,h)=>Math.max(l,Math.min(h,n)),diff=v=>v,clock=n=>String(n);
 const startSignal={},startLampEls=[],eld={hidden:true};const $=()=>eld;
 let requests=[],interrupts=0,rendered=0;
 const input=()=>true,driveInputOpen=()=>input(),touchPedal=()=>false,steeringInput=()=>.2;
 const interruptDriveInput=()=>{interrupts++},renderRecentLaps=()=>rendered++,msg=()=>{};
 function stop(){throw Error('not finished')}function physics(){throw Error('local drive must not run')}
 const me={id:'me',finishMs:null,dnf:false,penaltyMs:0,lapTimes:[20100],state:{x:12,z:3,a:.1,v:5,steer:.12,lateralSpeed:.02,yaw:.01,progress:1165,charge:98,frontTemp:54,rearTemp:55,motorWatts:1200}};
 const client={id:'me',connected:true,lastReceived:Date.now(),room:{tick:4000,startAt:Date.now()-20000,players:[me]},serverNow:()=>Date.now(),visualState:()=>me.state,sendInput:v=>requests.push(v)};
 authorityRace=true;authorityClient=client;authorityFrame(.016);
 this.r={x,z,v,progress,charge,lap:laps[0],requests:requests.slice(),rendered};
 client.connected=false;authorityFrame(.016);this.block={frozen:onlineConnectionFrozen,requests:requests.length,interrupts};
 `,ctx);
 assert.equal(ctx.r.x,12);assert.equal(ctx.r.progress,1165);assert.equal(ctx.r.charge,98);assert.equal(ctx.r.lap,20.1);assert.equal(ctx.r.requests[0].gas,true);assert.equal(ctx.r.requests[0].steer,.2);
 assert.equal(ctx.block.frozen,true);assert.equal(ctx.block.requests,1);assert.equal(ctx.block.interrupts,1);
});
test('online resource display reads only authoritative pack and grip, not interpolated state',()=>{
 const ctx=vm.createContext({Date,Math,Number,Array,console});
 vm.runInContext(game+`
 const actual={fidelity:{values:[40,39,7.95,44.1,100,27],grips:[.9,.85]},progress:25};
 const rival={id:'r',nick:'Friend',state:{...actual,progress:30}};
 const own={id:'p',state:actual};
 authorityRace=true;authorityClient={id:'p',state:actual,room:{config:{physics:'fidelity-v1'},players:[own,rival]}};
 this.result=authorityResourceState();this.rivals=authorityResourceRivals();
 authorityClient.room.config.physics='stable';this.stable=authorityResourceState();
 `,ctx);
 assert.equal(ctx.result.values[2],7.95);assert.equal(ctx.result.grips[1],.85);
 assert.equal(ctx.rivals.length,1);assert.equal(ctx.rivals[0].nick,'Friend');assert.equal(ctx.stable,null);
 for(const id of ['authorityPhysics','authoritySOC','authorityRemaining','authorityRules'])assert.ok(html.includes('id="'+id+'"'));
 assert.match(html,/server\?server\.values:fidelityApi\.snapshot/);
});
test('course invitation is same-origin, layout-correct, versioned and never embeds reconnect token',()=>{
 const ctx=vm.createContext({URL,document:{currentScript:{src:'https://local.example/authority-game.js?v=105'}}});
 vm.runInContext(game,ctx);const link=ctx.authorityRoomURL;
 for(const [track,layout,expected,extra] of [['kirov','legacy','kirov',{}]]){
  const u=link('https://local.example',{code:'ABCDEF01',config:{track,layout_revision:layout,identity:'verified-v1'},token:'secret',url:'https://other.invalid'});
  assert.equal(u.origin,'https://local.example');assert.equal(u.pathname,'/go');assert.equal(u.searchParams.get('track'),expected);assert.equal(u.searchParams.get('v'),'105');assert.equal(u.searchParams.get('authorityRoom'),'ABCDEF01');assert.equal(u.searchParams.get('verified'),'1');for(const [k,v] of Object.entries(extra))assert.equal(u.searchParams.get(k),v);
  assert.ok(!u.href.includes('secret')&&!u.href.includes('other.invalid'));
 }
 for(const [track,layout_revision] of [['kirov','wide'],['kazan','legacy'],['kazan-v3','legacy'],['kazan-v3','wide'],['shikana','legacy'],['paris','legacy']])assert.equal(link('https://local.example',{code:'ABCDEF01',config:{track,layout_revision}}),null);
 assert.equal(link('https://local.example',{code:'bad',config:{track:'kirov',layout_revision:'legacy'}}),null);
 assert.equal(link('https://local.example',{code:'ABCDEF01',config:{track:'https://other.invalid',layout_revision:'legacy'}}),null);
});
test('removed course refuses navigation regardless of saved session; no share or readiness',()=>{
 const calls=[],status={textContent:''},ctx=vm.createContext({URL,document:{getElementById:()=>status,currentScript:{src:'https://local.example/authority-game.js?v=105'}},location:{origin:'https://local.example',replace:u=>calls.push(u)}});
 vm.runInContext(game+`
 let currentTrack='kirov',currentLayout='legacy';
 function onlineTrack(){return currentTrack}function onlineRevision(){return currentLayout}
 const room={code:'ABCDEF01',config:{track:'kazan-v3',layout_revision:'wide'}};
 authorityClient={connected:true,canResume:()=>false};
 this.noStorage=ensureAuthorityCourse(room);this.message=statusText();
 function statusText(){return authorityEl('authorityStatus').textContent}
 authorityClient.canResume=c=>c===room.code;
 this.switch=ensureAuthorityCourse(room);this.repeat=ensureAuthorityCourse(room);
 currentTrack='kazan-v3';currentLayout='wide';this.match=ensureAuthorityCourse(room);
 `,ctx);
 assert.equal(ctx.noStorage,false);assert.match(ctx.message,/Неизвестная конфигурация комнаты/);assert.equal(ctx.switch,false);assert.equal(ctx.repeat,false);assert.equal(ctx.match,false);
 assert.equal(calls.length,0);
});
test('unsupported room hides stale invitation and ready/start while leaving remains possible',()=>{
 const nodes=new Map(),node=id=>{if(!nodes.has(id))nodes.set(id,{textContent:'',value:'',hidden:false,disabled:false,dataset:{}});return nodes.get(id)};
 node('authorityInvite').value='https://local.example/go?authorityRoom=OLD';
 const ctx=vm.createContext({URL,document:{hidden:false,getElementById:node,currentScript:{src:'https://local.example/authority-game.js?v=15'}},location:{origin:'https://local.example'}});
 vm.runInContext(game+`
 let state='menu';function onlineTrack(){return 'kirov'}function onlineRevision(){return 'legacy'}
 const room={code:'ABCDEF01',config:{track:'paris',layout_revision:'legacy'},host:'me',startAt:null,players:[{id:'me',connected:true},{id:'guest',connected:true}]};
 authorityClient={id:'me',room,connected:true,hasSaved:true};
 paintAuthorityLobby(room);this.ready=authorityPageReady(room);
 `,ctx);
 assert.equal(ctx.ready,false);assert.equal(node('authorityBegin').hidden,true);
 assert.equal(node('authorityInvite').hidden,true);assert.equal(node('authorityInvite').value,'');
 assert.equal(node('authorityCopy').hidden,true);assert.equal(node('authorityLeave').hidden,false);
 assert.match(node('authorityStatus').textContent,/Неизвестная конфигурация комнаты/);
});
