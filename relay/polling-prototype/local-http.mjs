import http from 'node:http';
import {IngressBudget} from './ingress.mjs';
/** Test adapter, binds loopback only, intentionally not exposed publicly. */
export function localHttp(driver,{ingressLimits=null,clock=()=>Date.now()}={}){
 const ingress=ingressLimits===null?null:new IngressBudget({limits:ingressLimits,clock});
 const server=http.createServer(async(req,res)=>{
  res.setHeader('content-type','application/json');res.setHeader('cache-control','no-store');
  const reply=(status,data)=>{res.statusCode=status;res.end(JSON.stringify(data))};
  if(ingress&&!ingress.spend(req.socket.remoteAddress??''))return reply(429,{error:'temporarily unavailable'});
  if(req.method!=='POST'||req.url!=='/prototype')return reply(404,{error:'not found'});
  if(!String(req.headers['content-type']||'').startsWith('application/json'))return reply(415,{error:'json required'});
  try{
   let size=0;const chunks=[];for await(const chunk of req){size+=chunk.length;if(size>2048)return reply(413,{error:'payload too large'});chunks.push(chunk)}
   const data=await driver.request(JSON.parse(Buffer.concat(chunks).toString('utf8')));
   reply(200,data);
  }catch(e){if(e?.message==='room mutation budget exhausted')return reply(429,{error:'room mutation budget exhausted',code:'room_budget_exhausted'});const busy=e?.message==='room busy; retry',limited=['room rate exceeded','room capacity exceeded','daily room budget exceeded','room mutation budget exhausted','room start budget insufficient'].includes(e?.message);reply(busy?409:limited?429:400,{error:busy?'room busy; retry':limited?'temporarily unavailable':'invalid or unauthorized command'});}
 });
 if(ingress){server.requestTimeout=5000;server.headersTimeout=5000;}
 return {listen:()=>new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',()=>resolve('http://127.0.0.1:'+server.address().port+'/prototype'))}),
 close:()=>new Promise(resolve=>server.close(resolve))};
}
