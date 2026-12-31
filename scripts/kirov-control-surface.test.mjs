import {readFileSync as read} from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import {test} from 'node:test';
const html=read('public/index.html','utf8'),pilots=read('public/pilots.js','utf8');
function context(h,venue,soft){const cut=(a,b)=>h.slice(h.indexOf(a),h.indexOf(b,h.indexOf(a)));const e=vm.createContext({console,isKazan:venue==='kazan',isShikana:venue==='shikana',isParis:false,window:{},atob,Uint8Array,DataView,ArrayBuffer,Float32Array});vm.runInContext(`let verts=[],colors={};const gl={soft:${soft}};const {PI,sin:S,cos:C,hypot:H,min,max,abs,atan2:A}=Math,TAU=PI*2,clamp=(x,l,h)=>Math.max(l,Math.min(x,h));function mesh(){const b=verts.slice();verts=[];return {b,n:b.length/STRIDE};}`+cut('function col(s)','// Partition static triangles')+cut('function bar3(a,b,r,paint','function neonBar(')+cut('function tube(x,y,z,r,w,s,n','const playerModels=')+pilots,e);return e}
const R=(e,s)=>vm.runInContext(s,e);
const area=p=>Math.abs(p.reduce((a,v,i)=>a+v[0]*p[(i+1)%p.length][1]-v[1]*p[(i+1)%p.length][0],0))/2;
const bounds=a=>Array.from({length:6},(_,i)=>a.filter((_,j)=>j%10===i%3).reduce(i<3?(x,y)=>Math.min(x,y):(x,y)=>Math.max(x,y),i<3?Infinity:-Infinity));
const bytes=a=>Buffer.from(new Float32Array(a).buffer);
test('molded race number polygons cover full glyph area; actual slope matched for each Kirov rental and all LOD',()=>{
 const e=context(html,'kirov',false);
 for(const d of '0123456789')for(const p of R(e,`numberGlyph('${d}')`)){const t=R(e,`numberTriangles(${JSON.stringify(p)})`);assert.ok(Math.abs(t.reduce((a,b)=>a+area(b),0)-area(p))<1e-9,d)}
 for(const soft of [true,false]){
  const e=context(html,'kirov',soft);
  for(const [medium,far] of [[false,false],[true,false],[false,true]])for(const i of [3,4,5,8]){
   const result=R(e,`verts=[];raceMediumDetail=${medium};lowVehicleDetail=${far};var captured=null;{const old=kartNumber;kartNumber=(n,f,c)=>{const k=verts.length;old(n,f,c);if(f)captured={points:c.points,mesh:verts.slice(k)};};forebody(garage[${i}]);kartNumber=old;}JSON.stringify(captured)`);
   const {points,mesh}=JSON.parse(result);assert.ok(mesh.length>70);
   let count=0,totalArea=0;
   for(let j=0;j<mesh.length;j+=10){
    const [x,y,z]=mesh.slice(j,j+3),r=points.findIndex((a,k)=>k<points.length-1&&x>=a[3][0]-1e-8&&x<=points[k+1][3][0]+1e-8);
    assert.ok(r>=0);const a=points[r][3],b=points[r+1][3],u=(x-a[0])/(b[0]-a[0]),Y=a[1]+u*(b[1]-a[1]);
    const L=a[2]+u*(b[2]-a[2]),H=points[r][4][2]+u*(points[r+1][4][2]-points[r][4][2]);
    assert.ok(z>=L-1e-8&&z<=H+1e-8);assert.ok(Math.abs(y-Y-.0012)<1e-8);count++;
   }
   for(let j=0;j<mesh.length;j+=30){
    const a=mesh.slice(j,j+3),b=mesh.slice(j+10,j+13),c=mesh.slice(j+20,j+23),u=b.map((v,k)=>v-a[k]),v=c.map((v,k)=>v-a[k]),n=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]];
    assert.ok(n.reduce((a,v,k)=>a+v*mesh[j+6+k],0)>0);totalArea+=area([a,b,c].map(q=>[q[0],q[2]]));
   }
   const expected=R(e,`[...garage[${i}].number].flatMap(numberGlyph)`).reduce((a,b)=>a+area(b),0)*.051*.133;
   assert.ok(Math.abs(totalArea-expected)<1e-8);console.log({soft,medium,far,number:R(e,`garage[${i}].number`),vertices:count,area:totalArea});
  }
 }
});
test('continuous steering and hoop keep finite unit normals, bounded mesh and existing rig pivot',()=>{
 for(const soft of [true,false])for(const medium of [true,false]){
  const e=context(html,'kirov',soft);
  const a=R(e,`verts=[];raceMediumDetail=${medium};steeringRing(.174,.605,0,true);mesh().b`);
  const B=bounds(a);assert.ok(a.every(Number.isFinite)&&B[0]>.09&&B[3]<.25&&B[1]>.44&&B[4]<.76&&B[2]>=-.158&&B[5]<=.158);
  const b=R(e,`rollHoop(true);mesh().b`);assert.ok(b.every(Number.isFinite));const q=bounds(b);assert.ok(q[4]>.1&&q[4]<1.22&&q[2]>-.39&&q[5]<.39);
  for(const v of [a,b])for(let i=0;i<v.length;i+=10){const l=Math.hypot(...v.slice(i+6,i+9));assert.ok(l<1.00001&&l>=0);}
  const pose=R(e,'rigMotionFor(.2,0)');assert.ok(Math.abs(pose[0]-.328)<1e-8);
 }
});
if(process.env.CONTROL_BASE)test('all unchanged non-Kirov meshes and Kirov pilots remain byte-identical; outer envelope unchanged within tolerance',()=>{
 const old=read(process.env.CONTROL_BASE,'utf8');
 for(const soft of [true,false])for(const venue of ['kirov','kazan','shikana']){
  const a=context(old,venue,soft),b=context(html,venue,soft);
  for(const i of venue==='kirov'?[0,5,8]:[0,2,4,5]){
   const k=`verts=[];makePilot(garage[${i}],false);mesh().b`;assert.ok(bytes(R(a,k)).equals(bytes(R(b,k))));
   for(const expr of [`kart(garage[${i}],true).b`,`farKart(${i}).b`]){
    const x=R(a,expr),y=R(b,expr);
    if(venue!=='kirov')assert.ok(bytes(x).equals(bytes(y)),venue+' '+i+' '+expr);
    else{const bx=bounds(x),by=bounds(y);assert.ok(by.every((v,k)=>Math.abs(v-bx[k])<.003),JSON.stringify({bx,by}));assert.ok(y.length/30<70000);}
   }
  }
 }
});
