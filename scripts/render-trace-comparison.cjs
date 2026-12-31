const fs=require('fs'),vm=require('vm'),{createCanvas}=require('@napi-rs/canvas');
(async()=>{
const {createKart,getTrack,DT}=await import('../relay/kirov-physics.mjs');
const sandbox={window:{}};vm.runInNewContext(fs.readFileSync('public/sectors.js','utf8'),sandbox);
const S=sandbox.window.EkartSectors,q=getTrack('kirov'),p=q.at(0),kart=createKart({x:p[0],z:p[1],a:q.theta(0),p:0,dir:1},6,q,null);
const l=S.begin(q.route,1,0),clamp=(v,a,b)=>Math.max(a,Math.min(b,v)),diff=a=>Math.atan2(Math.sin(a),Math.cos(a));let s=kart.snapshot(),input={},steps=0,times=[],rows=[];
const record=t=>rows.push([Math.round(t*1000)/1000,s.x,s.z,Math.hypot(s.v,s.lateralSpeed??0)*3.6,input.gas?100:0,input.brake?100:0,0,Math.floor(s.progress/q.N)+1,0]);record(0);
for(;steps<180*240&&s.progress<q.N*3;steps++){
 if(steps%9===0){const idx=s.progress+Math.round((1.9+Math.max(0,s.v)*.18)/.18),base=q.at(idx),heading=q.theta(idx);
  const offset=s.progress>q.N*2?.32*Math.sin((s.progress/q.N-2)*Math.PI*2):0;
  const target=[base[0]-Math.sin(heading)*offset,base[1]+Math.cos(heading)*offset],dist=Math.hypot(target[0]-s.x,target[1]-s.z),err=diff(Math.atan2(target[1]-s.z,target[0]-s.x)-s.a),turn=Math.atan(2*1.05*Math.sin(err)/Math.max(1,dist)),gain=1/(1+.012*Math.max(0,Math.abs(s.v)-4)**2),command=clamp(turn/(.51*gain),-1,1);
  const slower=s.progress>q.N*2.35&&s.progress<q.N*2.44;
  input={steer:Math.sign(command)*(-.68+Math.sqrt(.68**2+1.28*Math.abs(command)))/.64,gas:s.v<(slower?2.8:3.7),brake:s.v>(slower?3.2:4.1),reverse:false};}
 kart.step(input);kart.locate();s=kart.snapshot();const t=(steps+1)*DT;S.tick(l,t,s.progress,0);
 let cross=false;if(s.progress>=(times.length+1)*q.N){times.push(t);cross=true}
 if((steps+1)%6===0||cross)record(t);
}
if(s.wallImpacts||times.length!==3)throw Error('control test failed '+JSON.stringify({wall:s.wallImpacts,times}));
const d=S.compareTraces(l,rows,3,2);if(!d)throw Error('no real comparison');
const html=fs.readFileSync('public/index.html','utf8'),code=html.slice(html.indexOf('function line(ctx,r,'),html.indexOf('function buildGraph(){'));
const w=740,h=550,render=()=>{const back=createCanvas(w,h),g=back.getContext('2d');g.fillStyle='#0b1520';g.fillRect(0,0,w,h);return {back,g,w,h,dpr:1}};
const ctx={bitmap:render,map:{},shown:{track:'kirov',sectorLog:l},route:q.route,window:{EkartSectors:S},by:()=>({open:false}),rows:rows.filter(p=>p[7]===3),comparedTrace:null,xy:[],brakeColor:'#ff7679',speedColor:'#78d9ff'};
vm.runInNewContext(code,ctx);
const original=vm.runInNewContext('buildMap().back',ctx);ctx.comparedTrace=d;const overlay=vm.runInNewContext('buildMap().back',ctx);
const sheet=createCanvas(1520,730),g=sheet.getContext('2d');g.fillStyle='#101c28';g.fillRect(0,0,1520,730);g.fillStyle='#fff';g.font='bold 30px sans-serif';g.fillText('Е-КАРТ · сравнение двух записанных кругов',20,39);
g.font='bold 22px sans-serif';g.fillText('До: только круг 3',20,78);g.fillText('После: круг 3 и эталон 2',770,78);g.drawImage(original,20,90);g.drawImage(overlay,770,90);
g.font='20px sans-serif';g.fillStyle='#f4d27c';g.fillText('Эталон',770,669);g.fillStyle='#ce9bff';g.fillText('Тормоз эталона',880,669);g.fillStyle='#78d9ff';g.fillText('Круг 3',1080,669);g.fillStyle='#ff7679';g.fillText('Тормоз круга 3',1170,669);
g.fillStyle='#a8bdca';g.font='18px sans-serif';g.fillText('Реальный прогон игровой модели · не замеры реального карта',20,669);g.fillText('Круг 3: '+d.seconds.toFixed(3)+' с  /  круг 2: '+d.referenceSeconds.toFixed(3)+' с  ·  Δ '+d.delta.toFixed(3)+' с',770,701);
fs.writeFileSync(process.argv[2] || '/tmp/ekart-trace-comparison.png',sheet.toBuffer('image/png'));
console.log(JSON.stringify({times,delta:d.delta,paths:[d.current.stats.distance,d.prior.stats.distance],wallImpacts:s.wallImpacts,segments:[d.current.segments.length,d.prior.segments.length]}));
})();
