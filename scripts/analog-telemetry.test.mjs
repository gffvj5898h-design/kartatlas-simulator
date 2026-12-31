import {test} from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync as read} from 'node:fs';
const html=read('public/index.html','utf8');
const context=vm.createContext({window:{},current:{rows:[]},lastT:-1,limit:18000});
vm.runInContext(read('public/sectors.js','utf8')+read('public/gamepad.js','utf8')+'\n'+html.slice(html.indexOf('function sample(t,x,z,v,lateral,gas,brake,steer,lap,cut,force=false){'),html.indexOf('function completeResourceLap(')),context);
const S=context.window.EkartSectors,G=context.window.EkartGamepad;
const circle=Array.from({length:96},(_,i)=>[Math.cos(i*Math.PI/48)*10,Math.sin(i*Math.PI/48)*10]);
const approx=(a,b)=>assert.ok(Math.abs(a-b)<1e-6,`${a} != ${b}`);
function pad(gas,brake){const axis=0,buttons=Array.from({length:16},()=>({value:0}));buttons[7].value=gas?.045+.955*gas:0;buttons[6].value=brake?.045+.955*brake:0;return {axes:[axis],buttons,mapping:'standard',connected:true,index:0,id:'Wireless Controller'};}
function make(){
 const l=S.begin(circle,1,0);let t=0;for(let p=1;p<=288;p++){t+=p<=192?.1:.12;S.tick(l,t,p,0);}
 context.current={rows:[]};context.lastT=-1;
 // Exact production DS4 mapping + exact production recorder; no real user data.
 for(let i=0;i<=Math.ceil(t*40)+1;i++){
  const time=i/40,lap=time<9.6?1:time<19.2?2:3,b=lap===3?.75:.25;
  const mapped=G.map(pad(0,b));context.sample(time,time,0,20/3.6,0,mapped.gas,mapped.brake,0,lap,0,true);
 }
 return {l,rows:context.current.rows};
}
test('mapped partial DS4 command retains actual level through recorder, compares active time and mean separately, classifies partial braking',()=>{
 const {l,rows}=make();assert.ok(rows.some(p=>p[5]===25));assert.ok(rows.some(p=>p[5]===75));
 const d=S.compareTraces(l,rows,3,2);assert.ok(d);approx(d.current.stats.brake/d.current.stats.duration,1);approx(d.prior.stats.brake/d.prior.stats.duration,1);approx(d.current.stats.brakeMean,75);approx(d.prior.stats.brakeMean,25);assert.ok(d.current.segments.every(p=>p.brake));assert.ok(d.prior.segments.every(p=>p.brake));
 const coach=S.coaching(l,rows,3);assert.ok(coach?.parts.length);for(const p of coach.parts){approx(p.current.brakeMean,75);approx(p.reference.brakeMean,25);assert.equal(p.check,'brake');approx(p.current.coast,0);approx(p.current.gas,0);}
 const gap=rows.filter(p=>p[0]<22||p[0]>22.3);assert.equal(S.compareTraces(l,gap,3,2),null);
});
test('half time at 50% command is 50% activity and 25% mean; overlap and zero command distinguished',()=>{
 const {l,rows}=make();const a=rows.map(p=>{const x=[...p];const i=Math.round(p[0]*40);x[4]=i%2===0?50:0;x[5]=i%2===0?20:0;return x;});
 const s=S.compareTraces(l,a,2,3).current.stats;approx(s.gas/s.duration,.5);approx(s.brake/s.duration,.5);approx(s.both/s.duration,.5);approx(s.coast/s.duration,.5);approx(s.gasMean,25);approx(s.brakeMean,10);
 const trace=S.compareTraces(l,a,2,3).current.segments;assert.ok(trace.some(p=>p.brake)&&trace.some(p=>!p.brake));
});
test('whole-record statistics distinguish mean command, active time and missing coverage',()=>{
 const stats=vm.runInNewContext(html.slice(html.indexOf('function stats(r){'),html.indexOf('function bitmap(canvas){'))+'\nstats');
 const a=[0,0,0,20,50,0,0,1,0],b=[.1,.2,0,20,0,20,0,1,0],c=[.2,.4,0,20,0,0,0,1,0],d=[.3,.6,0,20,0,0,0,1,0],e=[.4,.8,0,20,0,0,0,1,0];
 const v=stats([a,b,c,d,e]);approx(v.gasActive,25);approx(v.brakeActive,25);approx(v.gas,12.5);approx(v.brake,5);
 const none=stats([a,[1,1,0,20,0,0,0,1,1]]);assert.equal(none.gas,null);assert.equal(none.brakeActive,null);
 assert.match(html,/Газ: '\+fmt\(s.gasActive,0\).*ср. команда/);assert.match(html,/среднее — уровень команды за весь участок/);
});
test('production coaching and comparison labels show partial command and active time, not full pedal-only time',()=>{
 const {l,rows}=make(),box=()=>({children:[],style:{},textContent:'',append(...v){this.children.push(...v)},replaceChildren(...v){this.children=v}});
 const ids=Object.fromEntries(['ekTCoach','ekTCoachNote','ekTCoachRows','ekTCompare','ekTCompareLap','ekTCompareNote','ekTCompareKey'].map(k=>[k,box()]));
 const sb={window:{EkartSectors:S},shown:{sectorLog:l,rows},lap:{value:'3'},by:k=>ids[k],fmt:(n,d)=>Number(n).toFixed(d),document:{createElement:box},Option:function(label,value){return {label,value}},comparedTrace:null};
 vm.runInNewContext(html.slice(html.indexOf('function renderCoachSummary(number){'),html.indexOf('function selectLap(){'))+'\nrenderCoachSummary(3);renderTraceComparison()',sb);
 assert.match(ids.ekTCoachRows.children[0].children[1].textContent,/Тормоз .*100 \/ 100% времени\) · ср. 75\.0 \/ 25\.0%/);
 assert.match(ids.ekTCompareNote.textContent,/тормоз 100\.0 \/ 100\.0% времени · ср. команда 75\.0 \/ 25\.0%/);
});
