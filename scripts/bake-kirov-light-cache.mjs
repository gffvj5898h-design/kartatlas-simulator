/** Rebuild exact sparse Kirov light delta from current real exported scene:
 * (cd public; node ../scripts/export-kirov-render.mjs /absolute/candidate.html)
 * node scripts/bake-kirov-light-cache.mjs /absolute/candidate-render/scene.json
 * Add --check to verify current committed cache without rewriting it. */
import fs from 'node:fs';import {createHash} from 'node:crypto';
const [scene]=process.argv.slice(2);if(!scene)throw Error('scene.json required');
const data=JSON.parse(fs.readFileSync(scene,'utf8')),h=fs.readFileSync('public/index.html','utf8');
const src=h.slice(h.indexOf('const groundW=768,groundH=1536'),h.indexOf("// Kirov's low exposed concrete soffit:"));
const build=new Function('data',`const {PI,cos:C,sin:S,atan2:A,hypot:H,min,max,abs,sqrt,floor}=Math,TAU=PI*2,clamp=(n,a,b)=>min(b,max(a,n)); const gl={soft:false};const {route,barriers,neon,luminaires,pillars}=data;const N=route.length,at=i=>route[(Math.round(i)%N+N)%N],theta=(i,d=1,k=5)=>{let a=at(i-d*k),b=at(i+d*k);return A(b[1]-a[1],b[0]-a[0])},diff=a=>A(S(a),C(a)),[sx,sz]=route[0]; const rose='fe148e',col=s=>s.match(/../g).map(x=>parseInt(x,16)/255); `+src+';return {bake:(shadows)=>{bake(false,shadows);return asphalt.slice()},kirovLightHash,applyKirovLightCache}')(data);
const base=build.bake(false),final=build.bake(true),runs=[];
let i=0,last=0;
function integer(n){while(n>=128){runs.push((n&127)|128);n=Math.floor(n/128)}runs.push(n)}
const delta=j=>{const k=j*4;if(base[k+3]!==final[k+3])throw Error('alpha changed');const r=base[k]-final[k],g=base[k+1]-final[k+1],b=base[k+2]-final[k+2];if(r<0||g<0||b<0||r>31||g>31||b>63)throw Error('delta outside packed range');return r|(g<<5)|(b<<10)};
while(i<base.length/4){
 if(delta(i)===0){i++;continue}
 const begin=i,values=[];while(i<base.length/4){const d=delta(i);if(!d)break;values.push(d);i++}
 integer(begin-last);integer(values.length);for(const n of values)runs.push(n&255,n>>8);last=i;
}
const cache={version:1,length:base.length,baseHash:build.kirovLightHash(base),resultHash:build.kirovLightHash(final),runs:Buffer.from(runs).toString('base64')};
const verify=base.slice();if(!build.applyKirovLightCache(verify,cache)||!Buffer.from(verify).equals(Buffer.from(final)))throw Error('cache validation');
const asset='// Generated from the current Kirov static light and geometry. Do not edit by hand.\nwindow.EkartKirovLight='+JSON.stringify(cache)+';\n',path='public/kirov-light-cache.js';
if(process.argv.includes('--check')){if(fs.readFileSync(path,'utf8')!==asset)throw Error('stale light cache')}
else fs.writeFileSync(path,asset);
const sha=b=>createHash('sha256').update(b).digest('hex');
console.log(JSON.stringify({base:sha(base),final:sha(final),encodedBytes:asset.length,packedBytes:runs.length,baseHash:cache.baseHash,resultHash:cache.resultHash}));
