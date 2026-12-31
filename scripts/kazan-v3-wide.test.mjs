import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const html=readFileSync('public/index.html','utf8');
const terrain=vm.createContext({window:{},URLSearchParams,location:{search:'?track=kazan&layout=3&width=wide'}});
for(const f of ['kazan.js','kazan-v2.js','kazan-v3.js','kazan-v3-width.js','kazan-pit.js','kazan-look.js'])vm.runInContext(readFileSync('public/'+f,'utf8'),terrain);
vm.runInContext(html.match(/<script>\nconst isKazan=[\s\S]*?<\/script>/)[0].slice(8,-9),terrain);
const route=vm.runInContext('route',terrain),half=vm.runInContext('window.EkartKazanV3HalfWidth',terrain),N=route.length;
const at=i=>route[(Math.round(i)%N+N)%N];
const width=i=>half[(Math.round(i)%N+N)%N];
const theta=(i,k=5)=>{const a=at(i-k),b=at(i+k);return Math.atan2(b[1]-a[1],b[0]-a[0])};
const edges=(i,side,w=2.52)=>{const [x,z,y]=at(i),t=theta(i),h=width(i)*side*w/2.52;return[x-h*Math.sin(t),z+h*Math.cos(t),y+.025]};
test('wide v3 gradually expands to 7.2m, keeps baseline at bends, no new arc geometry or shared score writes',()=>{
 assert.equal(half.length,N);
 assert.equal(Math.min(...half),2.9);assert.equal(Math.max(...half),3.6);
 const sorted=half.toSorted((a,b)=>a-b);
 assert.equal(sorted[Math.floor(N*.5)],3.6);
 assert.ok(sorted[Math.floor(N*.1)]>3.1);
 let step=0;
 for(let i=0;i<N;i++)step=Math.max(step,Math.abs(width(i+1)-width(i))/.18);
 assert.ok(step<.052,step);
 assert.match(html,/w\*=kazanScaleAt\(i\);/);
 assert.match(html,/kazan-420-v3-wide:/);assert.match(html,/ek-telemetry-kazan-v3-wide/);
 assert.match(html,/width=legacy/);assert.match(html,/width=wide/);
 assert.match(html,/function onlineRevision\(\)\{return typeof isKazanV3Wide!=='undefined'&&isKazanV3Wide\?'wide':'legacy'\}/);assert.match(html,/if\(!window.EkartOnline\)\$\('onlinePanel'\)\.hidden=true/);
 assert.match(html,/u\.searchParams\.set\('width',r\.config\.layout_revision==='wide'\?'wide':'legacy'\)/);
});
test('wide exterior deck and rail strips remain geometrically separate at the same elevation',()=>{
 let margin=Infinity,angleRoom=Infinity;
 for(let i=0;i<N;i++)for(let j=i+78;j<N;j++){
  if(N-(j-i)<78)continue;
  const a=route[i],b=route[j],d=Math.hypot(a[0]-b[0],a[1]-b[1]);
  if(Math.abs(a[2]-b[2])<2.6)margin=Math.min(margin,d-(width(i)+width(j))*2.68/2.52);
 }
 // Outer deck bands are each 2.68/2.52 times the internal rails.
 assert.ok(margin>.23,margin);
 const seg=[];
 for(let i=0;i<N;i+=5){
  const j=Math.min(N,i+5);
  for(const s of [-1,1]){
   const a=edges(i,s,2.68),b=edges(j,s,2.68);
   const p=at(i),q=at(j),dx=q[0]-p[0],dz=q[1]-p[1];
   // A negative projection is a folded or backward rail strip on the inner radius.
   angleRoom=Math.min(angleRoom,((b[0]-a[0])*dx+(b[1]-a[1])*dz)/(dx*dx+dz*dz));
   seg.push({i,j,a,b,s});
  }
 }
 assert.ok(angleRoom>.035,angleRoom);
 let crossings=0;
 for(let k=0;k<seg.length;k++)for(let m=k+1;m<seg.length;m++){
   const A=seg[k],B=seg[m],{a,b}=A,{a:c,b:d}=B;
   if(Math.min(Math.abs(A.i-B.i),N-Math.abs(A.i-B.i))<=5)continue;
   const ux=b[0]-a[0],uz=b[1]-a[1],vx=d[0]-c[0],vz=d[1]-c[1],det=ux*vz-uz*vx;
   if(Math.abs(det)<1e-8)continue;
   const dx=c[0]-a[0],dz=c[1]-a[1],s=(dx*vz-dz*vx)/det,t=(dx*uz-dz*ux)/det;
   if(s<=0||s>1||t<=0||t>1)continue;
   const gap=Math.abs(a[2]+s*(b[2]-a[2])-c[2]-t*(d[2]-c[2]));
   assert.ok(gap>=2.6,JSON.stringify({A:A.i,B:B.i,gap}));crossings++;
 }
 assert.ok(crossings>=20,crossings);
 console.log({margin,angleRoom,crossings});
});
test('wider ground lane stays clear of pit; wider upper deck headroom guarded',()=>{
 const pit=vm.runInContext('window.EkartKazanV3Pit',terrain),look=vm.runInContext('kazanLook',terrain);
 let margin=Infinity;
 for(let x=pit.x0;x<=pit.x1;x+=.5)for(let z=pit.z0;z<=pit.z1;z+=.5){
   margin=Math.min(margin,...route.map((q,i)=>Math.hypot(x-q[0],z-q[1])-width(i)*2.68/2.52));
 }
 assert.ok(margin>.30,margin);
 const idx=route.findIndex((q,i)=>i%5===0&&q[2]>=2.7&&width(i)>=3.59),u=at(idx),hd=theta(idx);
 assert.ok(idx>=0);
 const xp=u[0]-Math.sin(hd)*3.65,zp=u[1]+Math.cos(hd)*3.65;
 assert.ok(look.cameraHeadroom(xp,zp,.025,2.6)<2.4);
 console.log({pitMargin:margin});
});
