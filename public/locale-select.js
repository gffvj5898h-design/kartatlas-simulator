/* KARTATLAS locale selection. A reload is intentional: it selects a language
   bundle before the game starts, keeping localisation out of the render loop. */
(()=>{
'use strict';
const codes=['ru','en','zh','kk','uz','be','hy','az','ky','tg'];
const key='kartatlas-language-v1';
const pageLanguage=document.documentElement.lang;
const q=new URL(location.href);
const requested=q.searchParams.get('lang');
let remembered=null;
try{remembered=localStorage.getItem(key);}catch{}
const browserLang=(navigator.language||'en').split('-')[0].toLowerCase();
const target=codes.includes(requested)?requested:codes.includes(remembered)?remembered:codes.includes(browserLang)?browserLang:'en';
function change(lang){
 if(!codes.includes(lang))return;
 try{localStorage.setItem(key,lang);}catch{}
 const url=new URL(location.href);url.searchParams.set('lang',lang);
 // Keep source, room and profile query parameters intact. Stay on current page.
 if(url.href!==location.href)location.replace(url.href);
}
if(pageLanguage!==target||(!requested&&target!=='ru')){change(target);return;}
try{localStorage.setItem(key,target);}catch{}
document.addEventListener('DOMContentLoaded',()=>{
 for(const select of document.querySelectorAll('select[data-kartatlas-language]')){
  select.value=target;
  select.addEventListener('change',()=>change(select.value));
 }
 // Preserve locale on internal navigation even if localStorage is unavailable.
 for(const a of document.querySelectorAll('a[href]')){
  try{const u=new URL(a.href,location.href);if(u.origin!==location.origin||!['/','/go','/index.html','/leaders','/leaders.html'].includes(u.pathname)||u.searchParams.get('lang')===target)continue;u.searchParams.set('lang',target);a.href=u.href;}catch{}
 }
});
window.KartatlasLanguage={code:target,translateServerMessage(value){
 const messages=window.KartatlasServerMessages||{};
 return typeof value==='string'&&Object.hasOwn(messages,value)?messages[value]:value;
}};
})();
