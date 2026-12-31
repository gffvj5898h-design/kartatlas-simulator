// Exports actual model geometry from game code; no substitute mesh or geometry
// reconstruction. Occupied and empty are independent bakes.
import {readFileSync as read,writeFileSync as write,mkdirSync as mkdir} from 'node:fs';
import vm from 'node:vm';
const h=read('public/index.html','utf8'),p=read('public/pilots.js','utf8'),out=process.argv[2]||'/tmp/ekart-ao';
const cut=(a,b)=>h.slice(h.indexOf(a),h.indexOf(b,h.indexOf(a)));
const e=vm.createContext({console,isKazan:false,isShikana:false,isParis:false,window:{},atob,Uint8Array,DataView,ArrayBuffer,Float32Array});
vm.runInContext(`let verts=[],colors={};const gl={soft:false};const {PI,sin:S,cos:C,hypot:H,min,max,abs,atan2:A}=Math,TAU=PI*2,clamp=(x,l,h)=>Math.max(l,Math.min(x,h));function mesh(){const b=verts.slice();verts=[];return {b,n:b.length/STRIDE};}`+cut('function col(s)','// Partition static triangles')+cut('function bar3(a,b,r,paint','function neonBar(')+cut('function tube(x,y,z,r,w,s,n','const playerModels=')+p,e);
mkdir(out,{recursive:true});
for(const [name,empty] of [['occupied',false],['empty',true]]){
 const mesh=vm.runInContext(`kart(garage[5],true,${empty}).b`,e);
 write(out+'/'+name+'.bin',Buffer.from(new Float32Array(mesh).buffer));
 console.log(name,mesh.length/30,'triangles');
}
