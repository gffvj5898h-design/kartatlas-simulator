/* Private integration with the dedicated authority relay. Offline physics
 * and the existing HTTP beta are unchanged when this endpoint is unset. */
let authoritySavedResult='',authoritySaveMessage='',authorityVerifiedEnabled=false;
let authorityClient=null,authorityRace=false,authorityConnecting=false,authorityPaint='',authorityLastLap=-1;
const authorityEl=id=>document.getElementById(id);
const authorityUiVersion=(()=>{try{const v=new URL(document.currentScript.src).searchParams.get('v');return /^\d{1,5}$/.test(v)?v:null;}catch{return null;}})();
let authorityRoutePending=false,authorityTerminalMessage='';
// Construct an invitation exclusively from the validated room/course, never
// from arbitrary server-supplied URLs or the private reconnect token.
// The public demo supports only its neutral demonstration course. Never
// navigate or create a shareable invitation to a removed venue.
function authorityDemoCourse(c){return c?.track==='kirov'&&c?.layout_revision==='legacy';}
function authorityRoomURL(origin,room,version=authorityUiVersion){
 const c=room?.config,code=room?.code;
 if(!authorityDemoCourse(c)||typeof code!=='string'||!/^[A-F0-9]{8}$/.test(code))return null;
 const u=new URL('/go',origin);
 u.searchParams.set('track','kirov');
 u.searchParams.set('authorityRoom',code);
 if(c.identity==='verified-v1')u.searchParams.set('verified','1');
 if(typeof version==='string'&&/^\d{1,5}$/.test(version))u.searchParams.set('v',version);
 return u;
}
function authorityCourseMatches(room){return authorityDemoCourse(room?.config)&&onlineTrack()==='kirov'&&onlineRevision()==='legacy';}
function ensureAuthorityCourse(room){
 if(authorityCourseMatches(room))return true;
 if(authorityRoutePending)return false;
 const target=authorityRoomURL(location.origin,room);
 if(!target){authorityStatus('Неизвестная конфигурация комнаты. Заезд не запущен.');return false;}
 if(!authorityClient?.connected||!authorityClient.canResume?.(room.code)){
  authorityStatus('Трасса комнаты другая. Не удалось сохранить сеанс: выйдите и откройте ссылку приглашения на нужной трассе.');return false;
 }
 // accept() has already persisted the exact same room/token in sessionStorage.
 // Same-origin navigation keeps it in this tab; setupAuthority resumes rather
 // than joins again. No token in URL, no second slot, no explicit leave.
 authorityRoutePending=true;authorityStatus('Загружаем трассу комнаты…');
 try{location.replace(target.href);}catch{authorityRoutePending=false;authorityStatus('Не удалось открыть трассу комнаты. Выйдите и откройте приглашение.');}
 return false;
}

