import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync as read} from 'node:fs';
import {createKart,getTrack,DT} from '../relay/kirov-physics.mjs';
const ctx={window:{}};vm.runInNewContext(read('public/sectors.js','utf8'),ctx);const S=ctx.window.EkartSectors;
const circle=Array.from({length:120},(_,i)=>[10*Math.cos(i*2*Math.PI/120),10*Math.sin(i*2*Math.PI/120)]);
function walk(log,from,to,start,step=.1,cut=0){let t=start;for(let p=from;p<=to;p++){t+=step;S.tick(log,t,p,cut);}return t;}
function fixture(){
 const log=S.begin(circle,1,0);let t=walk(log,1,120,0,.1);t=walk(log,121,240,t,.1);
 t=walk(log,241,250,t,.1);t=walk(log,251,260,t,.17);t=walk(log,261,270,t,.15);t=walk(log,271,360,t,.1);
 const rows=Array.from({length:Math.ceil(t*60)+2},(_,i)=>{const a=i/60,lap=a<12?1:a<24?2:a<=t?3:4;return [a,a,0,lap===3?24:36,lap===3?0:100,lap===3?100:0,0,lap,0]});
 return {log,t,rows};
}
test('coaching compares actual full split windows, reports observed input duration and speed, chooses biggest losses',()=>{
 const {log,rows}=fixture(),pace=S.paceView(log,3),v=S.coaching(log,rows,3);
 assert.ok(v&&v.full);assert.equal(v.ref,2);assert.equal(v.parts.length,Math.min(3,pace.parts.filter(p=>p.delta>=.05).length));
 assert.equal(v.parts[0].part,2);assert.equal(v.parts[1].part,3);
 for(const p of v.parts){
  assert.ok(p.delta>=.05);assert.ok(Math.abs(p.current.duration-p.seconds)<1e-8);
  assert.ok(Math.abs(p.reference.duration-(p.referenceEnd-p.referenceStart))<1e-8);
  assert.equal(p.current.entry,24);assert.equal(p.current.exit,24);assert.ok(Math.abs(p.reference.average-36)<1e-8);
  assert.equal(p.current.coast,0);assert.equal(p.current.gas,0);assert.ok(Math.abs(p.current.brake-p.current.duration)<1e-8);
  assert.ok(Math.abs(p.reference.gas-p.reference.duration)<1e-8);assert.ok(['entry','exit','brake','gas'].includes(p.check));
  assert.equal(p.start,pace.parts[p.part-1].start);assert.equal(p.referenceStart,pace.parts[p.part-1].referenceStart);
 }
 assert.equal(S.latestPace(log,4).lap,3,'next empty lap falls back to recorded comparison');
 assert.equal(S.coaching(log,rows,2),null);
});
test('incomplete samples, gaps, resets or nonmonotone values never fabricate pedal or speed metrics',()=>{
 const {log,rows}=fixture(),p=S.paceView(log,3).worst;
 const gap=rows.filter(r=>r[0]<p.start+.1||r[0]>p.start+.45);const a=S.coaching(log,gap,3);assert.equal(a.parts[0].check,'missing');assert.equal(a.parts[0].current,null);
 const reset=rows.map(r=>r[0]>=p.start+.25?[...r.slice(0,8),1]:r);
 const b=S.coaching(log,reset,3);assert.equal(b.parts[0].reference,null);
 const wrong=rows.slice();[wrong[2],wrong[3]]=[wrong[3],wrong[2]];assert.equal(S.coaching(log,wrong,3),null);
 const old=S.snapshot(log);delete old.pace;assert.equal(S.coaching(old,rows,3),null);
 const partial=S.begin(circle,1,0);let t=walk(partial,1,240,0,.1);t=walk(partial,241,260,t,.16);const v=S.coaching(partial,rows,3);
 assert.equal(v.full,false);assert.equal(v.parts.length,2);
 S.tick(partial,t+.1,260,1);assert.equal(S.coaching(partial,rows,3),null);
});
test('actual Kirov 180 Hz controller produces ordered observed coaching for slowed third lap, no wall impacts',()=>{
 const q=getTrack('kirov'),origin=q.at(0),kart=createKart({x:origin[0],z:origin[1],a:q.theta(0),p:0,dir:1},6,q,null);
 const log=S.begin(q.route,1,0),clamp=(v,a,b)=>Math.max(a,Math.min(b,v)),diff=a=>Math.atan2(Math.sin(a),Math.cos(a));let s=kart.snapshot(),input={},steps=0,lapTimes=[],rows=[[0,s.x,s.z,0,0,0,0,1,0]];
 for(;steps<180*220&&s.progress<q.N*3;steps++){
  if(steps%9===0){const target=q.at(s.progress+Math.round((1.9+Math.max(0,s.v)*.18)/.18)),dist=Math.hypot(target[0]-s.x,target[1]-s.z),err=diff(Math.atan2(target[1]-s.z,target[0]-s.x)-s.a),turn=Math.atan(2*1.05*Math.sin(err)/Math.max(1,dist)),gain=1/(1+.012*Math.max(0,Math.abs(s.v)-4)**2),command=clamp(turn/(.51*gain),-1,1);input={steer:Math.sign(command)*(-.68+Math.sqrt(.68**2+1.28*Math.abs(command)))/.64,gas:s.v<(s.progress>q.N*2.35&&s.progress<q.N*2.44?2.8:3.7),brake:s.v>(s.progress>q.N*2.35&&s.progress<q.N*2.44?3.2:4.1),reverse:false};}
  kart.step(input);kart.locate();s=kart.snapshot();const t=(steps+1)*DT;S.tick(log,t,s.progress,0);
  const crossing=s.progress>=(lapTimes.length+1)*q.N;if(crossing)lapTimes.push(t);
  if((steps+1)%6===0||crossing)rows.push([t,s.x,s.z,Math.hypot(s.v,s.lateralSpeed)*3.6,input.gas?100:0,input.brake?100:0,0,Math.min(4,lapTimes.length+1),0]);
 }
 assert.equal(s.wallImpacts,0);assert.equal(lapTimes.length,3);const coach=S.coaching(log,rows,3);
 assert.equal(coach.ref,2);assert.equal(coach.full,true);const p=coach.parts[0];assert.ok(p.part>=5&&p.part<=6&&p.delta>.2&&p.current&&p.reference);
 assert.ok(p.current.average<p.reference.average);assert.ok(p.current.brake>p.reference.brake||p.current.coast>p.reference.coast);
 console.log('actual Kirov observed',JSON.stringify({lapTimes,worst:{part:p.part,delta:p.delta,check:p.check,cur:p.current,ref:p.reference}}));
});
test('real coaching panel shows measured reference, partial/no-loss state, and seeks exact sample at selected split',()=>{
 const h=read('public/index.html','utf8'),code=h.slice(h.indexOf('function renderPaceSummary(){'),h.indexOf('function selectLap(){'));
 const element=()=>({children:[],style:{},textContent:'',append(...v){this.children.push(...v)},replaceChildren(){this.children=[]}});
 const ids=Object.fromEntries(['ekTPace','ekTPaceTitle','ekTPaceNote','ekTPaceParts','ekTMap','ekTCoach','ekTCoachNote','ekTCoachRows'].map(id=>[id,element()]));
 const {log,rows}=fixture();let redraws=0,scrolls=0;ids.ekTMap.scrollIntoView=()=>scrolls++;
 const sb={by:id=>ids[id],lap:{value:'all'},shown:{sectorLog:log,rows},window:{EkartSectors:S},rows,fmt:(v,n)=>Number(v).toFixed(n),time:{value:'0'},redraw:()=>redraws++,document:{createElement:element}};
 vm.runInNewContext(code+'\nrenderPaceSummary();',sb);assert.equal(ids.ekTCoach.hidden,false);assert.match(ids.ekTCoachNote.textContent,/Круг 3 против 2/);assert.match(ids.ekTPaceTitle.textContent,/№2 \+/);assert.equal(ids.ekTCoachRows.children.length,S.coaching(log,rows,3).parts.length);
 const card=ids.ekTCoachRows.children[0];assert.match(card.children[0].textContent,/Участок 2/);assert.match(card.children[1].textContent,/Вход 24.0 \/ 36.0/);assert.match(card.children[1].textContent,/Тормоз/);
 card.onclick();assert.equal(redraws,1);assert.equal(scrolls,1);const p=S.paceView(log,3).worst;assert.ok(rows[+sb.time.value][0]>=p.start);assert.ok(rows[+sb.time.value-1][0]<p.start);
 sb.lap.value='2';vm.runInNewContext('renderPaceSummary()',sb);assert.equal(ids.ekTCoach.hidden,true);assert.equal(ids.ekTCoachRows.children.length,0);
});
test('faster complete lap has no fabricated losses; last sample rounding is bounded, no extrapolated endpoint',()=>{
 const l=S.begin(circle,1,0);let t=walk(l,1,240,0,.1);t=walk(l,241,360,t,.075);
 const rows=Array.from({length:Math.ceil(t*60)+2},(_,i)=>[i/60,i/60,0,30,100,0,0,i/60<12?1:i/60<24?2:3,0]);
 const d=S.coaching(l,rows,3);assert.ok(d?.full);assert.equal(d.parts.length,0);
 const slow=S.begin(circle,1,0);let q=walk(slow,1,240,0,.1);q=walk(slow,241,350,q,.1);q=walk(slow,351,360,q,.20004);
 const worst=S.paceView(slow,3).worst;assert.equal(worst.part,12);
 const tail=Array.from({length:Math.floor(q*60)+1},(_,i)=>[i/60,i/60,0,30,100,0,0,i/60<12?1:i/60<24?2:3,0]).filter(r=>r[0]<worst.end-.0004);
 tail.push([worst.end-.0004,worst.end-.0004,0,30,100,0,0,3,0]);
 const v=S.coaching(slow,tail,3).parts[0];assert.ok(v.current&&v.reference);assert.ok(Math.abs((v.end-v.start)-v.current.duration-.0004)<1e-8);
 const missing=tail.filter(r=>r[0]<worst.end-.003);assert.equal(S.coaching(slow,missing,3).parts[0].current,null);
});
