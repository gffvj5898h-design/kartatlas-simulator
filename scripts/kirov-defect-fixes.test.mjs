import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import vm from 'node:vm';
import {solidColumns,route,barriers,getTrack,createKart} from '../relay/kirov-physics.mjs';
const src=fs.readFileSync(new URL('../public/index.html',import.meta.url),'utf8');
const pilots=fs.readFileSync(new URL('../public/pilots.js',import.meta.url),'utf8');
const cut=(a,b)=>src.slice(src.indexOf(a),src.indexOf(b,src.indexOf(a)));
test('upper rail plane keeps a single opaque surface at intersecting return spans',()=>{
 const c=vm.createContext({});
 vm.runInContext('let verts=[]; const col=t=>[1,0,0];'+cut('const kirovRailTopCells=','function kirovRailJoin(')+`
 kirovRailTop([0,.4495,0],[2,.4495,0],[2,.4495,1],[0,.4495,1],'red');
 kirovRailTop([1,.4495,0],[3,.4495,0],[3,.4495,1],[1,.4495,1],'white');
 let area=0;for(let i=0;i<verts.length;i+=30){const a=[verts[i],verts[i+2]],b=[verts[i+10],verts[i+12]],p=[verts[i+20],verts[i+22]];area+=Math.abs(railPolyArea([a,b,p]));}
 this.area=area;this.count=verts.length/30;`,c);
 assert.ok(Math.abs(c.area-3)<1e-8,JSON.stringify(c));assert.ok(c.count>=4);
});
test('all padded support columns have a shared matching server solid, including deep interior and corner contacts',()=>{
 const c=vm.createContext({});vm.runInContext('const H=Math.hypot,abs=Math.abs,clamp=(n,a,b)=>Math.max(a,Math.min(b,n));'+cut('function kirovColumnContact(','function collideKirovColumns(')+'this.contact=kirovColumnContact;',c);
 assert.equal(solidColumns.length,42);assert.equal(getTrack('kirov').columns.length,42);assert.equal(barriers.length,621);
 for(const [x,z] of solidColumns){
  assert.ok(route.every(p=>Math.hypot(p[0]-x,p[1]-z)>=1.32));
  for(const [dx,dz] of [[.5,0],[-.5,0],[0,.5],[0,-.5],[.5,.5],[-.5,-.5],[0,0]]){
   const h=c.contact(x+dx,z+dz,x,z,.65);assert.ok(h&&h.depth>0);
   assert.ok(Math.abs(Math.hypot(h.nx,h.nz)-1)<1e-8);
   assert.equal(c.contact(x+dx+h.nx*h.depth,z+dz+h.nz*h.depth,x,z,.65),null);
  }
  assert.equal(c.contact(x+2,z,x,z,.65),null);
 }
 const [x,z]=solidColumns[0]; const tr={...getTrack('kirov'),barriers:[],columns:[[x,z]]};
 const i=route.reduce((a,p,i)=>Math.hypot(...[p[0]-x,p[1]-z])<Math.hypot(route[a][0]-x,route[a][1]-z)?i:a,0);
 const kart=createKart({x:x-1.6,z,a:0,p:i,dir:1},6,tr);
 for(let t=0;t<270;t++)kart.step({gas:true,brake:false,steer:0,reverse:false},1/180);
 const p=kart.snapshot(); assert.ok(p.x<x-.338);assert.ok(p.wallImpacts>0,JSON.stringify(p));
});
test('Kirov seat contact envelope and rear rim liner are scoped to rendering',()=>{
 assert.match(pilots,/P\[0\]=max\(P\[0\],floorX\)/);
 assert.match(src,/pitch:min\(bodyPose.pitch\?\?0,.035\)/);
 assert.match(src,/kirovRearArchLiner\(k\)/);
 assert.match(src,/\.168\+r\*S\(a\),k\*\.602/);
 assert.match(src,/collideKirovColumns\(solidColumns,m,Iz,wallRadius,halfSegment\)/);
});