function authorityContext(){
 return !!(authorityClient&&(authorityClient.room||authorityConnecting||(authorityClient.hasSaved&&!window.EkartOnline?.hasSaved)));
}
function authorityHumanError(message){
 if(/verified ticket required|expired, replayed or mismatched verified ticket|invalid verified ticket/.test(message))return 'Требуется проверенный профиль. Отметьте проверенную гонку, войдите в профиль и повторите.';
 if(/verified profile required or already in room/.test(message))return 'Этот профиль уже участвует в комнате. Используйте другую вкладку для восстановления или другой профиль.';
 if(/verified report queue is full/.test(message))return 'Очередь протоколов заполнена. Проверенная гонка временно недоступна.';
 if(/drivers are not ready/.test(message))return 'Дождитесь загрузки трассы у всех участников.';
 if(/room not found/.test(message))return 'Комната уже закрыта или не найдена. Проверьте код приглашения.';
 if(/verified racing is not configured/.test(message))return 'Сервер проверенных гонок пока не настроен.';
 if(/ticket only for verified room/.test(message))return 'Это гостевая комната. Снимите отметку проверенной гонки.';
 return message;
}
function authorityStatus(message){
 const el=authorityEl('authorityStatus');if(el&&el.textContent!==message)el.textContent=message;
}
function paintAuthorityNetwork(room=authorityClient?.room){
 const el=authorityEl('authorityNet');if(!el)return;
 el.hidden=!room?.code;if(el.hidden)return;
 const n=authorityClient?.network?.(),fmt=x=>x==null?'—':x+' мс';
 if(!n?.connected){el.textContent='Связь: переподключение…';el.dataset.quality='poor';return;}
 if(!n.supported){el.textContent='Связь: сервер без замера пинга · снимок '+fmt(n.snapshotAgeMs);el.dataset.quality='neutral';return;}
 const poor=(n.rttMs??0)>180||(n.jitterMs??0)>50||(n.snapshotAgeMs??0)>350||(n.serverLagMs??0)>150;
 const text='Связь: пинг '+fmt(n.rttMs)+' · разброс '+fmt(n.jitterMs)+' · снимок '+fmt(n.snapshotAgeMs)+' · очередь сервера '+fmt(n.serverLagMs)+' · буфер '+n.interpolationMs+' мс';
 if(el.textContent!==text)el.textContent=text;el.dataset.quality=poor?'poor':n.rttMs==null?'neutral':'good';
}
// Along-route distance, using the actual game centreline (including grade).
// Progress is a server index and may be negative on the starting grid.
function makeAuthorityRouteDistance(points,direction){
 const n=points.length,acc=new Float64Array(n+1),at=p=>points[((p*direction)%n+n)%n];
 for(let i=1;i<=n;i++){const a=at(i-1),b=at(i);acc[i]=acc[i-1]+Math.hypot(b[0]-a[0],b[1]-a[1],(b[2]??0)-(a[2]??0));}
 return function(p){
  if(!Number.isFinite(p)||!n)return null;
  const laps=Math.floor(p/n),remainder=p-laps*n,i=Math.floor(remainder),f=remainder-i;
  return laps*acc[n]+acc[i]+(acc[Math.min(n,i+1)]-acc[i])*f;
 };
}
function authorityGapStatus(room,id,network,distance){
 if(!room?.players||!network?.connected||(network.snapshotAgeMs??Infinity)>350||(network.serverLagMs??Infinity)>250)return 'Разрывы · нет свежих данных';
 const active=room.players.filter(p=>!p.dnf&&p.state&&Number.isFinite(p.state.progress)&&Number.isInteger(p.place)).sort((a,b)=>a.place-b.place);
 const i=active.findIndex(p=>p.id===id);if(i<0||active.length<2)return '';
 const me=distance(active[i].state.progress);if(me==null)return '';
 const fmt=n=>'≈'+(n<10?n.toFixed(1).replace('.',','):Math.round(n))+' м';
 const gap=p=>Math.max(0,Math.abs(distance(p.state.progress)-me));
 return i===0?'Лидер · за вами '+fmt(gap(active[1])):'До лидера '+fmt(gap(active[0]))+(i>1?' · до следующего '+fmt(gap(active[i-1])):'');
}
let authorityGapRoute=null,authorityGapDir=null,authorityGapDistance=null;
function paintAuthorityGap(){
 const el=authorityEl('authorityGap');if(!el)return;
 if(!authorityRace||state!=='go'){el.hidden=true;return;}
 if(authorityGapRoute!==route||authorityGapDir!==dir){authorityGapRoute=route;authorityGapDir=dir;authorityGapDistance=makeAuthorityRouteDistance(route,dir);}
 const text=authorityGapStatus(authorityClient?.room,authorityClient?.id,authorityClient?.network?.(),authorityGapDistance);
 el.hidden=!text;if(el.textContent!==text)el.textContent=text;
}
function authorityNetworkHud(){
 const n=authorityClient?.network?.();if(!n||!n.connected)return '';
 if((n.snapshotAgeMs??0)>350)return ' · задержка данных';
 if((n.serverLagMs??0)>150)return ' · задержка сервера';
 return n.supported&&n.rttMs!=null?' · '+(n.rttMs>180?'пинг ':'')+n.rttMs+' мс':'';
}
// A ready-capable relay holds the common countdown until the actual room
// course is loaded, the welcome overlay is dismissed and the tab is visible.
function authorityPageReady(room=authorityClient?.room){
 return !!(room?.code&&room.startAt==null&&authorityCourseMatches(room)&&state==='menu'&&!authorityRoutePending&&!document.hidden&&authorityEl('ekWelcome')?.hidden);
}
function updateAuthorityReady(room=authorityClient?.room){
 if(!room?.code||room.startAt!=null)return false;
 return authorityClient?.setReady?.(authorityPageReady(room))??false;
}
function paintAuthorityLobby(room){
 paintAuthorityNetwork(room);
 const connected=!!authorityClient?.connected,occupied=!!room?.code,started=room?.startAt!=null;
 for(const id of ['authorityNick','authorityCode','authorityCreate','authorityJoin'])authorityEl(id).hidden=occupied;
 authorityEl('authorityRules').hidden=occupied;
 authorityEl('authorityVerifiedBox').hidden=occupied||!authorityVerifiedEnabled;
 authorityEl('authorityCreate').disabled=authorityConnecting;
 authorityEl('authorityJoin').disabled=authorityConnecting;
 authorityEl('authorityLeave').hidden=!occupied&&!authorityClient?.hasSaved;
 authorityEl('authorityResume').hidden=connected||!authorityClient?.hasSaved;
 const begin=authorityEl('authorityBegin');begin.hidden=!occupied||!connected||!authorityCourseMatches(room)||started||room.host!==authorityClient.id||room.players?.length<2||room.players?.some(p=>!p.connected||p.ready===false);
 const share=authorityEl('authorityInvite'),copy=authorityEl('authorityCopy');
 const invitation=occupied?authorityRoomURL(location.origin,room):null;share.hidden=copy.hidden=!invitation;if(!invitation)share.value='';
 if(occupied&&room.players){
  if(invitation&&share.value!==invitation.href)share.value=invitation.href;
  if(!authorityDemoCourse(room.config)){authorityStatus('Неизвестная конфигурация комнаты. Заезд не запущен.');return;}
  const trackLabel=room.config.track==='kirov'?'Демо-трасса':room.config.track==='shikana'?'Демо-трасса · реконструкция':room.config.track==='paris'?'Демо-трасса β · реконструкция':'Демо-трасса'+(room.config.layout_revision==='wide'?' · широкая':'');
  const kartName=garage.find(s=>s.id===room.config.kartId)?.name??(room.config.hp===9?'Спорт':'Прокат');
  authorityStatus('Комната '+room.code+' · '+room.players.length+'/6\n'+trackLabel+' · '+kartName+' · '+room.config.hp+' л. с.\n'+(room.config.physics==='fidelity-v1'?'Симуляция ресурсов · АКБ '+room.config.initial.soc+'% · шины '+room.config.initial.remaining+'%\n':'Стабильная физика\n')+(room.config.identity==='verified-v1'?'Проверенные профили · очки после приёма протокола\n':'Гостевая комната\n')+room.players.map(p=>p.nick+(p.id===room.host?' · организатор':'')+(p.connected?(started?'':p.ready===false?' · не готов':p.ready===true?' · готов':''):' · связь потеряна')).join('\n')+(started?'\nЗаезд начался':!connected?'\nВосстановление соединения…':room.players.length<2?'\nОжидаем остальных участников':room.players.some(p=>!p.connected||p.ready===false)?'\nОжидаем готовности всех участников':room.players.every(p=>p.ready===true)?'\nВсе готовы · организатор может начать':'\nВсе подключены · организатор может начать'));
 }else if(!authorityConnecting)authorityStatus('Контактная гонка · '+(isParis?'Демо-трасса β':isShikana?'Демо-трасса':isKazan?'Демо-трасса':'Демо-трасса')+' · серверная физика.');
}
function endAuthoritySession(){
 authorityRace=false;authorityConnecting=false;authorityRoutePending=false;authorityTerminalMessage='';authorityLastLap=-1;authorityPaint='';authoritySavedResult='';authoritySaveMessage='';hideAuthorityResult();if(typeof startPaint!=='undefined')startPaint='';if(authorityEl('startSignal'))authorityEl('startSignal').hidden=true;
 authorityClient?.leave();paintAuthorityLobby(null);
}
function authorityLegacyGuard(){
 if(window.EkartOnline?.room||window.EkartOnline?.hasSaved){authorityStatus('Сначала выйдите из комнаты старой беты.');return false;}
 if(state!=='menu'){authorityStatus('Сначала завершите текущий заезд.');return false;}
 return true;
}
function setupAuthority(){
 if(!window.EkartAuthorityEndpoint||!window.EkartAuthorityClient)return false;
 const panel=authorityEl('authorityPanel');
 if(!panel)return false;
 if(onlineTrack()!=='kirov'||onlineRevision()!=='legacy'){panel.hidden=true;return false;}
 try{authorityClient=window.EkartAuthorityClient.create(window.EkartAuthorityEndpoint,{requireReady:true})}catch{panel.hidden=true;return false;}
 panel.hidden=false;
 const query=new URLSearchParams(location.search),invitation=query.get('authorityRoom');
 const nick=authorityEl('authorityNick'),code=authorityEl('authorityCode');
 const verified=authorityEl('authorityVerified');verified.checked=query.get('verified')==='1';
 function updateVerifiedInput(){
  nick.disabled=verified.checked&&authorityVerifiedEnabled;
  if(nick.disabled){const p=window.EkartDriver?.profile();if(p?.nickname)nick.value=p.nickname;}
 }
 verified.onchange=updateVerifiedInput;
 fetch('/api/contact-capabilities',{credentials:'same-origin',cache:'no-store'}).then(r=>r.ok?r.json():null).then(cap=>{
  authorityVerifiedEnabled=cap?.verified===true;
  authorityEl('authorityRankPanel').hidden=!authorityVerifiedEnabled;
  authorityEl('authorityVerifiedProfile').hidden=!authorityVerifiedEnabled;
  updateVerifiedInput();if(!authorityClient.room&&!authorityConnecting){paintAuthorityLobby(null);if(verified.checked&&!authorityVerifiedEnabled)authorityStatus('Проверенные гонки не настроены на этом сервере.');}
 }).catch(()=>{});
 authorityEl('authorityRankRefresh').onclick=refreshAuthorityStandings;
 authorityEl('authorityRankHP').onchange=refreshAuthorityStandings;
 authorityEl('authorityRankPhysics').onchange=refreshAuthorityStandings;
 authorityEl('authorityRankPanel').addEventListener('toggle',()=>{if(authorityEl('authorityRankPanel').open)refreshAuthorityStandings();});
 authorityEl('authorityProfileRefresh').onclick=refreshAuthorityVerifiedProfile;

 const physics=authorityEl('authorityPhysics'),scenario=authorityEl('authorityScenario');
 const refreshRules=()=>{scenario.hidden=physics.value!=='fidelity-v1'};
 physics.onchange=refreshRules;refreshRules();
 if(invitation&&/^[0-9A-F]{8}$/i.test(invitation))code.value=invitation.toUpperCase();
 try{const p=window.EkartDriver?.profile();if(p?.nickname)nick.value=p.nickname;}catch{}
 // When the new configured relay is used, do not open two protocols at once.
 // Show the old beta only if a previous old session needs to be exited.
 const beta=authorityEl('onlinePanel');
 if(!window.EkartOnline?.hasSaved&&!window.EkartOnline?.room)beta.hidden=true;
 authorityClient.listen({
  session(room){authorityConnecting=false;if(!authorityRace&&state==='menu'&&!authorityCourseMatches(room)){if(!authorityRoutePending){paintAuthorityLobby(room);ensureAuthorityCourse(room);}return;}updateAuthorityReady(room);paintAuthorityLobby(room);},
  snapshot(room){
   if(authorityDemoCourse(room.config)&&room.result&&authorityClient.id){
    const key=room.result.raceId+'|'+authorityClient.id+'|'+(room.receipt?.signature??'');
    if(authoritySavedResult!==key){
     authoritySavedResult=key;
     try{const saved=window.EkartRaceHistory.save(localStorage,room.result,authorityClient.id,room.receipt);authoritySaveMessage=saved.saved?'Сохранено в истории этого устройства.':saved.error;}
     catch{authoritySaveMessage='Не удалось сохранить историю на устройстве.';}
    }
   }
   if(!authorityRace&&state==='menu'&&!authorityCourseMatches(room)){if(!authorityRoutePending){paintAuthorityLobby(room);ensureAuthorityCourse(room);}return;}
   if(!authorityRace){updateAuthorityReady(room);paintAuthorityLobby(room);}
   if(room.startAt!=null&&!authorityRace&&state==='menu')beginAuthorityRace(room);
   if(authorityRace){
    onlinePlayers=room.players;onlineMe=authorityClient.id;
    if(state==='finish')paintAuthorityFinish(room);
   }
  },
  network(){if(!authorityRace)paintAuthorityNetwork();},
  connection(on){
   if(!on&&authorityRace){interruptDriveInput();onlineConnectionFrozen=true;onlineInterrupted=true;onlineNetText=' · переподключение…';}
   if(on&&authorityRace){interruptDriveInput();onlineConnectionFrozen=false;onlineNetText='';}
   if(!authorityRace&&!authorityConnecting)paintAuthorityLobby(authorityClient.room);
  },
  terminal(m){authorityTerminalMessage=authorityRace?m:'';if(authorityRace){interruptDriveInput();onlineConnectionFrozen=true;onlineInterrupted=true;}},
  error(m){authorityConnecting=false;paintAuthorityLobby(authorityClient.room);authorityStatus(authorityHumanError(m));authorityEl('authorityCreate').disabled=authorityEl('authorityJoin').disabled=false;if(authorityRace)onlineNetText=' · '+m;}
 });
 async function connect(join){
  if(!authorityLegacyGuard()||authorityConnecting||authorityClient.room)return;
  const wantVerified=verified.checked;
  if(wantVerified&&!authorityVerifiedEnabled){authorityStatus('Проверенные гонки пока не настроены.');return;}
  if(!wantVerified&&nick.value.trim().length<2){authorityStatus('Введите ник от двух символов.');nick.focus();return;}
  if(join&&!/^[A-F0-9]{8}$/i.test(code.value.trim())){authorityStatus('Введите код из 8 символов.');code.focus();return;}
  if(!join&&(isKazan&&garage[selectedKart]?.family==='kid'||isShikana&&garage[selectedKart]?.previewOnly)){authorityStatus('Выберите взрослый карт для гонки.');return;}
  authorityConnecting=true;authorityEl('authorityCreate').disabled=authorityEl('authorityJoin').disabled=true;authorityStatus('Подключаемся…');
  try{
   let ticket=null,chosen=nick.value.trim(),roomCode=code.value.trim().toUpperCase();
   if(wantVerified){
    const res=await fetch('/api/contact-ticket',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({scope:join?'join':'create',room:join?roomCode:null})});
    const info=await res.json();if(!res.ok||typeof info.ticket!=='string')throw Error((window.KartatlasLanguage?.translateServerMessage(info.error)??info.error)||'Не удалось подтвердить профиль.');
    if(state!=='menu'||authorityClient.room)throw Error('Сначала завершите текущий заезд.');
    ticket=info.ticket;chosen=info.nickname;nick.value=chosen;
   }
   if(join)authorityClient.join(chosen,roomCode,ticket);
   else{
    const settings=physics.value==='fidelity-v1'?{physics:'fidelity-v1',initial:{soc:Number(authorityEl('authoritySOC').value),remaining:Number(authorityEl('authorityRemaining').value)}}:{};
    authorityClient.create(chosen,{track:onlineTrack(),layout_revision:onlineRevision(),hp:motor.hp,dir,kartId:isKazan?garage[selectedKart]?.id:null,...settings},ticket);
   }
  }catch(e){authorityConnecting=false;paintAuthorityLobby(null);authorityStatus(e.message||'Не удалось подключиться.');}
 }
 authorityEl('authorityCreate').onclick=()=>connect(false);authorityEl('authorityJoin').onclick=()=>connect(true);
 authorityEl('authorityBegin').onclick=()=>{if(!authorityCourseMatches(authorityClient.room)){ensureAuthorityCourse(authorityClient.room);return;}if(authorityClient.room?.players?.some(p=>p.ready===false)){authorityStatus('Дождитесь загрузки трассы у всех участников.');return;}const n=authorityClient.network?.();if(n?.snapshotAgeMs!==null&&(n?.snapshotAgeMs??0)>1500){authorityStatus('Нет свежего состояния комнаты. Дождитесь связи.');return;}if(!authorityClient.start())authorityStatus('Не удалось передать старт. Проверьте связь.');};
 authorityEl('authorityResume').onclick=()=>{if(!authorityLegacyGuard())return;authorityConnecting=true;if(!authorityClient.resume())authorityConnecting=false;paintAuthorityLobby(authorityClient.room);};
 authorityEl('authorityLeave').onclick=()=>{if(authorityRace)menu();else endAuthoritySession()};
 authorityEl('authorityCopy').onclick=async()=>{const el=authorityEl('authorityInvite');try{await navigator.clipboard.writeText(el.value);authorityStatus('Приглашение скопировано.')}catch{el.focus();el.select();authorityStatus('Скопируйте выделенную ссылку.')}};
 authorityEl('authorityCopyResult').onclick=async()=>{
  const room=authorityClient?.room;if(!room?.result)return;
  const field=authorityEl('authorityResultText'),status=authorityEl('authorityResultStatus');
  field.value=JSON.stringify(room.receipt??room.result,null,2);
  try{await navigator.clipboard.writeText(field.value);status.textContent='Протокол скопирован.'}
  catch{field.hidden=false;field.focus();field.select();status.textContent='Скопируйте выделенный протокол.'}
 };
 const neutral=()=>{if(authorityRace)authorityClient?.sendInput({gas:false,brake:true,reverse:false,steer:0},true)};
 window.addEventListener('blur',neutral);
 window.addEventListener('pagehide',()=>{neutral();if(!authorityRace)authorityClient?.setReady?.(false)});
 document.addEventListener('visibilitychange',()=>{if(document.hidden)neutral();else authorityClient?.healthCheck?.();updateAuthorityReady()});
 const welcome=authorityEl('ekWelcome');if(welcome&&typeof MutationObserver==='function')new MutationObserver(()=>updateAuthorityReady()).observe(welcome,{attributes:true,attributeFilter:['hidden']});
 if(authorityClient.hasSaved&&!window.EkartOnline?.hasSaved){authorityConnecting=true;authorityStatus('Восстанавливаем серверную сессию…');if(!authorityClient.resume())authorityConnecting=false;paintAuthorityLobby(authorityClient.room);if(authorityConnecting)authorityStatus('Восстанавливаем серверную сессию…');}
 else paintAuthorityLobby(null);
 return !window.EkartOnline?.hasSaved&&!!(invitation||authorityClient.hasSaved||authorityConnecting);
}
function beginAuthorityRace(room){
 if(authorityRace||state!=='menu'||window.EkartOnline?.room)return;
 if(!ensureAuthorityCourse(room))return;
 const me=room.players.find(p=>p.id===authorityClient.id);if(!me?.state)return;
 onlinePrevious={dir,race,contactMode,selectedKart,hp:motor.hp,gripModel,startHeat:conditions.startHeat,trackGrip:conditions.trackGrip};
 authorityRace=true;authorityPaint='';authorityLastLap=-1;
 onlineRace=true;race=false;contactMode=false;weekendSession=null;onlineMe=me.id;onlinePlayers=room.players;onlineGreen=room.startAt;onlineLapWallStart=room.startAt;
 dir=room.config.dir;gripModel='stable';conditions.trackGrip=100;conditions.startHeat=55;
 if(isKazan&&room.config.kartId){const idx=garage.findIndex(s=>s.id===room.config.kartId);if(idx>=0)selectedKart=idx;}
 if(isShikana&&garage[selectedKart]?.previewOnly){selectedKart=garage.findIndex(s=>s.id==='shikana-1');updateGarage();}
 syncGripModel();choosePower(room.config.hp);if(isKazan)updateGarage();
 raceTune=null;init();resetTiming();tyreHUD.hidden=false;showTyres(fronts.temp,rears.temp);
 $('menu').hidden=$('end').hidden=true;$('hud').hidden=false;$('reset').hidden=true;if(typeof setPauseButtonMode==='function')setPauseButtonMode(true,true);else{$('pause').textContent='Выйти';$('pause').title='Покинуть серверный заезд';}
 state='go';onlineHidden=!!document.hidden;onlineConnectionFrozen=!authorityClient.connected;onlineInterrupted=onlineHidden;
 applyAuthorityPose(me.state,me.state,0);drawAuthorityStart();prev=performance.now();accumulator=0;
 if(controlMode==='tilt'&&!tiltListening)requestTilt();
 if(me.finishMs!==null||me.dnf)finishAuthorityRace(room);
}
function drawAuthorityStart(){
 const room=authorityClient?.room,me=room?.players.find(p=>p.id===authorityClient.id);
 const running=state==='go'&&!lensEdit&&room?.startAt!=null;
 if(!running){startSignal.hidden=true;authorityPaint='';return;}
 const delta=room.startAt-authorityClient.serverNow(),count=clamp(6-Math.ceil(delta/1000),0,5);
 ready=delta>0?1:0;
 const lock=me?.penaltyMs??0,penaltyActive=lock>0&&delta> -lock;
 const phase=delta>0?(penaltyActive?'jump':'red'):penaltyActive?'penalty':delta>-750?'green':'hidden';
 const mark=phase+':'+count;
 if(mark===authorityPaint)return;authorityPaint=mark;startSignal.hidden=phase==='hidden';
 if(phase==='hidden')return;
 startSignal.dataset.phase=phase;
 $('startCue').textContent=phase==='red'?'ПРИГОТОВЬСЯ':phase==='green'?'СТАРТ':'ФАЛЬСТАРТ';
 $('startDetail').textContent=phase==='red'?'Жди зелёного':phase==='green'?'':'Задержка старта +2,000 с';
 startLampEls.forEach((lamp,i)=>lamp.classList.toggle('on',phase==='red'&&i<count));
}
// Display only the server's actual resource snapshots. Never advance packs
// locally or infer wear from interpolated positions.
function validAuthorityResources(s){
 const f=s?.fidelity;
 return f&&Array.isArray(f.values)&&f.values.length===6&&f.values.every(Number.isFinite)&&Array.isArray(f.grips)&&f.grips.length===2&&f.grips.every(Number.isFinite)?f:null;
}
function authorityResourceState(){
 if(!authorityRace||authorityClient?.room?.config?.physics!=='fidelity-v1')return null;
 return validAuthorityResources(authorityClient.state);
}
function authorityResourceRivals(){
 if(!authorityResourceState())return [];
 return authorityClient.room.players.filter(p=>p.id!==authorityClient.id&&!p.dnf&&p.state&&validAuthorityResources(p.state)).map(p=>({id:p.id,nick:p.nick,progress:p.state.progress,values:p.state.fidelity.values}));
}
function applyAuthorityPose(s,visual=s,dt=0){
 if(!s||![s.x,s.z,s.a,s.v,s.progress,s.charge,s.frontTemp,s.rearTemp].every(Number.isFinite))return;
 x=visual.x;z=visual.z;a=visual.a;v=visual.v;steer=visual.steer;lateralSpeed=visual.lateralSpeed;yaw=visual.yaw;
 progress=Math.round(s.progress);charge=s.charge;fronts.temp=s.frontTemp;rears.temp=s.rearTemp;motorWatts=s.motorWatts;
 camA=dt?camA+diff(a-camA)*min(1,dt*9):a;
}
function authorityFrame(dt){
 if(!authorityRace||state!=='go')return;
 const room=authorityClient?.room,me=room?.players.find(p=>p.id===authorityClient.id);
 if(!me||!authorityClient.connected||Date.now()-authorityClient.lastReceived>1500){
  if(!onlineConnectionFrozen){interruptDriveInput();onlineConnectionFrozen=true;onlineInterrupted=true;}
  onlineNetText=authorityTerminalMessage?' · комната закрыта — выйдите в меню':' · связь потеряна';return;
 }
 if(onlineConnectionFrozen){interruptDriveInput();onlineConnectionFrozen=false;}
 onlineNetText=authorityNetworkHud();
 const s=me.state;if(!s)return;
 applyAuthorityPose(s,authorityClient.visualState(me.id,60)??s,dt);
 total=room.tick/180;
 const times=Array.isArray(me.lapTimes)?me.lapTimes.filter(Number.isFinite).map(n=>n/1000):[];
 t=Math.max(0,total-times.reduce((sum,n)=>sum+n,0));
 if(times.length!==authorityLastLap){laps=times;authorityLastLap=times.length;renderRecentLaps();if(times.length)msg('Круг '+clock(times.at(-1)),2);}
 drawAuthorityStart();
 const can=driveInputOpen()&&!!$('ekWelcome')?.hidden;
 if(typeof updateTouchReverse==='function')updateTouchReverse(dt,s,room.tick,can&&me.finishMs===null&&!me.dnf&&authorityClient.serverNow()>=room.startAt+(me.penaltyMs??0));
 const brake=can&&(!!keys.brake||touchPedal('brake'));
 braking=brake;const input={gas:can&&!brake&&(!!keys.gas||touchPedal('gas')),brake:!!brake||!can,reverse:can&&!brake&&(!!keys.reverse||touchPedal('reverse')),steer:can?steeringInput():0};
 authorityClient.sendInput(input);
 if(me.finishMs!==null||me.dnf)finishAuthorityRace(room);
}
function finishAuthorityRace(room){
 if(authorityRace&&state==='go'){stop(true);$('restart').hidden=true;$('watch').hidden=true;$('back').textContent='Выйти из комнаты';}
 paintAuthorityFinish(room);
}
function hideAuthorityResult(){
 const button=authorityEl('authorityCopyResult'),field=authorityEl('authorityResultText'),status=authorityEl('authorityResultStatus');
 if(button)button.hidden=true;if(field){field.hidden=true;field.value='';}if(status)status.textContent='';
}
function authorityResourceReport(result,meId){
 if(!result||result.config?.physics!=='fidelity-v1'||!window.EkartRaceHistory?.validResult(result))return '';
 const measured=result.drivers.filter(p=>p.resources);
 if(!measured.length)return '';
 const fmt=n=>n.toFixed(1),metric=p=>p.nick+' · '+fmt(p.resources.terminal.batteryWh)+' Вт·ч · АКБ '+fmt(p.resources.terminal.soc)+'% · шины '+fmt(p.resources.terminal.frontRemaining)+'/'+fmt(p.resources.terminal.rearRemaining)+'%';
 const lines=['Ресурс на остановке каждого карта (симуляция, не заводские данные):',...measured.map(metric)];
 const me=measured.find(p=>p.id===meId);
 if(me){
  let before=0;
  if(me.resources.laps.length)lines.push('Ваши круги · расход энергии:');
  me.resources.laps.forEach((v,i)=>{lines.push((i+1)+' · '+fmt(v.batteryWh-before)+' Вт·ч · АКБ '+fmt(v.soc)+'% · шины '+fmt(v.frontRemaining)+'/'+fmt(v.rearRemaining)+'%');before=v.batteryWh;});
  const end=me.resources.terminal;
  if(end.elapsedMs>(me.resources.laps.at(-1)?.elapsedMs??0)&&me.status!=='finished')lines.push('Незавершённый круг · '+fmt(Math.max(0,end.batteryWh-before))+' Вт·ч');
  lines.push('Ваш баланс энергии: тяга '+fmt(end.mechanicalWh)+' · потери '+fmt(end.lossWh)+' · вспом. '+fmt(end.auxWh)+' Вт·ч');
 }
 return lines.join('\n');
}
function paintAuthorityFinish(room){
 if(!authorityRace||state!=='finish'||!room?.players)return;
 const final=room.result?.version==='ekart-race-result-v1'?room.result:null;
 const done=room.players.filter(p=>p.finishMs!==null).sort((a,b)=>a.finishMs-b.finishMs||a.slot-b.slot);
 const rows=final?.drivers??[...done.map(p=>({...p,status:'finished',position:1+done.filter(q=>q.finishMs<p.finishMs).length})),...room.players.filter(p=>p.finishMs===null&&p.dnf).map(p=>({...p,status:p.withdrawn?'withdrawn':'timeout',position:null}))];
 const me=rows.find(p=>p.id===authorityClient.id);
 const remaining=room.players.filter(p=>p.finishMs===null&&!p.dnf).length;
 $('title').textContent=final?.status==='cancelled'?'Заезд отменён':me?.status==='finished'?'Финиш · '+me.position+' место':me?'Сход с дистанции':'Финиш';
 const lines=rows.map(p=>{
  const who=p.nick+(p.id===authorityClient.id?' (вы)':'');
  if(p.status!=='finished')return who+' · DNF · '+(p.status==='withdrawn'?'сход':'лимит времени');
  return p.position+'. '+who+' · '+clock(p.finishMs/1000)+(p.lapTimes?.length?' · лучший '+clock(Math.min(...p.lapTimes)/1000):'')+(p.penaltyMs?' · задержка на старте '+p.penaltyMs/1000+' с (учтена)':'');
 });
 $('result').textContent=(final?.status==='cancelled'?'Заезд отменён до старта':final?'Окончательная классификация сервера':'Предварительная классификация · ещё на трассе: '+remaining)+'\n'+lines.join('\n')+(final?'\nКомната '+final.roomCode+' · '+(room.receipt?'протокол с подписью сервера':'протокол без подписи')+'\n'+(final.config?.identity==='verified-v1'?(final.status==='cancelled'?'Отмена, без очков.':room.rankingStatus==='accepted'?(final.drivers.filter(d=>d.status==='finished').length>=2?'Протокол принят в таблицу очков.':'Протокол принят; меньше двух финишировавших, очки 0.'):room.rankingStatus==='failed'?'Не удалось передать протокол для очков.':'Проверенная гонка · ожидаем приёма протокола.'): 'Не входит в глобальный рейтинг.')+(authoritySaveMessage?'\n'+authoritySaveMessage:''):'');
 authorityEl('authorityCopyResult').hidden=!final;
 if(!final){authorityEl('authorityResultText').hidden=true;authorityEl('authorityResultStatus').textContent='';}
 const immutableResource=authorityResourceReport(final,authorityClient.id);
 if(immutableResource)$('result').textContent+='\n\n'+immutableResource;
 else if(room.config?.physics==='fidelity-v1'){
  const rows=room.players.filter(p=>validAuthorityResources(p.state));
  const report=rows.map(p=>{const [f,r,soc]=p.state.fidelity.values;return p.nick+' · АКБ '+soc.toFixed(1)+'% · шины '+f.toFixed(1)+'/'+r.toFixed(1)+'%'});
  if(report.length)$('result').textContent+='\n\nРесурс по данным сервера:\n'+report.join('\n');
 }
 $('restart').hidden=true;$('watch').hidden=true;
}

