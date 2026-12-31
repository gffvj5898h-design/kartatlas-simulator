/** Compare Sodi actual mesh & shader in a single controlled QA hall.
 * Use an existing exported scene ONLY as a consistent backdrop, not a Kazan photo.
 * Usage: node scripts/export-sodi-render.mjs SCENE_DIR OUT_DIR HTML [atlas png]
 */
import vm from 'node:vm';
import {readFileSync as read,writeFileSync,mkdirSync,copyFileSync} from 'node:fs';
import {join} from 'node:path';
const [sceneDir,out,htmlPath,atlas,pilotPath]=process.argv.slice(2);
if(!sceneDir||!out||!htmlPath)throw Error('missing arguments');
mkdirSync(out,{recursive:true});
for(const f of ['hall.bin','neonMesh.bin','ground.bin','asphalt.bin'])copyFileSync(join(sceneDir,f),join(out,f));
const scene=JSON.parse(read(join(sceneDir,'scene.json'),'utf8'));
scene.qa_model='sodi';writeFileSync(join(out,'scene.json'),JSON.stringify(scene));
if(atlas)copyFileSync(atlas,join(out,'livery-atlas.png'));
const h=read(htmlPath,'utf8'),pilots=read(pilotPath??'public/pilots.js','utf8');
const cut=(a,b)=>{const i=h.indexOf(a),j=h.indexOf(b,i);if(i<0||j<0)throw Error(a);return h.slice(i,j)};
const shader=h.slice(h.indexOf('shader(gl.VERTEX_SHADER'),h.indexOf('gl.linkProgram(prog)'));
vm.runInNewContext(shader,{isKazan:true,isShikana:false,isParis:false,surfaceNormals:true,gl:{VERTEX_SHADER:'vert',FRAGMENT_SHADER:'frag'},shader:(type,src)=>writeFileSync(join(out,'game.'+type),src)});
const env=vm.createContext({console,isKazan:true,isShikana:false,isParis:false,window:{},atob,Uint8Array,DataView,ArrayBuffer,Float32Array});
vm.runInContext(`let verts=[],colors={};const gl={soft:false};const {PI,sin:S,cos:C,hypot:H,min,max,abs,atan2:A}=Math,TAU=PI*2,clamp=(x,l,h)=>Math.max(l,Math.min(x,h));function mesh(){const b=verts.slice();verts=[];return {b,n:b.length/STRIDE};}`+cut('function col(s)','// Partition static triangles')+cut('function bar3(a,b,r,paint','function neonBar(')+cut('function tube(x,y,z,r,w,s,n','const playerModels=')+pilots,env);
for(const [name,i,empty] of [['kart11',4,false],['kartAMG',3,false],['kartEmpty',4,true]]){
 const k=vm.runInContext(`kart(garage[${i}],true,${empty})`,env);
 writeFileSync(join(out,name+'.bin'),Buffer.from(new Float32Array(k.b).buffer));
 if(k.rigData)writeFileSync(join(out,name+'.rig'),Buffer.from(k.rigData));
 const f=vm.runInContext(`farKart(${i}).b`,env);
 writeFileSync(join(out,name+'Far.bin'),Buffer.from(new Float32Array(f).buffer));
 console.log(name,i,k.b.length/30,'triangles',f.length/30,'far',!!k.rigData,'rig');
}
