import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const h=fs.readFileSync(new URL('../public/index.html',import.meta.url),'utf8');
test('recognized controller hides just touch driving tray and boost, not HUD or pause',()=>{
 assert(h.includes('#touch.pad-connected,#boostButton.pad-connected{display:none!important}'));
 assert(!h.includes('#hud.pad-connected'));
 assert(h.includes("const connected=!result.lost&&['ready','neutral','active'].includes(result.status)"));
 assert(h.includes('if(result.lost||hadPad&&!connected){padDisconnected();return;}'));
 assert(h.includes("padAutoSuppressed=next!=='gamepad'&&mappedControllerPresent()"));
});
test('automatic connected controller switches transiently; disconnect shows touch and pauses offline only',()=>{
 const section=h.slice(h.indexOf('function mappedControllerPresent('),h.indexOf('function pollGamepad('));
 let cleared=0,invalidated=0,resets=0,paused=0,modeSet=[];
 const el={};for(const id of ['touch','boostButton']){
  const classes=new Set();el[id]={classes,classList:{toggle:(k,on)=>on?classes.add(k):classes.delete(k)},setAttribute(k,v){this[k]=v}};
 }
 const ctx=vm.createContext({window:{EkartGamepad:{map:p=>p?.mapping==='standard'?{}:null}},navigator:{getGamepads:()=>[{mapping:'standard'}]},gamepadProfile:{},gamepadDriver:{},padTouchHidden:false,padAutoSuppressed:false,controlMode:'buttons',padDetectAt:0,performance:{now:()=>1000},$:id=>el[id],clearTouch:()=>cleared++,invalidateCluster:()=>invalidated++,releaseTilt:()=>{},interruptDriveInput:()=>resets++,state:'go',onlineRace:false,stop:()=>paused++,msg:()=>{}});
 ctx.setMode=(mode,note,save)=>{ctx.controlMode=mode;modeSet.push([mode,save]);};
 vm.runInContext(section+';this.activate=activateConnectedPad;this.disconnect=padDisconnected;this.present=mappedControllerPresent;',ctx);
 assert(ctx.present());ctx.activate();assert.equal(ctx.controlMode,'gamepad');assert(el.touch.classes.has('pad-connected'));assert(el.boostButton.classes.has('pad-connected'));assert.equal(el.touch['aria-hidden'],'true');assert.equal(cleared,1);assert.equal(invalidated,1);assert.deepEqual(modeSet.at(-1),['gamepad',false]);
 ctx.disconnect();assert.equal(ctx.controlMode,'buttons');assert(!el.touch.classes.has('pad-connected'));assert(!el.boostButton.classes.has('pad-connected'));assert.equal(el.touch['aria-hidden'],'false');assert.equal(paused,1);assert.equal(resets,2);assert.equal(invalidated,2);assert.deepEqual(modeSet.at(-1),['buttons',false]);
 ctx.padAutoSuppressed=true;ctx.activate();assert.equal(ctx.controlMode,'buttons');ctx.padAutoSuppressed=false;ctx.onlineRace=true;ctx.activate();ctx.disconnect();assert.equal(paused,1);
});
