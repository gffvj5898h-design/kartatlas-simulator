import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync as read} from 'node:fs';
import {getTrack} from '../relay/kirov-physics.mjs';
const html=read('public/index.html','utf8'),code=read('public/tyre-telemetry.js','utf8'),physics=read('public/fidelity.js','utf8');
const sandbox=vm.createContext({});vm.runInContext(code,sandbox);vm.runInContext(physics,sandbox);
const T=sandbox.EkartTyreTelemetry,F=sandbox.EkartFidelity,plain=x=>JSON.parse(JSON.stringify(x));
function recorded(){
 const l=T.log(),f=F.newTyre(55,70),r=F.newTyre(55,70);
 T.sample(l,0,f,r);
 for(let i=1;i<=360;i++){
  F.tyreStep(f,.1,i<=240?9:0,i<=120?1:0,700,0,0,900);
  F.tyreStep(r,.1,i<=240?9:0,i<=120?.7:0,800,i<=240?200:0,250,900);
  if(i%10===0||i===123||i===247)T.sample(l,i/10,f,r);
  if(i===123||i===247)assert.equal(T.mark(l,i===123?1:2,i/10),true);
 }
 return {l,f,r};
}
test('exact boundaries and wear from actual two-mass model, sampled ranges, complete and partial laps',()=>{
 const {l,f,r}=recorded(),full=T.view(l),one=T.view(l,'1'),two=T.view(l,'2'),partial=T.view(l,'3');
 assert.ok(T.valid(l));assert.equal(one.end,12.3);assert.equal(two.start,12.3);assert.equal(two.end,24.7);assert.equal(partial.start,24.7);
 assert.ok(one.complete&&two.complete&&!partial.complete);assert.equal(full.front.remaining,Math.round(100000*(1-f.wear))/1000);
 assert.equal(full.rear.remaining,Math.round(100000*(1-r.wear))/1000);
 for(const a of ['front','rear'])assert.ok(Math.abs(full[a].wear-one[a].wear-two[a].wear-partial[a].wear)<1e-8);
 assert.ok(full.front.treadMax>55&&full.rear.treadEnd!==full.rear.coreEnd);
 assert.equal(T.at(l.samples,12.299)[0],12);assert.equal(T.at(l.samples,12.3)[0],12.3);
 assert.equal(T.at(l.samples,-1),null);assert.equal(T.view(l,'4'),null);
});
test('old and malformed optional logs never invent values, pause and snapshot preserve exact boundaries',()=>{
 const {l}=recorded(),a=T.snapshot(l),before=plain(a);
 T.sample(l,36,F.newTyre(22,0),F.newTyre(22,0));assert.deepEqual(plain(a),before);
 assert.ok(T.mark(l,3,36));const b=plain(l.samples.at(-1));T.sample(l,36,F.newTyre(55,0),F.newTyre(55,0));assert.deepEqual(plain(l.samples.at(-1)),b);
 assert.equal(T.valid(undefined),false);assert.equal(T.view(null),null);
 for(const corrupt of [x=>x.samples[0]=null,x=>x.samples[2][1]=109,x=>x.samples[2][5]=100,x=>x.laps[1][1]+=.001,x=>x.laps[0][0]=2,x=>x.samples[3][0]=x.samples[2][0],x=>x.samples[0][0]=.2]){
  const m=plain(a);corrupt(m);assert.equal(T.valid(m),false);assert.equal(T.view(m),null);
 }
});
test('actual Kirov controller generates thermal observations at 180 Hz, stored only on sampling and true lap crossings',()=>{
 const q=getTrack('kirov'),c=vm.createContext({window:{},route:q.route,N:q.N,barriers:q.barriers,at:q.at,theta:q.theta});
 vm.runInContext(physics,c);vm.runInContext(code,c);
 const spec=html.split('// Planar rigid body.')[1].split('</script>')[0];
 const out=vm.runInContext(`
 const {PI,cos:C,sin:S,atan2:A,hypot:H,min,max,abs,sqrt}=Math;
 const clamp=(n,lo,hi)=>min(hi,max(lo,n)),isKazan=false;
 function slopeAt(){return 0}function driverHeight(){return 0}function steeringInput(){return cmd}function touchPedal(){return false}function $(){return {value:100}}
 let keys={gas:true},controlMode='wheel',x=at(0)[0],z=at(0)[1],a=theta(0),v=0,steer=0,cmd=0,onlineRace=false;
 // Planar rigid body.`+spec+`
 motor=motors[9];conditions.startHeat=55;gripModel='fidelity';resetTyres();fidelityPack=fidelityApi.pack();
 const T=window.EkartTyreTelemetry,l=T.log();T.sample(l,0,fronts,rears);
 let p=0,lap=0,steps=0,markTime=[],minGap=Infinity;
 for(;steps<180*160&&lap<2;steps++){
  const target=at(p+Math.round((1.9+Math.max(0,v)*.18)/.18)),dist=H(target[0]-x,target[1]-z),err=A(S(A(target[1]-z,target[0]-x)-a),C(A(target[1]-z,target[0]-x)-a)),turn=Math.atan(2*1.05*Math.sin(err)/Math.max(1,dist)),gain=1/(1+.012*Math.max(0,Math.abs(v)-4)**2),command=clamp(turn/(.51*gain),-1,1);
  cmd=Math.sign(command)*(-.68+Math.sqrt(.68**2+1.28*Math.abs(command)))/.64;keys={gas:v<3.7,brake:v>4.1};drive(1/180);
  let nearest=p,best=Infinity;for(let j=p-10;j<=p+15;j++){const v=at(j),d=H(x-v[0],z-v[1]);if(d<best){best=d;nearest=j}}
  p=nearest;const t=(steps+1)/180;
  if((steps+1)%180===0)T.sample(l,t,fronts,rears);
  if(p>=(lap+1)*N){T.sample(l,t,fronts,rears);lap++;T.mark(l,lap,t);markTime.push(t);}
 }
 ({l,lap,markTime,fronts,rears,progress:p});
 `,c);
 assert.equal(out.lap,2);assert.ok(T.valid(out.l));assert.equal(out.l.laps.length,2);
 for(let n=1;n<=2;n++)assert.equal(T.view(out.l,String(n)).end,Math.round(out.markTime[n-1]*1000)/1000);
 const d=T.view(out.l);assert.ok(d.front.wear>0&&d.rear.wear>0);assert.equal(d.front.treadEnd,Math.round(out.fronts.temp*1000)/1000);
 assert.equal(d.rear.coreEnd,Math.round(out.rears.core*1000)/1000);
 console.log('actual Kirov controller tyre diagnostic',plain({laps:out.markTime,front:d.front,rear:d.rear,samples:out.l.samples.length}));
});
test('actual telemetry summary and graph display measured points with old archive hidden, selected lap independent',()=>{
 const {l}=recorded(),elements={ekTTyres:{},ekTTyreSummary:{},ekTTyreGraph:{}},strokes=[];
 const g={beginPath(){},moveTo(){},lineTo(){},stroke(){},fillText(){},setLineDash(v){strokes.push([...v])}};
 const code=html.slice(html.indexOf('function renderTyreSummary(){'),html.indexOf('function renderEnergySummary(){'));
 const ctx=vm.createContext({by:id=>elements[id],shownTyres:l,tyreApi:T,lap:{value:'2'},fmt:(v,n)=>Number(v).toFixed(n),bitmap:()=>({g,w:320,h:155}),line:()=>{}});
 vm.runInContext(code+'\nrenderTyreSummary();var graph=buildTyreGraph();',ctx);
 assert.equal(elements.ekTTyres.hidden,false);assert.match(elements.ekTTyreSummary.textContent,/Круг 2 · полный/);assert.match(elements.ekTTyreSummary.textContent,/Перед.*износ/);
 assert.equal(ctx.graph.start,12.3);assert.equal(ctx.graph.end,24.7);assert.equal(strokes.filter(a=>a.length===2).length,2);
 ctx.shownTyres=null;vm.runInContext('renderTyreSummary();graph=buildTyreGraph()',ctx);assert.equal(elements.ekTTyres.hidden,true);assert.equal(ctx.graph,null);
 assert.match(html,/tyreApi.sample\(current.tyreTelemetry,p\[0\],fronts,rears\)/);
 assert.match(html,/tyreApi.mark\(current.tyreTelemetry,number,t\)/);
 assert.match(html,/tyreApi.snapshot\(current.tyreTelemetry\)/);
 assert.match(html,/tyreApi.at\(shownTyres.samples,p\[0\]\)/);
 assert.match(html,/if\(data.chassisRevision==='contact3d-v2'\|\|data.physics_revision==='fidelity-v1'\)return;\s*if\(data.track==='paris-beta'\)return;/);
 assert.match(read('public/sw.js','utf8'),/tyre-telemetry.js/);
});
test('production sampling and save hooks preserve local log at exact timing, with no upload or mutation of prior snapshot',()=>{
 const cut=(a,b)=>html.slice(html.indexOf(a),html.indexOf(b,html.indexOf(a)));
 const store=new Map(),e={hidden:true},pack=F.pack(),f=F.newTyre(55,70),r=F.newTyre(55,70),ctx=vm.createContext({
  current:{physics_revision:'fidelity-v1',rows:[],fidelityRows:[],fidelityEnergy:F.energyLog(),tyreTelemetry:T.log()},
  latest:null,lastT:-1,limit:18000,fidelityApi:F,tyreApi:T,fidelityPack:pack,fronts:f,rears:r,
  localStorage:{setItem:(k,v)=>store.set(k,v)},fidelityKey:'sim',tuningKey:'tune',boostKey:'boost',key:'normal',
  by:()=>e,syncMenu:()=>{},runOwner:null
 });
 vm.runInContext(cut('function sample(t,x,z,v,lateral,gas,brake,steer,lap,cut,force=false){','function completeLap(seconds,number,context){')+cut('function save(finished){','async function driverRequest(path,init){'),ctx);
 vm.runInContext('sample(0,0,0,0,0,0,0,0,1,0,true)',ctx);
 for(let i=1;i<=27;i++){
  F.tyreStep(f,.1,9,1,800,0,0,900);F.tyreStep(r,.1,9,.7,800,200,250,900);F.advance(pack,.1,1000);
  ctx.t=i/10;ctx.force=i===13||i===27;ctx.n=i<=13?1:2;
  vm.runInContext('sample(t,0,0,9,0,1,0,0,n,0,force);if(force)completeResourceLap(n,t)',ctx);
  if(i===13)vm.runInContext('save(false)',ctx);
 }
 const first=JSON.parse(store.get('sim'));assert.ok(T.valid(first.tyreTelemetry));assert.equal(first.tyreTelemetry.laps.length,1);assert.equal(first.tyreTelemetry.laps[0][1],1.3);
 vm.runInContext('save(true)',ctx);const second=JSON.parse(store.get('sim'));assert.ok(T.valid(second.tyreTelemetry));assert.equal(second.tyreTelemetry.laps.length,2);
 assert.equal(first.tyreTelemetry.samples.at(-1)[0],1.3);assert.equal(second.tyreTelemetry.samples.at(-1)[0],2.7);assert.equal(second.finished,true);
 assert.deepEqual(second.tyreTelemetry.laps,second.fidelityEnergy.laps.map(a=>a.slice(0,2)));
});
