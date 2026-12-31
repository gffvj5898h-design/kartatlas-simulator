import {test} from 'node:test';
import {strict as assert} from 'node:assert';
import {readFileSync as read} from 'node:fs';
import vm from 'node:vm';
import {createKart,getTrack,DT} from '../relay/kirov-physics.mjs';
const sandbox={window:{}};vm.runInNewContext(read('public/sectors.js','utf8'),sandbox);
const S=sandbox.window.EkartSectors,plain=x=>JSON.parse(JSON.stringify(x));
const circle=Array.from({length:96},(_,i)=>[Math.cos(i*Math.PI/48)*10,Math.sin(i*Math.PI/48)*10]);
function walk(l,from,to,t,step,cut=0){for(let p=from;p<=to;p++){t+=typeof step==='function'?step(p):step;S.tick(l,t,p,cut);}return t;}
test('ideal split composition uses only recorded whole flying laps, excludes first, reset and unfinished; median and spread exact',()=>{
 const l=S.begin(circle,1,0);let t=walk(l,1,96,0,.01);
 assert.equal(S.sessionPace(l),null);
 t=walk(l,97,192,t,p=>p<=144?.08:.12);const one=S.sessionPace(l);
 assert.equal(one.laps.length,1);assert.equal(one.potential,0);assert.equal(one.spread,0);
 t=walk(l,193,288,t,p=>p<=240?.12:.08);
 t=walk(l,289,320,t,.01);t=walk(l,321,384,t,.01,1);
 t=walk(l,385,480,t,.11,1);
 t=walk(l,481,520,t,.001,1);
 const r=S.sessionPace(l);assert.deepEqual(plain(r.laps.map(x=>x.lap)),[2,3,5]);assert.equal(r.excluded,1);assert.equal(r.completed,5);
 assert.ok(Math.abs(r.best.seconds-9.6)<1e-8);assert.ok(Math.abs(r.median-9.6)<1e-8);assert.ok(Math.abs(r.ideal-7.68)<1e-8);assert.ok(Math.abs(r.potential-1.92)<1e-8);assert.ok(Math.abs(r.spread-.96)<1e-8);
 assert.deepEqual(plain(r.parts.map(p=>p.lap)),[2,2,2,2,2,2,3,3,3,3,3,3]);
 for(const p of r.parts)assert.equal(p.seconds,p.end-p.start);
 const copy=S.snapshot(l);delete copy.pace;assert.equal(S.sessionPace(copy),null);
 const invalid=S.snapshot(l);invalid.pace.marks[3][1]+=.001;assert.equal(S.sessionPace(invalid),null);
});
test('real Kirov 180 Hz controller laps and actual 12 split minima agree with report',()=>{
 const q=getTrack('kirov'),p=q.at(0),kart=createKart({x:p[0],z:p[1],a:q.theta(0),p:0,dir:1},6,q,null);
 const l=S.begin(q.route,1,0),clamp=(v,a,b)=>Math.max(a,Math.min(b,v)),diff=a=>Math.atan2(Math.sin(a),Math.cos(a));let s=kart.snapshot(),input={},steps=0,times=[];
 // Slow different sections on lap 2 and 3. Deliberately conservative pace.
 for(;steps<180*240&&s.progress<q.N*3;steps++){
  if(steps%9===0){const target=q.at(s.progress+Math.round((1.9+Math.max(0,s.v)*.18)/.18)),dist=Math.hypot(target[0]-s.x,target[1]-s.z),err=diff(Math.atan2(target[1]-s.z,target[0]-s.x)-s.a),turn=Math.atan(2*1.05*Math.sin(err)/Math.max(1,dist)),gain=1/(1+.012*Math.max(0,Math.abs(s.v)-4)**2),command=clamp(turn/(.51*gain),-1,1);
   const slower=(s.progress>q.N*1.12&&s.progress<q.N*1.24)||(s.progress>q.N*2.35&&s.progress<q.N*2.44);
   input={steer:Math.sign(command)*(-.68+Math.sqrt(.68**2+1.28*Math.abs(command)))/.64,gas:s.v<(slower?2.8:3.7),brake:s.v>(slower?3.2:4.1),reverse:false};}
  kart.step(input);kart.locate();s=kart.snapshot();const t=(steps+1)*DT;S.tick(l,t,s.progress,0);
  if(s.progress>=(times.length+1)*q.N)times.push(t);
 }
 assert.equal(s.wallImpacts,0);assert.equal(times.length,3);const r=S.sessionPace(l);assert.equal(r.laps.length,2);
 assert.equal(r.laps[0].seconds,times[1]-times[0]);assert.equal(r.laps[1].seconds,times[2]-times[1]);assert.ok(r.potential>.2);
 for(let i=0;i<12;i++){const m=l.pace.marks;assert.ok(Math.abs(r.parts[i].seconds-Math.min(m[12+i][1]-m[11+i][1],m[24+i][1]-m[23+i][1]))<1e-8)}
 console.log('actual report',JSON.stringify({times,best:r.best.seconds,median:r.median,spread:r.spread,ideal:r.ideal,potential:r.potential,sourceLaps:r.parts.map(p=>p.lap)}));
});
test('production report displays original observed laps, split sources and selects all-run actual sample; hides malformed and disables missing endpoints',()=>{
 const l=S.begin(circle,1,0);let t=walk(l,1,96,0,.1);t=walk(l,97,192,t,.1);t=walk(l,193,288,t,.09);
 const data=S.sessionPace(l),source=Array.from({length:Math.floor(t*30)+1},(_,i)=>[i/30,0,0,0,0,0,0,i/30<9.6?1:i/30<19.2?2:3,0]);
 const elem=()=>({children:[],style:{},textContent:'',append(...v){this.children.push(...v)},replaceChildren(){this.children=[]},scrollIntoView(){}});
 const ids=Object.fromEntries(['ekTSessionPace','ekTSessionTitle','ekTSessionStats','ekTSessionLaps','ekTSessionParts','ekTMap'].map(id=>[id,elem()]));
 const html=read('public/index.html','utf8'),code=html.slice(html.indexOf('function renderSessionPace(){'),html.indexOf('function renderSectorSummary(){'));
 let redraws=0,selects=0;
 const sb={by:id=>ids[id],lap:{value:'2'},shown:{sectorLog:l,rows:source},rows:source.filter(p=>p[7]===2),window:{EkartSectors:S},fmt:(n,d)=>n.toFixed(d),document:{createElement:elem},time:{value:'0'},redraw:()=>redraws++,selectLap:()=>{selects++;sb.rows=source}};
 vm.runInNewContext(code+'\nrenderSessionPace()',sb);assert.equal(ids.ekTSessionPace.hidden,false);assert.equal(ids.ekTSessionLaps.children.length,2);assert.equal(ids.ekTSessionParts.children.length,12);assert.match(ids.ekTSessionStats.textContent,/Медиана/);
 const split=ids.ekTSessionParts.children[10];assert.equal(split.disabled,false);split.onclick();assert.equal(selects,1);assert.equal(redraws,1);assert.equal(sb.lap.value,'all');const seek=Number(sb.time.value);assert.ok(source[seek][0]>=data.parts[10].start&&source[seek][0]-data.parts[10].start<.034);
 sb.shown.rows=source.filter(p=>p[0]<20);vm.runInNewContext('renderSessionPace()',sb);assert.equal(ids.ekTSessionParts.children[10].disabled,true);
 sb.shown.sectorLog={};vm.runInNewContext('renderSessionPace()',sb);assert.equal(ids.ekTSessionPace.hidden,true);assert.equal(ids.ekTSessionParts.children.length,0);
 assert.match(html,/renderSessionPace\(\);selectLap\(\);requestAnimationFrame\(draw\)/);
});
