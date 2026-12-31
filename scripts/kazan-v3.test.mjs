import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const html=readFileSync('public/index.html','utf8');
const routeTop=html.match(/<script>\nconst isKazan=[\s\S]*?<\/script>/)[0].slice(8,-9);
const fixture=readFileSync('public/kazan-v2.js','utf8');
const make=(search)=>{
 const ctx=vm.createContext({window:{},URLSearchParams,location:{search}});
 for(const file of ['kazan.js','kazan-v2.js','kazan-v3.js','kazan-v3-width.js','kazan-pit.js','kazan-look.js'])vm.runInContext(readFileSync('public/'+file,'utf8'),ctx);
 vm.runInContext(routeTop,ctx);return ctx;
}
const old=make('?track=kazan'),preview=make('?track=kazan&layout=3&width=wide'),legacy=make('?track=kazan&layout=3&width=legacy');
const route=vm.runInContext('route',preview),N=route.length;
const point=i=>route[(i+N)%N],d=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
test('v3 is opt in; default v2 and Kirov use the existing complete routes',()=>{
 assert.equal(vm.runInContext('isKazanV3',old),false);
 assert.deepEqual(vm.runInContext('JSON.stringify(route)',old),vm.runInNewContext(fixture+'\nJSON.stringify(window.EkartKazanV2)',{window:{}}));
 assert.equal(vm.runInContext('isKazanV3',make('?track=kirov&layout=3')),false);
 assert.equal(vm.runInContext('isKazanV3',preview),true);
 assert.notDeepEqual(route,vm.runInContext('route',old));
 assert.equal(vm.runInContext('isKazanV3Wide',preview),true);
 assert.equal(vm.runInContext('isKazanV3Wide',legacy),false);
 assert.equal(vm.runInContext('isKazanV3Wide',make('?track=kazan&layout=3')),false);
 assert.equal(vm.runInContext('kazanHalfWidthAt(0)*2',preview),7.2);
 assert.equal(vm.runInContext('kazanHalfWidthAt(0)*2',legacy),5.8);
 assert.equal(vm.runInContext('kazanWidthScale*5.04',old),5.04);
});
test('420 m closed course, smooth slopes, intact 5.8 m corridor and five grade-separated crossings',()=>{
 let plan=0,spatial=0,slope=0,minRadius=Infinity;
 for(let i=0;i<N;i++){
  const a=point(i),b=point(i+1),len=d(a,b);
  plan+=len;spatial+=Math.hypot(len,b[2]-a[2]);slope=Math.max(slope,Math.abs(b[2]-a[2])/len);
  assert.ok(len>.175&&len<.185);
  const c=point(i+5),p=point(i-5);
  const turn=Math.atan2(c[1]-a[1],c[0]-a[0])-Math.atan2(a[1]-p[1],a[0]-p[0]);
  const theta=Math.abs(Math.atan2(Math.sin(turn),Math.cos(turn)));
  minRadius=Math.min(minRadius,.9/(theta||1e-10));
  assert.ok(a[0]>7&&a[0]<115&&a[1]>7&&a[1]<84);
 }
 assert.ok(Math.abs(plan-420)<.025,plan);assert.ok(spatial<420.5,spatial);
 assert.ok(slope<.16,slope);assert.ok(minRadius>3.18,minRadius);
 // If parts of the circuit are more than 14m apart along the centerline
 // and their corridors touch (6.4m padded clearance), they must be grade separated.
 let smallestClearance=Infinity;
 for(let i=0;i<N;i++)for(let j=i+78;j<N-(i===0?78:0);j++){
   if(N-(j-i)<78)continue;
   if(d(route[i],route[j])<6.4)smallestClearance=Math.min(smallestClearance,Math.abs(route[i][2]-route[j][2]));
 }
 assert.ok(smallestClearance>=2.6,smallestClearance);
 const groups=[];
 for(let i=0;i<N;i+=3){
   const a=point(i),b=point(i+3),ux=b[0]-a[0],uz=b[1]-a[1];
   for(let j=i+54;j<N;j+=3){
    if(N-(j-i)<54)continue;
    const c=point(j),d=point(j+3),vx=d[0]-c[0],vz=d[1]-c[1],det=ux*vz-uz*vx;
    if(Math.abs(det)<1e-8)continue;
    const dx=c[0]-a[0],dz=c[1]-a[1],s=(dx*vz-dz*vx)/det,t=(dx*uz-dz*ux)/det;
    if(s<=0||s>1||t<=0||t>1)continue;
    assert.ok(Math.abs(a[2]+s*(b[2]-a[2])-c[2]-t*(d[2]-c[2]))>=2.6);
    groups.push([i,j]);
   }
 }
 assert.equal(groups.length,5,groups.join(';'));
 console.log({plan,spatial,slope,minRadius,smallestClearance,groups});
});
test('pit stays outside the running course; replay landmarks remain usable on v3',()=>{
 const pit=vm.runInContext('window.EkartKazanV3Pit',preview);
 for(let x=pit.x0;x<=pit.x1;x+=.5)for(let z=pit.z0;z<=pit.z1;z+=.5)assert.ok(Math.min(...route.map(q=>Math.hypot(x-q[0],z-q[1])))>3.3);
 const look=vm.runInContext('kazanLook',preview);
 const [start,bends,up,bridge,down,tunnel]=look.shots;
 assert.ok(start<bends&&bends<up&&up<bridge&&bridge<down);
 assert.ok(route[up][2]>0&&route[up][2]<route[bridge][2]);
 assert.ok(route[down][2]>0&&route[down][2]<route[bridge][2]);
 assert.ok(d(route[tunnel],route[bridge])<.6);
 assert.ok(look.underDeck.size>0);
 const [x,z,y]=route[tunnel];
 assert.ok(look.cameraHeadroom(x,z,y+.025,2.6)<2.4);
});
test('legacy candidate without Sodi revision cannot stage rankings; new v3 namespace isolated',()=>{
 const hook=html.split('function stageRankedLap(seconds){')[1].split('function recentLapData')[0];
 const c=vm.createContext({limiterDisabled:()=>false,isKazanV3:true,state:'go',demo:false,lensEdit:false});
 vm.runInContext('function stageRankedLap(seconds){'+hook+'\nstageRankedLap(42)',c);
 assert.match(html,/kazan-420-v3-wide:/);assert.match(html,/kazan-420-v3:/);assert.match(html,/kazan-420-v2:/);
 assert.match(html,/shown\.layout===3\?kazanV3Route:shown\.layout===2\?kazanV2Route:kazanArchiveRoute/);
 const worker=readFileSync('worker/index.js','utf8');
 assert.match(worker,/stable_scores_kazan_v3/);
 assert.match(html,/ek-telemetry-kazan-v3/);
 assert.match(html,/if\(runOwner\)queueRun/);
 assert.match(html,/function queueRun\(data,owner\)\{\s+if\(\[5,10\]\.includes\(data\.raceDistance\)\|\|data\.tuning\)return;\s+if\(data\.rollingStart\)return;\s+if\(data\.layout===3&&\(data\.play!==.offline.\|\|!data.ownerKey\|\|data.ownerKey!==owner/);
});
