import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile,readdir} from 'node:fs/promises';
import vm from 'node:vm';
const script=await readFile(new URL('../public/sw.js',import.meta.url),'utf8');
function harness(){
 const handlers={},entries=[],requested=[];
 const cache={
  addAll:async list=>{for(const r of list){entries.push(new URL(r.url).pathname);assert.equal(r.cache,'reload')}},
  match:async (r,o)=>{const path=new URL(typeof r==='string'?r:r.url,'https://ek.example/sw.js').pathname;requested.push(path);return new Response(path)}
 };
 const self={location:new URL('https://ek.example/sw.js'),addEventListener:(name,fn)=>handlers[name]=fn,skipWaiting:async()=>{},clients:{claim:async()=>{}}};
 vm.runInNewContext(script,{self,caches:{open:async()=>cache,keys:async()=>[]},URL,Request,Response,fetch:async()=>{throw new Error('offline')}});
 return {handlers,entries,requested};
}
test('offline install precaches every bundled asset except service worker, with fresh requests',async()=>{
 const h=harness();let completed;h.handlers.install({waitUntil:p=>{completed=p}});await completed;
 const files=(await readdir(new URL('../public/',import.meta.url))).filter(f=>f!=='sw.js');
 for(const f of files)assert.ok(h.entries.includes('/'+f),'missing '+f);
});
test('offline navigation selects the correct game or leaderboard shell',async()=>{
 const h=harness();
 for(const [path,fallback] of [['/go?v=42&track=kazan','/index.html'],['/','/index.html'],['/leaders?track=kazan-v3','/leaders.html']]){
  let result;h.handlers.fetch({request:{method:'GET',url:'https://ek.example'+path,mode:'navigate'},respondWith:r=>result=r});
  assert.equal(await(await result).text(),fallback);
 }
});
test('API, POST, external links and unknown pages are never substituted by an offline game shell',()=>{
 const h=harness();
 for(const r of [{method:'GET',url:'https://ek.example/api/leaderboard',mode:'navigate'},{method:'POST',url:'https://ek.example/api/online',mode:'cors'},{method:'GET',url:'https://example.net/go',mode:'navigate'},{method:'GET',url:'https://ek.example/missing',mode:'navigate'}]){
  h.handlers.fetch({request:r,respondWith(){assert.fail('unexpected fallback')}});
 }
});
test('offline audio is loaded from precache even with cache-busting query',async()=>{
 const h=harness();let result;h.handlers.fetch({request:{method:'GET',url:'https://ek.example/formula-1-theme.mp3?v=42',mode:'cors'},respondWith:r=>result=r});
 assert.equal(await(await result).text(),'/formula-1-theme.mp3');
});
test('leaderboard refreshes profile and table after connection restoration',async()=>{
 const code=await readFile(new URL('../public/leaders.js',import.meta.url),'utf8');
 const refresh=code.slice(code.indexOf('let profileEpoch=0;'),code.indexOf("el('profileForm').onsubmit"));
 assert.match(refresh,/window\.addEventListener\('online',\(\)=>\{refreshProfile\(\);loadBoard\(\);stableRank\.flush\(\)\}\)/);
 const handlers={}, profileNote={textContent:''}, context={
   window:{addEventListener:(name,fn)=>handlers[name]=fn},
   navigator:{onLine:false},el:()=>profileNote,profile:null,
   loadBoard:()=>{context.loaded=(context.loaded||0)+1},
   stableRank:{flush:()=>{context.flushed=(context.flushed||0)+1}},
   request:async()=>{if(!context.navigator.onLine)throw Error('offline');return {signedIn:true,nickname:'Local Test'}},
   showProfile:()=>{context.shown=(context.shown||0)+1}
 };
 vm.runInNewContext(refresh,context);
 await new Promise(r=>setImmediate(r));
 assert.match(profileNote.textContent,/Нет интернета/);
 context.navigator.onLine=true;handlers.online();await new Promise(r=>setImmediate(r));
 assert.equal(profileNote.textContent,'');assert.equal(context.shown,1);assert.equal(context.loaded,1);assert.equal(context.flushed,1);
});