function renderAuthorityHistory(){
 const target=authorityEl('authorityHistoryRows');if(!target)return;
 let data;try{data=window.EkartRaceHistory.load(localStorage)}catch{data={entries:[],error:'История недоступна.'}}
 target.replaceChildren();
 if(data.error||!data.entries.length){target.textContent=(window.KartatlasLanguage?.translateServerMessage(data.error)??data.error)||'Нет завершённых контактных заездов.';return;}
 const track=n=>n==='kirov'?'Демо-трасса':n==='shikana'?'Демо-трасса':n==='paris'?'Демо-трасса β':'Демо-трасса';
 for(const item of data.entries){
  const r=item.result,me=r.drivers.find(p=>p.id===item.meId),detail=document.createElement('details'),head=document.createElement('summary'),body=document.createElement('div'),button=document.createElement('button'),area=document.createElement('textarea'),status=document.createElement('p');
  detail.style.cssText='padding:7px 0;border-top:1px solid #718a9f55';
  head.textContent=track(r.config.track)+(r.config.identity==='verified-v1'?' · проверенная':'')+' · '+r.config.hp+' л. с. · '+(r.status==='cancelled'?'отменён':me.status==='finished'?me.position+' из '+r.drivers.length:'DNF')+' · '+me.nick;
  const rows=r.drivers.map(p=>p.nick+' · '+(p.status==='finished'?p.position+' место · '+clock(p.finishMs/1000):p.status==='withdrawn'?'DNF · сход':'DNF · лимит времени'));
  body.style.cssText='white-space:pre-line;font-size:12px;color:#b9cddd;margin:7px 0';
  body.textContent='Комната '+r.roomCode+' · '+(item.receipt?'с подписью сервера (не проверена здесь)':'без подписи')+'\n'+rows.join('\n');
  const resources=authorityResourceReport(r,item.meId);if(resources)body.textContent+='\n\n'+resources;
  button.type='button';button.textContent='Копировать протокол';button.style.margin='4px 0';
  area.hidden=true;area.readOnly=true;area.setAttribute('aria-label','Протокол гонки');area.style.cssText='width:100%;height:100px';
  status.setAttribute('role','status');status.style.cssText='margin:0;font-size:12px';
  button.onclick=async()=>{area.value=JSON.stringify(item.receipt??r,null,2);try{await navigator.clipboard.writeText(area.value);status.textContent='Протокол скопирован.'}catch{area.hidden=false;area.focus();area.select();status.textContent='Скопируйте выделенный протокол.'}};
  detail.append(head,body,button,area,status);target.append(detail);
 }
}

