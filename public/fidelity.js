/* Simulation parameters, not manufacturer's actual battery or tyre specifications. */
((root)=>{
'use strict';
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const num=(x,f=0)=>Number.isFinite(x)?x:f;
const cfg=Object.freeze({ah:40,efficiency:.86,auxWatts:45,thermalMass:12000,cooling:10,maxCurrent:180});
function pack(soc=100,ambient=22){
 const p={soc:clamp(num(soc,100),0,100),temp:clamp(num(ambient,22),0,50),ambient:clamp(num(ambient,22),0,50),voltage:0,current:0,drawWh:0,lossWh:0,mechanicalWh:0,auxWh:0};
 p.voltage=ocv(p);return p;
}
function ocv(p){return 44+10*clamp(p.soc/100,0,1)}
function resistance(p){return .035*(1+.9*clamp((20-p.temp)/20,0,1)+.55*clamp((15-p.soc)/15,0,1))}
function maxCurrent(p){
 return cfg.maxCurrent*Math.min(1,clamp(p.soc/12,0,1),clamp((65-p.temp)/20,0,1),.6+.4*clamp(p.temp/15,0,1));
}
function available(p){
 const i=maxCurrent(p);return Math.max(0,(i*(ocv(p)-i*resistance(p))-cfg.auxWatts)*cfg.efficiency);
}
function advance(p,dt,mechanicalWatts){
 dt=clamp(num(dt),0,1);
 const v=ocv(p),r=resistance(p),lim=Math.min(maxCurrent(p),p.soc/100*cfg.ah*3600/Math.max(1e-9,dt));
 const demand=Math.max(0,num(mechanicalWatts))/cfg.efficiency+cfg.auxWatts;
 const i=Math.min(lim,(2*demand)/(v+Math.sqrt(Math.max(0,v*v-4*r*demand))));
 const voltage=v-i*r,terminal=i*voltage,aux=Math.min(cfg.auxWatts,terminal),mechanical=Math.min(Math.max(0,num(mechanicalWatts)),(terminal-aux)*cfg.efficiency);
 p.current=i;p.voltage=voltage;
 p.soc=Math.max(0,p.soc-i*dt/(cfg.ah*3600)*100);
 p.drawWh+=v*i*dt/3600;p.lossWh+=(i*i*r+terminal-aux-mechanical)*dt/3600;p.mechanicalWh+=mechanical*dt/3600;p.auxWh+=aux*dt/3600;
 p.temp=Math.max(p.ambient,p.temp+(i*i*r-cfg.cooling*(p.temp-p.ambient))*dt/cfg.thermalMass);
 return mechanical;
}
function wear(tyre,dt,speed,work,compound='medium',pressure=100){
 const capacity=compound==='soft'?2400000:compound==='hard'?5000000:3600000;
 const thermal=1+1.6*clamp((tyre.temp-72)/36,0,1)+.22*clamp((35-tyre.temp)/20,0,1);
 const pressureFactor=1+.8*((clamp(num(pressure,100),60,150)-100)/20)**2;
 tyre.wear=clamp(num(tyre.wear)+(Math.abs(num(work))+5*Math.abs(num(speed)))*clamp(num(dt),0,1)*thermal*pressureFactor/capacity,0,1);
 return tyre.wear;
}
function grip(tyre){return 1-.28*clamp(num(tyre?.wear),0,1)**.9}
// Shared fidelity thermal/wear work for player axles and each opponent.
// Inputs are the actually delivered longitudinal/lateral forces. No work
// from idle, no regeneration; rolling wear and thermal relaxation remain.
function tyreStep(tyre,dt,speed,sideSpeed,sideForce,longForce,request,cap,heatFactor=1,compound='medium',pressure=100){
 const u=Math.abs(speed),util=Math.min(1,Math.abs(longForce)/Math.max(1,cap));
 const excess=clamp((Math.abs(request)-Math.abs(longForce))/Math.max(1,cap),0,1);
 const slipSpeed=u*(.09*util+.75*excess);
 const work=Math.abs(sideSpeed*sideForce)+slipSpeed*Math.abs(longForce);
 const rolling=u*(.054+.068*(sideForce/Math.max(1,cap))**2);
 const transfer=(tyre.temp-tyre.core)*.058,loss=(tyre.temp-22)*(.015+.0010*u);
 tyre.temp=clamp(tyre.temp+dt*((rolling+4.5*work/(3600+work))*heatFactor-loss-transfer),22,108);
 tyre.core=clamp(tyre.core+dt*(.40*transfer-.003*(tyre.core-22)),22,108);
 wear(tyre,dt,u,work,compound,pressure);
 return work;
}
const START_SOC=Object.freeze([100,50,20,8]),START_REMAIN=Object.freeze([100,70,40]);
function setup(raw){const soc=Number(raw?.soc),remaining=Number(raw?.remaining);return {soc:START_SOC.includes(soc)?soc:100,remaining:START_REMAIN.includes(remaining)?remaining:100}}
function newTyre(temp=22,remaining=100){temp=clamp(num(temp,22),22,108);return {temp,core:temp,wear:1-clamp(num(remaining,100),0,100)/100}}
function opponent(heat,initial){const s=setup(initial);return {pack:pack(s.soc),front:newTyre(heat,s.remaining),rear:newTyre(heat,s.remaining),demand:0,loadShift:0,steps:0,motorWatts:0}}
// Resource-aware spline-following opponent. It is not a second rigid body:
// path/lane selection is still the separate game AI. Longitudinal wheel work,
// load transfer, friction circle and battery limits use the player model.
function opponentStep(o,dt,inp){
 dt=clamp(num(dt),0,.1);if(!dt)return {speed:num(inp.speed),motorWatts:0,traction:0,brake:0};
 const speed=clamp(num(inp.speed),-5,35),u=Math.abs(speed),mass=clamp(num(inp.mass,175),inp.physicsTune?70:90,inp.physicsTune?540:400);
 const lf=clamp(num(inp.lf,.57),.22,.95),lr=clamp(num(inp.lr,.48),.22,.95),L=lf+lr,normal=mass*9.81;
 const fz=clamp(normal*lr/L-o.loadShift,.25*normal,.75*normal);
 const physics=inp.physicsTune,lat=physics?clamp(num(physics.lateralGrip,1),.3,1.75):1;
 const frontCap=fz*1.19*clamp(num(inp.frontGrip,1),.01,physics?4:2),rearCap=(normal-fz)*1.26*clamp(num(inp.rearGrip,1),.01,physics?4:2);
 const ay=clamp(Math.abs(num(inp.curvature))*u*u+Math.abs(num(inp.lateralAccel)),0,35);
 const fyF=Math.min(frontCap*.97*lat,ay*mass*lr/L),fyR=Math.min(rearCap*.97*lat,ay*mass*lf/L);
 const limitF=.97*Math.sqrt(Math.max(0,frontCap*frontCap-(fyF/lat)*(fyF/lat))),limitR=.97*Math.sqrt(Math.max(0,rearCap*rearCap-(fyR/lat)*(fyR/lat)));
 const drag=(36*mass/175*(physics?clamp(num(physics.rolling,1),0,3):1)+.48*u*u*(physics?clamp(num(physics.aero,1),0,3):1)+15*Math.abs(num(inp.yaw)))*Math.sign(speed);
 const grade=normal*clamp(num(inp.grade),-.45,.45);
 const goal=clamp(num(inp.targetSpeed),0,35);
 // Demand includes rolling/aero resistance and grade: holding speed costs
 // positive battery work, slowing is never a source of charge.
 const desired=(goal-speed)*mass/dt+drag+grade;
 const motorLimit=Math.min(Math.max(0,num(inp.motorForce))*clamp(num(inp.accelSkill,1),0,1),available(o.pack)/Math.max(1,u+Math.abs(num(inp.sideSpeed))));
 const rawDrive=clamp(desired,0,motorLimit);
 const response=clamp(num(inp.response,.066),.025,.4);
 o.demand=rawDrive>o.demand?o.demand+(rawDrive-o.demand)*(1-Math.exp(-dt/response)):rawDrive;
 o.demand=Math.min(o.demand,motorLimit);
 const traction=Math.min(o.demand,limitR);
 const brakeRequest=Math.min(Math.max(0,-desired),Math.max(0,num(inp.brakeForce,1250))*clamp(num(inp.brakeSkill,1),0,1));
 const bias=clamp(clamp(fz/normal+.067,.58,.72)+num(inp.brakeBias),physics&&Math.abs(num(inp.brakeBias))>.08?.40:.50,physics&&Math.abs(num(inp.brakeBias))>.08?.90:.80);
 const brakeF=Math.min(limitF,brakeRequest*bias),brakeR=Math.min(limitR,brakeRequest*(1-bias));
 const fxF=-brakeF,fxR=traction-brakeR,actual=fxF+fxR;
 // Inverse of the stable player's lateral tanh tyre curve. The bot's
 // sideways collision drift is real; corner slip is an estimate from demand.
 const angle=(force,cap,stiff)=>Math.atanh(clamp(force/Math.max(1,cap),0,.96))/stiff;
 const drift=Math.abs(num(inp.sideSpeed)),stiff=clamp(num(inp.stiffness,1),.5,1.5);
 const remF=Math.sqrt(Math.max(0,frontCap*frontCap-fxF*fxF))*lat,remR=Math.sqrt(Math.max(0,rearCap*rearCap-fxR*fxR))*lat;
 const workF=tyreStep(o.front,dt,u,Math.min(12,drift+u*Math.tan(angle(fyF,remF,15*stiff))),Math.min(fyF,remF),fxF,-brakeRequest*bias,frontCap,num(inp.frontHeat,1),inp.compound,inp.frontPressure);
 const workR=tyreStep(o.rear,dt,u,Math.min(12,drift+u*Math.tan(angle(fyR,remR,20*stiff))),Math.min(fyR,remR),fxR,rawDrive-brakeRequest*(1-bias),rearCap,num(inp.rearHeat,1),inp.compound,inp.rearPressure);
 const motorWatts=traction*Math.max(0,speed);
 advance(o.pack,dt,motorWatts);o.motorWatts=motorWatts;o.steps++;
 const dragSafe=clamp(drag,-u*mass/dt,u*mass/dt),net=actual-dragSafe-grade;
 o.loadShift+=((physics?clamp(num(physics.cg,.225),.12,.55):.225)*net/L-o.loadShift)*(1-Math.exp(-dt*12));
 let next=speed+net/mass*dt;
 // A stationary bot cannot reverse by braking; a grade can cause rolling,
 // but the spline AI does not command reverse as a racing technique.
 if(goal>=0&&speed>=0&&next<0&&grade<=0)next=0;
 next=clamp(next,-2.6,35);
 return {speed:next,motorWatts,traction,brake:brakeF+brakeR,frontCap,rearCap,frontLong:fxF,rearLong:fxR,workF,workR};
}
// Local telemetry records the existing pack counters, never estimates Wh from SOC.
function energyRow(t,p){
 const round=v=>Math.round(v*1000)/1000;
 return [t,p.drawWh,p.mechanicalWh,p.lossWh,p.auxWh].map(round);
}
function energyLog(){return {version:1,samples:[],laps:[]}}
function energySample(log,t,p){
 if(!log||!Number.isFinite(t)||t<0)return false;
 const row=energyRow(t,p),last=log.samples.at(-1);
 if(!row.every(Number.isFinite)||last&&row[0]<last[0])return false;
 if(last&&row[0]===last[0]){
  // A lap-boundary observation cannot be changed by a same-time pause.
  if(log.laps.at(-1)?.[1]===row[0])return true;
  log.samples[log.samples.length-1]=row;return true;
 }
 if(log.samples.length>=1200)return false;
 log.samples.push(row);return true;
}
function energyMarkLap(log,n,t){
 const row=log?.samples.at(-1),last=log?.laps.at(-1);
 if(!row||!Number.isFinite(t)||Math.round(t*1000)/1000!==row[0]||!Number.isInteger(n)||n!==(last?.[0]||0)+1||row[0]<=(last?.[1]||0)||log.laps.length>=200)return false;
 log.laps.push([n,...row]);return true;
}
const isEnergyRow=row=>Array.isArray(row)&&row.length===5&&row.every(v=>Number.isFinite(v)&&v>=0)&&row[0]<=1200&&row.slice(1).every(v=>v<=10000)&&Math.abs(row[1]-row[2]-row[3]-row[4])<=.002000001;
function validEnergyLog(log){
 if(log?.version!==1||!Array.isArray(log.samples)||!log.samples.length||log.samples.length>1200||!Array.isArray(log.laps)||log.laps.length>200)return false;
 const s=log.samples;
 if(!s.every((r,i)=>isEnergyRow(r)&&(!i||r[0]>s[i-1][0]&&r.slice(1).every((v,j)=>v>=s[i-1][j+1]))))return false;
 if(s[0].some(v=>v!==0))return false;
 let at=0;
 return log.laps.every((l,i)=>{
  if(!Array.isArray(l)||l.length!==6||l[0]!==i+1||!isEnergyRow(l.slice(1))||l[1]<=(i?log.laps[i-1][1]:0))return false;
  while(at<s.length&&s[at][0]<l[1])at++;
  return at<s.length&&s[at].every((v,j)=>v===l[j+1]);
 });
}
function energyAt(samples,t){
 if(!samples?.length||!Number.isFinite(t)||t<samples[0][0])return null;
 let lo=0,hi=samples.length-1;
 while(lo<hi){const m=Math.ceil((lo+hi)/2);if(samples[m][0]<=t)lo=m;else hi=m-1}
 return samples[lo];
}
function energyView(log,selected='all'){
 if(!validEnergyLog(log))return null;
 const n=selected==='all'?0:Number(selected);
 if(!Number.isInteger(n)||n<0||n>log.laps.length+1)return null;
 const first=n>1?log.laps[n-2]?.slice(1):log.samples[0],last=n&&n<=log.laps.length?log.laps[n-1].slice(1):log.samples.at(-1);
 if(!first||!last||last[0]<first[0])return null;
 const diff=last.map((v,i)=>Math.round((v-first[i])*1000)/1000);
 return {start:first[0],end:last[0],duration:diff[0],draw:diff[1],traction:diff[2],loss:diff[3],aux:diff[4],complete:n>0&&n<=log.laps.length,laps:log.laps.length};
}
function snapshot(p,f,r){return [100*(1-f.wear),100*(1-r.wear),p.soc,p.voltage,p.current,p.temp].map(x=>Math.round(x*100)/100)}
root.EkartFidelity=Object.freeze({cfg,pack,ocv,resistance,maxCurrent,available,advance,wear,grip,tyreStep,setup,newTyre,opponent,opponentStep,START_SOC,START_REMAIN,snapshot,energyRow,energyLog,energySample,energyMarkLap,validEnergyLog,energyAt,energyView});
})(typeof window==='undefined'?globalThis:window);
