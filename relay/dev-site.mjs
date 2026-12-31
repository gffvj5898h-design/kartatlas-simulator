/** Loopback-only QA preview, deliberately serves no audio and never connects
 * to public production rooms. Not a public deployment entrypoint. */
import {createRelay,} from './server.mjs';
import {readFileSync,existsSync,readdirSync} from 'node:fs';
import {generateLocales} from '../scripts/localize-demo.mjs';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
const publicDir=fileURLToPath(new URL('../public/',import.meta.url));
const localized=generateLocales(Object.fromEntries(readdirSync(publicDir).map(name=>[name,readFileSync(path.join(publicDir,name))])),{verify:false});
const argPort=process.argv.indexOf('--port'),port=Number(argPort>=0?process.argv[argPort+1]:process.env.PORT||4173);
const origins=[...new Set([port,4173].flatMap(p=>['http://127.0.0.1:'+p,'http://localhost:'+p]))];
const types={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.webp':'image/webp','.jpg':'image/jpeg','.png':'image/png','.webmanifest':'application/manifest+json'};
function serve(req,res){
 if(req.method!=='GET'&&req.method!=='HEAD')return res.writeHead(405,{'cache-control':'no-store'}).end();
 const u=new URL(req.url,'http://127.0.0.1:'+port);
 let name=['/','/go','/index.html'].includes(u.pathname)?'index.html':['/leaders','/leaders.html'].includes(u.pathname)?'leaders.html':u.pathname.slice(1);
 const lang=u.searchParams.get('lang');if(['index.html','leaders.html'].includes(name)&&lang){const candidate=name.replace('.html','-'+lang+'.html');if(Object.hasOwn(localized,candidate))name=candidate;}
 if(!/^[a-z0-9._-]+$/.test(name)||name.endsWith('.mp3')||name==='sw.js'||!existsSync(path.join(publicDir,name))&&!Object.hasOwn(localized,name))return res.writeHead(404,{'cache-control':'no-store'}).end();
 let bytes=localized[name]||readFileSync(path.join(publicDir,name));
 if(/^index(?:-[a-z]+)?\.html$/.test(name)){let html=bytes.toString();html=html.replace('<head>','<head><script>HTMLMediaElement.prototype.play=function(){return Promise.reject(new Error("Silent QA"))};window.AudioContext=undefined;window.webkitAudioContext=undefined;</script>');bytes=Buffer.from(html)}
 if(name==='authority-config.js')bytes=Buffer.from('window.EkartAuthorityEndpoint="ws://"+location.host+"/race-v1";');
 const headers={'content-type':types[path.extname(name)]||'application/octet-stream','cache-control':'no-store','content-length':bytes.length};
 res.writeHead(200,headers);res.end(req.method==='HEAD'?undefined:bytes);
}
// Optional accelerated *loopback-only* clock for end-of-race timeout QA.
const scaleIndex=process.argv.indexOf('--qa-clock-scale'),scale=scaleIndex<0?1:Number(process.argv[scaleIndex+1]);
if(!Number.isInteger(scale)||scale<1||scale>10)throw Error('QA clock scale must be 1–10');
const initialClock=performance.timeOrigin+performance.now(),initialMono=performance.now();
const relay=createRelay({origins,staticHandler:serve,...(scale>1?{clock:()=>initialClock+scale*(performance.now()-initialMono),tickMs:5}:{})});
const address=await relay.listen(port,'127.0.0.1');
console.log('Silent local game and relay',address.address,address.port);
for(const sig of ['SIGINT','SIGTERM'])process.on(sig,async()=>{await relay.close();process.exit(0)});
