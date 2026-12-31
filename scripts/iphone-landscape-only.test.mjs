import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync as read} from 'node:fs';
const html=read('public/index.html','utf8');
const cut=(a,b)=>{const i=html.indexOf(a),j=html.indexOf(b,i);assert.ok(i>=0&&j>=0,a);return html.slice(i,j);};
const gateLogic=cut('const iphoneLandscapeOnly=','let prev=performance.now();if(!resumeTourPage()');
function fixture({phone=true,portrait=true,online=false,state='go'}={}){
 const media={matches:portrait},main={tagName:'MAIN',inert:false},before={tagName:'SECTION',inert:true},script={tagName:'SCRIPT'},gate={tagName:'SECTION',inert:false,focus(){this.focused=true;}},msg={};
 const events=[];
 const e=vm.createContext({document:{documentElement:{classList:{contains:()=>phone}},activeElement:main,body:{children:[gate,main,before,script]}},matchMedia:()=>media,Map,onlineRace:online,state,prev:0,lastStill:'old',performance:{now:()=>100},$:id=>id==='iphoneRotateGate'?gate:msg,interruptDriveInput:()=>events.push('clear'),stop:()=>{events.push('pause');e.state='paused'},runReplay:()=>events.push('replay-stop'),cancelReplayVideo:()=>events.push('cancel-video')});
 vm.runInContext(gateLogic,e);
 return {media,main,before,gate,msg,events,e,sync:()=>vm.runInContext('syncIphoneLandscape()',e),blocked:()=>vm.runInContext('iphonePortraitBlocked()',e)};
}
test('iPhone portrait blocks game, pauses offline exactly once, restores original inert state on rotation',()=>{
 const f=fixture();f.sync();f.sync();assert.equal(f.blocked(),true);assert.deepEqual(f.events,['clear','pause']);assert.equal(f.e.state,'paused');assert.ok(f.gate.focused&&f.main.inert);assert.match(f.msg.textContent,/Поверните телефон.*Продолжить/);
 f.media.matches=false;f.sync();assert.equal(f.blocked(),false);assert.equal(f.main.inert,false);assert.equal(f.before.inert,true);assert.equal(f.e.state,'paused');assert.equal(f.e.prev,100);
});
test('online race remains server-driven with suppressed input and explicit warning, replay stops in portrait',()=>{
 const f=fixture({online:true});f.sync();assert.equal(f.e.state,'go');assert.deepEqual(f.events,['clear']);assert.match(f.msg.textContent,/Онлайн-заезд продолжается/);
 const r=fixture({state:'replay'});r.sync();assert.deepEqual(r.events,['clear','replay-stop']);
});
test('iPad/Android/desktop remain unaffected, and physical input is gated on iPhone',()=>{
 const f=fixture({phone:false});f.sync();assert.equal(f.blocked(),false);assert.deepEqual(f.events,[]);assert.equal(f.main.inert,false);
 assert.match(html,/iPhone\|iPod/);assert.match(html,/@media \(orientation:portrait\)\{html\.iphone-landscape-only #iphoneRotateGate\{display:grid!important\}\}/);
 assert.match(html,/function driveInputOpen\(\)\{return \(typeof iphonePortraitBlocked/);
 assert.match(html,/if\(iphonePortraitBlocked\(\)&&!onlineRace\)\{prev=now;requestAnimationFrame\(frame\);return;/);
 assert.match(html,/function resume\(\)\{if\(typeof iphonePortraitBlocked/);
});
