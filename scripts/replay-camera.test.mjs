import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync as read} from 'node:fs';
import vm from 'node:vm';
const html=read('public/index.html','utf8'),source=read('public/replay-camera.js','utf8');
const route=JSON.parse(html.split(',kirovRoute=')[1].split(';')[0]),rows=JSON.parse(html.split('const testLap=')[1].split(';')[0]);
const pillars=JSON.parse(html.split('for(let [oldX,oldZ] of ')[1].split('){')[0]).map(([x,z])=>[x===37.3&&z>=32?38.05:x,z===70.5?72.04:z]).filter(([x,z])=>!route.some(([u,v])=>Math.hypot(u-x,v-z)<1.32));
const env=vm.createContext({});vm.runInContext(source,env);const A=env.EkartReplayCamera,camera=A.create(route,pillars);
const j=object=>JSON.parse(JSON.stringify(object));
test('all 1164 route samples and recorded demo frames have visible, deterministic fixed TV mounts',()=>{
 let last=-1,changes=0;
 for(const [i,[x,z]] of route.entries()){
  const p=camera.pose(i,x,z,16/9);assert.ok(p,`route frame ${i}`);assert.ok(A.visible([p.X,p.Z],x,z,pillars));
  assert.ok(p.height===3.15&&p.pitch>0&&p.zoom>=1.05&&p.zoom<=2.95);
  assert.deepEqual(j(camera.pose(i-route.length,x,z,16/9)),j(p));
  if(p.mount!==last){changes++;last=p.mount;}
 }
 assert.equal(changes,15);
 for(const r of rows){const p=camera.pose(r[11],r[1],r[2],16/9),portrait=camera.pose(r[11],r[1],r[2],9/16);assert.ok(p&&portrait);assert.equal(p.mount,portrait.mount);assert.ok(portrait.zoom<=p.zoom);}
});
test('mount positions are outside driving lanes and hidden/invalid off-track frames fall back safely',()=>{
 for(const [i,[x,z]] of route.entries()){
  const p=camera.pose(i,x,z,1.5);assert.ok(route.every(r=>Math.hypot(r[0]-p.X,r[1]-p.Z)>=2.599));assert.ok(pillars.every(r=>Math.hypot(r[0]-p.X,r[1]-p.Z)>=1.119));
  assert.ok(Math.abs(Math.atan2(z-p.Z,x-p.X)-p.hd)<1e-10);
 }
 assert.equal(camera.pose(0,200,200,1),null);assert.equal(camera.pose(NaN,1,1,1),null);assert.equal(A.create(route.slice(1),pillars),null);
});
test('static mount plan agrees with independent recomputation from the current Kirov geometry',()=>{
 const plan=A.plan(route,pillars).map(s=>s.map(({m,id})=>({m:m.map(x=>+x.toFixed(3)),id})));
 const fresh=A.create(route,pillars,plan);
 for(const [i,[x,z]] of route.entries())assert.deepEqual(j(fresh.pose(i,x,z,1.2)),j(camera.pose(i,x,z,1.2)));
});
test('TV mode is isolated to flat Kirov replay, controls locked during export; service-worker cache updated',()=>{
 assert.match(html,/const order=isMultilevel\?\[0,1,2\]:\[0,1,2,4\]/);
 assert.match(html,/if\(replayVideoTask\|\|lensEdit\)return;resetRig\(\)/);
 assert.match(html,/!menu&&state==='replay'&&!isMultilevel&&view===4/);
 assert.match(html,/\.pose\(progress\*dir,x,z,asp\)/);
 assert.match(html,/cv\.dataset\.replayCamera='tv-fallback'/);
 assert.match(read('public/sw.js','utf8'),/replay-camera1/);assert.match(read('public/sw.js','utf8'),/replay-camera\.js/);
});
