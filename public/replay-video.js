/* Actual completed-lap capture and local, silent canvas video export. No server upload. */
(function(root){
 'use strict';
 const finite=Number.isFinite,clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
 function lapRecorder(limit=36001){
  let current=[],overflow=false,best=null,fastest=Infinity,cleanBest=null,cleanFastest=Infinity,firstCut=null;
  function add(row){
   if(!Array.isArray(row)||!finite(row[0])||overflow)return;
   const last=current.at(-1);
   if(!last&&firstCut===null&&finite(row[12]))firstCut=row[12];
   if(last&&row[0]<last[0])return;
   if(last&&row[0]===last[0])current[current.length-1]=row;
   else if(current.length<limit)current.push(row);else {current=[];overflow=true;}
  }
  function complete(seconds,lap,end,eligibility=null){
   add(end);
   const dirty=firstCut===null||!finite(end[12])?null:firstCut!==end[12];
   const completeCapture=!overflow&&current.length>1&&finite(seconds)&&seconds>0&&Math.abs(current.at(-1)[0]-current[0][0]-seconds)<.04;
   // Keep the historical fastest completed result AND the fastest clean flying
   // result independently. If the true fastest capture overflowed, never offer
   // a slower recorded clip under the faster category's name.
   const cleanFlying=eligibility?.flying===true&&eligibility?.valid===true&&dirty===false;
   const record=()=>({seconds,lap,rows:current.slice(),dirty:!!dirty,cleanFlying,standing:eligibility?.flying===false,reason:dirty?'return':eligibility?.reason??null});
   if(finite(seconds)&&seconds>0&&seconds<fastest){fastest=seconds;best=completeCapture?record():null;}
   if(cleanFlying&&finite(seconds)&&seconds>0&&seconds<cleanFastest){cleanFastest=seconds;cleanBest=completeCapture?record():null;}
   const next=end.slice();next[9]=0;next[13]=lap;if(end.pack)next.pack=end.pack;if(end.chassisPose)next.chassisPose=end.chassisPose;if(end.soloBotPose)next.soloBotPose=end.soloBotPose;
   current=[next];firstCut=finite(end[12])?end[12]:null;overflow=false;
   return best;
  }
  return {add,complete,best:()=>best,bestClean:()=>cleanBest,choices(){return {primary:cleanBest??best,alternate:cleanBest&&best&&best.lap!==cleanBest.lap?best:null}},reset(){current=[];overflow=false;best=null;fastest=Infinity;cleanBest=null;cleanFastest=Infinity;firstCut=null}};
 }
 function telemetry(a,b,u){
  const lerp=i=>finite(a[i])&&finite(b[i])?a[i]+(b[i]-a[i])*u:null;
  const discrete=i=>finite((u<.999?a:b)[i])?(u<.999?a:b)[i]:null;
  const speed=lerp(5),side=lerp(6);
  return {speed:speed===null||side===null?null:Math.hypot(speed,side)*3.6,gas:discrete(19),brake:finite(discrete(20))?discrete(20):discrete(10),steering:lerp(4)===null?null:lerp(4)*180/Math.PI,front:lerp(14),rear:lerp(15),soc:lerp(16),kw:lerp(18)===null?null:lerp(18)/1000};
 }
 function speedGraph(rows,points=120){
  if(!rows?.length)return [];
  const start=rows[0][0],duration=rows.at(-1)[0]-start,result=[];
  for(let i=0,j=0;i<points;i++){
   const time=start+duration*i/(points-1);while(j+1<rows.length&&rows[j+1][0]<=time)j++;
   const a=rows[j],b=rows[Math.min(j+1,rows.length-1)],u=a===b?0:clamp((time-a[0])/(b[0]-a[0]),0,1);
   result.push(telemetry(a,b,u).speed);
  }
  return result;
 }
 function formatClock(t){const ms=Math.max(0,Math.round(t*1000));return Math.floor(ms/60000)+':'+String(Math.floor(ms/1000)%60).padStart(2,'0')+'.'+String(ms%1000).padStart(3,'0')}
 const val=(v,n=0)=>finite(v)?v.toFixed(n):'—';
 function drawPanel(c,x,y,width,height,data,graph,cursor,duration,label){
  c.save();c.translate(x,y);c.scale(width/680,height/158);c.fillStyle='rgba(6,15,24,.87)';c.fillRect(0,0,680,158);c.fillStyle='#47e5df';c.fillRect(0,0,4,158);
  c.font='700 18px system-ui, sans-serif';c.fillStyle='#91e9e9';c.fillText(label,16,24);c.textAlign='right';c.fillStyle='#fff';c.fillText(formatClock(cursor)+' / '+formatClock(duration),664,24);c.textAlign='left';
  c.font='800 44px system-ui, sans-serif';c.fillStyle='#fff';c.fillText(val(data.speed),16,75);c.font='600 15px system-ui,sans-serif';c.fillStyle='#a8bac7';c.fillText('км/ч',16,96);
  function bar(label,value,color,y){c.font='700 15px system-ui,sans-serif';c.fillStyle='#e2f0f3';c.fillText(label,138,y);c.fillStyle='#263a49';c.fillRect(215,y-11,126,12);if(finite(value)){c.fillStyle=color;c.fillRect(215,y-11,126*clamp(value,0,1),12);}c.fillStyle='#e2f0f3';c.fillText(finite(value)?Math.round(value*100)+'%':'—',348,y);}
  bar('ГАЗ',data.gas,'#44e68d',51);bar('ТОРМОЗ',data.brake,'#ff746d',72);
  c.font='600 15px system-ui,sans-serif';c.fillStyle='#cbe4ed';c.fillText('Руль '+val(data.steering,1)+'°',138,96);c.fillText('Мощн. '+val(data.kw,1)+' кВт',268,96);
  c.fillStyle='#46e5dc';c.fillText('АКБ '+val(data.soc,1)+'%',456,51);c.fillStyle='#f9c874';c.fillText('Шины °C   П '+val(data.front)+' / З '+val(data.rear),456,74);
  const gx=16,gy=114,gw=648,gh=27,peak=Math.max(60,...graph.filter(finite));c.strokeStyle='#213845';c.strokeRect(gx,gy,gw,gh);c.beginPath();let started=false;
  for(let i=0;i<graph.length;i++){if(!finite(graph[i])){started=false;continue}const px=gx+gw*i/Math.max(1,graph.length-1),py=gy+gh-gh*clamp(graph[i]/peak,0,1);if(started)c.lineTo(px,py);else c.moveTo(px,py);started=true;}
  c.strokeStyle='#63dadf';c.lineWidth=2;c.stroke();c.fillStyle='#fff';c.fillRect(gx+gw*clamp(duration?cursor/duration:0,0,1),gy,2,gh);c.restore();
 }
 // Independent wall clock: a slow GPU drops frames, not seconds of lap time.
 function exportClock(duration,fps=30){
  const interval=1000/fps;let start=null,last=null,next=null,frames=0;
  return {begin(now){start=now;last=now;next=now+interval;frames=1;},
   position(now){return start===null?0:clamp((now-start)/1000,0,duration)},
   sample(now){if(start===null)return {draw:true,interrupted:false};
    const elapsed=now-last,position=this.position(now);
    if(elapsed>1500)return {draw:false,interrupted:true};
    if(position<duration&&now+1<next)return {draw:false,interrupted:false};
    // Keep the 30 Hz phase anchored to the start, not the most recent
    // display refresh. Skip missed slots (never encode catch-up bursts).
    next=start+(Math.floor((now-start+1)/interval)+1)*interval;
    last=now;frames++;return {draw:true,interrupted:false};},
   count:()=>frames};
 }
 // Advertised support is not sufficient: iOS and desktop implementations
 // may accept a codec but reject captureStream, bitrate, or start(). Try the
 // next supported container before giving up, retaining one silent stream.
 function mimeCandidates(MR,format='720'){
  const choices=[String(format)==='1080'?'video/mp4;codecs=avc1.420028':'video/mp4;codecs=avc1.42001f','video/mp4','video/webm;codecs=vp8','video/webm'];
  if(typeof MR?.isTypeSupported!=='function')return [];
  return choices.filter(t=>{try{return MR.isTypeSupported(t)}catch{return false}});
 }
 function preferredMime(MR,format='720'){return mimeCandidates(MR,format)[0]||'';}
 function startRecording(canvas,MR=globalThis.MediaRecorder,BlobType=globalThis.Blob,handlers={},options={}){
  if(!MR||typeof canvas.captureStream!=='function')throw Error('Запись видео не поддерживается этим браузером');
  const stream=canvas.captureStream(30),tracks=stream.getTracks(),videoTracks=stream.getVideoTracks();
  let released=false,settled=false,stopTimer=null,recorder=null,requestedMime='',chunks=[],bytes=0;
  const clear=()=>{if(stopTimer!==null){clearTimeout(stopTimer);stopTimer=null}};
  const release=()=>{if(released)return;released=true;clear();for(const t of tracks)try{t.stop()}catch{}};
  const detach=r=>{r.ondataavailable=null;r.onerror=null;r.onstop=null};
  function finalize(error=null,discard=false){
   if(settled)return;settled=true;clear();
   const r=recorder;if(r){detach(r);if(r.state!=='inactive')try{r.stop()}catch{}}
   release();
   if(discard)return;
   if(error){handlers.error?.(error);return}
   // A recorder's real output may differ from its requested MIME; never
   // label a WebM as MP4. Prefer a reported actual chunk/recorder container.
   const types=[chunks.find(c=>c.type)?.type,r?.mimeType,requestedMime];
   const type=types.find(t=>/^video\/(mp4|webm)(?:;|$)/i.test(t||''));
   if(!type){handlers.error?.(Error('Не удалось определить формат видео'));return}
   const blob=new BlobType(chunks,{type});if(blob.size)handlers.done?.(blob,/^video\/mp4/i.test(type)?'mp4':'webm');else handlers.error?.(Error('Видеофайл пуст'));
  }
  if(!videoTracks.length){release();throw Error('Браузер не создал видеопоток')}
  const bitrate=options.bitrate||6000000,attempts=mimeCandidates(MR,options.format).map(mime=>({mime,params:{mimeType:mime,videoBitsPerSecond:bitrate}}));
  attempts.push({mime:'',params:{videoBitsPerSecond:bitrate}},{mime:'',params:null});
  let lastError;
  for(const {mime,params} of attempts){
   let candidate;
   try{
    candidate=params===null?new MR(stream):new MR(stream,params);
    recorder=candidate;requestedMime=mime;chunks=[];bytes=0;
    candidate.ondataavailable=e=>{if(settled||recorder!==candidate||!e.data?.size)return;bytes+=e.data.size;if(bytes>320*1024*1024){finalize(Error('Слишком большой видеофайл. Выберите 720p или лучший круг.'));return}chunks.push(e.data)};
    candidate.onerror=e=>{if(recorder===candidate)finalize(e.error||Error('Не удалось записать видео'))};
    candidate.onstop=()=>{if(recorder===candidate)finalize()};
    candidate.start(500);break;
   }catch(e){lastError=e;if(candidate){detach(candidate);if(candidate.state!=='inactive')try{candidate.stop()}catch{}}recorder=null;}
  }
  if(!recorder){release();throw lastError||Error('Не удалось начать запись видео')}
  return {
   stop(){if(settled||stopTimer!==null)return;
    // Some mobile implementations never send stop/data after interruption.
    // Timeout is explicitly a failure, never a successful truncated clip.
    stopTimer=setTimeout(()=>finalize(Error('Браузер не завершил сохранение видео. Повторите запись.')),10000);
    try{if(recorder.state!=='inactive')recorder.stop()}catch(e){finalize(e)}
   },
   cancel(){finalize(null,true)},
   frame(){if(!settled)try{videoTracks[0]?.requestFrame?.()}catch{}}
  };
 }
 root.EkartReplayVideo={lapRecorder,telemetry,speedGraph,formatClock,drawPanel,exportClock,preferredMime,startRecording};
})(typeof window==='undefined'?globalThis:window);
