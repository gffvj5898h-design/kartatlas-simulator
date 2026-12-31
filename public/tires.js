(()=>{
'use strict';
const clamp=(x,lo=0,hi=1)=>Math.max(lo,Math.min(hi,x));
function smooth(a,b,v){const x=clamp((v-a)/(b-a));return x*x*(3-2*x)}
const lerp=(a,b,t)=>a+(b-a)*t;
function axle(weight,contact,alpha,side,long,cap,request,braking,speed){
 // Audible energy comes from relative contact-patch motion, not wheel RPM or steering input.
 const lateral=Math.abs(side),angle=Math.abs(alpha);
 const lateralLoad=Math.abs(contact)/Math.max(cap,1);
 const brakeOver=braking?clamp((Math.abs(request)-Math.abs(long))/Math.max(cap,1)):0;
 const slip=Math.hypot(lateral,speed*.32*brakeOver);
 const work=0.56*lateralLoad+0.44*smooth(.06,.27,angle);
 const brush=smooth(.13,1.35,slip)*smooth(.10,.82,work+brakeOver*.25);
 // Slick kart tires on sealed floor sing under contact-patch load before full breakaway.
 // Lateral slip velocity AND measured lateral load are necessary; steering angle alone cannot sing.
 const loaded=smooth(.28,1.32,slip)*smooth(.35,.91,lateralLoad+brakeOver*.61);
 const breakaway=smooth(.62,2.35,slip)*smooth(.075,.26,angle+brakeOver*.24);
 const sing=Math.max(.87*loaded,breakaway);
 return [brush*weight,sing*Math.sqrt(weight),Math.sign(side)*brush*weight];
}
function thermalVoice(temp){
 // In-game compound response: cold tread and overheated tread are more prone to squeal;
 // normal 46–68 °C is neutral. This is a bounded acoustic approximation, not measured tire SPL.
 if(!Number.isFinite(temp))return 1;
 return 1+.22*(1-smooth(22,46,temp))+.32*smooth(68,96,temp);
}
function mixTargets(speed,f,r,grip,steer,temps){
 const moving=smooth(.60,4.0,speed),speedMix=smooth(2,13,speed);
 const scrub=clamp(.65*Math.max(f[0],r[0])+.42*(f[0]+r[0]));
 const breakaway=clamp(.67*Math.max(f[1],r[1])+.35*(f[1]+r[1]));
 const surface=clamp(grip/100,.55,1);
 // Whistle grows with road speed even for an identical measured contact patch.
 // Axle temperatures affect only that axle's contribution, never create slip by themselves.
 const velocityVoice=.72+.93*smooth(2,15,speed);
 const singSum=f[1]+r[1];
 const thermal=singSum>0?(f[1]*thermalVoice(temps?.frontTemp)+r[1]*thermalVoice(temps?.rearTemp))/singSum:1;
 const voice=velocityVoice*thermal;
 const whistle=p=>clamp(p*voice,0,.98);
 if(Number.isFinite(steer)){
  // Kirov: steering is road-wheel angle in radians, speed in m/s.
  // Keep the response progressive as available steering lock falls at speed.
  const pace=speed/(speed+8);
  const angle=Math.abs(steer);
  const turn=angle/(angle+.055+.21/(1+speed*speed/24));
  const intensity=smooth(1.1,5.5,speed)*(.20+1.24*pace);
  // Preserve genuine slides and brake lock even with the wheels straight.
  const slide=smooth(.28,.95,breakaway);
  const load=clamp(.10+.96*turn+.44*slide);
  const edge=whistle(.72*breakaway**1.12*intensity*load);
  return {
   roll:(.009+.064*pace)*moving*(1-.35*scrub),
   brush:.54*scrub**1.25*intensity*(.21+.87*turn+.20*slide),
   edge,texture:.31*edge*scrub*(.54+.71*turn),
   rollHz:175+385*pace,
   brushHz:350+490*pace+255*turn+112*scrub+135*(1-surface),
   edgeHz:1620+1240*pace+610*turn-170*slide+230*smooth(4,16,speed),
   rubberRate:clamp(.785+.35*pace+.158*turn-.048*slide,.83,1.16),
   pan:clamp((f[2]+r[2])*.23,-.27,.27)
  };
 }
 return {
  roll:(.020+.057*speedMix)*moving*(1-.38*scrub),
  brush:.54*scrub**1.25*moving,
  edge:whistle(.72*breakaway**1.12*moving),
  texture:clamp(.26*scrub*breakaway*moving*voice,0,.38),
  rollHz:lerp(220,430,speedMix),
  brushHz:lerp(470,760,speedMix)+scrub*210+135*(1-surface),
  edgeHz:lerp(2110,2730,speedMix)-250*breakaway+180*smooth(4,16,speed),
  rubberRate:clamp(.89+.22*speedMix-.06*breakaway,.86,1.13),
  pan:clamp((f[2]+r[2])*.23,-.27,.27)
 };
}
function driveTargets({wheel=0,force=0,sport=false}={}){
 const speed=Math.abs(wheel), pull=clamp(Math.abs(force)/700);
 // Fixed reduction: pitch follows axle speed; controller/gear-mesh loudness follows load.
 // There is no idle, combustion layer, stepped shift or fake regeneration.
 const rolling=smooth(.38,9,speed);
 const spin=smooth(.10,3.8,speed);
 const fundamental=92+speed*(sport?37:34);
 return {
  pitch:[fundamental,1.98*fundamental,Math.min(2800,1.40*fundamental+445)],
  gain:[spin*(.017+.102*pull)*(.42+.58*rolling),
        spin*(.003+.041*pull**1.2)*rolling,
        spin*.024*pull**1.25*(.5+.5*rolling)]
 };
}
// Listener is the driver, irrespective of camera. Rival motor tones are
// procedural SFX, based on the observed signed wheel speed and world pose.
// We do not invent an RPM or throttle from a network packet.
function rivalTargets(listener,rival){
 if(!listener||!rival||rival.finished||rival.fresh===false||![listener.x,listener.z,listener.y,listener.a,listener.v,listener.side,rival.x,rival.z,rival.y,rival.a,rival.v,rival.side].every(Number.isFinite))return null;
 const dx=rival.x-listener.x,dz=rival.z-listener.z,dy=rival.y-listener.y;
 const horizontal=Math.hypot(dx,dz),distance=Math.hypot(horizontal,dy);
 const speed=Math.abs(rival.v);
 if(distance>=18||speed<.18)return null;
 const C=Math.cos,S=Math.sin,velocity=(v,side,a)=>[v*C(a)-side*S(a),v*S(a)+side*C(a)];
 const L=velocity(listener.v,listener.side,listener.a),R=velocity(rival.v,rival.side,rival.a);
 const norm=Math.max(distance,.6),nx=dx/norm,nz=dz/norm;
 // Modest Doppler in the actual game scale (speed of sound 343 m/s).
 const ratio=clamp((343+L[0]*nx+L[1]*nz)/(343+R[0]*nx+R[1]*nz),.88,1.12);
 const deck=1-smooth(.70,1.8,Math.abs(dy))*.82;
 const reach=(1-smooth(11,18,distance))*deck/(1+(distance/2.9)**2);
 const moving=smooth(.18,3.8,speed),spin=smooth(2,13,speed);
 const pitch=driveTargets({wheel:rival.v,sport:!!rival.sport}).pitch[0]*ratio;
 return {id:rival.id,pan:clamp((-S(listener.a)*dx+C(listener.a)*dz)/Math.max(horizontal,1),-.94,.94),
  pitch:[pitch,Math.min(2800,pitch*2.03)],gain:[reach*moving*(.044+.044*spin),reach*moving*(.006+.022*spin)],
  cutoff:clamp((2450-96*distance)*(.35+.65*deck),320,2450),distance};
}
function rivalMix(listener,rivals){
 return (Array.isArray(rivals)?rivals:[]).slice(0,6).map(r=>rivalTargets(listener,r)).filter(r=>r&&r.id!=null&&r.gain[0]>.00025)
  .sort((a,b)=>b.gain[0]-a.gain[0]||String(a.id).localeCompare(String(b.id))).slice(0,3);
}
function create(ac){
 const size=Math.round(ac.sampleRate*5.7);
 let seed=78643982;
 const random=()=>{seed^=seed<<13;seed^=seed>>>17;seed^=seed<<5;return ((seed>>>0)/4294967296)*2-1};
 const gen=(kind)=>{
  const clip=ac.createBuffer(1,size,ac.sampleRate),d=clip.getChannelData(0);
  let low=0,fast=0,pressure=.6,goal=.6,burst=0,remaining=0,prev=0;
  for(let i=0;i<size;i++){
   const n=random();
   low+=(n-low)*.042;fast+=(n-fast)*.32;
   if(--remaining<=0){
    remaining=Math.floor(ac.sampleRate*(.004+.021*(.5+.5*random())));
    goal=.45+.50*(.5+.5*random());
    burst=.21+.5*(.5+.5*random());
   }
   pressure+=(goal-pressure)*.015;burst*=.996;
   const rough=fast-low;
   const fade=Math.min(1,i/320,(size-1-i)/320);
   d[i]=fade*(kind===0? .91*low+.30*rough :
       kind===1? (rough*1.35+.32*low)*(.40+.69*pressure+.26*burst) :
       (.92*rough+.28*(n-prev))*(.36+.57*pressure+.45*burst));
   prev=n;
  }
  return clip;
 };
 const buffers=[gen(0),gen(1),gen(2)];
 const make=(buf,frequency,q,offset)=>{
  const source=ac.createBufferSource(),bp=ac.createBiquadFilter(),amp=ac.createGain();
  source.buffer=buf;source.loop=true;bp.type='bandpass';bp.frequency.value=frequency;bp.Q.value=q;
  amp.gain.value=0;source.connect(bp);bp.connect(amp);source.start(0,offset);
  return {source,bp,amp};
 };
 const layers=[make(buffers[0],320,.61,.13),make(buffers[1],630,.77,1.27),make(buffers[2],2450,.63,2.14),make(buffers[2],3850,.72,3.8)];
 // The two scrub/squeal channels switch to an isolated loop of real indoor kart tires.
 // CC0: qubodup, Go Kart Racing, 2013-05-28, https://freesound.org/people/qubodup/sounds/189622/
 // Keep broad noise as an offline fallback; its nonresonant filter cannot whistle like a kettle.
 let recordedRubber=false,disposed=false;
 const loadRecording=async()=>{
  if(typeof window.fetch!=='function'||typeof ac.decodeAudioData!=='function')return;
  try{
   const response=await window.fetch('./kart-rubber-squeal.mp3',{cache:'force-cache'});
   if(!response.ok)return;
   const clip=await ac.decodeAudioData(await response.arrayBuffer());
   if(disposed||!clip||clip.duration<2)return;
   const start=ac.currentTime+.015;
   for(let i=2;i<4;i++){
    const layer=layers[i],previousSource=layer.source,source=ac.createBufferSource();
    source.buffer=clip;source.loop=true;source.loopStart=.016;source.loopEnd=clip.duration-.016;
    source.playbackRate.value=i===2?1:1.027;
    // Smoothly replace the existing, much quieter fallback with the recorded rubber source.
    source.connect(layer.bp);source.start(start,i===2?.18:3.37);
    previousSource.stop(start+.032);layer.source=source;
   }
   recordedRubber=true;
  }catch{/* No playback dependency on the network or on an unsupported codec. */}
 };
 void loadRecording();
 const driveBus=ac.createBiquadFilter();driveBus.type='lowpass';driveBus.frequency.value=2400;driveBus.Q.value=.34;
 const motors=['triangle','sine','sine'].map((type,i)=>{
  const oscillator=ac.createOscillator(),amp=ac.createGain();
  oscillator.type=type;oscillator.frequency.value=[92,182,574][i];amp.gain.value=0;
  oscillator.connect(amp);amp.connect(driveBus);oscillator.start();return {oscillator,amp};
 });
 const lim=ac.createDynamicsCompressor(),pan=ac.createStereoPanner?.();
 lim.threshold.value=-16;lim.knee.value=9;lim.ratio.value=4.5;lim.attack.value=.005;lim.release.value=.10;
 const tireBus=ac.createGain(),out=ac.createGain();out.gain.value=.76;
 for(const layer of layers)layer.amp.connect(tireBus);
 if(pan){tireBus.connect(pan);pan.connect(lim)}else tireBus.connect(lim);
 driveBus.connect(lim);lim.connect(out);out.connect(ac.destination);
 // Three reusable spatial voices at most, allocated only once a moving rival
 // is audible. No audio sample fetch, per-frame node allocation or audio
 // processing in the simulation. All voices share the existing limiter.
 let rivalVoices=null;
 function buildRivalVoices(){
  return Array.from({length:3},()=>{
   const low=ac.createBiquadFilter(),spatial=ac.createStereoPanner?.();
   low.type='lowpass';low.frequency.value=1700;low.Q.value=.4;
   if(spatial){spatial.pan.value=0;low.connect(spatial);spatial.connect(lim)}else low.connect(lim);
   const tones=['triangle','sine'].map((type,i)=>{
    const node=ac.createOscillator(),amp=ac.createGain();node.type=type;
    node.frequency.value=i?200:100;amp.gain.value=0;node.connect(amp);amp.connect(low);node.start();return {node,amp};
   });
   return {id:null,low,spatial,tones};
  });
 }
 function clearRivals(t){
  if(!rivalVoices)return;
  for(const voice of rivalVoices){
   voice.id=null;
   for(const a of voice.tones){a.amp.gain.cancelScheduledValues(t);a.amp.gain.setTargetAtTime(0,t,.009);}
  }
 }
 function updateRivals(t,listener,rivals){
  const targets=rivalMix(listener,rivals);
  if(!rivalVoices&&!targets.length)return;
  if(!rivalVoices)rivalVoices=buildRivalVoices();
  // Preserve channel identity across nearest-rival order changes.
  const active=new Set(targets.map(r=>r.id));
  for(const voice of rivalVoices)if(voice.id!=null&&!active.has(voice.id)){
   voice.id=null;for(const s of voice.tones){s.amp.gain.cancelScheduledValues(t);s.amp.gain.setTargetAtTime(0,t,.018);}
  }
  for(const r of targets){
   const voice=rivalVoices.find(v=>v.id===r.id)??rivalVoices.find(v=>v.id===null);
   if(!voice)continue;const changed=voice.id!==r.id;voice.id=r.id;
   const start=changed?t+.025:t;
   voice.low.frequency.setTargetAtTime(r.cutoff,t,.10);
   voice.spatial?.pan.setTargetAtTime(r.pan,t,.070);
   for(let i=0;i<2;i++){
    const s=voice.tones[i];
    if(changed){s.amp.gain.cancelScheduledValues(t);s.amp.gain.setTargetAtTime(0,t,.006);}
    s.node.frequency.setTargetAtTime(r.pitch[i],t,.03);
    s.amp.gain.setTargetAtTime(r.gain[i],start,.055);
   }
  }
 }
 let next=0,previous=[0,0,0,0];
 function silence(){
  const t=ac.currentTime;
  for(const a of [...layers,...motors]){
   a.amp.gain.cancelScheduledValues(t);a.amp.gain.setTargetAtTime(0,t,.009);
  }
  clearRivals(t);
  for(const voice of voices){try{voice.node.stop()}catch{}}
  voices=[];next=0;previous.fill(0);
 }
 function update(ms,speed,front,rear,grip,drive,listener=null,rivals=null){
  if(disposed||ac.state!=='running'||ms<next)return;
  next=ms+24;
  const p=mixTargets(speed,front,rear,grip,drive?.steer,drive),t=ac.currentTime;
  const g=[p.roll,p.brush,p.edge,p.texture];
  // A real track recording carries its own nonperiodic resonance and gritty stick-slip.
  // Use broad EQ/subtle speed-dependent playback, never a swept narrow-band oscillator.
  if(!recordedRubber){g[2]*=.22;g[3]*=.32;}
  const f=[p.rollHz,p.brushHz,p.edgeHz,p.edgeHz*1.44+410];
  for(let i=0;i<4;i++){
   layers[i].bp.frequency.setTargetAtTime(f[i],t,.085);
   if(i>=2&&recordedRubber&&layers[i].source.playbackRate){
    layers[i].source.playbackRate.setTargetAtTime(p.rubberRate*(i===3?1.027:1),t,.095);
   }
   layers[i].amp.gain.setTargetAtTime(g[i],t,
      speed<.65?.018 : g[i]>previous[i]?(i===0?.065:.032):(i===0?.075:Number.isFinite(drive?.steer)?.058:.10));
  }
  const e=driveTargets(drive);
  for(let i=0;i<3;i++){
   motors[i].oscillator.frequency.setTargetAtTime(e.pitch[i],t,.045);
   motors[i].amp.gain.setTargetAtTime(e.gain[i],t,e.gain[i]<.006?.034:.061);
  }
  if(pan)pan.pan.setTargetAtTime(p.pan,t,.10);
  previous=g;
  updateRivals(t,listener,rivals);
 }
 let impactClip=null,lastImpact=-10,voices=[];
 function impact(closing,distance=0){
  const t=ac.currentTime;
  if(disposed||ac.state!=='running'||closing<.72||t-lastImpact<.105)return false;
  lastImpact=t;
  voices=voices.filter(node=>node.end>t);
  if(!impactClip){
   const rate=ac.sampleRate;
   impactClip=ac.createBuffer(1,Math.ceil(rate*.17),rate);
   const v=impactClip.getChannelData(0);
   let bump=0,rough=0;
   for(let i=0;i<v.length;i++){
    const u=i/rate,n=random();bump+=(n-bump)*.12;rough+=(n-rough)*.34;
    v[i]=Math.min(1,u/.0017)*(.9*bump*Math.exp(-u*53)+.61*(n-rough)*Math.exp(-u*83)+
      .31*Math.sin(2*Math.PI*114*u)*Math.exp(-u*36)+.18*Math.sin(2*Math.PI*226*u)*Math.exp(-u*71));
   }
  }
  const node=ac.createBufferSource(),amp=ac.createGain(),low=ac.createBiquadFilter();
  const level=clamp(closing/6,.14,1),dist=clamp(distance/11);
  node.buffer=impactClip;node.playbackRate.value=.87+.19*level;
  low.type='lowpass';low.frequency.value=(760+1450*level)*(1-.55*dist);low.Q.value=.58;
  amp.gain.value=(.29+.79*level)*(1-.91*dist);
  node.connect(low);low.connect(amp);amp.connect(lim);node.start();
  voices.push({node,end:t+.22});
  if(voices.length>3){try{voices.shift().node.stop()}catch{}}
  node.onended=()=>{node.disconnect();low.disconnect();amp.disconnect()};
  return true;
 }
 // Idempotent fail-closed disposal. Do not close the shared music AudioContext.
 function dispose(){
  if(disposed)return;disposed=true;
  try{out.disconnect()}catch{}
  for(const l of layers){try{l.source.stop()}catch{}try{l.source.disconnect()}catch{}}
  for(const m of motors){try{m.oscillator.stop()}catch{}try{m.oscillator.disconnect()}catch{}}
  for(const r of rivalVoices??[])for(const tone of r.tones){try{tone.node.stop()}catch{}try{tone.node.disconnect()}catch{}}
  for(const voice of voices){try{voice.node.stop()}catch{}try{voice.node.disconnect()}catch{}}voices=[];
 }
 return {ac,update,silence,impact,dispose};
}
window.EkartRubber={create,axle,mixTargets,driveTargets,rivalTargets,rivalMix};
})();
