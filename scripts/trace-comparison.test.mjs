import {test} from 'node:test';
import {strict as assert} from 'node:assert';
import {readFileSync as read} from 'node:fs';
import vm from 'node:vm';
import {createKart,getTrack,DT} from '../relay/kirov-physics.mjs';
const sandbox={window:{}};vm.runInNewContext(read('public/sectors.js','utf8'),sandbox);
const S=sandbox.window.EkartSectors,plain=x=>JSON.parse(JSON.stringify(x));
const circle=Array.from({length:96},(_,i)=>[Math.cos(i*Math.PI/48)*10,Math.sin(i*Math.PI/48)*10]);
function fixture(){
 const l=S.begin(circle,1,0);let t=0;
 for(let p=1;p<=384;p++){t+=p<=192?.1:p<=288?.12:.11;S.tick(l,t,p,p>288?1:0);}
 const rows=[];
 for(let i=0;i<=Math.floor(t*40)+1;i++){const time=i/40;rows.push([time,time,2*time,20,0,i%5===0?100:0,0,time<9.6?1:time<19.2?2:time<30.72?3:4,time>30.72?1:0]);}
 return {l,rows};
}
test('exact timed XY traces, held braking, arbitrary other full flying lap; reject first/reset/partial/legacy and gaps',()=>{
 const {l,rows}=fixture(),laps=S.comparisonLaps(l);assert.deepEqual(plain(laps.map(x=>x.lap)),[2,3]);
 // Lap 3 endpoint has reset after exact mark; the sample straddling a reset must fail.
 const clean=rows.map(p=>[...p.slice(0,8),0]);
 const d=S.compareTraces(l,clean,3,2);assert.ok(d);assert.ok(Math.abs(d.delta-1.92)<1e-8);
 assert.ok(Math.abs(d.current.segments[0].from[0]-19.2)<1e-8);
 assert.ok(Math.abs(d.current.segments.at(-1).to[0]-30.72)<1e-8);
 assert.ok(Math.abs(d.current.stats.distance-Math.sqrt(5)*11.52)<1e-8);
 assert.ok(d.current.segments.some(x=>x.brake));assert.ok(d.current.segments.some(x=>!x.brake));
 assert.ok(Math.abs(d.splits.at(-1).cumulative-d.delta)<1e-8);
 assert.ok(Math.abs(S.compareTraces(l,clean,2,3).delta+d.delta)<1e-8);
 for(const pair of [[1,2],[4,2],[3,3],[2,5]])assert.equal(S.compareTraces(l,clean,...pair),null);
 assert.equal(S.compareTraces(l,clean.filter(p=>p[0]<22||p[0]>22.3),3,2),null);
 assert.equal(S.compareTraces(l,clean.filter(p=>p[0]<29),3,2),null);
 const bad=clean.map(p=>p[0]>24?[...p.slice(0,8),1]:p);assert.equal(S.compareTraces(l,bad,3,2),null);
 const legacy=S.snapshot(l);delete legacy.pace;assert.equal(S.compareTraces(legacy,clean,3,2),null);
});
test('real Kirov driving traces use actual controller positions and mark boundaries',()=>{
 const q=getTrack('kirov'),p=q.at(0),kart=createKart({x:p[0],z:p[1],a:q.theta(0),p:0,dir:1},6,q,null);
 const l=S.begin(q.route,1,0),clamp=(v,a,b)=>Math.max(a,Math.min(b,v)),diff=a=>Math.atan2(Math.sin(a),Math.cos(a));let s=kart.snapshot(),input={},steps=0,times=[],rows=[];
 const record=t=>rows.push([Math.round(t*1000)/1000,s.x,s.z,Math.hypot(s.v,s.lateralSpeed??0)*3.6,input.gas?100:0,input.brake?100:0,0,Math.floor(s.progress/q.N)+1,0]);record(0);
 for(;steps<180*240&&s.progress<q.N*3;steps++){
  if(steps%9===0){const target=q.at(s.progress+Math.round((1.9+Math.max(0,s.v)*.18)/.18)),dist=Math.hypot(target[0]-s.x,target[1]-s.z),err=diff(Math.atan2(target[1]-s.z,target[0]-s.x)-s.a),turn=Math.atan(2*1.05*Math.sin(err)/Math.max(1,dist)),gain=1/(1+.012*Math.max(0,Math.abs(s.v)-4)**2),command=clamp(turn/(.51*gain),-1,1);
   const slower=s.progress>q.N*2.35&&s.progress<q.N*2.44;
   input={steer:Math.sign(command)*(-.68+Math.sqrt(.68**2+1.28*Math.abs(command)))/.64,gas:s.v<(slower?2.8:3.7),brake:s.v>(slower?3.2:4.1),reverse:false};}
  kart.step(input);kart.locate();s=kart.snapshot();const t=(steps+1)*DT;S.tick(l,t,s.progress,0);
  let cross=false;if(s.progress>=(times.length+1)*q.N){times.push(t);cross=true}
  if((steps+1)%6===0||cross)record(t);
 }
 assert.equal(s.wallImpacts,0);assert.equal(times.length,3);const d=S.compareTraces(l,rows,3,2);assert.ok(d);assert.equal(d.delta,(times[2]-times[1])-(times[1]-times[0]));assert.ok(d.current.segments.length>1600);assert.ok(d.prior.segments.length>1600);
 assert.ok(Math.abs(d.current.stats.distance-d.current.segments.reduce((sum,z)=>sum+Math.hypot(z.to[0]-z.from[0],z.to[1]-z.from[1]),0))<1e-8);
 console.log('actual comparison',JSON.stringify({times,delta:d.delta,paths:[d.current.stats.distance,d.prior.stats.distance],segments:[d.current.segments.length,d.prior.segments.length],worst:d.splits.reduce((a,b)=>a.delta>b.delta?a:b)}));
});
test('production selector and map overlay render real traces, toggles, unavailable and same-run valid only',()=>{
 const {l,rows}=fixture(),clean=rows.map(p=>[...p.slice(0,8),0]),html=read('public/index.html','utf8');
 const options=(label,value)=>({label,value});
 const el=()=>({children:[],textContent:'',value:'',replaceChildren(...v){this.children=v}});
 const ids=Object.fromEntries(['ekTCompare','ekTCompareLap','ekTCompareNote','ekTCompareKey','ekTSectors'].map(k=>[k,el()]));
 let strokes=[],path=[];
 const g={beginPath(){path=[]},moveTo(x,y){path.push([x,y])},lineTo(x,y){path.push([x,y])},stroke(){strokes.push({path,ink:this.strokeStyle,width:this.lineWidth})}};
 const ctx={Option:options,by:k=>ids[k],window:{EkartSectors:S},lap:{value:'3'},shown:{track:'kirov',sectorLog:l,rows:clean},rows:clean.filter(p=>p[7]===3),route:circle,fmt:(n,d)=>n.toFixed(d),bitmap:()=>({g,w:360,h:220}),map:{},line(){},brakeColor:'#ff7679',speedColor:'#78d9ff',comparedTrace:null,xy:[]};
 ctx.Option=function(label,value){return options(label,value)};
 const render=html.slice(html.indexOf('function renderTraceComparison(){')>=0?html.indexOf('function renderTraceComparison(){'):html.indexOf('function renderTraceComparison(reset=true){'),html.indexOf('function selectLap(){'));
 const map=html.slice(html.indexOf('function buildMap(){'),html.indexOf('function buildGraph(){'));
 vm.runInNewContext(render+map+'\nrenderTraceComparison();buildMap()',ctx);
 assert.equal(ids.ekTCompare.hidden,false);assert.equal(ids.ekTCompareLap.value,'2');assert.equal(ids.ekTCompareKey.hidden,false);assert.match(ids.ekTCompareNote.textContent,/Круг 3/);
 assert.equal(strokes.filter(x=>x.width===6).length,ctx.comparedTrace.prior.segments.length);assert.equal(strokes.filter(x=>x.width===2.7).length,ctx.comparedTrace.current.segments.length);
 for(const ink of ['#f4d27c','#ce9bff','#78d9ff','#ff7679'])assert.ok(strokes.some(x=>x.ink===ink));
 ids.ekTCompareLap.value='off';vm.runInNewContext('renderTraceComparison(false)',ctx);assert.equal(ctx.comparedTrace,null);assert.equal(ids.ekTCompareKey.hidden,true);
 ids.ekTCompareLap.value='2';ctx.shown.rows=clean.filter(p=>p[0]<22||p[0]>22.3);vm.runInNewContext('renderTraceComparison(false)',ctx);assert.match(ids.ekTCompareNote.textContent,/недоступно/);
 ctx.lap.value='all';vm.runInNewContext('renderTraceComparison()',ctx);assert.equal(ids.ekTCompare.hidden,true);
});
