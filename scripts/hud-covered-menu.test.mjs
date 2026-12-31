import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync as read} from 'node:fs';
const h=read('public/index.html','utf8');
const cut=(a,b)=>h.slice(h.indexOf(a),h.indexOf(b,h.indexOf(a)));
test('opaque welcome performs no 3D work; controller confirmation resumes engine on that same frame',()=>{
 const overlay={hidden:false,classList:{contains:()=>false}};let menu=0,pad=0,render=0,frames=0;const c=vm.createContext({state:'menu',onlineRace:false,prev:0,lastStill:'old',$:()=>overlay,pollMenuController(){menu++},pollGamepad(){pad++},requestAnimationFrame(){frames++},visibleRender(){render++}});
 vm.runInContext(cut('function coveredMenuFrame(', 'function allowCappedFrame(')+cut('function frame(now){','const frameGfx=')+'visibleRender();}',c);
 for(let i=1;i<=600;i++)c.frame(i*1000/60);
 assert.equal(menu,600);assert.equal(pad,600);assert.equal(render,0);assert.equal(frames,600);assert.equal(c.prev,10000);assert.equal(c.lastStill,null);
 c.pollMenuController=()=>{overlay.hidden=true};c.frame(10016);assert.equal(render,1); // same update as confirmation
 overlay.hidden=false;c.onlineRace=true;c.frame(10033);assert.equal(render,2);c.onlineRace=false;c.state='go';c.frame(10050);assert.equal(render,3);
 overlay.classList.contains=()=>true;c.state='menu';c.frame(10066);assert.equal(render,4); // legacy fade still draws
});
test('steering HUD writes only changed visual values over 600 stationary frames and tracks motion',()=>{
 let angles=0,rims=0,last='';const angle={style:{set left(v){angles++;this.value=v}}};const rim={getAttribute:()=>last,setAttribute(k,v){rims++;last=v;}};
 const c=vm.createContext({$:id=>id==='angle'?angle:rim,clamp:(x,l,r)=>Math.max(l,Math.min(r,x))});vm.runInContext(cut('function syncSteeringHud(', '// Recompute clearances'),c);
 for(let i=0;i<600;i++)c.syncSteeringHud('wheel',0,null);assert.equal(angles,1);assert.equal(rims,1);assert.equal(last,'rotate(0.000)');
 c.syncSteeringHud('wheel',.51,null);assert.equal(angle.style.value,'98.000%');assert.equal(last,'rotate(89.000)');c.syncSteeringHud('wheel',.51,-1);assert.equal(angles,2);assert.equal(rims,3);assert.equal(last,'rotate(-89.000)');c.syncSteeringHud('buttons',-.51,null);assert.equal(rims,3);assert.equal(angle.style.value,'2.000%');
});
test('motor-load bar updates independently of rounded power label',()=>{
 const src=cut('function telemetry(){','function dockSpeed(');let shown='2,0',load='0.500',writes=0;const style={getPropertyValue:()=>load,setProperty(k,v){load=v;writes++}};const el=()=>({textContent:shown,style,dataset:{hp:'6',title:'RENT',amount:'100%'},lastElementChild:{textContent:'2,0 кВт'},firstElementChild:{},classList:{toggle(){}}});const map=new Map();const box={style,classList:{toggle(){}}};const c=vm.createContext({state:'go',filmHP:6,motor:{hp:6},charge:100,raceTune:null,limiterDisabled:()=>false,motors:{6:{name:'RENT'}},braking:false,motorWatts:1990,max:Math.max,clamp:(x,l,r)=>Math.max(l,Math.min(r,x)),speedBox:box,speedHome:{},v:0,$:id=>{if(!map.has(id))map.set(id,el());return map.get(id)}});vm.runInContext(src,c);c.telemetry();const first=load;c.motorWatts=2005;c.telemetry();assert.notEqual(first,load);assert.equal(map.get('outsideKw').textContent,'2,0');const before=writes;c.telemetry();assert.equal(writes,before);
});
