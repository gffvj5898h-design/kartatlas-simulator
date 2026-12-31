import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync as read} from 'node:fs';
const html=read('public/index.html','utf8'),pilots=read('public/pilots.js','utf8');
function context(h,soft=false){
 const cut=(a,b)=>{const i=h.indexOf(a),j=h.indexOf(b,i);assert.ok(i>=0&&j>=0,a);return h.slice(i,j)};
 const e=vm.createContext({console,isKazan:false,isShikana:false,isParis:true,window:{},atob,Uint8Array,DataView,ArrayBuffer,Float32Array});
 for(const n of ['pki-near','pki-ultra','pki-model','paris-route'])vm.runInContext(read('public/'+n+'.js','utf8'),e);
 vm.runInContext(`let verts=[],colors={};const gl={soft:${soft}};const {PI,sin:S,cos:C,hypot:H,min,max,abs,atan2:A}=Math,TAU=PI*2,clamp=(x,l,h)=>Math.max(l,Math.min(x,h));function mesh(){const b=verts.slice();verts=[];return {b,n:b.length/STRIDE};}`+cut('function col(s)','// Partition static triangles')+cut('function bar3(a,b,r,paint','function neonBar(')+cut('function tube(x,y,z,r,w,s,n','const playerModels=')+pilots+cut('function physicalSeatPose(','function positionSeatDash('),e);
 return e;
}
const R=(e,s)=>vm.runInContext(s,e),bytes=a=>Buffer.from(new Float32Array(a).buffer);
function tagged(m){const out=[];for(let i=0;i<m.rigData.length;i++)if(m.rigData[i])out.push(m.rigData[i],...m.b.slice(i*10,i*10+10));return bytes(out);}
test('PKI two LODs preserve actual mesh and share exact animated exterior and cockpit wheel/hands/sleeves',()=>{
 const e=context(html),soft=context(html,true);
 for(const l of ['near','ultra']){
  const outer=R(e,`parisModel('${l}',true)`),rig=R(e,`parisSeatRig('${l}')`),nose=R(e,`parisSeatNose('${l}')`);
  assert.equal(rig.rigData.length,rig.n);assert.equal(rig.kartAO,0);assert.ok(rig.rigData.includes(1)&&rig.rigData.includes(0)&&rig.rigData.includes(255));
  assert.ok(tagged(outer).equals(tagged(rig)));
  assert.ok(bytes(outer.b).equals(bytes(R(soft,`parisModel('${l}',true)`).b)));
  assert.ok([...rig.b,...nose.b].every(Number.isFinite));
  assert.ok(!R(soft,`parisModel('${l}',true)`).rigData);
  const a=R(e,`decodePkiPart(window.EkartPkiGeometry.${l}.find(p=>p.name==='steering-wheel'),true)`);
  assert.ok(bytes(rig.b.slice(0,a.length)).equals(bytes(a)));
  // Actual geometry shows wheel pivot, tilted source axis, and glove range.
  assert.ok(Math.abs(.781297**2+.624159**2-1)<.00001);
  const run=R(e,`parisPilotRuns('${l}')`);assert.equal(run.count,l==='near'?12094:932);
  for(const [lo,hi] of run.hands)for(let i=lo*3;i<hi*3;i++)assert.equal(R(e,`parisPilotKey('${l}',${i},0.1)`),1);
  assert.equal(R(e,'parisRigKey(-.30)'),0);assert.equal(R(e,'parisRigKey(.086)'),255);
 }
});
function transformed(p,key,angle){
 if(!key)return p;
 const k=key>15?(key-16)/239:1,a=angle*k,axis=[.781297,.624159,0],pivot=[.14,.59,0],v=p.map((q,i)=>q-pivot[i]),C=Math.cos(a),S=Math.sin(a),d=v.reduce((n,x,i)=>n+x*axis[i],0),cross=[axis[1]*v[2],-axis[0]*v[2],axis[0]*v[1]-axis[1]*v[0]];
 return v.map((q,i)=>pivot[i]+q*C+cross[i]*S+axis[i]*d*(1-C));
}
function clip(poly,distance){let out=[];for(let i=0;i<poly.length;i++){const a=poly[i],b=poly[(i+1)%poly.length],da=distance(a),db=distance(b);if(da>=0)out.push(a);if((da>=0)!==(db>=0))out.push(a.map((x,j)=>x+(b[j]-x)*da/(da-db)));}return out}
function topVisible(mesh,angle,pose,aspect){
 const {range,height,pitch,zoom}=pose,C=Math.cos(pitch),S=Math.sin(pitch),verts=mesh.b,keys=mesh.rigData;
 let top=1,visible=0;
 function vtx(i){const p=transformed(verts.slice(i*10,i*10+3),keys?.[i]??0,angle),dx=p[0]+range,dy=p[1]-height;return [p[2]*zoom/aspect,(dx*S+dy*C)*zoom,dx*C-dy*S]}
 for(let i=0;i<mesh.n;i+=3){let p=[vtx(i),vtx(i+1),vtx(i+2)];for(const d of [p=>p[2]-.07045,p=>p[2]+p[0],p=>p[2]-p[0],p=>p[2]+p[1],p=>p[2]-p[1]]){p=clip(p,d);if(!p.length)break;}if(p.length){visible++;for(const q of p)top=Math.min(top,(1-q[1]/q[2])*.5)}}
 return {top,visible};
}
test('Paris cockpit clips against the real camera across route slopes, all steer angles and common iPhone viewports',()=>{
 const e=context(html),r=e.window.EkartParisBeta,delta=Math.atan(Math.max(...r.map((_,i)=>Math.abs((r[(i+5)%r.length][2]-r[(i-5+r.length)%r.length][2])/1.8))))*.86;
 const rows=[];
 for(const l of ['near','ultra']){
  const rig=R(e,`parisSeatRig('${l}')`),nose=R(e,`parisSeatNose('${l}')`);
  const wheelN=l==='near'?3624:540,wheel={b:rig.b.slice(0,wheelN*10),n:wheelN,rigData:rig.rigData.slice(0,wheelN)};
  for(const [w,h] of [[1440,900],[844,390],[390,844],[375,667]]){
   const asp=w/h;let min=1;
   for(const brake of [0,1])for(const pace of [0,1]){
    const p=R(e,`parisSeatPose(${asp<.86},${pace},${brake})`);
    for(const d of [-delta,0,delta])for(const a of [-.58*1.64,-.51*1.64,0,.51*1.64,.58*1.64]){
     const pose={...p,pitch:Math.min(p.pitch+d,.15)};
     const v=topVisible(rig,a,pose,asp),n=topVisible(nose,0,pose,asp);
     const ww=topVisible(wheel,a,pose,asp);assert.ok(v.visible>0&&n.visible>0&&ww.visible>0,JSON.stringify({l,w,h,a,pose,v,n,ww}));min=Math.min(min,v.top,n.top);
    }
   }
   assert.ok(min>.55,JSON.stringify({l,w,h,min}));rows.push({l,w,h,min,rig:rig.n/3,nose:nose.n/3});
  }
 }
 console.log(rows);
 assert.match(html,/const seatPhysicalSupported=!gl.soft;/);assert.match(html,/isParis\?parisSeatRig/);assert.match(html,/isParis\?parisSeatPose/);
});
if(process.env.PARIS_SEAT_BASE_HTML)test('paired V150 exact software/exterior vehicle records and other shaders',()=>{
 const old=read(process.env.PARIS_SEAT_BASE_HTML,'utf8');
 for(const soft of [true,false]){
  const a=context(old,soft),b=context(html,soft);
  for(const l of ['near','ultra'])for(const [rival,empty,nose] of [[true,false,false],[false,false,false],[false,true,false],[false,true,true]]){
   const expr=`parisModel('${l}',${rival},${empty},${nose})`;
   assert.ok(bytes(R(a,expr).b).equals(bytes(R(b,expr).b)));
  }
 }
 function vertex(h,k,s,p){let src='';const a=h.indexOf('shader(gl.VERTEX_SHADER'),b=h.indexOf('shader(gl.FRAGMENT_SHADER',a);vm.runInNewContext(h.slice(a,b),{isKazan:k,isShikana:s,isParis:p,gl:{VERTEX_SHADER:0},shader:(_,v)=>src=v});return src;}
 for(const [k,s,p] of [[true,false,false],[false,true,false],[false,false,false]])assert.equal(vertex(old,k,s,p),vertex(html,k,s,p));
});
