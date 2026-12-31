import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const html=readFileSync('public/index.html','utf8'),mod=readFileSync('public/tuning.js','utf8');
const spec=html.split('// Planar rigid body.')[1].split('</script>')[0];
function rig(hp=9){
 const c=vm.createContext({window:{},hp});
 vm.runInContext(mod,c);
 vm.runInContext(`
 const {PI,cos:C,sin:S,atan2:A,hypot:H,min,max,abs,sqrt}=Math;
 const clamp=(n,lo,hi)=>min(hi,max(lo,n)),isKazan=false,barriers=[];
 function slopeAt(){return 0}function driverHeight(){return 0}function steeringInput(){return cmd}function touchPedal(){return false}function $(){return {value:100}}
 let keys={gas:true},controlMode='wheel',x=0,z=100,a=0,v=0,steer=0,cmd=0,onlineRace=false;
 // Planar rigid body.`+spec+`
 motor=motors[hp];conditions.startHeat=55;resetTyres();`,c);
 return s=>vm.runInContext(s,c);
}
function runTune(setup,hp=9){
 const run=rig(hp);
 const params=JSON.stringify(setup);
 return run(`raceTune=${params==='null'?'null':'tuningApi.normalize('+params+')'};let t30=null,t=0,peak=0;for(let i=0;i<180*45;i++){drive(1/180);t+=1/180;peak=max(peak,motorWatts);if(t30===null&&v>=30/3.6)t30=t}({t30,top:v*3.6,peak,charge})`);
}
test('27 constrained game parameters and five presets; stock defaults exactly neutral',()=>{
 const run=rig();const n=run('tuningApi.normalize({power:999,gear:0,compound:"bad",mass:-999,steering:117,frontPressure:"nan"})');
 assert.equal(n.power,250);assert.equal(n.gear,50);assert.equal(n.compound,'medium');assert.equal(n.mass,-15);assert.equal(n.steering,115);assert.equal(n.frontPressure,100);
 assert.equal(run('tuningApi.fields.length'),27);assert.equal(run('Object.keys(tuningApi.presets).length'),5);
 const a=runTune(null),b=runTune({});assert.deepEqual(JSON.parse(JSON.stringify(a)),JSON.parse(JSON.stringify(b)));
 console.log({stock:a,neutral:b});
});
test('short gears increase launch but lower top speed; power, mass and brake alter actual drive',()=>{
 const stock=runTune(null),short=runTune({gear:115}),long=runTune({gear:85}),power=runTune({power:130}),light=runTune({mass:-15});
 console.log({stock,short,long,power,light});
 assert.ok(short.t30<stock.t30&&short.top<stock.top);
 assert.ok(long.top>stock.top&&long.t30>stock.t30);
 assert.ok(power.peak>stock.peak*1.15&&power.t30<stock.t30&&power.charge<stock.charge);
 assert.ok(light.t30<stock.t30);
 const stop=(strength)=>rig()(`raceTune=tuningApi.normalize({brake:${strength}});v=12;keys={brake:true};let t=0;while(v>.12&&t<5){drive(1/180);t+=1/180}({t,x})`);
 const weak=stop(80),strong=stop(130);console.log({weak,strong});assert.ok(strong.x<weak.x&&strong.t<weak.t);
});
test('weight balance, pressure, compounds and steering change model without changing bots',()=>{
 const r=rig();
 const a=r('tuningApi.chassis(tuningApi.normalize({mass:20,balance:4}),175,63,.57,.48)');
 assert.equal(a.mass,195);assert.ok(Math.abs(a.lf+a.lr-1.05)<1e-8);assert.ok(a.lr>.48&&a.inertia>63);
 assert.ok(r('tuningApi.tyre(tuningApi.normalize({compound:"soft"}),55,true)>tuningApi.tyre(tuningApi.normalize({compound:"hard"}),55,true)'));
 assert.ok(r('tuningApi.heat(tuningApi.normalize({frontPressure:80}),true)>tuningApi.heat(tuningApi.normalize({frontPressure:120}),true)'));
 assert.ok(r('raceTune=tuningApi.normalize({compound:"soft",rearPressure:80});playerGrip(55,false)!==available(55)'));
 const steer=(n)=>rig()(`raceTune=tuningApi.normalize({steering:${n}});cmd=1;keys={};for(let i=0;i<180;i++)drive(1/180);steer`);
 assert.ok(steer(115)>steer(85));
});
test('local tuning record keys distinguish setup, track, model and boost; strict PB and capped storage',()=>{
 const r=rig(),result=r(`let entries=[],c={track:'kirov',kart:'pulse',hp:9,dir:1,boosted:false};entries=tuningApi.record(entries,c,{power:110},23);entries=tuningApi.record(entries,c,{power:110},24);entries=tuningApi.record(entries,c,{power:110},22);entries=tuningApi.record(entries,c,{power:115},21);entries=tuningApi.record(entries,{...c,boosted:true},{power:110},20);entries=tuningApi.record(entries,{...c,track:'kazan'}, {power:110},19);entries.map(x=>x.seconds)`);
 assert.deepEqual(Array.from(result),[19,20,21,22]);
 const bounded=r('for(let i=0;i<130;i++)entries=tuningApi.record(entries,{...c,kart:String(i)},{},21);entries.length');assert.equal(bounded,100);
});
test('tuned laps cannot enter stock record/rank or private sync; stock path still exists',()=>{
 const record=html.slice(html.indexOf('function record(n){'),html.indexOf('// In-memory capture of the actual driven kart.'));
 const context=vm.createContext({tuningRecord:()=>true});vm.runInContext(record+'\nrecord(21.3)',context); // exits before touching stock state
 const stage=html.slice(html.indexOf('function stageRankedLap(seconds){'),html.indexOf('function recentLapData('));
 const els={rankAfterLap:{hidden:false},rankFeedback:{}};
 const ctx=vm.createContext({raceTune:{power:120},onlineRace:false,demo:null,lensEdit:null,state:'go',cut:0,penalty:0,startSequence:{result:()=>({kind:'reaction'})},$:id=>els[id]});
 vm.runInContext(stage+'\nstageRankedLap(20)',ctx);assert.equal(els.rankAfterLap.hidden,true);assert.match(els.rankFeedback.textContent,/отдельный личный зачёт/);
 assert.match(html,/function captureTune\(\)\{\s*if\(!tuningApi\|\|onlineRace/);
 assert.match(html,/function queueRun\(data,owner\)\{\s*if\(\[5,10\]\.includes\(data\.raceDistance\)\|\|data.tuning\)return/);
 assert.match(html,/latest.tuning\?tuningKey:latest.boosted\?boostKey:key/);
 assert.match(html,/function onlineInputValid\(join\)\{\s*if\(typeof menuTuneEnabled/);
 assert.match(html,/const rankingKey=paris\?/);
});
test('garage menu actual handlers: 27 controls, preset, per-model persistence, online/preview guard and stock reset',()=>{
 const ui=html.slice(html.indexOf("let menuTuneKey=''"),html.indexOf("function choosePower("));
 const c=vm.createContext({window:{},console});
 vm.runInContext(mod,c);
 vm.runInContext(`
 const tuningApi=window.EkartTuning;let state='menu',onlineRace=false,selectedKart=0,motor={hp:6},raceTune=null,dir=1,contactMode=false,race=false,contactCount=4,botLevel='normal',gripModel='stable',boostUsed=false,conditions={startHeat:22,trackGrip:100},cut=0,penalty=0;
 const isKazan=false,isParis=false,isShikana=false,garage=[{id:'one'},{id:'two'},{id:'preview',previewOnly:true}];
 function sodiKart(){return null}function limiterDisabled(){return false}function clock(t){return String(t)}
 const data=new Map(),storage=new Map(),recordCalls=[];
 function elem(tag='div'){let id='';const e={tag,children:[],dataset:{},hidden:false,disabled:false,value:'',checked:false,textContent:'',append(...els){this.children.push(...els)},replaceChildren(...els){this.children=els},setAttribute(){},querySelectorAll(sel){return sel==='[data-tune-preset]'?presets:[]},get id(){return id},set id(v){id=v;data.set(v,e)}};return e}
 const presets=['traction','speed','handling'].map(x=>{const b=elem('button');b.dataset.tunePreset=x;return b});
 const document={createElement:elem},localStorage={getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,v)};
 function $(id){if(!data.has(id)){const e=elem();e.id=id}return data.get(id)}
 for(const id of ['tuneFields','tuneEnabled','tuneFold','tuneBestList','record','best','oldBest','tuneState','tuneEstimate','tuneRaceNote','tuneRaceBrief','tuneReset'])$(id);
 $('record').firstElementChild=elem('span');
 function record(n){recordCalls.push(n);tuningRecord(n)}
 `+ui+`
 syncTuningGarage();
 if(tuningApi.fields.some(f=>!data.has('tune-'+f.id)))throw Error('missing field');
 if($('tuneEnabled').checked||captureTune())throw Error('stock not default');
 presets[0].onclick();if(!menuTuneEnabled||menuTune.power!==120||menuTune.gear!==115||!captureTune())throw Error('preset not applied');
 $('tune-power').value='135';$('tune-power').oninput();if(menuTune.power!==135||captureTune().power!==135)throw Error('slider not applied');
 const frozen=captureTune();if(!Object.isFrozen(frozen))throw Error('race setup mutable');
 const compare= comparisonContext(),ls=Array.from({length:201},(_,i)=>[i/10,i,0,40,100,0,0,1,0]);
 let comparison=tuningApi.storeLap([],compare,null,1,ls,20);
 comparison=tuningApi.storeLap(comparison,compare,menuTune,1,ls.map(p=>[p[0]*.95,p[1],p[2],45,...p.slice(4)]),19);
 storage.set(tuningApi.compareStore,JSON.stringify(comparison));renderActualComparison();
 if(!$('tuneActualRows').children.some(e=>e.textContent.includes('−1,000 с')))throw Error('actual compare not displayed');

 $('tuneNamedName').value='  Моя настройка  ';$('tuneNamedSave').onclick();
 if(tuneNamedEntries.length!==1||tuneNamedEntries[0].name!=='Моя настройка'||tuneNamedEntries[0].setup.power!==135)throw Error('save named setup');
 $('tuneNamedName').value='моя настройка';$('tuneNamedSave').onclick();if(tuneNamedEntries.length!==1||!$('tuneNamedStatus').textContent.includes('уже есть'))throw Error('duplicate not prevented');
 $('tune-power').value='100';$('tune-power').oninput();$('tuneNamedLoad').onclick();if(menuTune.power!==135||!menuTuneEnabled)throw Error('named load');
 $('tuneNamedDelete').onclick();if(tuneNamedEntries.length!==1)throw Error('delete lacked confirmation');
 $('tuneNamedSelect').onchange();if(tuneNamedDeletePending)throw Error('confirmation not cancelled');
 selectedKart=1;syncTuningGarage();if(tuneNamedEntries.length||$('tuneNamedSelect').value)throw Error('named leaked between karts');if(menuTuneEnabled||menuTune.power!==100)throw Error('settings leaked between karts');
 selectedKart=0;syncTuningGarage();if(tuneNamedEntries.length!==1||tuneNamedEntries[0].setup.power!==135)throw Error('named not restored');
 $('tuneNamedSelect').value='Моя настройка';$('tuneNamedSelect').onchange();$('tuneNamedDelete').onclick();$('tuneNamedDelete').onclick();if(tuneNamedEntries.length||menuTune.power!==135)throw Error('deletion affected active tune');
 if(!menuTuneEnabled||menuTune.power!==135)throw Error('settings not restored');
 onlineRace=true;if(captureTune())throw Error('online tune enabled');onlineRace=false;
 selectedKart=2;syncTuningGarage();if(!$('tuneEnabled').disabled||captureTune())throw Error('preview-only tuned');
 selectedKart=0;syncTuningGarage();$('tuneReset').onclick();if(menuTuneEnabled||menuTune.power!==100||captureTune())throw Error('stock reset failed');
 $('tune-number-driverMass').value='112';$('tune-number-driverMass').onchange();if(captureTune().driverMass!==112||$('tune-driverMass').value!=='112')throw Error('numeric mass entry not synced');
 $('tune-autoBrake').value='80';$('tune-autoBrake').oninput();if(captureTune().autoBrake!==80)throw Error('assist not enabled');
 selectedKart=1;syncTuningGarage();if(captureTune())throw Error('assist leaked to another kart');
 selectedKart=0;syncTuningGarage();if(captureTune().autoBrake!==80||captureTune().driverMass!==112)throw Error('assist/physical setup not restored');
 $('tuneAssistsOff').onclick();if(captureTune().autoBrake!==0||captureTune().driverMass!==112)throw Error('assist-only reset changed physics');
 $('tuneReset').onclick();if(captureTune()||menuTune.autoBrake!==0||menuTune.driverMass!==0)throw Error('assist stock reset failed');
 `,c);
});
test('straight-line bench matches real drive for stock and varied setups with fixed starting grip',()=>{
 const configs=[{}, {gear:115,power:120,response:125}, {gear:85,power:130,mass:-10}, {brake:80,bias:-4},{brake:130,bias:4}];
 for(const setup of configs){
  const r=rig();const raw=JSON.stringify(setup);
  const approx=r(`let settings=tuningApi.normalize(${raw});const cfg={force:s=>kirovMotor(kirovControllers[9],s,true),mass:175,inertia:63,lf:.57,lr:.48,brakeForce:1250,response:.066,grip:available(55),temp:55,stable:true};tuningApi.bench(settings,cfg)`);
  const actual=runTune(setup);
  assert.ok(Number.isFinite(approx.top60)&&approx.brake30>0&&approx.zero30>0);
  assert.ok(Math.abs(approx.zero30-actual.t30)<.18,JSON.stringify({setup,approx,actual}));
  assert.ok(Math.abs(approx.top60-actual.top)<1.0,JSON.stringify({setup,approx,actual}));
  const stopped=rig()(`raceTune=tuningApi.normalize(${raw});v=30/3.6;keys={brake:true};let t=0;while(v>.12&&t<12){drive(1/180);t+=1/180}x`);
  assert.ok(Math.abs(approx.brake30-stopped)<.5,JSON.stringify({setup,approx,stopped}));
  console.log({setup,approx,actual30:actual.t30,actualTop:actual.top,actualBrake30:stopped});
 }
});
test('bench compares gearing, braking and power deterministically, without touching live state',()=>{
 const r=rig();
 const a=r(`const cfg={force:s=>kirovMotor(kirovControllers[9],s,true),mass:175,inertia:63,lf:.57,lr:.48,brakeForce:1250,response:.066,grip:available(55),temp:55,stable:true};
 const base=tuningApi.bench({},cfg),short=tuningApi.bench({gear:115},cfg),long=tuningApi.bench({gear:85},cfg),brakes=tuningApi.bench({brake:130},cfg),power=tuningApi.bench({power:130},cfg);
 ({base,short,long,brakes,power,v,charge,repeat:tuningApi.bench({},cfg)})`);
 assert.deepEqual(JSON.parse(JSON.stringify(a.base)),JSON.parse(JSON.stringify(a.repeat)));
 assert.ok(a.short.zero30<a.base.zero30&&a.short.top60<a.base.top60);
 assert.ok(a.long.zero30>a.base.zero30&&a.long.top60>a.base.top60);
 assert.ok(a.brakes.brake30<a.base.brake30&&a.power.peakKw>a.base.peakKw&&a.power.zero30<a.base.zero30);
 assert.equal(a.v,0);assert.equal(a.charge,100);
});
test('garage comparison actual table renderer caches same setup and marks improvements',()=>{
 const ui=html.slice(html.indexOf("let tuneBenchTimer=null"),html.indexOf("function renderTuningUI(){"));
 const c=vm.createContext({window:{},console});
 vm.runInContext(mod,c);
 vm.runInContext(`
 const tuningApi=window.EkartTuning,{abs,min,max}=Math,conditions={startHeat:55,trackGrip:100},gripModel='stable',motor={hp:9};let state='menu',menuTuneEnabled=true,menuTune=tuningApi.normalize({gear:115,power:120,brake:130}),calls=0;
 function sodiKart(){return null}function driveController(){return {response:.066}}function kirovMotor(c,s){return Math.min(906,5805/Math.max(1,s))*Math.min(1,Math.max(0,(15.55-s)*2))}
 function available(){return 1}function limiterDisabled(){return false}function tuneGarageKey(){return 'fixture'}function tunePlayable(){return true}
 const out={children:[],replaceChildren(...a){calls++;this.children=a},append(x){this.children.push(x)}};
 const document={createElement:tag=>({tag,children:[],dataset:{},append(...a){this.children.push(...a)},textContent:''})};
 function $(id){return id==='tuneFold'?{open:true}:id==='tuneBenchRows'?out:null}
 `+ui+`
 updateTuneBench();if(out.children.length!==5||calls!==1)throw Error('missing comparison rows');
 if(out.children[0].children[3].dataset.grade!=='better')throw Error('launch delta incorrect');
 if(out.children[1].children[3].dataset.grade!=='worse')throw Error('gear top speed delta incorrect');
 updateTuneBench();if(calls!==1)throw Error('cache miss for same setup');
 menuTuneEnabled=false;updateTuneBench();if(calls!==2||out.children.some(r=>r.children[3].textContent!=='0'))throw Error('stock comparison not neutral');
 `,c);
});

test('named setups validate names and storage corruption, cap 12 and preserve originals',()=>{
 const r=rig(),result=r(`let entries=[];for(let i=0;i<12;i++)entries=tuningApi.saveNamed(entries,'Набор '+i,{power:110+i}).entries;
 const duplicate=tuningApi.saveNamed(entries,' набор 0 ',{power:140}),full=tuningApi.saveNamed(entries,'Новый',{}),clean=tuningApi.namedSetups([null,{name:'  Ветер ',setup:{power:999}},{name:'ветер',setup:{}},{name:'',setup:{}},{name:'нет'}]);
 ({size:entries.length,duplicate:duplicate.error,full:full.error,original:entries[0].setup.power,clean})`);
 assert.equal(result.size,12);assert.equal(result.duplicate,'duplicate');assert.equal(result.full,'limit');assert.equal(result.original,110);assert.equal(result.clean.length,1);assert.equal(result.clean[0].name,'Ветер');assert.equal(result.clean[0].setup.power,250);
});
test('clean sampled lap comparison separates standing/flying, track, kart, conditions and stock from exact tune',()=>{
 const r=rig(),result=r(`const ctx={track:'kirov',kart:'one',hp:9,dir:1,gripModel:'stable',heat:55,grip:100,revision:'kirov-power-v2',mode:'solo',limiter:true,boosted:false};
 const samples=(n,sec,speed,cut=0)=>Array.from({length:Math.round(sec*10)+1},(_,i)=>[i/10,i,0,speed,100,0,0,n,cut]);
 let entries=tuningApi.storeLap([],ctx,null,1,samples(1,20,40),20);
 entries=tuningApi.storeLap(entries,ctx,{power:120},1,samples(1,19,45),19);
 entries=tuningApi.storeLap(entries,ctx,{power:120},1,samples(1,21,50),21);
 entries=tuningApi.storeLap(entries,ctx,{power:120},2,samples(2,18,44),18);
 const first=tuningApi.lapPair(entries,ctx,{power:120},'first'),flying=tuningApi.lapPair(entries,ctx,{power:120},'flying');
 ({first,flying,noOtherSetup:tuningApi.lapPair(entries,ctx,{power:125},'first').tuned,
 otherConditions:tuningApi.lapPair(entries,{...ctx,heat:60},{power:120},'first'),
 excluded:tuningApi.storeLap(entries,{...ctx,boosted:true},{power:120},1,samples(1,17,50),17).length,
 cut:tuningApi.storeLap(entries,ctx,{power:125},1,samples(1,17,50,1),17).length,
 broken:tuningApi.lapMetrics([[0,0,0,50,0,0,0,1,0],[20,1,1,50,0,0,0,1,0]],20,1),
 entries:entries.length})`);
 assert.equal(result.first.stock.seconds,20);assert.equal(result.first.tuned.seconds,19);assert.equal(result.first.tuned.top,45);assert.equal(result.first.tuned.avg,45);assert.equal(result.first.tuned.gas,100);assert.equal(result.flying.stock,null);assert.equal(result.flying.tuned.seconds,18);assert.equal(result.noOtherSetup,null);assert.equal(result.otherConditions.stock,null);assert.equal(result.otherConditions.tuned,null);assert.equal(result.excluded,3);assert.equal(result.cut,3);assert.equal(result.broken,null);assert.equal(result.entries,3);
});
test('comparison write is local separate and crossing hook precedes lap mutation',()=>{
 const fragment=html.slice(html.indexOf('function completeLap(seconds,number,context)'),html.indexOf('function save(finished){'));
 const c=vm.createContext({window:{},console});
 vm.runInContext(mod,c);
 vm.runInContext(`const tuningApi=window.EkartTuning;const data=new Map(),localStorage={getItem:k=>data.get(k),setItem:(k,v)=>data.set(k,v)},context={track:'kirov',kart:'one',hp:9,dir:1,gripModel:'stable',heat:55,grip:100,revision:'kirov-v1',mode:'solo',limiter:true,boosted:false};let current={tuning:{power:120},rows:Array.from({length:201},(_,i)=>[i/10,0,0,40,100,0,0,1,0])};`+fragment+`
 completeLap(20,1,context);if(data.size!==1||!data.has(tuningApi.compareStore))throw Error('wrong storage key');
 const pair=tuningApi.lapPair(JSON.parse(data.get(tuningApi.compareStore)),context,{power:120},'first');if(pair.tuned.seconds!==20||pair.stock!==null)throw Error('wrong lap');
 `,c);
 assert.match(html,/if\(!race&&!contactMode&&!demo&&!lensEdit&&!cut&&!penalty&&!boostUsed&&!limiterDisabled\(\).*completeLap\?\.\(t,laps.length\+1,comparisonContext\(\)\)/);
 assert.ok(html.indexOf('completeLap?.(t,laps.length+1')<html.indexOf('laps.push(lapTime)'));
});
