import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync as read} from 'node:fs';
import vm from 'node:vm';
const h=read('public/index.html','utf8');
const png=read('public/kirov-sponsors-hd.png');
const cut=(a,b)=>h.slice(h.indexOf(a),h.indexOf(b,h.indexOf(a)));
test('Kirov sponsor atlas retains original DAM plate and an alpha-cutout Bani page',()=>{
 assert.equal(png.readUInt32BE(16),2048);assert.equal(png.readUInt32BE(20),1024);assert.equal(png[25],6);
 assert.match(h,/kirovSponsorAtlas/);assert.match(h,/512\.\+floor\(key\/2048\.\)/);
 assert.match(read('public/sw.js','utf8'),/kirov-sponsors-hd\.png/);
 assert.match(h,/if\(plaque.a<.5\)discard/);
 assert.match(h,/if\(alpha<.5\)continue; \/\/ never occlude scenery/);
 for(const row of [4,507])for(const u of [4,507,528,783]){
  const a=-1-u-2048*row,b=-2097153-u-2048*row;
  assert.equal(Math.fround(a),a);assert.equal(Math.fround(b),b);
  assert.ok(a>-1048577&&b<=-2097153&&b>=-3145728);
 }
});
test('Three wall emblems replace old Bani banners, exactly three standees, DAM plates unchanged in both render paths',()=>{
 const s=cut('const baniBoards=','const hall=mesh(true);');
 for(const soft of [false,true]){
  const e=vm.createContext({gl:{soft},C:Math.cos,S:Math.sin,PI:Math.PI,boxes:[],quads:[]});
  vm.runInContext('function box(...a){boxes.push(a)};function quad(...a){quads.push(a)};'+s+'this.boards=baniBoards;this.standees=baniStandees',e);
  assert.equal(e.boards.length,3);assert.equal(e.standees.length,3);assert.equal(e.boxes.length,3);
  assert.equal(e.quads.length,6);for(const q of e.quads)assert.ok(q[8].every(x=>x<=-2097153&&x>=-3145728));
  assert.equal(new Set(e.standees.map(q=>q.slice(0,2).join(','))).size,3);
 }
 assert.ok(h.indexOf('for(const p of damBoards)sponsorPanel(...p)')<h.indexOf('const baniBoards='));
});
test('Standee centres and footprint remain outside the track, safely behind existing rails',()=>{
 const s=cut('const baniBoards=','const hall=mesh(true);');
 const e=vm.createContext({C:Math.cos,S:Math.sin,PI:Math.PI});vm.runInContext('function box(){};function quad(){};'+s+'this.standees=baniStandees',e);
 const walls=JSON.parse(h.split('const walls=')[1].split(',kirovRoute=')[0]),route=JSON.parse(h.split(',kirovRoute=')[1].split(';')[0]);
 const segDist=([x,z],[a,b],[c,d])=>{const u=c-a,v=d-b,t=Math.max(0,Math.min(1,((x-a)*u+(z-b)*v)/Math.max(1e-10,u*u+v*v)));return Math.hypot(x-a-u*t,z-b-v*t);};
 const rail=[...walls.slice(0,6),walls[6].slice(0,56),walls[7].slice(0,24),[[8,71.25],[29,71.25]]];
 for(const [x,z,a] of e.standees){
  const clearance=Math.min(...route.map(q=>Math.hypot(q[0]-x,q[1]-z)));assert.ok(clearance>4.5,clearance);
  for(const u of [-.6,.6])for(const v of [-.14,.14]){
   const p=[x+u*Math.cos(a)-v*Math.sin(a),z+u*Math.sin(a)+v*Math.cos(a)];
   const d=Math.min(...rail.flatMap(w=>w.slice(1).map((q,i)=>segDist(p,w[i],q))));assert.ok(d>.45,d);
  }
 }
});
