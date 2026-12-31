/* E-Kart setup laboratory. All calibration ranges are simulation-only, not OEM values. */
(()=>{
'use strict';
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const fields=Object.freeze([
 {id:'power',group:'Силовая установка',label:'Мощность мотора',min:25,max:250,step:5,base:100,unit:'%',hint:'Лимит механической мощности и тяги'},
 {id:'gear',group:'Силовая установка',label:'Передаточное отношение',min:50,max:160,step:5,base:100,unit:'%',hint:'Выше — лучше старт, ниже максимальная скорость'},
 {id:'response',group:'Силовая установка',label:'Отклик контроллера',min:30,max:200,step:5,base:100,unit:'%',hint:'Выше — быстрее нарастает тяга'},
 {id:'mass',group:'Шасси',label:'Балласт / снятие массы',min:-15,max:80,step:5,base:0,unit:'кг',hint:'Дополнительная масса относительно выбранных карта и пилота'},
 {id:'balance',group:'Шасси',label:'Развесовка на переднюю ось',min:-15,max:15,step:1,base:0,unit:'п.п.',hint:'Смещение статической нагрузки вперёд / назад'},
 {id:'stiffness',group:'Шасси',label:'Жёсткость рамы',min:40,max:160,step:5,base:100,unit:'%',hint:'Игровая модель упругости рамы и баланса поворота'},
 {id:'steering',group:'Шасси',label:'Передаточное отношение руля',min:50,max:160,step:5,base:100,unit:'%',hint:'Выше — больший угол колёс при том же вводе'},
 {id:'brake',group:'Тормоза',label:'Эффективность торможения',min:25,max:250,step:5,base:100,unit:'%',hint:'Сила ограничена фактическим сцеплением шин'},
 {id:'bias',group:'Тормоза',label:'Баланс торможения вперёд',min:-20,max:20,step:2,base:0,unit:'п.п.',hint:'Смещение в игровой двухосной модели'},
 {id:'compound',group:'Шины',label:'Состав шин',base:'medium',options:[['soft','Мягкие'],['medium','Средние'],['hard','Жёсткие']],hint:'Мягкие цепкие, но быстрее нагреваются; жёсткие стабильнее горячими'},
 {id:'frontPressure',group:'Шины',label:'Давление передних шин',min:60,max:150,step:5,base:100,unit:'%',hint:'Относительно штатной настройки, не давление в барах'},
 {id:'rearPressure',group:'Шины',label:'Давление задних шин',min:60,max:150,step:5,base:100,unit:'%',hint:'Низкое давление быстрее прогревает шину; крайние значения снижают зацеп'},
 {id:'kartMass',group:'Шасси',label:'Масса карта без пилота',min:60,max:300,step:1,base:0,autoMass:'kart',unit:'кг',hint:'Абсолютная масса шасси с мотором и батареей, без пилота и балласта'},
 {id:'driverMass',group:'Шасси',label:'Масса пилота',min:30,max:160,step:1,base:0,autoMass:'driver',unit:'кг',hint:'Абсолютная масса пилота; влияет на разгон, торможение и инерцию'},
 {id:'cgHeight',group:'Шасси',label:'Высота центра масс',min:12,max:55,step:.5,base:22.5,unit:'см',hint:'Выше — сильнее продольный перенос нагрузки при разгоне и торможении'},
 {id:'inertia',group:'Шасси',label:'Инерция поворота',min:50,max:200,step:5,base:100,unit:'%',hint:'Выше — медленнее изменение угловой скорости'},
 {id:'grip',group:'Шины',label:'Коэффициент общего сцепления',min:.2,max:2,step:.05,base:1,unit:'×',hint:'Множитель к штатному зацепу, одновременно тяга, тормоз и поворот'},
 {id:'lateralGrip',group:'Шины',label:'Коэффициент бокового сцепления',min:.3,max:1.75,step:.05,base:1,unit:'×',hint:'Размер боковой оси эллипса сцепления; продольный предел не меняется'},
 {id:'heatRate',group:'Шины',label:'Скорость нагрева шин',min:25,max:250,step:5,base:100,unit:'%',hint:'Множитель тепловыделения от работы шин'},
 {id:'rolling',group:'Сопротивления',label:'Сопротивление качению',min:0,max:300,step:5,base:100,unit:'%',hint:'Множитель силы качения относительно базовой модели'},
 {id:'aero',group:'Сопротивления',label:'Аэродинамическое сопротивление',min:0,max:300,step:5,base:100,unit:'%',hint:'Множитель сопротивления воздуха, пропорционального квадрату скорости'},
 {id:'yawDamping',group:'Сопротивления',label:'Демпфирование вращения',min:25,max:250,step:5,base:100,unit:'%',hint:'Выше — быстрее затухает вращение вокруг вертикальной оси'},
 {id:'autoThrottle',group:'Помощники',label:'Автоматический газ',min:0,max:100,step:5,base:0,unit:'%',assist:true,hint:'Дозирует тягу до безопасного темпа при отпущенных педалях'},
 {id:'autoBrake',group:'Помощники',label:'Автоматическое торможение',min:0,max:100,step:5,base:0,unit:'%',assist:true,hint:'Тормозит перед поворотом по его кривизне при отпущенных педалях'},
 {id:'steerAssist',group:'Помощники',label:'Помощь руления',min:0,max:100,step:5,base:0,unit:'%',assist:true,hint:'Мягко ведёт к центру трассы, сильный ручной поворот имеет приоритет'},
 {id:'tractionAssist',group:'Помощники',label:'Контроль тяги (TC)',min:0,max:100,step:5,base:0,unit:'%',assist:true,hint:'Снижает тягу при боковом скольжении, действует и при ручном газе'},
 {id:'stabilityAssist',group:'Помощники',label:'Стабилизация (ESC)',min:0,max:100,step:5,base:0,unit:'%',assist:true,hint:'Добавляет ограниченный момент против избыточного вращения; не отменяет законы физики'}
]);
const LEGACY_FIELDS=12;
const defaults=Object.freeze(Object.fromEntries(fields.map(f=>[f.id,f.base])));
function normalize(raw){
 const s={};
 for(const f of fields){
  let x=raw?.[f.id];
  if(f.options){s[f.id]=f.options.some(([v])=>v===x)?x:f.base;continue}
  x=typeof x==='number'||typeof x==='string'&&x.trim()!==''?Number(x):NaN;
  if(f.autoMass&&x===0){s[f.id]=0;continue}
  s[f.id]=Number.isFinite(x)?Number(clamp(f.min+Math.round((x-f.min)/f.step)*f.step,f.min,f.max).toFixed(4)):f.base;
 }
 return s;
}
const presets=Object.freeze({
 traction:{...defaults,power:120,gear:115,response:120,compound:'soft',rearPressure:95},
 speed:{...defaults,power:130,gear:85,response:105,mass:-10,compound:'medium'},
 handling:{...defaults,mass:-5,balance:2,stiffness:90,steering:110,brake:110,bias:2,compound:'soft',frontPressure:95,rearPressure:100},
 lowGrip:{...defaults,grip:.50,lateralGrip:.80,power:75,brake:60,response:70},
 learner:{...defaults,autoThrottle:75,autoBrake:85,steerAssist:45,tractionAssist:60,stabilityAssist:55}
});
function massParts(s,m,stockKart,stockDriver){
 const driver=Number.isFinite(stockDriver)?stockDriver:75;
 const kart=Number.isFinite(stockKart)?stockKart:m-driver;
 return {kart:s.kartMass||kart,driver:s.driverMass||driver,ballast:s.mass};
}
function chassis(s,m,inertia,lf,lr,stockKart,stockDriver){
 const L=lf+lr,parts=massParts(s,m,stockKart,stockDriver),mass=parts.kart+parts.driver+parts.ballast;
 const front=clamp(lr/L+s.balance/100,.25,.72);
 return {mass,inertia:inertia*mass/m*(s.inertia/100),lf:L*(1-front),lr:L*front};
}
function drag(s,mass,speed,yaw=0){return (36*mass/175*(s.rolling/100)+.48*speed*speed*(s.aero/100)+15*Math.abs(yaw))}
function transfer(s){return s.cgHeight===22.5?.225:s.cgHeight/100}
function axisGrip(s){return s.lateralGrip}
const assistFields=fields.filter(f=>f.assist);
function hasAssists(s){return !!s&&assistFields.some(f=>Number(s[f.id])>0)}
// Inputs from the real route projection; no path goal in online, warm-up, recovery or replay.
function assistSteer(s,hand,headingError){
 if(!hasAssists(s)||!(s.steerAssist>0)||!Number.isFinite(headingError))return hand;
 const weight=.60*(s.steerAssist/100)*(1-clamp(Math.abs(hand)/.75,0,1));
 return clamp(hand*(1-weight)+clamp(headingError*1.65,-1,1)*weight,-1,1);
}
function assistPedals(s,{speed,safe,slip,side,gas,brake,reverse,manual,launchBlocked}){
 if(!hasAssists(s)||reverse||launchBlocked||speed<-.08)return {gas,brake};
 const u=Math.max(0,speed),limit=Number.isFinite(safe)?Math.max(0,safe):null;
 if(!manual&&limit!==null){
  brake=(s.autoBrake/100)*clamp((u-limit-.30)/2.2,0,1);
  gas=brake>0?0:(s.autoThrottle/100)*clamp((limit-u-.20)/2.6,0,1);
 }
 if(gas>0&&s.tractionAssist>0&&u>1.5){
  const angle=Math.atan2(Math.abs(side),Math.max(1.7,u));
  const risk=clamp((Math.max(slip,Math.max(0,angle-.09)*3)-.08)/.85,0,1);
  gas*=1-.70*(s.tractionAssist/100)*risk;
 }
 return {gas:clamp(gas,0,1),brake:clamp(brake,0,1)};
}
function assistYaw(s,{speed,yaw,steer,wheelbase,mass,grip}){
 if(!hasAssists(s)||!s.stabilityAssist||speed<1.5||wheelbase<=0)return 0;
 // Approximate kinematic yaw demand, friction-limited; corrective tyre moment never injects yaw.
 const target=clamp(speed*Math.tan(steer)/wheelbase,-9.81*Math.max(.1,grip)/speed,9.81*Math.max(.1,grip)/speed);
 const excess=Math.max(0,Math.abs(yaw)-Math.abs(target)-.10);
 const opposite=yaw*target<0?Math.abs(yaw):0;
 const error=Math.max(excess,opposite);
 return -Math.sign(yaw)*Math.min(.22*mass*9.81*wheelbase*Math.max(.1,grip),(s.stabilityAssist/100)*mass*.42*error);
}
function fieldValue(s,f,kart=null){
 if(!f.autoMass)return s[f.id];
 if(s[f.id])return s[f.id];
 const parts=massParts(defaults,kart?.mass??175,kart?.chassis,kart?.driver);
 return parts[f.autoMass];
}
function motor(s,force,speed){const g=s.gear/100;return force(speed*g)*g*s.power/100}
function tyre(s,temp,front){
 const pressure=(front?s.frontPressure:s.rearPressure);
 const pressureFactor=Math.max(.5,1-.075*((pressure-100)/20)**2);
 const heat=clamp((temp-65)/30,0,1);
 const compound=s.compound==='soft'?1.055-.10*heat:s.compound==='hard'?.965+.08*heat:1;
 return pressureFactor*compound*s.grip;
}
function heat(s,front){
 const pressure=(front?s.frontPressure:s.rearPressure);
 return (s.compound==='soft'?1.18:s.compound==='hard'?.83:1)*(1+(100-pressure)/100)*(s.heatRate/100);
}
// Straight-line bench using the same motor/gear, load transfer, drag and tyre-limited
// longitudinal equations as drive(). Flat track, fixed starting tyre temperature,
// full battery, no launch countdown, no BOOST, steering zero. Never runs the live game.
function bench(raw,cfg){
 const setup=normalize(raw);
 if(!cfg||typeof cfg.force!=='function'||![cfg.mass,cfg.inertia,cfg.lf,cfg.lr,cfg.brakeForce,cfg.response,cfg.grip,cfg.temp].every(Number.isFinite)||cfg.mass<=0||cfg.lf+cfg.lr<=0||cfg.response<=0)return null;
 const {mass:m,lf,lr}=chassis(setup,cfg.mass,cfg.inertia,cfg.lf,cfg.lr,cfg.kartMass,cfg.driverMass),L=lf+lr,normal=m*9.81;
 const fGrip=cfg.grip*tyre(setup,cfg.temp,true),rGrip=cfg.grip*tyre(setup,cfg.temp,false);
 const stable=cfg.stable!==false,dt=1/180,target=30/3.6;
 let v=0,t=0,d=0,load=0,demand=0,t30=null,peak=0;
 const caps=()=>{const fz=clamp(normal*lr/L-load,.25*normal,.75*normal);return [fz,fz*(stable?1.19:1.10)*fGrip,(normal-fz)*(stable?1.26:1.14)*rGrip]};
 const step=(braking)=>{
  const previous=v,[fz,frontCap,rearCap]=caps();
  let fx;
  if(braking){
   const cap=cfg.brakeForce*setup.brake/100;
   const request=clamp(-v*m/dt,-cap,cap);
   const bias=clamp(clamp(fz/normal+.067,.58,.72)+setup.bias/100,Math.abs(setup.bias)>8?.40:.50,Math.abs(setup.bias)>8?.90:.80);
   fx=clamp(request*bias,-frontCap*.97,frontCap*.97)+clamp(request*(1-bias),-rearCap*.97,rearCap*.97);
  }else{
   const raw=motor(setup,cfg.force,v);
   demand=stable&&raw>demand&&raw>0?demand+(raw-demand)*(1-Math.exp(-dt/(cfg.response/(setup.response/100)))):raw;
   fx=clamp(demand,-rearCap*.97,rearCap*.97);
   peak=Math.max(peak,Math.max(0,fx*v));
  }
  fx-=clamp(drag(setup,m,v)*Math.sign(v),-v*m/dt,v*m/dt);
  load+=(transfer(setup)*fx/L-load)*(1-Math.exp(-dt*12));
  v=Math.max(0,v+fx*dt/m);d+=v*dt;t+=dt;
  if(!braking&&t30===null&&v>=target)t30=t-dt+dt*(target-previous)/Math.max(1e-9,v-previous);
 };
 for(let i=0;i<60*180;i++)step(false);
 const top=v*3.6;
 // Independent stop from a fixed 30 km/h; no guessed lap time.
 v=target;t=d=load=demand=0;
 for(let i=0;i<12*180&&v>.085;i++)step(true);
 const stop=v<=.085?d:null;
 return {zero30:t30,top60:top,brake30:stop,peakKw:peak/1000,mass:m,frontPct:lr/L*100};
}
function summary(s){
 const t=normalize(s);return (t.power===100?'Мотор 100%':'Мотор '+t.power+'%')+' · редуктор '+t.gear+'% · '+(t.mass>=0?'+':'')+t.mass+' кг · '+({soft:'мягкие',medium:'средние',hard:'жёсткие'}[t.compound])+(t.kartMass?' · '+t.kartMass+' кг карт':'')+(t.driverMass?' · '+t.driverMass+' кг пилот':'')+(t.grip!==1?' · μ×'+t.grip:'')+(hasAssists(t)?' · помощники '+assistFields.filter(f=>t[f.id]>0).length:'');
}
const signature=s=>{const t=normalize(s),legacy=fields.slice(0,LEGACY_FIELDS).map(f=>t[f.id]).join(',');
 const extended=fields.slice(LEGACY_FIELDS);
 return extended.every(f=>t[f.id]===f.base)?legacy:legacy+'|physics2:'+extended.map(f=>t[f.id]).join(',');
};
function record(entries,context,setup,seconds){
 if(!Number.isFinite(seconds)||seconds<=0||seconds>3600)return entries.slice();
 const clean=normalize(setup),key=JSON.stringify(context)+'|'+signature(clean);
 const next=entries.filter(x=>x&&typeof x.key==='string'&&Number.isFinite(x.seconds)&&x.seconds>0&&x.seconds<=3600);
 const old=next.find(x=>x.key===key);
 if(old&&old.seconds<=seconds)return next;
 return [{key,context,setup:clean,seconds,stamp:Date.now()},...next.filter(x=>x.key!==key)].slice(0,100);
}
// Named setups live in a separate per-garage storage key; never overwrite active
// settings or a record, and treat storage contents as untrusted.
const setupName=raw=>typeof raw==='string'?Array.from(raw.trim().replace(/\s+/g,' ')).slice(0,32).join(''):'';
const nameKey=s=>s.toLocaleLowerCase('ru-RU');
function namedSetups(raw){
 const result=[],seen=new Set();
 if(!Array.isArray(raw))return result;
 for(const entry of raw){
  if(!entry||!entry.setup||typeof entry.setup!=='object')continue;
  const name=setupName(entry.name),key=nameKey(name);
  if(!name||seen.has(key))continue;
  seen.add(key);result.push({name,setup:normalize(entry.setup)});
  if(result.length>=12)break;
 }
 return result;
}
function saveNamed(raw,name,setup){
 const entries=namedSetups(raw);name=setupName(name);
 if(!name)return {entries,error:'name'};
 if(entries.some(e=>nameKey(e.name)===nameKey(name)))return {entries,error:'duplicate'};
 if(entries.length>=12)return {entries,error:'limit'};
 return {entries:[...entries,{name,setup:normalize(setup)}],error:null};
}
// Compact comparable clean-lap samples, separate from ranks and telemetry archive.
const compareStore='ek-tune-compare-v1';
function compareKey(ctx,phase,setup){
 if(!ctx||ctx.mode!=='solo'||ctx.boosted||ctx.limiter!==true||!['first','flying'].includes(phase)||![6,9].includes(ctx.hp)||![1,-1].includes(ctx.dir)||!Number.isFinite(ctx.heat)||!Number.isFinite(ctx.grip)||typeof ctx.track!=='string'||typeof ctx.kart!=='string'||typeof ctx.revision!=='string')return null;
 return JSON.stringify([ctx.track,ctx.kart,ctx.hp,ctx.dir,ctx.gripModel,ctx.heat,ctx.grip,ctx.revision,phase,setup==null?'stock':'tuned:'+signature(setup)]);
}
function lapMetrics(rows,seconds,number){
 if(!Array.isArray(rows)||!Number.isFinite(seconds)||seconds<=0||seconds>3600||!Number.isInteger(number)||number<1)return null;
 const a=rows.filter(p=>Array.isArray(p)&&p.length===9&&p[7]===number);
 if(a.length<2||a.some(p=>!p.every(Number.isFinite)||p[8]!==0||p[3]<0||p[3]>250||p[4]<0||p[4]>100||p[5]<0||p[5]>100))return null;
 const duration=a.at(-1)[0]-a[0][0];
 if(duration<seconds-.20||duration>seconds+.02)return null;
 let dt=0,vel=0,gas=0,brake=0,top=0;
 for(let i=0;i<a.length;i++){
  const p=a[i];top=Math.max(top,p[3]);if(!i)continue;
  const prev=a[i-1],s=p[0]-prev[0];if(s<0||s>.25)return null;
  dt+=s;vel+=s*(prev[3]+p[3])/2;gas+=s*prev[4]/100;brake+=s*prev[5]/100;
 }
 if(dt<=0)return null;
 const round=x=>Math.round(x*1000)/1000;return {seconds,top,avg:round(clamp(vel/dt,0,250)),gas:round(clamp(gas/dt*100,0,100)),brake:round(clamp(brake/dt*100,0,100))};
}
function validCompare(e){
 return e&&typeof e.key==='string'&&e.key.length<=500&&Number.isFinite(e.stamp)&&e.stamp>0&&e.metrics&&['seconds','top','avg','gas','brake'].every(k=>Number.isFinite(e.metrics[k])&&e.metrics[k]>=0)&&e.metrics.seconds>0&&e.metrics.seconds<=3600&&e.metrics.top<=250&&e.metrics.avg<=250&&e.metrics.gas<=100&&e.metrics.brake<=100;
}
function compareEntries(raw){return Array.isArray(raw)?raw.filter(validCompare).slice(0,96):[]}
function storeLap(entries,ctx,setup,number,rows,seconds){
 const clean=compareEntries(entries),key=compareKey(ctx,number===1?'first':'flying',setup),metrics=lapMetrics(rows,seconds,number);
 if(!key||!metrics)return clean;
 const old=clean.find(e=>e.key===key);if(old&&old.metrics.seconds<=seconds)return clean;
 return [{key,metrics,stamp:Date.now()},...clean.filter(e=>e.key!==key)].slice(0,96);
}
function lapPair(entries,ctx,setup,phase){
 if(setup==null)return {stock:null,tuned:null};
 const clean=compareEntries(entries),get=t=>{const key=compareKey(ctx,phase,t);return key?clean.find(e=>e.key===key)?.metrics??null:null};
 return {stock:get(null),tuned:get(setup)};
}
window.EkartTuning=Object.freeze({fields,defaults,normalize,presets,chassis,massParts,fieldValue,drag,transfer,axisGrip,hasAssists,assistSteer,assistPedals,assistYaw,motor,tyre,heat,summary,signature,record,bench,namedSetups,saveNamed,compareStore,compareEntries,lapMetrics,storeLap,lapPair});
})();
