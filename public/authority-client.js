/** Transport client for the isolated authoritative relay. The production
 * game does not connect until a vetted endpoint and UI integration exist.
 */
(function(root){
'use strict';
const PROTOCOL='ekart-authority-v1',KEY='ekart-authority-tab-v1';
const clamp=(v,l,h)=>Math.max(l,Math.min(h,v));
const neutral=Object.freeze({gas:false,brake:false,steer:0,reverse:false});
const validToken=t=>typeof t==='string'&&/^[a-f0-9]{48}$/.test(t);
const validCode=c=>typeof c==='string'&&/^[A-F0-9]{8}$/.test(c);
function create(endpoint,{Socket=root.WebSocket,storage,now=()=>Date.now(),schedule=setTimeout,cancel=clearTimeout,maxRetries=8,requireReady=false}={}){
 const u=new URL(endpoint);if(!['wss:','ws:'].includes(u.protocol)||u.username||u.password||u.search||u.hash||u.pathname!=='/race-v1')throw Error('invalid relay endpoint');
 if(u.protocol==='ws:'&&!['127.0.0.1','localhost','[::1]'].includes(u.hostname))throw Error('public relay must use TLS');
 if(storage===undefined)try{storage=root.sessionStorage}catch{}
 const storageOwner=root.crypto?.randomUUID?.()??('client-'+Date.now()+'-'+Math.random().toString(36).slice(2));
 let displaced=false;
 let socket=null,generation=0,room=null,id=null,token=null,seq=0,connected=false,retries=0,retryTimer=null,manual=false,lastSend=-Infinity,history=[],latest=null,offset=0,connectStarted=null,connectRecovery=false;
 let readySupported=false,readySent=null,netSupported=false,pingSeq=0,pendingProbe=null,lastProbe=-Infinity,lastPong=null,rtt=null,rttJitter=0,arrivalJitter=0,interval=50,distinctRecv=0,missed=0,lastRemoteTarget=null;
 const listeners={};
 const emit=(key,...args)=>listeners[key]?.(...args);
 function remember(){if(!room||!validCode(room.code)||!validToken(token))return;try{storage?.setItem(KEY,JSON.stringify({endpoint:u.href,code:room.code,token,owner:storageOwner}))}catch{}}
 function saved(){try{const s=JSON.parse(storage?.getItem(KEY)||'null');return s&&s.endpoint===u.href&&validCode(s.code)&&validToken(s.token)?s:null}catch{return null}}
 function resetNetwork(){netSupported=false;pendingProbe=null;lastProbe=-Infinity;lastPong=null;rtt=null;rttJitter=0;arrivalJitter=0;interval=50;distinctRecv=0;missed=0;lastRemoteTarget=null;}
 function disconnect(){connectStarted=null;connected=false;readySupported=false;readySent=null;lastSend=-Infinity;history=[];latest=null;resetNetwork();emit('connection',false);}
 function send(type,value={}){
  if(socket?.readyState!==1)return false;
  try{socket.send(JSON.stringify({protocol:PROTOCOL,type,...value}));return true}catch{return false;}
 }
 function network(){
  const t=now(),fresh=connected&&latest&&Number.isFinite(t-distinctRecv),age=fresh?Math.max(0,Math.round(t-distinctRecv)):null;
  const recent=connected&&lastPong!==null&&t>=lastPong&&t-lastPong<=5000;
  const lag=Number.isFinite(latest?.lagMs)?Math.max(0,Math.round(latest.lagMs)):null;
  return {supported:netSupported,connected,rttMs:recent?Math.round(rtt):null,jitterMs:recent?Math.round(rttJitter):null,snapshotAgeMs:age,serverLagMs:lag,interpolationMs:netSupported?Math.round(clamp(2*interval+2*arrivalJitter,100,240)):100,missedProbes:missed};
 }
 function probe(t){
  if(!connected||!netSupported)return;
  if(pendingProbe){if(t-pendingProbe.at<4000)return;pendingProbe=null;missed++;}
  if(t-lastProbe<1000)return;
  const seq=pingSeq=(pingSeq+1)%0x7fffffff;
  if(send('ping',{seq})){pendingProbe={seq,at:t};lastProbe=t;}
 }
 function acceptPong(m){
  if(!netSupported||!pendingProbe||m.protocol!==PROTOCOL||m.seq!==pendingProbe.seq||!Number.isFinite(m.serverNow))return;
  const t=now(),sample=t-pendingProbe.at;pendingProbe=null;
  if(sample<0||sample>5000)return;
  if(rtt===null){rtt=sample;rttJitter=0;}else{rttJitter+=.25*(Math.abs(sample-rtt)-rttJitter);rtt+=.25*(sample-rtt);}
  lastPong=t;emit('network',network());
 }
 function accept(r){
  if(!r||r.protocol!==PROTOCOL||!validCode(r.code)||!Array.isArray(r.players)||r.players.length>6||!Number.isFinite(r.serverNow)||!Number.isSafeInteger(r.tick)||r.tick<0)return false;
  if(room&&room.code!==r.code)return false;
  if(latest&&(r.tick<latest.tick||r.serverNow<latest.serverNow))return false;
  const recv=now();
  if(latest&&r.serverNow>latest.serverNow&&netSupported){const gap=r.serverNow-latest.serverNow,arrive=recv-distinctRecv;
   if(gap<=1000&&arrive>=0&&arrive<=3000){const variation=clamp(Math.abs(arrive-gap),0,240);interval+=.18*(clamp(gap,25,120)-interval);arrivalJitter+=.25*(variation-arrivalJitter);}
  }
  if(!latest||r.serverNow>latest.serverNow){offset=r.serverNow-recv;distinctRecv=recv;}
  latest=r;room=r;
  if(history.at(-1)?.serverNow===r.serverNow)history[history.length-1]=r;
  else{history.push(r);if(history.length>8)history.shift();}
  const me=r.players.find(p=>p.id===id);if(me&&Number.isSafeInteger(me.ack))seq=Math.max(seq,me.ack+1);
  remember();probe(recv);emit('snapshot',r);return true;
 }
 function reconnectLater(){
  if(manual||retryTimer||!room||!validToken(token)||retries>=maxRetries){if(!manual)emit('error','Связь потеряна. Восстановите заезд.');return;}
  retryTimer=schedule(()=>{retryTimer=null;if(!manual)connect('reconnect',{code:room.code,token},true)},Math.min(4000,250*2**retries++));
 }
 // A definitive server rejection cannot be repaired by reconnecting to the
 // same room/token. Preserve an already-started race only as a frozen display;
 // never synthesize a final classification or keep an unusable token on reload.
 function terminalSession(message,wasReplaced=false){
  displaced=wasReplaced;manual=true;generation++;if(retryTimer)cancel(retryTimer);retryTimer=null;
  try{socket?.close()}catch{}socket=null;
  if(room?.startAt==null){room=id=null;}token=null;
  // Session storage can be shared by the old and new transport in the
  // same tab. In a duplicated tab it is an independent copy. Clear the
  // replaced owner's copy, but never erase a new transport's saved lease.
  try{const current=saved();if(!wasReplaced||!current?.owner||current.owner===storageOwner)storage?.removeItem(KEY)}catch{}
  disconnect();emit('terminal',message);emit('error',message);
 }
 function connect(type,data,recovery=false){
  if(!Socket)throw Error('WebSocket unavailable');
  if(retryTimer){cancel(retryTimer);retryTimer=null}
  const gen=++generation;manual=false;if(!recovery){displaced=false;retries=0;room=id=token=null;seq=0}
  disconnect();if(socket)try{socket.close()}catch{}
  socket=new Socket(u.href);
  const own=socket;connectStarted=now();connectRecovery=recovery;
  own.addEventListener('open',()=>{if(gen===generation){send(type,{...data,...(requireReady?{readyProtocol:'ready-v1'}:{})});if(Object.hasOwn(data,'ticket'))delete data.ticket;}});
  own.addEventListener('message',e=>{
   if(gen!==generation)return;
   let m;try{m=JSON.parse(typeof e.data==='string'?e.data:String(e.data))}catch{return}
   if(m.type==='session'){
    if(m.protocol!==PROTOCOL||!validToken(m.token)||typeof m.id!=='string')return;
    if(recovery&&id&&id!==m.id){emit('error','Сервер изменил участника.');leave();return;}
    id=m.id;token=m.token;seq=0;connectStarted=null;connected=true;retries=0;netSupported=Array.isArray(m.features)&&m.features.includes('net-v1');readySupported=Array.isArray(m.features)&&m.features.includes('ready-v1');readySent=null;
    if(!accept(m.room)){leave();return;}
    sendInput(neutral,true);emit('connection',true);emit('session',m.room,id);
   }else if(m.type==='snapshot'&&connected)accept(m.room);
   else if(m.type==='pong'&&connected)acceptPong(m);
   else if(m.type==='error'){
    const rawMessage=String(m.message||'Ошибка сервера'),message=String(root.KartatlasLanguage?.translateServerMessage(rawMessage)??rawMessage);
    if(!connected&&recovery&&(rawMessage==='room not found'||rawMessage==='unauthorized')){
     terminalSession(rawMessage==='room not found'?'Комната закрыта или срок её действия истёк.':'Сеанс больше недействителен.');return;
    }
    if(!connected&&!recovery){terminalSession(message);return;}
    emit('error',message);
   }
  });
  own.addEventListener('close',e=>{if(gen!==generation)return;
   if(e.code===4006){terminalSession('Комната закрыта или срок её действия истёк.');return;}
   if(e.code===4001){terminalSession('Этот участник восстановлен в другой вкладке.',true);return;}
   disconnect();
   reconnectLater();
  });
  own.addEventListener('error',()=>{if(gen===generation)emit('error','Соединение с сервером недоступно.')});
 }
 // The browser may retain an OPEN socket even if server snapshots cease.
 // Called by the game frame/visibility hook; no extra interval or background
 // work on a hidden tab. Recover only the existing token, never create/join twice.
 function healthCheck(){
  if(manual||!socket)return false;
  const t=now();
  const silent=connected&&latest&&t-distinctRecv>=4500;
  const stalled=!connected&&connectStarted!==null&&t-connectStarted>=10000;
  if(!silent&&!stalled)return false;
  if(stalled&&!connectRecovery){
   terminalSession('Сервер не подтвердил подключение. Повторите вручную.');return true;
  }
  generation++;const old=socket;socket=null;try{old.close()}catch{}
  disconnect();emit('error','Нет свежих данных сервера. Восстанавливаем соединение…');reconnectLater();return true;
 }
 function setReady(value){
  if(!requireReady||!readySupported||!connected||!room||room.startAt!=null||typeof value!=='boolean')return false;
  if(readySent===value)return true;
  if(!send('ready',{ready:value}))return false;
  readySent=value;return true;
 }
 function sendInput(input,force=false){
  if(!connected||!room?.startAt||!room.players.some(p=>p.id===id&&p.finishMs===null&&!p.withdrawn))return false;
  const t=now();if(t-distinctRecv>1500&&(input?.gas||input?.reverse||!input?.brake))return false;if(!force&&t-lastSend<45)return false;
  const steer=Number(input?.steer);if(!Number.isFinite(steer))return false;
  if(!send('input',{input:{seq:seq++,gas:!!input.gas,brake:!!input.brake,reverse:!!input.reverse,steer:Math.max(-1,Math.min(1,steer))}}))return false;
  lastSend=t;return true;
 }
 function leave(){
  if(connected)send('leave');
  manual=true;generation++;if(retryTimer)cancel(retryTimer);retryTimer=null;try{socket?.close()}catch{}socket=null;disconnect();room=id=token=null;
  try{const current=saved();if(!displaced||!current?.owner||current.owner===storageOwner)storage?.removeItem(KEY)}catch{}
 }
 function resume(){
  if(displaced)return false;
  const s=saved();if(!s)return false;
  room={code:s.code};token=s.token;id=null;connect('reconnect',{code:s.code,token:s.token},true);return true;
 }
 // Display interpolation from server snapshots only; never change server
 // physics, extrapolate into walls, or accept a client pose.
 function visualState(playerId,delay=70){return visualAt(playerId,now()+offset-delay);}
 function visualAt(playerId,target){
  if(!latest)return null;
  let a=history[0]??latest,b=a;
  for(let i=1;i<history.length;i++){a=history[i-1];b=history[i];if(target<=b.serverNow)break;}
  const f=b.serverNow>a.serverNow?Math.max(0,Math.min(1,(target-a.serverNow)/(b.serverNow-a.serverNow))):1;
  const l=a.players.find(p=>p.id===playerId)?.state,r=b.players.find(p=>p.id===playerId)?.state;
  if(!r)return null;if(!l)return {...r};
  const mix=(x,y)=>x+(y-x)*f,angle=l.a+Math.atan2(Math.sin(r.a-l.a),Math.cos(r.a-l.a))*f;
  return {...r,x:mix(l.x,r.x),z:mix(l.z,r.z),a:angle,v:mix(l.v,r.v),lateralSpeed:mix(l.lateralSpeed,r.lateralSpeed),yaw:mix(l.yaw,r.yaw),steer:mix(l.steer,r.steer),height:mix(l.height??0,r.height??0),progress:Number.isFinite(l.progress)&&Number.isFinite(r.progress)?mix(l.progress,r.progress):r.progress};
 }
 function positions(delay,withAudio=false){
  if(!latest)return [];
  const automatic=delay===undefined&&netSupported;
  let target=now()+offset-(delay??network().interpolationMs);
  if(automatic){target=Math.min(latest.serverNow,lastRemoteTarget===null?target:Math.max(lastRemoteTarget,target));lastRemoteTarget=target;}
  return latest.players.filter(p=>p.id!==id&&p.state&&p.finishMs===null&&!p.dnf).map(p=>{
   const r=visualAt(p.id,target)??p.state,pose=[r.x,r.z,r.a,0,r.height??0,p.slot,r.steer,Number.isFinite(r.progress)?r.progress*.18:0];
   if(withAudio)pose.audio={v:r.v,side:r.lateralSpeed,fresh:connected&&now()-distinctRecv<=650};return pose;
  });
 }
 return {get room(){return room},get id(){return id},get connected(){return connected},get state(){return latest?.players.find(p=>p.id===id)?.state??null},get hasSaved(){return !displaced&&!!saved()},canResume(code){const s=saved();return !displaced&&!!s&&s.code===code&&room?.code===code&&s.token===token;},get lastReceived(){return latest?distinctRecv:0},serverNow(){return now()+offset},visualState,network,healthCheck,
  listen(h){Object.assign(listeners,h)},create(nick,config,verified=null){connect('create',{nick,config,...(verified?{verified:true,ticket:verified}: {})})},join(nick,code,verified=null){connect('join',{nick,code:String(code).toUpperCase(),...(verified?{ticket:verified}:{})})},resume,start(){return connected&&send('start')},setReady,sendInput,positions,leave};
}
root.EkartAuthorityClient={PROTOCOL,create};
})(typeof window==='undefined'?globalThis:window);
