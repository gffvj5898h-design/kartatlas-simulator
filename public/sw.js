const CACHE='kartatlas-apex75-v3-club-funnel4-i18n5-engine-parity6-brand6-contacts8-contact3d-v2-9-campaign10-clean-replay11-opticalBudget12-opticalIdle13-authorityLease14-demoScope15-framePacing17-replayCadence18-historyLocal19-historyOwner20-physicsLab2-assists1-hudMap2-funnelRetry1-entry2-hudidle1-audioFailSafe1-triplanarRail1-tyreHaze1-clearAir1-kirovMaterialContinuity1-materialAtlas2-kirovVolume1-KirovStructure1-scorePlausibility1-KirovCockpit1-KirovDefects1-rearWheelClearance1-portalSuspended1-limbIK38-seatIK38-rubber39-cafeLED40-ceiling41-rail42-polishedFloor43-exactWork44-rearShroud45';
const FILES=["./track-materials.png","./kirov-light-volume.png","./anthem.js","./asphalt-01.jpg","./authority-client.js","./authority-config.js","./authority-game.js","./cockpit.webp","./contact-ai.js","./chassis-pose.js","./fidelity.js","./gamepad-menu.js","./gamepad.js","./helmet-print-hd.png","./index.html","./kart-rubber-squeal.mp3","./kartatlas-1024.png","./kartatlas-180.png","./kartatlas-192.png","./kartatlas-32.png","./kartatlas-512.png","./kartatlas-card-v3.jpg","./kartatlas-cover.webp","./kartatlas-paint.png","./kartatlas-wordmark.webp","./kirov-benchmark.js","./kirov-body-asset.js","./kirov-bumper-material.png","./kirov-environment-hd.png","./kirov-kart-ao.png","./kirov-light-cache.js","./kirov-sponsors-hd.png","./lap-tv.js","./leaders.html","./leaders.js","./live-pace.js","./livery-atlas.png","./manifest.webmanifest","./music.js","./online.js","./pilots.js","./race-history.js","./replay-camera.js","./replay-video.js","./sectors.js","./stable-rank.js","./start-lights.js","./tires.js","./tyre-haze.js","./tuning.js","./tyre-telemetry.js","./weekend.js","./welcome.js","./club-funnel.js","./locale-select.js","./kartatlas-icon-v6-32.png","./kartatlas-icon-v6-180.png","./kartatlas-icon-v6-192.png","./kartatlas-icon-v6-512.png","./kartatlas-icon-v6-1024.png"];
const I18N_FILES=[];
const OFFLINE_FILES=FILES.concat(I18N_FILES);
self.addEventListener('install',event=>{
 event.waitUntil(caches.open(CACHE).then(c=>c.addAll(OFFLINE_FILES.map(url=>new Request(new URL(url,self.location.href),{cache:'reload'})))).then(()=>self.skipWaiting()));
});
self.addEventListener('activate',event=>{
 event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>(k.startsWith('kartatlas-apex75-')||k.startsWith('e-kart-offline-')||k.startsWith('turn-audio1-e-kart-offline-')||k.startsWith('onboard1-e-kart-offline-'))&&k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim()));
});
// A server outage can be an HTTP 5xx response, not only a rejected fetch.
async function networkOrCached(req,match,missing){
 let response;
 try{
  response=await fetch(req);
  if(response.status<500)return response; // 4xx/auth and normal responses are authoritative.
 }catch{}
 try{const hit=await match();if(hit)return hit}catch{}
 return response||missing();
}
self.addEventListener('fetch',event=>{
 const req=event.request,u=new URL(req.url);
 if(req.method!=='GET'||u.origin!==self.location.origin||u.pathname.startsWith('/api/'))return;
 if(req.mode==='navigate'){
  // Keep the relative script/image URLs rooted at /, even with no network.
  // The live worker already redirects /go/ to /go and preserves query parameters.
  if(u.pathname==='/go/'){
   u.pathname='/go';event.respondWith(Promise.resolve(Response.redirect(u.href,308)));return;
  }
  const path=u.pathname.replace(/\/$/,'')||'/';
  let fallback=path==='/'||path==='/go'||path==='/index.html'?'./index.html':path==='/leaders'||path==='/leaders.html'?'./leaders.html':I18N_FILES.includes('.'+path)?'.'+path:null;
  const lang=u.searchParams.get('lang');if(fallback&&['en','zh','kk','uz','be','hy','az','ky','tg'].includes(lang)){
   const localized=fallback.replace('.html','-'+lang+'.html');if(I18N_FILES.includes(localized))fallback=localized;
  }
  if(!fallback)return;
  event.respondWith(networkOrCached(req,async()=>await (await caches.open(CACHE)).match(new URL(fallback,self.location.href).href),
   ()=>new Response('Открой KARTATLAS с интернетом один раз.',{status:503,headers:{'content-type':'text/plain; charset=utf-8'}})));
 }else if(OFFLINE_FILES.some(f=>new URL(f,self.location.href).pathname===u.pathname)){
  event.respondWith(networkOrCached(req,async()=>await (await caches.open(CACHE)).match(req,{ignoreSearch:true}),()=>Response.error()));
 }
});
