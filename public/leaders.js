const el=id=>document.getElementById(id);
const modes={rental:'Прокат',sport:'Спорт'};
const directions={reverse:'обратный круг',forward:'прямой круг'};
const key='ek-ranked-pending-v1';
const trackNames={'kirov-v2':'Демо · новая физика',kirov:'Демо · прежняя физика'},sodiLabels={"kazan-lrx": "LRX", "kazan-rsx-teen": "RSX Юниор", "kazan-rsx": "RSX 18+", "kazan-sport": "RSX Sport", "kazan-2drive": "2DRIVE", "sport-boost": "RSX Sport · BOOST"},kinds={solo:'На время',race:'С ботами',contact:'Контактная'};
const selected=new URLSearchParams(location.search);
let physics=selected.get('physics')==='classic'||(!selected.has('physics')&&selected.has('mode'))?'classic':'stable';
const selectedTrack=selected.get('track')==='kazan'?'kazan-v2':selected.get('track');
let track=Object.hasOwn(trackNames,selectedTrack)?selectedTrack:'kirov-v2';
let profile=null,mode='rental',pending=null,boardEpoch=0;
el('trackChoice').value=track;
if(['wide','legacy'].includes(selected.get('width')))el('scopeWidth').value=selected.get('width');
el('scopeKart').value=Object.hasOwn(sodiLabels,selected.get('kart_id'))?selected.get('kart_id'):'kazan-rsx';
const stableRank=window.EkartStableRank.create({request,report:r=>{
 if(physics!=='stable')return;
 if(r.status==='saved'&&r.data.track===track&&(track==='kazan-v3'?r.data.width===el('scopeWidth').value&&r.data.kart_id===el('scopeKart').value:r.data.mode===mode)&&r.data.direction===el('direction').value)loadBoard();
 if(r.status==='saved')el('submitNote').textContent='Личный рекорд сохранён (неверифицирован): '+format(r.best);
 else if(r.status==='rejected')el('submitNote').textContent='Круг отклонён сервером: проверьте время и конфигурацию.';
 else if(r.status==='pending')el('submitNote').textContent='Круг ждёт синхронизации.';
}});
const format=ms=>`${Math.floor(ms/60000)}:${String(Math.floor(ms/1000)%60).padStart(2,'0')},${String(ms%1000).padStart(3,'0')}`;
const valid=(s)=>s&&Object.hasOwn(modes,s.mode)&&Object.hasOwn(directions,s.direction)&&Number.isInteger(s.time_ms)&&s.time_ms>=13000&&s.time_ms<=600000;
try{
 const obj=JSON.parse(localStorage.getItem(key)||'{}');
 for(const cls of Object.keys(modes))for(const d of Object.keys(directions)){
  const s=obj[cls+':'+d];if(valid(s)&&s.mode===cls&&s.direction===d){pending??=s;if((s.saved||0)>(pending.saved||0))pending=s;}
 }
 if(Object.hasOwn(modes, selected.get('mode')))mode=selected.get('mode');else if(pending)mode=pending.mode;
 if(Object.hasOwn(directions,selected.get('direction')))el('direction').value=selected.get('direction');else if(pending)el('direction').value=pending.direction;
}catch{}
function candidate(){
 try{const a=JSON.parse(localStorage.getItem(key)||'{}');const lap=a[mode+':'+el('direction').value];return valid(lap)&&lap.mode===mode&&lap.direction===el('direction').value?lap:null}catch{return null}
}
function displayCandidate(){
 if(physics==='stable'){
  el('submitLap').hidden=true;
  el('lapHint').textContent=profile?.signedIn?'Лучшее время сохраняется под ником '+profile.nickname+' сразу после круга.':'Войдите по нику и PIN до заезда, чтобы сохранять рекорды автоматически.';
  return;
 }
 const lap=candidate();
 el('submitLap').hidden=!(lap&&profile?.nickname);
 el('lapHint').textContent=lap
  ?`${modes[lap.mode]} · ${directions[lap.direction]} · ${format(lap.time_ms)}. ${profile?.nickname?'Проверить и отправить можно по кнопке.':'Войдите по нику и PIN для публикации.'}`
  :'Пока нет нового зачётного круга в этом режиме и направлении.';
}
async function request(path,init){
 const r=await fetch(path,{...init,cache:'no-store'});
 const a=await r.json();if(!r.ok)throw Object.assign(Error((window.KartatlasLanguage?.translateServerMessage(a.error)??a.error)||'Ошибка сервера.'),{status:r.status,code:a.code});return a;
}
async function loadBoard(){
 const current=++boardEpoch,d=el('direction').value,currentTrack=physics==='stable'?track:'kirov';
 const shikana=currentTrack==='shikana-v1',kirovV2=currentTrack==='kirov-v2',v3=currentTrack==='kazan-v3',width=el('scopeWidth').value,kart_id=el('scopeKart').value;
 el('direction').options[0].textContent=shikana?'По часовой':'Обратное';el('direction').options[1].textContent=shikana?'Против часовой':'Прямое';
 const filters=v3?{physics:'sodi-v1',track:currentTrack,width,kart_id,direction:d}:{physics,track:currentTrack,mode,direction:d};
 el('sodiFilters').hidden=!v3;el('filters').hidden=v3;
 document.querySelector('nav > a').href=shikana?'/?track=shikana':v3?'/?track=kazan&layout=3&width='+width:currentTrack==='kazan-v2'?'/?track=kazan&layout=2':'/';
 el('physicsStable').setAttribute('aria-pressed',String(physics==='stable'));
 el('physicsClassic').setAttribute('aria-pressed',String(physics==='classic'));
 el('trackFilter').hidden=physics==='classic';
 el('rankScope').textContent=shikana?'Демо · реконструкция v1. Чистые офлайн-круги с ограничителем.':kirovV2?'Демо · новая тяга (v46). Чистые офлайн-круги с ограничителем. Старые результаты доступны в архиве.':v3?'Демо v3 · Sodi v1. Чистые круги без штрафов и возврата; настройки шин и покрытия указаны в результатах. Онлайн вне зачёта. Время присылает игра.':physics==='stable'
  ?'На время, с ботами и контактная гонка. В зачёт идёт лучшее время из любого режима.'
  :'Прежние рекорды демо-трассы. Чистый круг на классической физике публикуется вручную.';
 const next=new URL(location.href);
 next.search=new URLSearchParams(filters);
 if(next.href!==location.href)history.replaceState(null,'',next.href);
 for(const m of Object.keys(modes))el(m).setAttribute('aria-pressed',String(m===mode));
 el('scoresState').textContent='Загрузка…';el('board').hidden=true;el('submitNote').textContent='';displayCandidate();
 try{
  const {scores,verification,bounds}=await request('/api/leaderboard?'+new URLSearchParams(filters));
  if(current!==boardEpoch)return;
  el('results').replaceChildren();
  scores.forEach(({nickname,time_ms,kind,heat,grip},i)=>{
   const tr=document.createElement('tr');
   for(const value of [i+1,nickname,format(time_ms)]){
    const td=document.createElement('td');td.textContent=value;tr.append(td);
   }
   if(physics==='stable'&&Object.hasOwn(kinds,kind)){const sub=document.createElement('small');sub.className='scoreKind';sub.textContent=kinds[kind]+((v3||kirovV2||shikana)?' · '+heat+' °C / '+grip+'%':'');tr.cells[1].append(sub)}
   tr.dataset.verification=verification==='client-unverified'?'client-unverified':'unknown';
   const trust=document.createElement('small');trust.className='scoreKind';trust.textContent='Неверифицирован';tr.cells[1].append(trust);
   if(bounds&&Number.isFinite(bounds.min_ms)&&Number.isFinite(bounds.max_ms)&&(time_ms<bounds.min_ms||time_ms>bounds.max_ms)){const flag=document.createElement('small');flag.className='scoreKind';flag.textContent='Вне текущего диапазона · архив';tr.cells[1].append(flag);}
   el('results').append(tr);
  });
  el('scoresState').textContent=scores.length?'':'Пока никого. Можно стать первым.';
  el('board').hidden=!scores.length;
 }catch(e){if(current===boardEpoch)el('scoresState').textContent=navigator.onLine===false?'Нет интернета. Таблица обновится после подключения.':'Не удалось загрузить таблицу. Обновите страницу.'}
}
let historyEpoch=0;
function showProfile(){
 const active=!!profile?.signedIn;
 el('guest').hidden=el('profileForm').hidden=active;
 el('profileActions').hidden=el('history').hidden=!active;
 el('driverNick').textContent=active?profile.nickname:'';
 if(!active){historyEpoch++;el('historyList').replaceChildren();el('historyState').textContent=''}
 else loadHistory();
 displayCandidate();stableRank.profile(profile);
}
const post=(path,data)=>request(path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});
async function loadHistory(){
 const turn=++historyEpoch;
 el('historyState').textContent='Загрузка…';
 try{
  const {runs}=await request('/api/history');
  if(turn!==historyEpoch)return;
  el('historyList').replaceChildren();
  el('historyState').textContent=runs.length?'':'Заездов ещё нет. Начните заезд: телеметрия появится здесь автоматически.';
  const date=new Intl.DateTimeFormat('ru-RU',{dateStyle:'short',timeStyle:'short'});
  for(const run of runs){
   const item=document.createElement('li');item.className='runCard';
   const title=document.createElement('strong');title.textContent=date.format(new Date(run.stamp))+' · '+({contact:'Контактная',race:'Гонка',solo:'На время'})[run.kind];
   const p=document.createElement('p'),meta=document.createElement('small');
   meta.textContent=(run.hp===9?'Спорт':'Прокат')+' · '+(run.track==='shikana'?(run.dir===1?'по часовой':'против часовой'):(run.dir===1?'обратный':'прямой'))+' · '+format(run.duration_ms)+' · макс. '+run.max_speed.toFixed(1).replace('.',',')+' км/ч'+(run.finished?'':' · не завершён');
   p.append(meta);
   const actions=document.createElement('div');actions.className='runActions';
   const link=document.createElement('a');link.textContent='Открыть телеметрию';
   const query=new URLSearchParams({run:run.stamp});
   if(run.track==='kazan')query.set('track','kazan');
   if(run.track==='shikana')query.set('track','shikana');
   if(run.layout===3){query.set('layout','3');query.set('width',run.width);}
   link.href='/?'+query;
   if(run.track==='shikana')meta.textContent+=' · Демо · '+run.physics_revision;
   if(run.physics_revision==='kirov-power-v2')meta.textContent+=' · Демо · новая тяга';
   if(run.unlimited)meta.textContent+=' · без ограничителя (вне зачёта)';
   if(run.layout===3)meta.textContent+=' · Демо v3 · '+(run.width==='wide'?'широкая':'прежняя ширина')+' · '+(sodiLabels[run.kart_id]||run.kart_id)+' · '+run.physics_revision+' · офлайн'+(run.boosted?' · BOOST':'');
   const remove=document.createElement('button');remove.type='button';remove.textContent='Удалить';
   remove.onclick=async()=>{if(!confirm('Удалить этот заезд из кабинета?'))return;remove.disabled=true;
    try{await request('/api/history?id='+encodeURIComponent(run.stamp),{method:'DELETE'});await loadHistory()}
    catch(e){el('historyState').textContent=e.message;remove.disabled=false}
   };
   actions.append(link,remove);item.append(title,p,actions);el('historyList').append(item);
  }
 }catch(e){if(turn===historyEpoch)el('historyState').textContent=e.message}
}
for(const m of Object.keys(modes))el(m).onclick=()=>{mode=m;loadBoard()};
el('direction').onchange=el('scopeWidth').onchange=el('scopeKart').onchange=loadBoard;
el('trackChoice').onchange=()=>{track=el('trackChoice').value;loadBoard()};
el('physicsStable').onclick=()=>{physics='stable';loadBoard()};
el('physicsClassic').onclick=()=>{physics='classic';loadBoard()};
let profileEpoch=0;
async function refreshProfile(){
 const current=++profileEpoch;
 try{
  const a=await request('/api/profile');
  if(current!==profileEpoch)return;
  profile=a;showProfile();
  if(el('profileNote').textContent==='Нет интернета. Профиль обновится после подключения.'||el('profileNote').textContent==='Профиль сейчас недоступен.')el('profileNote').textContent='';
 }catch{
  if(current===profileEpoch)el('profileNote').textContent=navigator.onLine===false?'Нет интернета. Профиль обновится после подключения.':'Профиль сейчас недоступен.';
 }
}
window.addEventListener('online',()=>{refreshProfile();loadBoard();stableRank.flush()});
refreshProfile();
el('profileForm').onsubmit=async ev=>{
 ev.preventDefault();profileEpoch++;const make=ev.submitter?.value==='register';
 const buttons=el('profileForm').querySelectorAll('button');buttons.forEach(b=>b.disabled=true);
 try{
  const account=await post(make?'/api/register':'/api/login',{nickname:el('nick').value,pin:el('pin').value});profileEpoch++;profile=account;
  el('pin').value='';showProfile();el('profileNote').textContent=make?'Профиль создан.':'Вы вошли.';
 }catch(e){el('profileNote').textContent=e.message}
 finally{buttons.forEach(b=>b.disabled=false)}
};
el('logout').onclick=async()=>{
 profileEpoch++;el('logout').disabled=true;
 try{await post('/api/logout',{});profileEpoch++;profile={signedIn:false};showProfile();el('profileNote').textContent='Вы вышли.'}
 catch(e){el('profileNote').textContent=e.message}
 finally{el('logout').disabled=false}
};
el('submitLap').onclick=async()=>{
 const lap=candidate();if(physics!=='classic'||!lap||!profile?.nickname)return;
 el('submitLap').disabled=true;
 try{
  const result=await request('/api/score',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({mode:lap.mode,direction:lap.direction,time_ms:lap.time_ms})});
  await loadBoard();el('submitNote').textContent=result.improved?'Результат опубликован (неверифицирован).':'В таблице уже есть ваше более быстрое или равное время.';
 }catch(e){el('submitNote').textContent=e.message}
 finally{el('submitLap').disabled=false}
};
el('deleteProfile').onclick=async()=>{
 if(!confirm('Удалить профиль, личные заезды и все рекорды из общей таблицы?'))return;
 el('deleteProfile').disabled=true;
 try{await request('/api/profile',{method:'DELETE'});profile={signedIn:false,nickname:null};el('nick').value='';showProfile();el('profileNote').textContent='Профиль, заезды и рекорды удалены.';loadBoard();}
 catch(e){el('profileNote').textContent=e.message}
 finally{el('deleteProfile').disabled=false}
};
loadBoard();
