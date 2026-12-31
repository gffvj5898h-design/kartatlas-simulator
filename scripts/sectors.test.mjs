import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync as read} from 'node:fs';
import {createKart,getTrack,DT} from '../relay/kirov-physics.mjs';
const ctx={window:{}};vm.runInNewContext(read('public/sectors.js','utf8'),ctx);
const S=ctx.window.EkartSectors,plain=x=>JSON.parse(JSON.stringify(x));
const wrap=(i,n)=>(i%n+n)%n;
const circle=Array.from({length:90},(_,i)=>[10*Math.cos(i*2*Math.PI/90),10*Math.sin(i*2*Math.PI/90)]);
test('equal directed 3D arclength boundaries, all game routes including multilevel',()=>{
 for(const [ident,layout] of [['kirov','legacy'],['kazan','legacy'],['kazan-v3','wide'],['shikana','legacy'],['paris','legacy']]){
  const q=getTrack(ident,layout),a=S.geometry(q.route,1),b=S.geometry(q.route,-1);
  assert.ok(a&&b,ident);assert.ok(Math.abs(a.length-b.length)<1e-8);
  assert.equal(a.n,q.N);
  for(const g of [a,b]){
   assert.ok(g.bounds[1]>0&&g.bounds[2]>g.bounds[1]&&g.bounds[3]===q.N);
   const dir=g===a?1:-1;let sum=0;
   for(let i=0;i<Math.ceil(g.bounds[1]);i++){
    const p=q.at(i*dir),r=q.at((i+1)*dir);
    sum+=Math.hypot(p[0]-r[0],p[1]-r[1],(p[2]??0)-(r[2]??0))*Math.min(1,g.bounds[1]-i);
   }
   assert.ok(Math.abs(sum-g.length/3)<1e-7,ident);
  }
 }
});
function walk(log,from,to,start,step=.1,cut=0,flag=false){
 let t=start;for(let p=from;p<=to;p++){t+=step;S.tick(log,t,p,cut,flag);}return t;
}
test('first start grid, exact cumulative time, reverse recross and partial third sector, flying comparison only',()=>{
 const l=S.begin(circle,1,-5);let t=walk(l,-5,90,0,.1);
 const first=S.view(l,1);assert.equal(first.full,true);assert.equal(first.compared,null);assert.ok(Math.abs(first.rows.reduce((a,s)=>a+s.seconds,0)-t)<1e-8);
 t=walk(l,91,180,t,.09);assert.equal(S.view(l,2).compared,null);
 t=walk(l,181,212,t,.08);const before=l.marks.length;
 t=walk(l,211,211,t,.08);t=walk(l,212,220,t,.08);
 assert.equal(l.marks.length,before,'re-cross must not duplicate sector');
 const third=S.view(l,3);assert.equal(third.full,false);assert.equal(third.compared,2);assert.equal(third.rows[0].complete,true);assert.ok(third.rows[0].delta<0);assert.equal(third.rows[1].complete,false);assert.equal(third.rows[1].delta,null);assert.equal(third.rows[2].seconds,null);
 const snap=S.snapshot(l);S.tick(l,t+.08,221,0);assert.notDeepEqual(plain(snap.last),plain(l.last));
});
test('return or false start disqualifies comparison, gaps and malformed archives never fabricate splits',()=>{
 let l=S.begin(circle,1,0);let t=walk(l,1,90,0,.1,0,true);
 assert.equal(S.view(l,1).clean,false);t=walk(l,91,180,t,.1);
 t=walk(l,181,210,t,.1);S.tick(l,t+2,210,1);t+=2;t=walk(l,211,270,t,.1,1);
 let v=S.view(l,3);assert.equal(v.clean,false);assert.equal(v.compared,null);assert.ok(v.rows.every(s=>s.delta===null));
 assert.ok(Math.abs(v.rows.reduce((n,r)=>n+r.seconds,0)-(t-l.marks[5][1]))<1e-8);
 t=walk(l,271,360,t,.1,1);assert.equal(S.view(l,4).compared,null);
 S.tick(l,t+.01,450,1);assert.equal(S.view(l,4),null);
 assert.equal(S.view(null,1),null);assert.equal(S.valid({version:1}),false);
});
test('actual Kirov rigid-body progress: three complete laps, 9 exact sector crossings, no impacts',()=>{
 const q=getTrack('kirov'),p=q.at(0),kart=createKart({x:p[0],z:p[1],a:q.theta(0),p:0,dir:1},6,q,null);
 const l=S.begin(q.route,1,0),clamp=(v,a,b)=>Math.max(a,Math.min(b,v)),diff=a=>Math.atan2(Math.sin(a),Math.cos(a));let s=kart.snapshot(),input={},steps=0,lapTimes=[];
 for(;steps<180*220&&s.progress<q.N*3;steps++){
  if(steps%9===0){const target=q.at(s.progress+Math.round((1.9+Math.max(0,s.v)*.18)/.18)),dist=Math.hypot(target[0]-s.x,target[1]-s.z),err=diff(Math.atan2(target[1]-s.z,target[0]-s.x)-s.a),turn=Math.atan(2*1.05*Math.sin(err)/Math.max(1,dist)),gain=1/(1+.012*Math.max(0,Math.abs(s.v)-4)**2),command=clamp(turn/(.51*gain),-1,1);input={steer:Math.sign(command)*(-.68+Math.sqrt(.68**2+1.28*Math.abs(command)))/.64,gas:s.v<(s.progress>q.N*2.35&&s.progress<q.N*2.44?2.8:3.7),brake:s.v>(s.progress>q.N*2.35&&s.progress<q.N*2.44?3.2:4.1),reverse:false};}
  kart.step(input);kart.locate();s=kart.snapshot();const t=(steps+1)*DT;S.tick(l,t,s.progress,0);
  if(s.progress>=(lapTimes.length+1)*q.N)lapTimes.push(t);
 }
 assert.equal(s.wallImpacts,0);assert.equal(l.marks.length,9);assert.equal(lapTimes.length,3);assert.ok(S.valid(l));
 for(let i=1;i<=3;i++){const v=S.view(l,i);assert.equal(v.full,true);assert.equal(v.clean,true);assert.ok(Math.abs(v.rows.reduce((n,r)=>n+r.seconds,0)-(lapTimes[i-1]-(lapTimes[i-2]??0)))<1e-7);assert.equal(l.marks[i*3-1][1],lapTimes[i-1]);}
 assert.equal(S.view(l,3).compared,2);assert.ok(S.validPace(l));assert.equal(l.pace.marks.length,36);
 const pace=S.paceView(l,3);assert.equal(pace.ref,2);assert.ok(pace.worst.delta>.2);assert.ok(pace.worst.part>=5&&pace.worst.part<=6);assert.ok(Math.abs(pace.parts.at(-1).cumulative-(lapTimes[2]-lapTimes[1]-(lapTimes[1]-lapTimes[0])))<1e-7);
 console.log('actual pace (s)',plain(pace.parts.map(q=>[q.part,q.delta,q.cumulative])));
 console.log('actual lap crossings',lapTimes,'sectors',plain(l.marks));
});
test('actual game calls tick before lap closure and strips local data from every upload path',()=>{
 const html=read('public/index.html','utf8');
 assert.match(html,/progress=near;if\(!onlineRace\)window\.EkartTelemetry\?\.sectorTick\?\.\(total,progress,cut\);/);
 assert.match(html,/if\(force\)window\.EkartTelemetry\?\.sectorTick/);
 assert.match(html,/const \{sectorLog,\.\.\.syncData\}=data;outbox\.set\(data.stamp,\{data:syncData/);
 assert.match(html,/const \{ownerKey,sectorLog,\.\.\.payload\}=job.data/);
 assert.match(read('public/sw.js','utf8'),/sectors\.js/);
 assert.match(html,/renderSectorSummary\(\);renderPaceSummary\(\);renderTraceComparison\(\);draw\(\)/);
});

test('map markers use matching geometry, direction and actual arclength boundaries, reject wrong route',()=>{
 const q=getTrack('kirov'),a=S.begin(q.route,1,0),b=S.begin(q.route,-1,0);
 const A=S.markers(q.route,a),B=S.markers(q.route,b);
 assert.equal(A.length,3);assert.equal(B.length,3);
 assert.ok(Math.hypot(A[1].x-B[2].x,A[1].z-B[2].z)<1e-8);
 assert.ok(Math.hypot(A[2].x-B[1].x,A[2].z-B[1].z)<1e-8);
 assert.ok(A.every(m=>Math.abs(Math.hypot(m.nx,m.nz)-1)<1e-8));
 assert.equal(S.markers(getTrack('paris').route,a).length,0);
 assert.equal(S.markers(q.route.map(p=>[p[0]*2,p[1]]),a).length,0);
});
test('12-split pace: fastest previous clean flying reference, exact cumulative delta, no invented partial split',()=>{
 const l=S.begin(circle,-1,-5);let t=walk(l,-5,90,0,.1);
 t=walk(l,91,180,t,.1);const referenceTime=t-l.pace.marks[11][1];
 t=walk(l,181,270,t,.08);const v3=S.paceView(l,3);
 assert.equal(v3.ref,2);assert.equal(v3.full,true);assert.equal(v3.parts.length,12);
 assert.ok(Math.abs(v3.referenceSeconds-referenceTime)<1e-8);
 assert.ok(Math.abs(v3.parts.reduce((n,r)=>n+r.delta,0)-v3.parts.at(-1).cumulative)<1e-8);
 assert.ok(v3.parts.every(r=>r.delta<0));assert.equal(v3.worst,null);
 t=walk(l,271,300,t,.11);const partial=S.paceView(l,4);
 assert.equal(partial.ref,3);assert.equal(partial.full,false);assert.equal(partial.parts.length,4);assert.ok(partial.worst.delta>0);
 const snapshot=S.snapshot(l);S.tick(l,t+2,300,1);t+=2;
 assert.equal(S.paceView(l,4),null);assert.ok(S.paceView(snapshot,4));
 t=walk(l,301,360,t,.1,1);t=walk(l,361,450,t,.09,1);
 assert.equal(S.paceView(l,5).ref,3);assert.equal(S.paceView(l,1),null);assert.equal(S.paceView(l,2),null);
 assert.ok(S.validPace(l));const old=S.snapshot(l);delete old.pace;assert.ok(S.view(old,5));assert.equal(S.paceView(old,5),null);
 const malformed=S.snapshot(l);malformed.pace.marks[3][1]+=.001;assert.equal(S.validPace(malformed),false);assert.ok(S.view(malformed,5));
});
test('pace discards multiple crossed boundaries in one tick without abandoning original sector timing',()=>{
 const l=S.begin(circle,1,7);assert.equal(l,null);
 const short=S.begin(circle,1,0);S.tick(short,.1,7,0);S.tick(short,.2,20,0);
 assert.equal(short.pace.invalid,true);assert.equal(S.validPace(short),false);assert.equal(S.valid(short),true);
});
test('all route splits match independently integrated 3D arclength, and actual local pace UI is wired',()=>{
 for(const [ident,layout] of [['kirov','legacy'],['kazan','legacy'],['kazan-v3','wide'],['shikana','legacy'],['paris','legacy']]){
  const q=getTrack(ident,layout);
  for(const dir of [1,-1]){
   const g=S.geometry(q.route,dir);assert.equal(g.paceBounds.length,13);
   let dist=0,prev=0;
   for(const b of g.paceBounds.slice(1)){
    for(let i=Math.floor(prev);i<Math.ceil(b);i++){
     const a=q.at(i*dir),c=q.at((i+1)*dir);
     dist+=Math.hypot(a[0]-c[0],a[1]-c[1],(a[2]??0)-(c[2]??0))*Math.max(0,Math.min(b,i+1)-Math.max(prev,i));
    }
    assert.ok(Math.abs(dist/g.length-g.paceBounds.indexOf(b)/12)<1e-9,ident);prev=b;
   }
  }
 }
 const html=read('public/index.html','utf8');
 assert.match(html,/id="ekTPace" hidden/);assert.match(html,/paceView\(shown\?\.sectorLog,number\)/);assert.match(html,/rows\[m\]\[0\]<part.start/);
});
test('pace panel renders reference, positive/negative deltas and seeks exact sample at selected split',()=>{
 const html=read('public/index.html','utf8'),code=html.slice(html.indexOf('function renderPaceSummary(){'),html.indexOf('function selectLap(){'));
 const element=()=>({children:[],style:{},textContent:'',append(...v){this.children.push(...v)},replaceChildren(){this.children=[]}});
 const ids=Object.fromEntries(['ekTPace','ekTPaceNote','ekTPaceParts'].map(id=>[id,element()]));
 const l=S.begin(circle,1,0);let t=walk(l,1,90,0,.1);t=walk(l,91,180,t,.1);t=walk(l,181,190,t,.05);t=walk(l,191,270,t,.15);
 const v=S.paceView(l,3),samples=Array.from({length:Math.ceil(t*100)},(_,i)=>[i/100]).filter(r=>r[0]>=l.pace.marks[23][1]);
 let redraws=0;
 const sandbox={by:id=>ids[id],lap:{value:'3'},shown:{sectorLog:l},window:{EkartSectors:S},rows:samples,fmt:(v,n)=>v.toFixed(n),time:{value:'0'},redraw:()=>redraws++,document:{createElement:element}};
 vm.runInNewContext(code+'\nrenderPaceSummary();',sandbox);
 assert.equal(ids.ekTPace.hidden,false);assert.match(ids.ekTPaceNote.textContent,/эталон 2/);assert.equal(ids.ekTPaceParts.children.length,12);
 const first=ids.ekTPaceParts.children[0],worst=ids.ekTPaceParts.children[v.worst.part-1];
 assert.equal(first.children[1].style.color,'#b8f16a');assert.equal(worst.children[1].style.color,'#ff9b9d');
 worst.onclick();assert.equal(redraws,1);const found=+sandbox.time.value;assert.ok(samples[found][0]>=v.worst.start);assert.ok(found===0||samples[found-1][0]<v.worst.start);
 sandbox.lap.value='2';vm.runInNewContext('renderPaceSummary();',sandbox);assert.equal(ids.ekTPace.hidden,true);assert.equal(ids.ekTPaceParts.children.length,0);
});