const authorityVenue=n=>n==='kirov'?'Демо-трасса':n==='shikana'?'Демо-трасса':n==='paris'?'Демо-трасса β':'Демо-трасса';
function authorityStandingPlace(rows,item){
 return 1+rows.filter(v=>v.points>item.points||v.points===item.points&&(v.wins>item.wins||v.wins===item.wins&&v.finishes>item.finishes)).length;
}
async function refreshAuthorityStandings(){
 if(!authorityVerifiedEnabled)return;
 const target=authorityEl('authorityRankRows');target.textContent='Загружаем…';
 try{
  const hp=authorityEl('authorityRankHP').value,physics=authorityEl('authorityRankPhysics').value;
  const r=await fetch('/api/contact-standings?'+new URLSearchParams({hp,physics}),{cache:'no-store',credentials:'same-origin'}),data=await r.json();
  if(!r.ok||!Array.isArray(data.standings))throw Error((window.KartatlasLanguage?.translateServerMessage(data.error)??data.error)||'Таблица недоступна.');
  if(hp!==authorityEl('authorityRankHP').value||physics!==authorityEl('authorityRankPhysics').value)return;
  target.replaceChildren();if(!data.standings.length){target.textContent='Проверенных протоколов пока нет.';return;}
  data.standings.forEach(v=>{const row=document.createElement('p');row.style.margin='4px 0';row.textContent=authorityStandingPlace(data.standings,v)+'. '+v.nickname+' · '+v.points+' очк. · побед '+v.wins+' · финишей '+v.finishes+'/'+v.starts;target.append(row);});
 }catch(e){target.textContent=e.message||'Таблица недоступна.';}
}
async function refreshAuthorityVerifiedProfile(){
 if(!authorityVerifiedEnabled)return;
 const target=authorityEl('authorityProfileRows');target.textContent='Загружаем…';
 try{
  const r=await fetch('/api/contact-profile',{cache:'no-store',credentials:'same-origin'}),data=await r.json();
  if(!r.ok||!Array.isArray(data.races))throw Error((window.KartatlasLanguage?.translateServerMessage(data.error)??data.error)||'История недоступна.');
  target.replaceChildren();const account=document.createElement('strong');account.textContent='Аккаунт: '+data.nickname;target.append(account);
  if(!data.races.length){const empty=document.createElement('p');empty.textContent='Принятых протоколов пока нет.';target.append(empty);return;}
  data.races.forEach(v=>{const row=document.createElement('p');row.style.margin='4px 0';row.textContent=authorityVenue(v.track)+' · '+v.hp+' л. с. · '+(v.status==='finished'?v.place+' место · '+clock(v.finish_ms/1000):'DNF')+' · '+v.points+' очк.';target.append(row);});
 }catch(e){target.textContent=e.message||'История недоступна.';}
}
