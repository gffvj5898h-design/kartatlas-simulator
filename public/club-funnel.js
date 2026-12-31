(()=>{
'use strict';
const by=id=>document.getElementById(id);
const panel=by('clubAfterRun'),button=by('clubBooking'),caption=by('clubBookingText'),consent=by('clubAnalytics');
const sources=['qr','social','club','email','other','direct'];
// Unidentified count: one received browser page-open event, not unique visitors.
try{if(typeof location.origin==='string')fetch('/api/public-count',{method:'POST',credentials:'omit',cache:'no-store',keepalive:true,headers:{'Content-Type':'text/plain'},body:'app_open'}).catch(()=>{});}catch{}

const query=new URLSearchParams(location.search),campaignCandidate=query.get('campaign'),campaign=/^[a-f0-9]{32}$/.test(campaignCandidate||'')?campaignCandidate:null;
const candidate=query.get('src'),source=sources.includes(candidate)?candidate:'direct';
let config={mode:'demo',bookingUrl:null,name:null},id=null,sequence=Promise.resolve(),sent=new Set(),wanted=new Set(),funnelFlight=null,funnelAgain=false,lapDone=false;
let campaignSeconds=0,campaignLaps=0,lastCampaignSeconds=-1,lastCampaignLaps=-1;
function campaignFlush(force=false){
 if(!id||!campaign)return;
 const seconds=Math.min(7200,Math.floor(campaignSeconds)),laps=Math.min(250,campaignLaps);
 if(!force&&seconds-lastCampaignSeconds<15&&laps===lastCampaignLaps)return;
 if(seconds===lastCampaignSeconds&&laps===lastCampaignLaps)return;
 const eventId=id;lastCampaignSeconds=seconds;lastCampaignLaps=laps;
 sequence=sequence.catch(()=>{}).then(async()=>{
  if(id!==eventId)return;
  try{const r=await fetch('/api/campaign-event',{method:'POST',credentials:'omit',cache:'no-store',keepalive:true,headers:{'Content-Type':'application/json'},body:JSON.stringify({id:eventId,campaign,seconds,laps})});if(!r.ok&&id===eventId){lastCampaignSeconds=-1;lastCampaignLaps=-1;}}
  catch{if(id===eventId){lastCampaignSeconds=-1;lastCampaignLaps=-1;}}
 });
}

const order=['visit','start','lap','finish','booking_click'];
const prerequisite={start:'visit',lap:'start',finish:'lap',booking_click:'lap'};
// Retain only consented, unsent events in this page's memory. Retry in causal
// order after a new event or connectivity recovery, never on a timer.
function drainFunnel(){
 if(!id)return;
 if(funnelFlight){funnelAgain=true;return;}
 const eventId=id,events=wanted,acknowledged=sent;
 const task=(async()=>{
  for(const event of order){
   if(id!==eventId)return;
   if(!events.has(event)||acknowledged.has(event))continue;
   if(prerequisite[event]&&!acknowledged.has(prerequisite[event]))return;
   try{
    const r=await fetch('/api/club-event',{method:'POST',credentials:'omit',cache:'no-store',keepalive:true,headers:{'Content-Type':'application/json'},body:JSON.stringify({id:eventId,source,event})});
    if(!r.ok||id!==eventId)return;
    acknowledged.add(event);
   }catch{return;}
  }
 })();
 funnelFlight=task;
 task.finally(()=>{
  if(funnelFlight!==task)return;
  funnelFlight=null;const again=funnelAgain;funnelAgain=false;
  if(again&&id)drainFunnel();
 });
}
function emit(event){
 if(!id)return;
 // Opt-in midway through a race does not invent an earlier start or lap.
 if(prerequisite[event]&&!wanted.has(prerequisite[event]))return;
 wanted.add(event);drainFunnel();
}
function consentChanged(){
 if(consent.checked&&!id&&globalThis.crypto?.getRandomValues){
  id=Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,'0')).join('');sent=new Set();wanted=new Set();campaignSeconds=0;campaignLaps=0;lastCampaignSeconds=-1;lastCampaignLaps=-1;emit('visit');campaignFlush(true);
 }else if(!consent.checked){id=null;sent=new Set();wanted=new Set();funnelAgain=false;}
}
consent.addEventListener('change',consentChanged);
function paint(){
 const real=!!config.bookingUrl;button.hidden=!real;
 caption.textContent=real?'Теперь попробуйте эту трассу вживую.': 'В клубной версии здесь появится переход к бронированию настоящего заезда.';
 by('clubBookingTitle').textContent=real?config.name:'Следующий шаг · в реальный картинг';
 if(real){button.href=config.bookingUrl;button.textContent='Забронировать заезд';}
 else button.removeAttribute('href');
}
fetch('/api/club-config',{credentials:'omit',cache:'no-store'}).then(r=>r.ok?r.json():null).then(c=>{
 if(c?.mode==='club'&&typeof c.name==='string'&&typeof c.bookingUrl==='string'){
  try{const u=new URL(c.bookingUrl);if(u.protocol==='https:'&&!u.username&&!u.password)config=c;}catch{}
 }
 paint();
}).catch(()=>paint());
button.addEventListener('click',()=>{if(config.bookingUrl&&lapDone)emit('booking_click');});
window.KartatlasClub={
 reset(){campaignFlush(true);lapDone=false;panel.hidden=true;},
 start(){lapDone=false;panel.hidden=true;emit('start');},
 lap(){lapDone=true;emit('lap');if(id&&campaign){campaignLaps=Math.min(250,campaignLaps+1);campaignFlush(true);}},
 tick(dt){if(!id||!campaign||!Number.isFinite(dt)||dt<=0||dt>1)return;campaignSeconds=Math.min(7200,campaignSeconds+dt);campaignFlush();},
 results(finished,count){campaignFlush(true);if(count<1||!lapDone){panel.hidden=true;return;}if(finished)emit('finish');paint();panel.hidden=false;}
};
window.addEventListener?.('online',()=>{drainFunnel();campaignFlush(true);});
window.addEventListener?.('pagehide',()=>{drainFunnel();campaignFlush(true);});
paint();
})();
