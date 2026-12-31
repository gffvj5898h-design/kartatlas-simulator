/** Export actual Kazan wide software-mode scene, unpartitioned vertices, camera route.
 * No browser or user data; used only for deterministic raster QA.
 */
import vm from 'node:vm';
import {readFileSync as read,writeFileSync,mkdirSync} from 'node:fs';
import {join} from 'node:path';
const [out]=process.argv.slice(2);if(!out)throw Error('output directory required');
mkdirSync(out,{recursive:true});
const h=read('public/index.html','utf8'),terrain=h.match(/<script>\nconst isKazan=[\s\S]*?<\/script>/)[0].slice(8,-9);
const cut=(a,b)=>{const i=h.indexOf(a),j=h.indexOf(b,i);if(i<0||j<0)throw Error(a);return h.slice(i,j)};
const ctx=vm.createContext({window:{},URLSearchParams,location:{search:'?track=kazan&layout=3&width=wide'}});
for(const n of ['kazan.js','kazan-v2.js','kazan-v3.js','kazan-v3-width.js','kazan-pit.js','kazan-look.js'])vm.runInContext(read('public/'+n,'utf8'),ctx);
vm.runInContext(terrain,ctx);
vm.runInContext(`
const {PI,cos:C,sin:S,atan2:A,hypot:H,min,max,abs,sqrt,floor}=Math,TAU=PI*2,clamp=(n,a,b)=>min(b,max(a,n));
const gl={soft:true},neon=[],mirrorBars=[];let verts=[],colors={};
function mesh(){const b={data:new Float32Array(verts)};verts=[];return {b,n:b.data.length/10}}
`+cut('function col(s)','// Partition static triangles')+cut('function bar3(a,b,r,paint','function neonBar(')+cut('const N=route.length,at=',"const tubes=['")+`
const scene=buildKazan();this.result={scene:scene.b.data,roof:kazanRoof.b.data,route,neon};
`,ctx);
for(const n of ['scene','roof'])writeFileSync(join(out,n+'.bin'),Buffer.from(ctx.result[n].buffer));
writeFileSync(join(out,'scene.json'),JSON.stringify({route:ctx.result.route,neon:ctx.result.neon,venue:'kazan'}));
const env=vm.createContext({console,isKazan:true,isShikana:false,isParis:false,window:{},atob,Uint8Array,DataView,ArrayBuffer,Float32Array});
vm.runInContext(`let verts=[],colors={};const gl={soft:true};const {PI,sin:S,cos:C,hypot:H,min,max,abs,atan2:A}=Math,TAU=PI*2,clamp=(x,l,h)=>Math.max(l,Math.min(x,h));function mesh(){const b=verts.slice();verts=[];return {b,n:b.length/STRIDE};}`+cut('function col(s)','// Partition static triangles')+cut('function bar3(a,b,r,paint','function neonBar(')+cut('function tube(x,y,z,r,w,s,n','const playerModels=')+read('public/pilots.js','utf8'),env);
for(const [name,expr] of [['kart','kart(garage[4],true).b'],['kartMedium','mediumKart(garage[4],true).b'],['kartFar','farKart(4).b']]){
 const a=vm.runInContext(expr,env);writeFileSync(join(out,name+'.bin'),Buffer.from(new Float32Array(a).buffer));
}
console.log('Kazan exact software scene',ctx.result.scene.length/30,'roof',ctx.result.roof.length/30,'triangles');
