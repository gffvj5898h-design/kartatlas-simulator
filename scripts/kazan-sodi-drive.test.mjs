import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const html=readFileSync('public/index.html','utf8');
const terrain=vm.createContext({window:{},URLSearchParams,location:{search:'?track=kazan&layout=3&width=wide'}});
for(const f of ['kazan.js','kazan-v2.js','kazan-v3.js','kazan-v3-width.js','kazan-pit.js','kazan-look.js'])vm.runInContext(readFileSync('public/'+f,'utf8'),terrain);
vm.runInContext(html.match(/<script>\nconst isKazan=[\s\S]*?<\/script>/)[0].slice(8,-9),terrain);
const route=vm.runInContext('route',terrain);
const widths=vm.runInContext('window.EkartKazanV3HalfWidth',terrain);
const driveSource=html.split('// Planar rigid body.')[1].split('</script>')[0];

function traverse(dir,id){
 const ctx=vm.createContext({window:{},route,dir,widths,id});
 vm.runInContext(`
 const {PI,cos:C,sin:S,atan2:A,hypot:H,min,max,abs,sqrt}=Math;
 const clamp=(n,lo,hi)=>min(hi,max(lo,n)),isKazan=true,isKazanV3=true,N=route.length;
 const garage=[{id}],selectedKart=0;
 const at=i=>route[(Math.round(i)%N+N)%N];
 const theta=(i,d=1,k=5)=>{let a=at(i-d*k),b=at(i+d*k);return A(b[1]-a[1],b[0]-a[0])},diff=a=>A(S(a),C(a));
 const levelAt=i=>at(i)[2]+.025;
 const slopeAt=i=>(levelAt(i+5)-levelAt(i-5))/1.8;
 const driverHeight=()=>levelAt(progress*dir);
 const barriers=[];
 for(let i=0;i<N;i+=5){
   const j=min(N,i+5);
   for(const side of [-1,1]){
    let [x,z]=at(i),t=theta(i),[u,w]=at(j),t2=theta(j),wi=widths[i]*side,wj=widths[j%N]*side;
    let a=[x-wi*S(t),z+wi*C(t)],b=[u-wj*S(t2),w+wj*C(t2)];
    const dx=b[0]-a[0],dz=b[1]-a[1];barriers.push([a[0],a[1],dx,dz,dx*dx+dz*dz,(levelAt(i)+levelAt(j))/2]);
   }
 }
 let cmd=0,keys={gas:true,brake:false},controlMode='wheel',progress=0;
 let [x,z]=at(0),a=theta(0,dir),v=0,steer=0;
 function steeringInput(){return cmd} function touchPedal(){return false} function $(){return {value:100}}
 let impacts=0;function kartImpact(){impacts++}
 \n// Planar rigid body.`+driveSource,ctx);
 return vm.runInContext(`
 resetForces();conditions.trackGrip=100;conditions.startHeat=55;resetTyres();motor=motors[id==='kazan-sport'?9:6];
 let seconds=0,maxDev=0,back=0;
 for(let iter=0;iter<24000&&progress<N;iter++){
   const lookahead=2.8+v*.28;
   const dest=at((progress+Math.round(lookahead/.18))*dir);
   const L=H(dest[0]-x,dest[1]-z),err=diff(A(dest[1]-z,dest[0]-x)-a);
   const target=Math.atan(2*sodiKart().wheelbase*S(err)/max(1,L));
   const steerGain=1/(1+.012*max(0,abs(v)-4)**2);
   cmd=clamp(target/(.51*steerGain),-1,1);
   keys.gas=v<4.7;keys.brake=v>5.2;
   drive(1/180);seconds+=1/180;
   let near=progress,dist=Infinity;
   for(let i=progress-13;i<=progress+13;i++){
    const p=at(i*dir),d=(p[0]-x)**2+(p[1]-z)**2;
    if(d<dist){dist=d;near=i}
   }
   if(near<progress)back++;
   progress=near;maxDev=max(maxDev,sqrt(dist));
 }
 ({id,dir,seconds,progress,maxDev,impacts,back})`,ctx);
}

test('all adult-track Sodi v1 karts can drive the complete wide v3 lap both directions at controlled pace',()=>{
 for(const id of ['kazan-lrx','kazan-rsx-teen','kazan-rsx','kazan-sport','kazan-2drive'])for(const dir of [1,-1]){
   const r=traverse(dir,id);console.log(r);
   assert.ok(r.progress>=route.length,JSON.stringify(r));
   assert.ok(r.maxDev<1.6,JSON.stringify(r));
   assert.equal(r.impacts,0);
 }
});
