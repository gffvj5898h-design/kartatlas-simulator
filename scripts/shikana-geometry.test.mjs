import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const ctx=vm.createContext({window:{}});
for(const f of ['shikana.js','kazan-look.js'])vm.runInContext(readFileSync('public/'+f,'utf8'),ctx);
const route=ctx.window.EkartShikana,widths=ctx.window.EkartShikanaHalfWidth,N=route.length;
const at=i=>route[(Math.round(i)%N+N)%N],widthAt=i=>widths[(Math.round(i)%N+N)%N];
const theta=(i,k=5)=>{const a=at(i-k),b=at(i+k);return Math.atan2(b[1]-a[1],b[0]-a[0])};
const levelAt=i=>at(i)[2]+.025;
const look=ctx.window.ekartKazanLook(route,widthAt);
const barriers=[],neon=[];let quads=0,boxes=0,finite=true;
const mesh=()=>({quads,boxes});
const result=ctx.window.ekartBuildShikana({route,widthAt,at,theta,levelAt,slopeAt:i=>(levelAt(i+5)-levelAt(i-5))/1.8,quad(...p){quads++;finite&&=p.slice(0,4).flat().every(Number.isFinite)},box(...p){boxes++;finite&&=p.slice(0,6).every(Number.isFinite)},bar3(a,b,r){finite&&=[...a,...b,r].every(Number.isFinite)},mesh,barriers,neon,col:()=>[1,1,1],look});
test('Shikana official length, widths, ramp height, walls and distinct visible venue meshes',()=>{
 let distance=0,maxGrade=0,minR=Infinity;
 for(let i=0;i<N;i++){const a=at(i),b=at(i+1),d=Math.hypot(a[0]-b[0],a[1]-b[1]);distance+=d;maxGrade=Math.max(maxGrade,Math.abs(a[2]-b[2])/d);
  const a1=theta(i-6),a2=theta(i+6);minR=Math.min(minR,2.16/Math.max(.00001,Math.abs(Math.atan2(Math.sin(a2-a1),Math.cos(a2-a1)))));
 }
 assert.ok(Math.abs(distance-321)<.1,distance);assert.ok(Math.abs(Math.min(...widths)*2-2.8)<.001);assert.ok(Math.abs(Math.max(...widths)*2-6.7)<.001);
 assert.ok(maxGrade<.20,maxGrade);assert.ok(minR>2.20,minR);
 assert.equal(barriers.length,Math.ceil(N/5)*2);assert.ok(finite);
 assert.ok(result.scene.quads>2000&&result.roof.quads>result.scene.quads);assert.ok(look.underDeck.size>0);
 console.log({distance,maxGrade,minR,N,quads,boxes,lights:neon.length,shots:look.shots});
});
test('nonadjacent exterior track strips do not overlap at the same elevation; pit stays off track',()=>{
 let margin=Infinity,forward=Infinity;
 for(let i=0;i<N;i++)for(let j=i+75;j<N;j++){
  if(N-j+i<75)continue;
  const a=route[i],b=route[j],d=Math.hypot(a[0]-b[0],a[1]-b[1]);
  if(Math.abs(a[2]-b[2])<2.6)margin=Math.min(margin,d-(widths[i]+widths[j])*1.0635);
 }
 const seg=[];
 for(let i=0;i<N;i+=5)for(const side of [-1,1]){
  const j=Math.min(N,i+5),edge=k=>{const [x,z,y]=at(k),a=theta(k),w=widthAt(k)*side*1.0635;return [x-w*Math.sin(a),z+w*Math.cos(a),y]};
  const a=edge(i),b=edge(j),p=at(i),q=at(j),dx=q[0]-p[0],dz=q[1]-p[1];
  forward=Math.min(forward,((b[0]-a[0])*dx+(b[1]-a[1])*dz)/(dx*dx+dz*dz));seg.push({i,j,a,b});
 }
 let crossings=0,gap=Infinity;
 for(let k=0;k<seg.length;k++)for(let m=k+1;m<seg.length;m++){
  const A=seg[k],B=seg[m],{a,b}=A,{a:c,b:d}=B;
  if(Math.min(Math.abs(A.i-B.i),N-Math.abs(A.i-B.i))<=5)continue;
  const ux=b[0]-a[0],uz=b[1]-a[1],vx=d[0]-c[0],vz=d[1]-c[1],det=ux*vz-uz*vx;
  if(Math.abs(det)<1e-8)continue;
  const dx=c[0]-a[0],dz=c[1]-a[1],s=(dx*vz-dz*vx)/det,t=(dx*uz-dz*ux)/det;
  if(s<=0||s>1||t<=0||t>1)continue;
  gap=Math.min(gap,Math.abs(a[2]+s*(b[2]-a[2])-c[2]-t*(d[2]-c[2])));crossings++;
 }
 let pit=Infinity;for(let x=80;x<=98;x+=.5)for(let z=13;z<=31;z+=.5)pit=Math.min(pit,...route.map((q,i)=>Math.hypot(x-q[0],z-q[1])-widths[i]));
 assert.ok(margin>.10,margin);assert.ok(forward>.20,forward);assert.ok(crossings>=12&&gap>2.65,{crossings,gap});assert.ok(pit>1,pit);
 console.log({margin,forward,crossings,gap,pit});
});
const html=readFileSync('public/index.html','utf8'),driveSource=html.split('// Planar rigid body.')[1].split('</script>')[0];
function traverse(dir){
 const c=vm.createContext({window:{},route,widths,dir,barriers});
 vm.runInContext(`
 const {PI,cos:C,sin:S,atan2:A,hypot:H,min,max,abs,sqrt}=Math;
 const clamp=(n,lo,hi)=>min(hi,max(lo,n)),isKazan=false,isShikana=true,N=route.length;
 const at=i=>route[(Math.round(i)%N+N)%N];
 const theta=(i,d=1,k=5)=>{let a=at(i-d*k),b=at(i+d*k);return A(b[1]-a[1],b[0]-a[0])},diff=a=>A(S(a),C(a));
 const levelAt=i=>at(i)[2]+.025,slopeAt=i=>(levelAt(i+5)-levelAt(i-5))/1.8,driverHeight=()=>levelAt(progress*dir);
 let cmd=0,keys={gas:true,brake:false},controlMode='wheel',progress=0;
 let [x,z]=at(0),a=theta(0,dir),v=0,steer=0;
 function steeringInput(){return cmd}function touchPedal(){return false}function $(){return {value:100}}
 let impacts=0;function kartImpact(){impacts++}
 \n// Planar rigid body.`+driveSource,c);
 return vm.runInContext(`
 resetForces();conditions.trackGrip=100;conditions.startHeat=55;resetTyres();motor=motors[6];
 let seconds=0,maxDev=0,back=0;
 for(let iter=0;iter<24000&&progress<N;iter++){
   const lookahead=1.65+v*.18,dest=at((progress+Math.round(lookahead/.18))*dir);
   const L=H(dest[0]-x,dest[1]-z),err=diff(A(dest[1]-z,dest[0]-x)-a),target=Math.atan(2*1.05*S(err)/max(1,L));
   const steerGain=1/(1+.012*max(0,abs(v)-4)**2);
   cmd=clamp(target/(.51*steerGain),-1,1);keys.gas=v<3.8;keys.brake=v>4.2;
   drive(1/180);seconds+=1/180;
   let near=progress,dist=Infinity;
   for(let i=progress-13;i<=progress+13;i++){const p=at(i*dir),d=(p[0]-x)**2+(p[1]-z)**2;if(d<dist){dist=d;near=i}}
   if(near<progress)back++;progress=near;maxDev=max(maxDev,sqrt(dist));
 }
 ({dir,seconds,progress,maxDev,impacts,back})`,c);
}
test('complete experimental Shikana lap in both directions at controlled pace, no wall strikes',()=>{
 for(const dir of [1,-1]){const r=traverse(dir);console.log(r);assert.ok(r.progress>=N,JSON.stringify(r));assert.equal(r.impacts,0);assert.ok(r.maxDev<1.0,JSON.stringify(r));}
});
