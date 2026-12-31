import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const html=readFileSync('public/index.html','utf8');
const terrain=vm.createContext({window:{},URLSearchParams,location:{search:'?track=kazan'}});
vm.runInContext(readFileSync('public/kazan.js','utf8'),terrain);
vm.runInContext(readFileSync('public/kazan-v2.js','utf8'),terrain);
vm.runInContext(readFileSync('public/kazan-pit.js','utf8'),terrain);
vm.runInContext(readFileSync('public/kazan-look.js','utf8'),terrain);
const routeTop=html.match(/<script>\nconst isKazan=[\s\S]*?<\/script>/)[0].slice(8,-9);
vm.runInContext(routeTop,terrain);
const route=vm.runInContext('route',terrain);
const point=(i)=>route[(i+route.length)%route.length];
const d=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
test('Kazan is a closed 420 m route with a real separated overpass',()=>{
 let distance=0,slope=0,under=Infinity,pair=null;
 for(let i=0;i<route.length;i++){
  const a=point(i),b=point(i+1),len=d(a,b);
  assert.ok(len>.173&&len<.185);
  distance+=len;
  slope=Math.max(slope,Math.abs(a[2]-b[2])/len);
  if(a[2]<2.7||i%4)continue;
  for(let j=0;j<route.length;j+=4){
   const b=point(j);if(b[2]>.01)continue;
   if(d(a,b)<under){under=d(a,b);pair=[a,b]}
  }
 }
 assert.ok(Math.abs(distance-420)<.15);
 assert.ok(slope<.16);
 assert.ok(under<.7&&pair[0][2]-pair[1][2]>2.5);
 const kirov=vm.runInNewContext(routeTop+'\nroute.length',{window:{},URLSearchParams,location:{search:''}});
 assert.notEqual(kirov,route.length);
});
const driveSource=html.split('// Planar rigid body.')[1].split('</script>')[0];
function braking({lateral=0,rotation=0,initialSteer=0,grip=100,hp=6,hand=0,dir=1,reverse=false}){
 const context=vm.createContext({window:{},console,spec:{lateral,rotation,initialSteer,grip,hp,hand,dir,reverse}});
 vm.runInContext(`
 const {PI,cos:C,sin:S,atan2:A,hypot:H,min,max,abs,sqrt}=Math;
 const clamp=(n,lo,hi)=>min(hi,max(lo,n)),isKazan=false,barriers=[];
 function slopeAt(){return 0}
 function driverHeight(){return 0}
 function steeringInput(){return spec.hand}
 function touchPedal(){return false}
 function $(){return {value:100}}
 let keys={brake:true},controlMode='wheel',x=0,z=0,a=0,v=spec.reverse?-3.2:50/3.6,steer=spec.initialSteer;
 \n// Planar rigid body.`+driveSource,context);
 return vm.runInContext(`
 resetForces();conditions.trackGrip=spec.grip;motor=motors[spec.hp];
 lateralSpeed=spec.lateral;yaw=spec.rotation;
 let seconds=0,maxYaw=0,distance=0;
 for(let i=0;i<720&&Math.abs(v)>.12;i++){
  let before=x;drive(1/180);seconds+=1/180;maxYaw=Math.max(maxYaw,Math.abs(a));distance+=Math.abs(x-before);
 }
 ({v,seconds,maxYaw,distance,a,side:lateralSpeed})`,context);
}
test('emergency braking from 50 km/h is controllable even with light rear slip and worn grip',()=>{
 const straight=braking({});
 assert.ok(Math.abs(straight.a)<1e-10&&straight.v<.12&&straight.seconds<3);
 for(const hp of [6,9])for(const grip of [75,100]){
  const curve=braking({lateral:.65,rotation:.20,initialSteer:.10,grip,hp,hand:.12});
  assert.ok(curve.maxYaw<.78&&curve.v<.12&&curve.seconds<3,JSON.stringify(curve));
 }
 const reverse=braking({reverse:true});
 assert.ok(Math.abs(reverse.v)<.12&&reverse.seconds<1);
 console.log('Straight 50→0: '+straight.seconds.toFixed(2)+' s, '+straight.distance.toFixed(1)+' m; small disturbance '+(braking({lateral:.2,rotation:.09}).maxYaw*180/Math.PI).toFixed(2)+'°');
});

test('Kazan replay landmarks actually stop on and under the bridge; camera clears the deck',()=>{
 const look=vm.runInContext('kazanLook',terrain);
 const [start,bends,up,bridge,down,tunnel]=look.shots;
 const [x,z,y]=route[tunnel];
 assert.ok(start<bends&&bends<up&&up<bridge&&bridge<down&&down<tunnel);
 assert.ok(route[up][2]>0&&route[up][2]<route[bridge][2]);
 assert.ok(route[down][2]>0&&route[down][2]<route[bridge][2]);
 assert.ok(d(route[tunnel],route[bridge])<.6);
 assert.ok(look.underDeck.size>0);
 assert.ok(look.cameraHeadroom(x,z,y+.025,2.6)<2.4);
 assert.equal(look.cameraHeadroom(x,z,2.775,2.6),2.6);
 assert.equal(look.cameraHeadroom(...route[0].slice(0,2),.025,2.6),2.6);
 assert.match(html,/draw\(kazanScene\);if\(!above\)draw\(kazanRoof\)/);
});

test('Kazan revision 2 adds multiple separate crossings and keeps pits off every driving lane',()=>{
 const old=vm.runInContext('kazanArchiveRoute',terrain);
 assert.notDeepEqual(route,old);
 const n=route.length,at=i=>route[i%n],groups=[];
 for(let i=0;i<n;i+=3){
  const [a,b]=[at(i),at(i+3)],ux=b[0]-a[0],uz=b[1]-a[1];
  for(let j=i+54;j<n-(i===0?54:0);j+=3){
   if(n-(j-i)<54)continue;
   const [c,d]=[at(j),at(j+3)],vx=d[0]-c[0],vz=d[1]-c[1],det=ux*vz-uz*vx;
   if(Math.abs(det)<1e-8)continue;
   const dx=c[0]-a[0],dz=c[1]-a[1],s=(dx*vz-dz*vx)/det,t=(dx*uz-dz*ux)/det;
   if(s<=0||s>1||t<=0||t>1)continue;
   assert.ok(Math.abs(a[2]+s*(b[2]-a[2])-c[2]-t*(d[2]-c[2]))>=2.60);
   if(groups.every(index=>Math.abs(index-i)>24))groups.push(i);
  }
 }
 assert.ok(groups.length>=3,groups.join(','));
 // Sample the entire pit pad and the twelve parked karts, not just their center.
 const p=vm.runInContext('window.EkartKazanPit',terrain);
 assert.equal(p.karts.length,12);
 for(let x=p.x0;x<=p.x1;x+=.5)for(let z=p.z0;z<=p.z1;z+=.5){
  const distance=Math.min(...route.map(q=>Math.hypot(x-q[0],z-q[1])));
  assert.ok(distance>2.9,[x,z,distance].join(','));
 }
 assert.match(html,/kazan-420-v2:/);
});
