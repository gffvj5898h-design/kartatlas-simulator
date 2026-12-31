import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const src=readFileSync(process.env.EKART_SW_SOURCE||'public/sw.js','utf8');
function fixture({network=503,cache=true,storageError=false}={}){
 const handlers={},calls=[],matches=[];
 const self={location:new URL('https://ek.example/sw.js'),addEventListener:(name,fn)=>handlers[name]=fn};
 vm.runInNewContext(src,{self,URL,Request,Response,caches:{open:async()=>{if(storageError)throw Error('storage');return {match:async(r,o)=>{matches.push([typeof r==='string'?new URL(r,self.location.href).pathname:new URL(r.url).pathname,o?.ignoreSearch]);return cache?new Response('cached:'+matches.at(-1)[0]):undefined}}}},fetch:async r=>{calls.push(r.url);if(network==='offline')throw Error('offline');return new Response('network:'+network,{status:network})}});
 return {calls,matches,async request(path,mode='navigate',method='GET'){
  let result;handlers.fetch({request:{method,url:new URL(path,self.location.href).href,mode},respondWith:p=>result=p});return result===undefined?undefined:await result;
 }};
}
test('known public navigation falls back on 503 or 502, preserving route shell; other requests are untouched',async()=>{
 for(const status of [503,502]){
  const h=fixture({network:status});for(const [url,path] of [['/go?track=paris','/index.html'],['/leaders?track=kazan','/leaders.html'],['/','/index.html']]){
    const response=await h.request(url);assert.equal(response.status,200);assert.equal(await response.text(),'cached:'+path);
  }
  assert.equal(await h.request('/api/profile','cors'),undefined);
  assert.equal(await h.request('/api/online','cors','POST'),undefined);
  assert.equal(await h.request('/unknown'),undefined);
  assert.equal(await h.request('https://example.net/go'),undefined);
 }
});
test('known JS/image requests fall back on 5xx including version query; no API/POST/external bypass',async()=>{
 const h=fixture({network:503});
 for(const path of ['/pilots.js?v=52','/pki-decal-atlas.png?v=51','/paris-route.js']){
  const response=await h.request(path,'cors');assert.equal(await response.text(),'cached:'+path.split('?')[0]);
 }
 assert.ok(h.matches.every(m=>m[1]===true));assert.equal(await h.request('/api/history','cors'),undefined);
});
test('network 200 and 4xx remain authoritative; cache miss preserves actual 5xx',async()=>{
 for(const n of [200,401,403,404,429]){
  const h=fixture({network:n});const r=await h.request('/go?track=kazan');assert.equal(r.status,n);assert.equal(await r.text(),'network:'+n);assert.equal(h.matches.length,0);
 }
 for(const config of [{network:503,cache:false},{network:503,storageError:true}]){
  const h=fixture(config),r=await h.request('/go');assert.equal(r.status,503);assert.equal(await r.text(),'network:503');
 }
 const h=fixture({network:'offline',cache:false});assert.equal((await h.request('/go')).status,503);assert.equal((await h.request('/pilots.js','cors')).type,'error');
});
test('offline slash alias canonicalizes before cached document load and preserves track/layout/room/query',async()=>{
 const h=fixture({network:'offline'});
 const r=await h.request('/go/?track=kazan&layout=3&width=wide&room=ABCD1234&v=52');
 assert.equal(r.status,308);assert.equal(r.headers.get('location'),'https://ek.example/go?track=kazan&layout=3&width=wide&room=ABCD1234&v=52');assert.equal(h.calls.length,0);assert.equal(h.matches.length,0);
 const page=await h.request('/go?track=kazan&layout=3&width=wide');assert.equal(await page.text(),'cached:/index.html');
});
