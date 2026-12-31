/** Isolated WebSocket relay. Run behind a TLS reverse proxy for public use.
 * No cloud hosting or external service is created by this module.
 */
import http from 'node:http';
import {pathToFileURL} from 'node:url';
import {WebSocketServer,WebSocket} from 'ws';
import {AuthorityRoom,PROTOCOL} from './room-authority.mjs';
import {createResultSigner} from './receipt.mjs';
import {createTicketVerifier} from './ticket.mjs';
import {createReportOutbox} from './report-outbox.mjs';
const MAX=6,LOBBY_TTL=5*60e3,RACE_TTL=10*60e3;
const codeOK=s=>typeof s==='string'&&/^[A-F0-9]{8}$/.test(s);
export function createRelay({origins=[],maxRooms=2,clock=()=>performance.timeOrigin+performance.now(),tickMs=50,staticHandler=null,resultSigner=null,ticketKey=null,resultSink=null,ticketClock=()=>Date.now(),verifiedAdmission=()=>true,resultStatus=null}={}){
 if(!origins.length||origins.some(x=>{try{return new URL(x).origin!==x||!['https:','http:'].includes(new URL(x).protocol)}catch{return true}}))throw Error('Explicit allowed origin list required');
 if(!Number.isInteger(maxRooms)||maxRooms<1||maxRooms>8)throw Error('invalid room limit');
 const rooms=new Map(),sessions=new Map();
 const tickets=ticketKey?createTicketVerifier(ticketKey):null,verifiedReady=!!(tickets&&typeof resultSigner?.signVerified==='function'&&typeof resultSink==='function');
 const server=http.createServer((req,res)=>{
  if(req.method==='GET'&&req.url==='/healthz')res.writeHead(200,{'content-type':'application/json','cache-control':'no-store'}).end(JSON.stringify({ok:true,protocol:PROTOCOL,rooms:rooms.size,verified:verifiedReady}));
  else if(typeof staticHandler==='function')staticHandler(req,res);
  else res.writeHead(404,{'content-type':'text/plain'}).end('Not found');
 });
 server.requestTimeout=10000;
 const wss=new WebSocketServer({noServer:true,maxPayload:2048,perMessageDeflate:false});
 const send=(ws,value,encode=()=>JSON.stringify(value))=>{
  if(ws.readyState!==WebSocket.OPEN)return;
  if(ws.bufferedAmount>512*1024){ws.close(4003,'slow client');return}
  if(ws.bufferedAmount>128*1024&&value.type==='snapshot')return;
  ws.send(encode());
 };
 function deliverVerified(record,snapshot){
  if(!verifiedReady||snapshot.result?.status!=='final'||snapshot.result.config?.identity!=='verified-v1'||record.reportDelivered||record.reportPending||record.reportAttempts>=3)return;
  const now=clock();if(record.reportNextAt&&now<record.reportNextAt)return;
  if(!record.report){try{record.report=resultSigner.signVerified(snapshot.result,record.room.verifiedBindings());}catch{return;}}
  record.reportAttempts=(record.reportAttempts??0)+1;record.reportPending=true;
  // Do not block simulation or publish subjects on websocket. Retry a
  // bounded number of times during room lifetime; no live durable outbox.
  Promise.resolve().then(()=>resultSink(record.report)).then(ok=>{if(ok!==true)throw Error('report not accepted');record.reportDelivered=true;}).catch(()=>{record.reportNextAt=clock()+Math.min(15000,1000*2**record.reportAttempts);}).finally(()=>{record.reportPending=false;});
 }
 function resultPacket(room,snapshot){
  if(!snapshot.result||!resultSigner)return snapshot;
  const record=rooms.get(room.code);if(!record)return snapshot;
  deliverVerified(record,snapshot);
  if(!record.receiptAttempted){record.receiptAttempted=true;try{record.receipt=resultSigner.sign(snapshot.result)}catch{/* a failed optional attestation must not change classification */}}
  const queueState=typeof resultStatus==='function'?resultStatus(snapshot.result.raceId):null;
  const ranking=snapshot.result.config?.identity==='verified-v1'&&snapshot.result.status==='final'?(record.reportDelivered||queueState==='accepted'?'accepted':queueState==='pending'?'pending':queueState==='invalid'||record.reportAttempts>=3&&!record.reportPending?'failed':'pending'):null;
  return record.receipt||ranking?{...snapshot,...(record.receipt?{receipt:record.receipt}:{}),...(ranking?{rankingStatus:ranking}:{})}:snapshot;
 }
 function broadcast(room,snapshot){
  // Every peer receives the same authoritative frame (including a receipt
  // and ranking state if configured). Encode it lazily, once per broadcast;
  // do not allocate a JSON string for every kart or for skipped slow peers.
  const value={type:'snapshot',room:resultPacket(room,snapshot)};
  let encoded;const encode=()=>encoded??=(JSON.stringify(value));
  for(const [client,b] of sessions)if(b.room===room)send(client,value,encode);
 }
 function attach(ws,room,session,createdAt){
  const old=Array.from(sessions,([socket,binding])=>({socket,binding})).find(x=>x.binding?.id===session.id&&x.binding.room===room&&x.socket!==ws);
  if(old){sessions.delete(old.socket);old.socket.close(4001,'connection replaced');}
  sessions.set(ws,{room,id:session.id,token:session.token,lease:session.lease,createdAt});
  send(ws,{type:'session',protocol:PROTOCOL,...session,room:resultPacket(room,session.room),features:['net-v1','result-v1','ready-v1',...(verifiedReady?['verified-v1']:[])]});
 }
 function roomFor(code){const record=codeOK(code)&&rooms.get(code);if(!record)throw Error('room not found');return record}
 server.on('upgrade',(req,socket,head)=>{
  if(req.url!=='/race-v1'||!origins.includes(req.headers.origin)||wss.clients.size>=maxRooms*MAX+10){
   socket.write('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');socket.destroy();return;
  }
  wss.handleUpgrade(req,socket,head,ws=>wss.emit('connection',ws,req));
 });
 wss.on('connection',ws=>{
  let rateSince=clock(),messages=0,alive=true,invalid=0;
  const timer=setTimeout(()=>{if(!sessions.has(ws))ws.close(4002,'handshake timeout')},8000);timer.unref?.();
  ws.on('pong',()=>alive=true);ws.isAlive=()=>alive;ws.markPing=()=>alive=false;
  ws.on('error',()=>{});
  ws.on('message',(data,isBinary)=>{
   const now=clock();
   if(now-rateSince>=1000){rateSince=now;messages=0}
   if(++messages>100){ws.close(4004,'rate limit');return}
   try{
    if(isBinary)throw Error('text JSON required');
    const req=JSON.parse(data.toString('utf8'));
    if(!req||typeof req!=='object'||Array.isArray(req)||req.protocol!==PROTOCOL)throw Error('protocol mismatch');
    const current=sessions.get(ws);
    if(!current){
     if(req.readyProtocol!==undefined&&req.readyProtocol!=='ready-v1')throw Error('invalid readiness option');
     const requireReady=req.readyProtocol==='ready-v1';
     if(req.type==='create'){
      if(rooms.size>=maxRooms)throw Error('relay busy');
      if(req.verified!==undefined&&typeof req.verified!=='boolean')throw Error('invalid verified mode');
      if(req.verified&&!verifiedReady)throw Error('verified racing is not configured');
      if(req.verified&&!verifiedAdmission())throw Error('verified report queue is full');
      if(!req.verified&&req.ticket!==undefined)throw Error('ticket only for verified room');
      const claim=req.verified?tickets.verify(req.ticket,'create',null,ticketClock()):null;
      // The room identity flag is set by the relay, never a client config.
      const room=new AuthorityRoom({...req.config,identity:claim?'verified-v1':undefined});
      const joined=room.join(claim?.nick??req.nick,now,claim?.subject??null,requireReady);
      if(claim)tickets.consume(claim);
      rooms.set(room.code,{room,createdAt:now});attach(ws,room,joined,now);
     }else if(req.type==='join'){
      const record=roomFor(req.code),needsProfile=record.room.config.identity==='verified-v1';
      if(!needsProfile&&req.ticket!==undefined)throw Error('ticket only for verified room');
      const claim=needsProfile?tickets.verify(req.ticket,'join',req.code,ticketClock()):null;
      const joined=record.room.join(claim?.nick??req.nick,now,claim?.subject??null,requireReady);
      if(claim)tickets.consume(claim);attach(ws,record.room,joined,record.createdAt);
     }else if(req.type==='reconnect'){
      const record=roomFor(req.code),joined=record.room.reconnect(req.token,now,requireReady);attach(ws,record.room,joined,record.createdAt);
     }else throw Error('connect first');
     clearTimeout(timer);
    }else if(req.type==='ready'){
     if(Object.keys(req).some(k=>!['type','protocol','ready'].includes(k))||typeof req.ready!=='boolean')throw Error('invalid readiness command');
     const snapshot=current.room.setReady(current.token,current.lease,req.ready,now);
     broadcast(current.room,snapshot);
    }else if(req.type==='start'){
     if(Object.keys(req).some(k=>!['type','protocol'].includes(k)))throw Error('invalid start command');
     const snapshot=current.room.start(current.token,current.lease,now);
     broadcast(current.room,snapshot);
    }else if(req.type==='leave'){
     if(Object.keys(req).some(k=>!['type','protocol'].includes(k)))throw Error('invalid leave command');
     const state=current.room.leave(current.token,current.lease,now);sessions.delete(ws);
     broadcast(current.room,state);
     send(ws,{type:'left'});ws.close(1000,'left room');
     if(!current.room.players.length)rooms.delete(current.room.code);
    }else if(req.type==='ping'){
     if(Object.keys(req).some(k=>!['type','protocol','seq'].includes(k))||!Number.isSafeInteger(req.seq)||req.seq<0||req.seq>=0x7fffffff)throw Error('invalid ping');
     // Echo only an opaque sequence; never mutate simulation or trust a client timestamp.
     send(ws,{type:'pong',protocol:PROTOCOL,seq:req.seq,serverNow:now});
    }else if(req.type==='input'){
     if(Object.keys(req).some(k=>!['type','protocol','input'].includes(k)))throw Error('invalid input command');
     current.room.input(current.token,current.lease,req.input,now);
    }else throw Error('unknown command');
   }catch(e){
    // No internal stack traces, tokens, database or credentials in replies.
    send(ws,{type:'error',message:String(e?.message||'invalid command').slice(0,120)});
    if(++invalid>10)ws.close(4005,'invalid commands');
   }
  });
  ws.on('close',()=>{
   clearTimeout(timer);const current=sessions.get(ws);sessions.delete(ws);
   if(current){try{current.room.disconnect(current.token,current.lease,clock())}catch{}}
  });
 });
 const pump=setInterval(()=>{
  const now=clock();
  for(const [code,record] of rooms){
   const room=record.room,expiry=room.startAt===null?record.createdAt+LOBBY_TTL:room.startAt+RACE_TTL;
   if(now>=expiry||(room.closed&&room.startAt===null)){
    for(const [ws,b] of sessions)if(b.room===room){sessions.delete(ws);ws.close(4006,'room expired')}
    rooms.delete(code);continue;
   }
   let snapshot;try{snapshot=room.advance(now)}catch{continue}
   broadcast(room,snapshot);
  }
 },tickMs);pump.unref?.();
 const heartbeat=setInterval(()=>{
  for(const ws of wss.clients){if(!ws.isAlive?.()){ws.terminate();continue}ws.markPing?.();ws.ping()}
 },10000);heartbeat.unref?.();
 return {server,rooms,listen:(port=0,host='127.0.0.1')=>new Promise((resolve,reject)=>{server.once('error',reject);server.listen(port,host,()=>resolve(server.address()))}),
  close:()=>new Promise(resolve=>{clearInterval(pump);clearInterval(heartbeat);for(const ws of wss.clients)ws.terminate();wss.close(()=>server.close(()=>resolve()))})};
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
 const origins=String(process.env.EKART_ALLOWED_ORIGINS||'').split(',').map(s=>s.trim()).filter(Boolean);
 const resultSigner=process.env.EKART_RESULT_PRIVATE_KEY?createResultSigner(process.env.EKART_RESULT_PRIVATE_KEY):null;
 const ticketKey=process.env.EKART_CONTACT_TICKET_KEY||null,ingestKey=process.env.EKART_CONTACT_INGEST_KEY||null,ingestUrl=process.env.EKART_CONTACT_INGEST_URL||null,outboxDir=process.env.EKART_CONTACT_OUTBOX_DIR||null;
 let resultSink=null,outbox=null;
 if(ticketKey||ingestKey||ingestUrl||outboxDir){
  if(!ticketKey||!ingestKey||!ingestUrl||!outboxDir||!resultSigner||!(/^[a-f0-9]{64}$/).test(ingestKey)||ingestKey===ticketKey)throw Error('incomplete verified race configuration');
  const target=new URL(ingestUrl);if(target.protocol!=='https:'||target.username||target.password||target.search||target.hash||target.pathname!=='/api/contact-ingest')throw Error('verified intake must use HTTPS and exact path');
  const sendReport=async report=>{const response=await fetch(target,{method:'POST',redirect:'error',headers:{'Content-Type':'application/json','Authorization':'Bearer '+ingestKey},body:JSON.stringify(report),signal:AbortSignal.timeout(8000)});if(!response.ok)return false;const answer=await response.json();return answer?.saved===true;};
  outbox=await createReportOutbox({directory:outboxDir,send:sendReport});
  resultSink=report=>outbox.submit(report);
 }
 const relay=createRelay({origins,resultSigner,ticketKey,resultSink,verifiedAdmission:()=>!outbox||outbox.canAccept(),resultStatus:outbox?id=>outbox.state(id):null});
 const port=Number(process.env.PORT||3001),host=process.env.EKART_BIND||'127.0.0.1';
 const address=await relay.listen(port,host);console.log('E-Kart relay',address.address,address.port,PROTOCOL);
 for(const sig of ['SIGINT','SIGTERM'])process.on(sig,async()=>{await relay.close();await outbox?.stop();process.exit(0)});
}
