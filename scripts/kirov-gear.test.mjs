import {readFileSync as read} from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import {test} from 'node:test';
const html=read('public/index.html','utf8'),pilots=read('public/pilots.js','utf8');
function context(h,venue,soft,pilotSource=pilots){
 const cut=(a,b)=>h.slice(h.indexOf(a),h.indexOf(b,h.indexOf(a)));
 const e=vm.createContext({console,isKazan:venue==='kazan',isShikana:venue==='shikana',isParis:false,window:{},atob,Uint8Array,DataView,ArrayBuffer,Float32Array});
 vm.runInContext(`let verts=[],colors={};const gl={soft:${soft}};const {PI,sin:S,cos:C,hypot:H,min,max,abs,atan2:A}=Math,TAU=PI*2,clamp=(x,l,h)=>Math.max(l,Math.min(x,h));function mesh(){const b=verts.slice();verts=[];return {b,n:b.length/STRIDE};}`+cut('function col(s)','// Partition static triangles')+cut('function bar3(a,b,r,paint','function neonBar(')+cut('function tube(x,y,z,r,w,s,n','const playerModels=')+pilotSource,e);return e;
}
const R=(e,s)=>vm.runInContext(s,e);
const bytes=a=>Buffer.from(new Float32Array(a).buffer);
const boot='[[.377,.190,.216,.037,.039],[.402,.191,.216,.047,.049],[.451,.193,.216,.051,.056],[.506,.191,.215,.041,.054],[.553,.176,.213,.029,.048],[.575,.175,.21,.012,.033]]';
test('Kirov shoes have closed shaped heel and toe, angled toe contacting pedal and mirrored outward face normals',()=>{
 for(const soft of [true,false])for(const medium of [true,false])for(const k of [-1,1]){
  const e=context(html,'kirov',soft);const a=R(e,`verts=[];raceMediumDetail=${medium};kirovRacingBoot(${boot},pilotSet(garage[5]),${k});mesh().b`);
  assert.ok(a.every(Number.isFinite));
  const n=medium?12:16,shell=n*5*60;
  for(let i=0;i<shell;i+=10){
   const [x,y,z]=a.slice(i,i+3);assert.ok(x>=.377&&x<=.575&&y>=.149-1e-10&&y<=.265+1e-10);
   assert.ok(k*z>.15&&k*z<.28);
  }
  for(const [j,sign] of [[0,-1],[1,1]])for(let i=0;i<n;i++){
   const off=shell+(j*n+i)*30;
   assert.ok(a[off+6]*sign>.97);
  }
  for(let i=0;i<shell;i+=30){
   const p=a.slice(i,i+3),q=a.slice(i+10,i+13),r=a.slice(i+20,i+23),u=q.map((v,k)=>v-p[k]),v=r.map((v,k)=>v-p[k]);
   const cross=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]];
   assert.ok(cross.reduce((d,x,k)=>d+x*a[i+6+k],0)>0);
  }
 }
});
if(process.env.GEAR_BASE_PILOTS)test('other venues, distant pilots and empty karts are pixel-mesh identical; Kirov rig and avatar bounds retained',()=>{
 const old=read(process.env.GEAR_BASE_PILOTS,'utf8');
 for(const venue of ['kirov','kazan','shikana'])for(const soft of [true,false]){
  const a=context(html,venue,soft,old),b=context(html,venue,soft);
  for(const i of [0,5]){
   for(const expr of [`verts=[];makePilot(garage[${i}],true);mesh().b`,`kart(garage[${i}],true,true).b`])assert.ok(bytes(R(a,expr)).equals(bytes(R(b,expr))),venue+' '+expr);
   const ex=`verts=[];makePilot(garage[${i}],false);mesh().b`,x=R(a,ex),y=R(b,ex);
   if(venue!=='kirov')assert.ok(bytes(x).equals(bytes(y)),venue+' '+ex);
   else{
    assert.ok(!bytes(x).equals(bytes(y)));
    for(let i=0;i<y.length;i+=10)assert.ok(y[i]>=-.8&&y[i]<=.60&&y[i+1]>=.13&&y[i+1]<1.22&&Math.abs(y[i+2])<=.38);
    assert.ok(y.length<1.09*x.length);
   }
  }
 }
});
const glove='[[.110,.614,.148,.029,.028],[.130,.615,.141,.035,.034],[.166,.614,.140,.038,.040],[.185,.612,.133,.039,.037],[.213,.607,.120,.024,.021]]';
test('Kirov GPU glove is anatomically rounded around the fixed wheel, mirrored and correctly wound',()=>{
 for(const medium of [false,true]){
  const e=context(html,'kirov',false),rows=[];
  for(const k of [-1,1]){
   const a=R(e,`verts=[];raceMediumDetail=${medium};kirovGripGlove(${glove},pilotSet(garage[0]),${k});mesh().b`);rows.push(a);
   let lo=[Infinity,Infinity,Infinity],hi=[-Infinity,-Infinity,-Infinity],minDot=1,tri=0;
   const n=medium?10:16,steps=medium?8:10,segments=medium?5:7;
   const palm=(n*6*2+n)*3*10,oneDigit=(segments*steps*2+steps*2)*3*10,thumb=(4*steps*2+steps*2)*3*10,end=palm+4*oneDigit+thumb;
   for(let i=0;i<end;i+=10){
    const p=a.slice(i,i+3);p[2]*=k;lo=lo.map((x,j)=>Math.min(x,p[j]));hi=hi.map((x,j)=>Math.max(x,p[j]));
    assert.ok(Math.abs(Math.hypot(...a.slice(i+6,i+9))-1)<1e-6);assert.ok(a[i+9]===.105);
   }
   assert.ok(lo[0]<=.111&&lo[1]>.55&&lo[2]>.075&&hi[0]<.24&&hi[1]<.68&&hi[2]<.21,JSON.stringify({lo,hi}));
   for(let i=0;i<end;i+=30){
    const p=a.slice(i,i+3),q=a.slice(i+10,i+13),r=a.slice(i+20,i+23),u=q.map((v,k)=>v-p[k]),v=r.map((v,k)=>v-p[k]);
    const cross=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]],length=Math.hypot(...cross);
    assert.ok(length>1e-10);const avg=[0,1,2].map(j=>(a[i+6+j]+a[i+16+j]+a[i+26+j])/3);const dot=cross.reduce((d,x,k)=>d+x*avg[k],0)/length;
    minDot=Math.min(dot,minDot);tri++;
   }
   assert.ok(minDot>.05,JSON.stringify({k,medium,minDot,tri}));
   // Each four-digit arc covers outer, forward and inner rim quadrants.
   const r=.142*(184-16)/184;
   for(let f=0;f<4;f++){
    const y=[.642,.622,.602,.582][f],h=y-.605,zc=.142*Math.sqrt(1-(h/r)**2),xc=.174+.34*h;
    for(const [dx,dz] of [[-.012,.016],[.019,.008],[.013,-.009]]){
     let d=Infinity;for(let i=palm+f*oneDigit;i<palm+(f+1)*oneDigit;i+=10)d=Math.min(d,Math.hypot(a[i]-xc-dx,a[i+1]-y,k*a[i+2]-zc-dz));
     assert.ok(d<.016,JSON.stringify({f,k,medium,d}));
    }
   }
   console.log({medium,k,gloveTriangles:a.length/30,minOutwardDot:minDot,lo,hi});
  }
  assert.equal(rows[0].length,rows[1].length);
 }
});
if(process.env.HAND_BASE_PILOTS)test('Only close/medium Kirov GPU hand changes: far, software, empty and other venue exact; bounded full kart budget',()=>{
 const old=read(process.env.HAND_BASE_PILOTS,'utf8');
 for(const venue of ['kirov','kazan','shikana'])for(const soft of [true,false]){
  const a=context(html,venue,soft,old),b=context(html,venue,soft);
  for(const ex of [`verts=[];makePilot(garage[0],true);mesh().b`,`kart(garage[0],true,true).b`])assert.ok(bytes(R(a,ex)).equals(bytes(R(b,ex))),venue+' '+ex);
  for(const medium of [true,false]){
   const ex=`verts=[];raceMediumDetail=${medium};makePilot(garage[0],false);mesh().b`,x=R(a,ex),y=R(b,ex);
   if(venue!=='kirov'||soft)assert.ok(bytes(x).equals(bytes(y)),venue+' '+soft+' '+medium);else {assert.ok(!bytes(x).equals(bytes(y)));const ka=R(a,`raceMediumDetail=${medium};kart(garage[0],true,false).b`),kb=R(b,`raceMediumDetail=${medium};kart(garage[0],true,false).b`);console.log({medium,pilotTriangles:[x.length/30,y.length/30],kartTriangles:[ka.length/30,kb.length/30]});assert.ok(kb.length<1.045*ka.length);}
  }
 }
});
