/** Build-time only, using the checked-in trusted game code. The resulting
 * module has no fs, vm, eval, Function constructor, DOM or network dependency.
 * Not copied into the existing public Worker or used by the browser. */
import {readFileSync as read,writeFileSync as write,mkdirSync} from 'node:fs';
import {resolve,dirname} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {getTrack,grid} from '../kirov-physics.mjs';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'../..');
const implementations=[['kirov','legacy'],['kazan','legacy'],['kazan-v3','legacy'],['kazan-v3','wide'],['shikana','legacy'],['paris','legacy']];
export function buildStatic(out,{optimized=true}={}){
 const html=read(root+'/public/index.html','utf8'),adapter=read(root+'/relay/kirov-physics.mjs','utf8'),authority=read(root+'/relay/room-authority.mjs','utf8');
 const physics=html.slice(html.indexOf('// Planar rigid body.'),html.indexOf('</script>',html.indexOf('// Planar rigid body.')));
 const source=adapter.slice(adapter.indexOf('const playerScript=new vm.Script(`')+'const playerScript=new vm.Script(`'.length,adapter.indexOf('\n `);',adapter.indexOf('const playerScript=new vm.Script(`')));
 if(!source.includes('this.api={')||!source.includes('checkpoint()')||!physics.includes('function drive(dt)'))throw Error('unexpected trusted source');
 let expanded=source.replace("`+read('fidelity.js')+`",read(root+'/public/fidelity.js','utf8')).replace('`+gamePhysics+`',physics).replace('this.api={','const api={');
 if(expanded.includes('`+gamePhysics+`')||expanded.includes("`+read("))throw Error('source was not fully expanded');
 // Match the exact ordered browser wall broadphase before portable specialization.
 const wallBlockStart=expanded.indexOf(' const wallPad=wallRadius+abs(halfSegment)+1e-8;');
 const wallLoopStart=expanded.indexOf('  for(let b of block.items){',wallBlockStart);
 const wallLoopEnd=expanded.indexOf('\n  }\n }\n if(typeof solidColumns',wallLoopStart);
 if(wallBlockStart<0||wallLoopStart<0||wallLoopEnd<0)throw Error('ordered browser wall block anchor changed');
 expanded=expanded.slice(0,wallBlockStart)+' for(let b of barriers){'+expanded.slice(wallLoopStart+'  for(let b of block.items){'.length,wallLoopEnd)+expanded.slice(wallLoopEnd+'\n  }'.length);
 const tables={};
 for(const [track,layout] of implementations){const t=getTrack(track,layout);
  tables[track+':'+layout]={track,layout_revision:layout,route:t.route,barriers:t.barriers,columns:t.columns||[],multi:t.multi,grid:Object.fromEntries([1,-1].map(d=>[d,grid(6,d,t)]))};
 }
 const select=adapter.slice(adapter.indexOf('export const sodiClasses='),adapter.indexOf('// Only near-grid samples'));
 const restore=adapter.slice(adapter.indexOf('export function resourceScenario('),adapter.indexOf('const contactContext=vm.createContext'));
 let kart=restore.replace('const c=vm.createContext({trackData,hp,modelId,scenario,spawn:Object.freeze({...spawn})});playerScript.runInContext(c);','const c={api:createController(trackData,hp,modelId,scenario,Object.freeze({...spawn}))};');
 if(kart===restore)throw Error('static factory conversion failed');
 let collision=adapter.slice(adapter.indexOf('export function collide('));
 if(optimized){
  // Read only what the pair solver and nearest-route query actually use.
  // Cache is invalidated on every mutation, including progress (deck height).
  // Collision order, broad phase, impulses, physics state and public snapshots
  // are unchanged; baseline remains buildable for exact six-kart comparison.
  const replace=(src,old,fresh)=>{if(src.split(old).length!==2)throw Error('portable fast-path anchor changed: '+old);return src.replace(old,fresh);};
  expanded=replace(expanded,'const api={','const api={\n  position(){return {x,z};},\n  contactPose(){return {x,z,a,yaw,mass:chassis.mass,inertia:chassis.inertia,halfSegment:profile?.halfSegment??.30,contactRadius:profile?.contactRadius??.65,height:driverHeight(),vx:v*C(a)-lateralSpeed*S(a),vz:v*S(a)+lateralSpeed*C(a)};},');
  kart=replace(kart,'let progress=spawn.p;','let progress=spawn.p,cachedPose=null;');
  kart=replace(kart,'step(input){c.api.step(input,DT)}','step(input){cachedPose=null;c.api.step(input,DT)}');
  kart=replace(kart,'impulse(...a){c.api.impulse(...a)}','contactPose(){return cachedPose??(cachedPose=c.api.contactPose());},\n  impulse(...a){cachedPose=null;c.api.impulse(...a)}');
  kart=replace(kart,'restore(state){progress=c.api.restore(state);return progress;}','restore(state){cachedPose=null;progress=c.api.restore(state);return progress;}');
  kart=replace(kart,'const {x,z}=c.api.snapshot();','const {x,z}=c.api.position();');
  kart=replace(kart,'progress=near;c.api.setProgress(progress);','if(progress!==near)cachedPose=null;progress=near;c.api.setProgress(progress);');
  collision=replace(collision,'const L=left.snapshot(),R=right.snapshot();','const L=left.contactPose(),R=right.contactPose();');
  // The trusted rigid-body solver already skips short segments whose start
  // is >sqrt(5)m away. A 4m cell and its eight neighbors conservatively
  // contain every possible short segment. For long segments use a generous
  // 4m expanded AABB (actual radius+half-segment checked, fallback to all).
  // Retain original order. If a resolving impulse crosses a cell, resume from the
  // next original index, so a newly reachable later segment is not missed.
  expanded=replace(expanded,'for(let b of barriers){','let candidates=trackData.barrierCandidates(x,z,wallRadius+halfSegment),cursor=0;\n while(cursor<candidates.length){\n   const bi=candidates[cursor++],b=barriers[bi],beforeX=x,beforeZ=z;');
  expanded=replace(expanded,'       v+=(j*f-tang*g)/m;lateralSpeed+=(j*g+tang*f)/m;yaw+=arm*j/Iz;\n     }\n   }\n }','       v+=(j*f-tang*g)/m;lateralSpeed+=(j*g+tang*f)/m;yaw+=arm*j/Iz;\n     }\n   }\n   if(x!==beforeX||z!==beforeZ){const next=trackData.barrierCandidates(x,z,wallRadius+halfSegment);if(next!==candidates){candidates=next;cursor=0;while(cursor<candidates.length&&candidates[cursor]<=bi)cursor++;}}\n }');
 }
 const code=`// Generated from trusted checked-in physics; do not edit.
const TABLES=${JSON.stringify(tables)};
export const DT=1/180;
const tracks=new Map();
${optimized?`function makeBarrierCandidates(barriers){
 const bins=new Map(),longBins=new Map(),cache=new Map(),cell=4,pad=4,all=barriers.map((_,i)=>i);
 const key=(i,j)=>i+','+j,add=(map,k,id)=>{if(!map.has(k))map.set(k,[]);map.get(k).push(id);};
 barriers.forEach((b,index)=>{
  if(b[4]>=1.5){
   const x0=b[0],x1=b[0]+b[2],z0=b[1],z1=b[1]+b[3];
   for(let i=Math.floor((Math.min(x0,x1)-pad)/cell);i<=Math.floor((Math.max(x0,x1)+pad)/cell);i++)
    for(let j=Math.floor((Math.min(z0,z1)-pad)/cell);j<=Math.floor((Math.max(z0,z1)+pad)/cell);j++)add(longBins,key(i,j),index);
   return;
  }
  add(bins,key(Math.floor(b[0]/cell),Math.floor(b[1]/cell)),index);
 });
 return (x,z,reach=pad)=>{
  if(!Number.isFinite(reach)||reach<0||reach>pad||!Number.isFinite(x)||!Number.isFinite(z))return all;
  const i=Math.floor(x/cell),j=Math.floor(z/cell),k=key(i,j);
  if(!cache.has(k)){
   const a=(longBins.get(k)??[]).slice();
   for(let di=-1;di<=1;di++)for(let dj=-1;dj<=1;dj++){const bin=bins.get(key(i+di,j+dj));if(bin)a.push(...bin);}
   a.sort((a,b)=>a-b);
   if(cache.size>=512)cache.clear();cache.set(k,a);
  }
  return cache.get(k);
 };
}`:''}
export function getTrack(track='kirov',layout='legacy'){
 const key=track+':'+layout,raw=TABLES[key];
 if(!Object.hasOwn(TABLES,key)||!raw)throw Error('unsupported track layout');
 if(!tracks.has(key)){
  const route=Object.freeze(raw.route.map(p=>Object.freeze(p))),barriers=Object.freeze(raw.barriers.map(p=>Object.freeze(p))),N=route.length,multi=raw.multi;
  const at=i=>route[(Math.round(i)%N+N)%N],theta=(i,d=1,k=5)=>{const a=at(i-d*k),b=at(i+d*k);return Math.atan2(b[1]-a[1],b[0]-a[0])},levelAt=i=>multi?at(i)[2]+.025:0;
  tracks.set(key,Object.freeze({track,layout_revision:layout,route,N,barriers,columns:Object.freeze(raw.columns.map(p=>Object.freeze(p))),multi,at,theta,levelAt${optimized?',barrierCandidates:makeBarrierCandidates(barriers)':''}}));
 }
 return tracks.get(key);
}
const kirov=getTrack('kirov');
export function grid(count,dir,trackData=kirov){
 if(count!==6||![1,-1].includes(dir))throw Error('prototype grid: six physical slots required');
 return TABLES[trackData.track+':'+trackData.layout_revision].grid[dir].map(q=>({...q}));
}
${select}
function createController(trackData,hp,modelId,scenario,spawn){
${expanded}
return api;
}
${kart}
const contact=(()=>{const window={};
${read(root+'/public/contact-ai.js','utf8')}
return window.EkartContactAI.contact;})();
${collision}
`;
 // Keep the original synchronous Node room for exact regression.
 // Generate the portable variant using native Web Crypto (no custom hash).
 // Authentication methods await the digest; simulation steps stay synchronous.
 const room=authority.replace("from './kirov-physics.mjs'","from './static-physics.mjs'");
 if(room===authority)throw Error('room adapter conversion failed');
 let portable=room.replace("import {randomBytes,createHash,timingSafeEqual} from 'node:crypto';", `
const randomHex=n=>Array.from(crypto.getRandomValues(new Uint8Array(n)),x=>x.toString(16).padStart(2,'0')).join('');
// Fixed-length constant-work comparison; JS timing is not a formal side-channel
// guarantee. Tokens are random 192-bit secrets. Real service still needs limits.
const timingSafeEqual=(a,b)=>{if(a.length!==32||b.length!==32)return false;let d=0;for(let i=0;i<32;i++)d|=a[i]^b[i];return d===0;};
`).replace("const digest=s=>createHash('sha256').update(s).digest();","const digest=async s=>new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s)));")
 .replace(/randomBytes\((\d+)\)\.toString\('hex'\)/g,'randomHex($1)')
 .replace(/^( (_member|join|reconnect|disconnect|leave|setReady|start|input)\()/gm,' async $2(')
 .replace(/(?<![\w])digest\(token\)/g,'await digest(token)')
 .replace(/this\._member\(token,lease\)/g,'await this._member(token,lease)');
 if(portable.includes('node:crypto')||portable.includes('randomBytes(')||portable.includes('createHash(')||!portable.includes('async input(')||!portable.includes('hash:await digest(token)'))throw Error('portable room conversion failed');
 mkdirSync(out,{recursive:true});write(resolve(out,'static-physics.mjs'),code);write(resolve(out,'static-room.mjs'),room);write(resolve(out,'portable-room.mjs'),portable);
 return {bytes:Buffer.byteLength(code),physics:resolve(out,'static-physics.mjs'),room:resolve(out,'static-room.mjs'),portable:resolve(out,'portable-room.mjs')};
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
 if(!process.argv[2])throw Error('choose local output directory');console.log(buildStatic(resolve(process.argv[2])));
}
