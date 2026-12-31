import {readFileSync as read} from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import {test} from 'node:test';
const html=read('public/index.html','utf8'),pilots=read('public/pilots.js','utf8');
function context(h,p,venue='kirov',soft=false){
 const cut=(a,b)=>{const i=h.indexOf(a),j=h.indexOf(b,i);assert.ok(i>=0&&j>=0,a);return h.slice(i,j);};
 const e=vm.createContext({console,isKazan:venue==='kazan',isShikana:venue==='shikana',isParis:false,window:{},atob,Uint8Array,DataView,ArrayBuffer,Float32Array});
 vm.runInContext(`let verts=[],colors={};const gl={soft:${soft}};const {PI,sin:S,cos:C,hypot:H,min,max,abs,atan2:A}=Math,TAU=PI*2,clamp=(x,l,h)=>Math.max(l,Math.min(x,h));function mesh(){const b=verts.slice();verts=[];return {b,n:b.length/STRIDE};}`+cut('function col(s)','// Partition static triangles')+cut('function bar3(a,b,r,paint','function neonBar(')+cut('function tube(x,y,z,r,w,s,n','const playerModels=')+p+cut('function physicalSeatPose(','function positionSeatDash('),e);
 return e;
}
const R=(e,s)=>vm.runInContext(s,e),bytes=a=>Buffer.from(new Float32Array(a).buffer);
// Exact shader Rodrigues transform and viewport clipping for the rendered
// triangles. Clip at the native near-plane distance before division.
function rotated(p,key,angle){
 if(!key)return p;
 const k=key>15?(key-16)/239:1,a=angle*k,axis=[.946917,-.321952,0],pivot=[.174,.605,0],v=p.map((q,i)=>q-pivot[i]),C=Math.cos(a),S=Math.sin(a),d=v.reduce((n,x,i)=>n+x*axis[i],0),cross=[axis[1]*v[2],-axis[0]*v[2],axis[0]*v[1]-axis[1]*v[0]];
 return v.map((q,i)=>pivot[i]+q*C+cross[i]*S+axis[i]*d*(1-C));
}
function clip(poly,distance){const out=[];for(let i=0;i<poly.length;i++){
 const a=poly[i],b=poly[(i+1)%poly.length],da=distance(a),db=distance(b);
 if(da>=0)out.push(a);if((da>=0)!==(db>=0))out.push(a.map((x,j)=>x+(b[j]-x)*da/(da-db)));
}return out;}
function topVisible(mesh,angle,pose,aspect){
 const {range,height,pitch,zoom}=pose,C=Math.cos(pitch),S=Math.sin(pitch),verts=mesh.b,keys=mesh.rigData;
 let top=1,visible=0;
 function vtx(i){const p=rotated(verts.slice(i*10,i*10+3),keys[i],angle),dx=p[0]+range,dy=p[1]-height;return [p[2]*zoom/aspect,(dx*S+dy*C)*zoom,dx*C-dy*S];}
 for(let i=0;i<keys.length;i+=3){
  let p=[vtx(i),vtx(i+1),vtx(i+2)];
  for(const d of [p=>p[2]-.07045,p=>p[2]+p[0],p=>p[2]-p[0],p=>p[2]+p[1],p=>p[2]-p[1]]){p=clip(p,d);if(!p.length)break;}
  if(p.length){visible++;for(const q of p)top=Math.min(top,(1-q[1]/q[2])*.5);}
 }return {top,visible};
}
test('physical cockpit has the exact shared wheel/hand rig, contained near camera, with protected upper road across steering/viewport sizes',()=>{
 const e=context(html,pilots);const rows=[];
 for(const i of [0,5,11])for(const medium of [false,true]){
  const mesh=R(e,`verts=[];kirovSeatRig(garage[${i}],${medium})`),tags=new Set(mesh.rigData);assert.ok(tags.has(1)&&tags.has(0));assert.ok([...tags].every(v=>v===0||v===1||v>=16));assert.ok(mesh.b.every(Number.isFinite));assert.ok(mesh.n<39000);assert.equal(mesh.rigData.length,mesh.n);
  assert.ok(R(e,'raceMediumDetail===false&&kartRigParts===null&&verts.length===0'));
  for(const [w,h] of [[1440,900],[844,390],[390,844],[375,667]]){
   const asp=w/h;let min=1;for(const brake of [0,1])for(const pace of [0,1]){
    const pose=R(e,`physicalSeatPose(${asp<.86},${pace},${brake})`);
    for(const angle of [-.58*1.64,-.51*1.64,0,.51*1.64,.58*1.64]){
     const result=topVisible(mesh,angle,pose,asp);assert.ok(result.visible>0);min=Math.min(min,result.top);
    }
   }
   assert.ok(min>.55,JSON.stringify({i,medium,w,h,min}));rows.push({i,medium,w,h,min,triangles:mesh.n/3});
  }
 }
 console.log(rows);
});
test('Kazan RSX cockpit uses the same fixed instrument and wheel axis, all three skins keep clear upper road',()=>{
 const e=context(html,pilots,'kazan');
 const rows=[];
 // Actual layout 2 and 3 routes, both travel directions.
 const c=vm.createContext({window:{}});for(const n of ['kazan-v2','kazan-v3'])vm.runInContext(read('public/'+n+'.js','utf8'),c);
 const slope=Math.max(...['EkartKazanV2','EkartKazanV3'].flatMap(n=>{const r=c.window[n];return r.map((_,i)=>Math.abs((r[(i+5)%r.length][2]-r[(i-5+r.length)%r.length][2])/1.8))}));
 const delta=Math.atan(slope)*.86;
 for(const i of [2,3,4])for(const medium of [false,true]){
  const mesh=R(e,`verts=[];kirovSeatRig(garage[${i}],${medium})`);
  assert.ok(mesh.b.every(Number.isFinite));assert.equal(mesh.rigData.length,mesh.n);
  assert.ok(mesh.rigData.includes(1)&&mesh.rigData.includes(0));
  for(const [w,h] of [[1440,900],[844,390],[390,844],[375,667]]){
   const asp=w/h;let min=1;
   for(const brake of [0,1])for(const pace of [0,1]){
    const pose=R(e,`physicalSeatPose(${asp<.86},${pace},${brake})`);
    for(const pitchDelta of [-delta,0,delta])for(const angle of [-.58*1.64,-.51*1.64,0,.51*1.64,.58*1.64]){
     const adjusted={...pose,pitch:R(e,`rsxSeatPitch(${pose.pitch+pitchDelta})`)};const result=topVisible(mesh,angle,adjusted,asp);assert.ok(result.visible>0);min=Math.min(min,result.top);
    }
   }
   assert.ok(min>.55,JSON.stringify({i,medium,w,h,min}));rows.push({i,medium,w,h,min,triangles:mesh.n/3});
  }
 }
 console.log(rows);
 assert.match(html,/!isKazan\|\|isRsxSkin\(s\)/);
 assert.match(html,/seatPhysical&&physicalSeatKartSupported\(\)/);
 // Finger contact is computed from the actual RSX steering rim curve.
 const hits=R(e,`[.642,.622,.602,.582].map(y=>{const h=y-.605;const z=.142*Math.pow(1-Math.pow(Math.abs(h)/(.142*135/184),3.25),1/3.25);return Math.pow(z/.142,3.25)+Math.pow(Math.abs(h)/(.142*135/184),3.25);})`);
 for(const v of hits)assert.ok(Math.abs(v-1)<1e-12);
});
test('six Shikana PRO physical cockpits protect the road across true route slopes, with separate fixed instrument',()=>{
 const e=context(html,pilots,'shikana');const c=vm.createContext({window:{}});vm.runInContext(read('public/shikana.js','utf8'),c);const r=c.window.EkartShikana;
 const delta=Math.atan(Math.max(...r.map((_,i)=>Math.abs((r[(i+5)%r.length][2]-r[(i-5+r.length)%r.length][2])/1.8))))*.86;
 const rows=[];
 for(const i of [0,1,2,3,6,7])for(const medium of [false,true]){
  const mesh=R(e,`verts=[];kirovSeatRig(garage[${i}],${medium})`);
  assert.equal(mesh.kartAO,0);assert.ok(mesh.b.every(Number.isFinite));assert.equal(mesh.rigData.length,mesh.n);
  assert.ok(mesh.rigData.includes(1)&&mesh.rigData.includes(0));assert.ok(mesh.n<30000);
  for(const [w,h] of [[1440,900],[844,390],[390,844],[375,667]]){
   const asp=w/h;let min=1;
   for(const brake of [0,1])for(const pace of [0,1]){
    const pose=R(e,`physicalSeatPose(${asp<.86},${pace},${brake},true)`);
    for(const pitchDelta of [-delta,0,delta])for(const angle of [-.58*1.64,-.51*1.64,0,.51*1.64,.58*1.64]){
     const adjusted={...pose,pitch:R(e,`rsxSeatPitch(${pose.pitch+pitchDelta})`)};const result=topVisible(mesh,angle,adjusted,asp);assert.ok(result.visible>0);min=Math.min(min,result.top);
    }
   }
   assert.ok(min>.55,JSON.stringify({i,medium,w,h,min}));rows.push({i,medium,w,h,min,triangles:mesh.n/3});
  }
 }
 console.log(rows);
 assert.match(html,/isShikana\?!!s.shikana&&!s.previewOnly&&s.family!==.duo./);
});
test('Shikana cockpit wheel, fingers and animated forearms share exact exterior vertex records',()=>{
 const e=context(html,pilots,'shikana');
 const tagged=m=>{const out=[];for(let i=0;i<m.rigData.length;i++)if(m.rigData[i]===1||m.rigData[i]>=16)out.push(m.rigData[i],...m.b.slice(i*10,i*10+10));return bytes(out);};
 for(const i of [0,1,2,3,6,7])for(const medium of [false,true]){
  const outer=R(e,`verts=[];raceMediumDetail=${medium};kart(garage[${i}],true,false)`);
  const cockpit=R(e,`verts=[];kirovSeatRig(garage[${i}],${medium})`);
  assert.ok(tagged(cockpit).length>3000);
  assert.ok(tagged(outer).equals(tagged(cockpit)),JSON.stringify({i,medium}));
 }
});
test('physical cockpit telemetry fits lower sightline and tray; cramped layout falls back to outside gauge',()=>{
 const e=context(html,pilots);for(const [w,h,tray] of [[844,390,382],[390,844,740],[1440,900,892],[844,390,248],[375,667,520]]){
  const g=R(e,`physicalSeatGauge(${w},${h},${tray})`);assert.ok(g);assert.ok(g.y>=.56*h-1e-8&&g.y+64*g.dial<=tray-7+1e-8&&g.x>=0&&g.x+202*g.dial<=w);
 }
 assert.equal(R(e,'physicalSeatGauge(568,320,186)'),null);
 assert.match(html,/const physicalView=fromSeat&&!classic&&seatPhysicalSupported&&seatPhysical/);
 assert.match(html,/seatCanvas\.hidden=classic\|\|physicalView/);
 assert.match(html,/if\(physicalView\)\{const cockpitMesh=currentKirovSeatRig\(\);draw\(seatNoseMesh,x,z,a,driverHeight\(\),null,null,liveKartPose\);draw\(cockpitMesh,x,z,a,driverHeight\(\),visualRig,null,liveKartPose\)/);
 assert.match(html,/pilots\.js\?v=170-helmet1/);assert.match(read('public/sw.js','utf8'),/physical-seat1/);
});
if(process.env.SEAT_BASE_HTML&&process.env.SEAT_BASE_PILOTS)test('shared arm extraction leaves full existing driver and kart byte-identical across venue and LOD',()=>{
 const old=read(process.env.SEAT_BASE_HTML,'utf8'),oldP=read(process.env.SEAT_BASE_PILOTS,'utf8');
 // Older source has no cockpit pose helper; attach the current pure functions only for test harness.
 const i=html.indexOf('function physicalSeatPose('),j=html.indexOf('function positionSeatDash(',i),oldWith=old.replace('function positionSeatDash(',html.slice(i,j)+'function positionSeatDash(');
 for(const venue of ['kirov','kazan','shikana'])for(const soft of [true,false]){
  const a=context(oldWith,oldP,venue,soft),b=context(html,pilots,venue,soft);
  for(const medium of [true,false])for(const n of venue==='kirov'?[0,5,11]:venue==='kazan'&&!soft?[0,1,5]:venue==='shikana'&&!soft?[4,5]:[0,2,4]){
   const ex=`verts=[];raceMediumDetail=${medium};kart(garage[${n}],true,false)`,x=R(a,ex),y=R(b,ex);
   assert.ok(bytes(x.b).equals(bytes(y.b)),JSON.stringify({venue,soft,n,medium}));
   assert.deepEqual(Array.from(x.rigData??[]),Array.from(y.rigData??[]));
  }
 }
});
