import {test} from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync as read} from 'node:fs';
const html=read('public/index.html','utf8'),welcome=read('public/welcome.js','utf8');
const gate=html.slice(html.indexOf('const iphoneLandscapeOnly='),html.indexOf('let prev=performance.now();if(!resumeTourPage()'));
function fixture({audio,portrait=false,profile=()=>null}={}){
 const media={matches:portrait},els=new Map();
 const el=id=>{if(!els.has(id)){const classes=new Set();els.set(id,{id,tagName:'SECTION',hidden:false,inert:false,classList:{contains:x=>classes.has(x),add:x=>classes.add(x),remove:x=>classes.delete(x)},closest:()=>null,setAttribute(){},addEventListener(k,f){this['on'+k]=f},focus(){this.focused=true},querySelectorAll:()=>[]})}return els.get(id)};
 const menu=el('menu'),overlay=el('ekWelcome'),go=el('welcomeGo'),rotate=el('iphoneRotateGate'),body=el('body');body.children=[menu,overlay,rotate];
 const win={addEventListener(){},matchMedia:()=>({matches:false}),EkartDriver:{profile},EkartAnthem:{welcome:audio??(()=>true)}};
 const tasks=[];const c=vm.createContext({window:win,document:{getElementById:el,documentElement:{classList:{contains:()=>true}},activeElement:go,querySelectorAll:()=>[],body},URLSearchParams,location:{search:''},sessionStorage:{getItem:()=>null,removeItem(){}},setTimeout:f=>tasks.push(f),matchMedia:()=>media,Map,onlineRace:false,state:'menu',prev:0,lastStill:'old',performance:{now:()=>1},$:el,interruptDriveInput(){}});
 vm.runInContext(gate,c);const rotateSync=()=>vm.runInContext('syncIphoneLandscape()',c);rotateSync();
 return {el,menu,overlay,go,media,rotateSync,win,c,tasks,load:()=>vm.runInContext(welcome,c),click:()=>go.onclick()};
}
test('audio interruption never leaves the welcome button locked',()=>{
 const f=fixture({audio:()=>{throw Error('audio resume unavailable')}});f.load();assert.doesNotThrow(()=>f.click());assert.equal(f.overlay.hidden,true);assert.equal(f.menu.inert,false);
});
test('rotating during welcome transition cannot restore an obsolete inert race menu',()=>{
 const f=fixture();f.load();f.click();f.media.matches=true;f.rotateSync();f.tasks.forEach(fn=>fn());f.media.matches=false;f.rotateSync();assert.equal(f.overlay.hidden,true);assert.equal(f.menu.inert,false);
});
test('initial portrait rotation preserves welcome ownership and the menu becomes interactive on entry',()=>{
 const f=fixture({portrait:true});f.load();f.media.matches=false;f.rotateSync();assert.equal(f.menu.inert,true);f.click();f.tasks.forEach(fn=>fn());assert.equal(f.menu.inert,false);assert.equal(f.overlay.hidden,true);
});

const early=[...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m=>m[1]).find(s=>s.includes('window.EkartWelcomeBoot={'));
function bootFixture(){
 let reloads=0,click,expiry,entered=0,cleared=false;
 const status={hidden:true,style:{},setAttribute(){}};const button={attributes:{},setAttribute(k,v){this.attributes[k]=v},insertAdjacentElement(_,v){assert.equal(v,status)},addEventListener(_,fn){click=fn}};
 const start={onclick:null};const window={};const c={window,document:{getElementById:x=>x==='welcomeGo'?button:start,createElement:()=>status},setTimeout(fn){expiry=fn;return 1},clearTimeout(){cleared=true},location:{reload(){reloads++}}};
 vm.runInNewContext(early,c);return {window,status,button,start,click:()=>click(),expiry:()=>expiry(),connect(){window.EkartWelcomeBoot.connect(()=>{entered++})},get entered(){return entered},get reloads(){return reloads},get cleared(){return cleared}};
}
test('a tap while startup scripts download is queued; engine readiness completes it exactly once',()=>{
 const f=bootFixture();f.click();assert.equal(f.entered,0);assert.equal(f.button.attributes['aria-busy'],'true');assert.equal(f.status.hidden,false);
 f.start.onclick=()=>{};f.window.EkartEngineReady=true;f.connect();assert.equal(f.entered,1);assert.equal(f.status.hidden,true);assert.equal(f.button.attributes['aria-busy'],'false');assert.equal(f.cleared,true);
});
test('if the game engine failed or download stalled, the welcome explains and permits a retry',()=>{
 const f=bootFixture();f.click();f.expiry();assert.match(f.status.textContent,/перезагрузки/);f.click();assert.equal(f.reloads,1);
 const g=bootFixture();g.start.onclick=()=>{};g.connect();assert.match(g.status.textContent,/перезагрузки/);g.click();assert.equal(g.reloads,1);
});
test('optional profile failure does not lock the guest launch',()=>{const f=fixture({profile:()=>{throw Error('offline profile')}});assert.doesNotThrow(()=>f.load());f.click();assert.equal(f.overlay.hidden,true)});
