(()=>{
'use strict';
const overlay=document.getElementById('ekWelcome'),menu=document.getElementById('menu'),go=document.getElementById('welcomeGo');
let entering=false;
const boot=window.EkartWelcomeBoot;
if(boot&&!boot.engineReady()){boot.fail();return;}
const greeting=document.getElementById('welcomeNewYear');
const today=new Date(),y=today.getFullYear(),m=today.getMonth(),d=today.getDate();
if(greeting)greeting.hidden=true;
function close(focus){
 overlay.hidden=true;
 const portrait=typeof iphonePortraitBlocked==='function'&&iphonePortraitBlocked();
 menu.inert=portrait;
 document.body.classList.remove('welcome-open');
 if(focus&&!portrait){const start=document.getElementById('start');(start?.closest?.('[hidden]')?menu.querySelector?.('[role=tab][aria-selected=true]'):start)?.focus({preventScroll:true});}
}
if(/^\d{13}$/.test(new URLSearchParams(location.search).get('run')||'')){close(false);return}
let trackSwitch=false;
try{
 trackSwitch=sessionStorage.getItem('ek-track-switch')===location.search;
 sessionStorage.removeItem('ek-track-switch');
}catch{}
for(const link of (document.querySelectorAll?.('.trackChooser a,.garageVenue a')??[]))link.addEventListener('click',e=>{
 if(e.ctrlKey||e.metaKey||e.shiftKey||e.altKey||e.button!==0)return;
 try{sessionStorage.setItem('ek-track-switch',new URL(link.href).search)}catch{}
});
if(menu.classList.contains('inspect')){close(false);return}
if(trackSwitch){close(true);return}
// An existing tab membership resumes directly into Online; a welcome overlay must not hide a scheduled common start.
if(window.EkartOnline?.hasSaved){close(true);return}
if(typeof authorityContext==='function'&&authorityContext()){close(false);return}
menu.inert=true;
const by=id=>document.getElementById(id);
const form=by('welcomeProfileForm'),toggle=by('welcomeProfileToggle'),cabinet=by('welcomeCabinet'),status=by('welcomeProfileStatus');
function renderProfile(p){
 const active=!!p?.signedIn;
 toggle.hidden=active;
 cabinet.hidden=!active;
 if(active){
  const wasOpen=!form.hidden;form.hidden=true;toggle.setAttribute('aria-expanded','false');
  cabinet.textContent='Мои заезды · '+p.nickname;
  status.textContent='Заезды сохраняются автоматически.';
  if(wasOpen&&!overlay.hidden)go.focus({preventScroll:true});
 }else{status.textContent=''}
}
toggle.onclick=()=>{
 form.hidden=!form.hidden;toggle.setAttribute('aria-expanded',String(!form.hidden));status.textContent='';
 if(!form.hidden)by('welcomeNick').focus();
};
form.onsubmit=async e=>{
 e.preventDefault();const buttons=form.querySelectorAll('button');buttons.forEach(b=>b.disabled=true);
 status.textContent='Подключение…';
 try{await window.EkartDriver.signIn(by('welcomeNick').value,by('welcomePin').value,e.submitter?.value==='register');by('welcomePin').value=''}
 catch(err){status.textContent=err.message||'Не удалось подключиться.'}
 finally{buttons.forEach(b=>b.disabled=false)}
};
function enter(){
 if(entering||overlay.hidden)return;
 if(boot&&!boot.engineReady())return boot.fail();
 entering=true;
 // Navigation is synchronous; optional audio must never own it or leave it locked.
 close(true);
 try{
  const intro=window.EkartAnthem?.welcome();
  if(!intro){window.EkartMusic?.setRace(true);window.EkartMusic?.engage()}
 }catch{/* Play without audio if the browser refuses WebAudio. */}
}
if(boot)boot.connect(enter);else go.addEventListener('click',enter);
window.addEventListener('ekart:profile',e=>renderProfile(e.detail));
try{renderProfile(window.EkartDriver?.profile())}catch{/* The optional profile must not prevent guest entry. */}
if(!overlay.hidden&&!(typeof iphonePortraitBlocked==='function'&&iphonePortraitBlocked()))go.focus({preventScroll:true});
})();
