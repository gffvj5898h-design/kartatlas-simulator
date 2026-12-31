/** Export actual Kazan terrain, geometry, material atlas and shader for native QA. */
import vm from 'node:vm';
import {readFileSync as read,writeFileSync as write,mkdirSync} from 'node:fs';
import {join} from 'node:path';
const [htmlPath,out,mode='gpu',query='?track=kazan&layout=3&width=wide',pilots='public/pilots.js']=process.argv.slice(2);
if(!htmlPath||!out)throw Error('arguments');mkdirSync(out,{recursive:true});
const shikana=new URLSearchParams(query).get('track')==='shikana',paris=new URLSearchParams(query).get('track')==='paris';
const h=read(htmlPath,'utf8'),terrain=h.match(/<script>\nconst isKazan=[\s\S]*?<\/script>/)[0].slice(8,-9);
const cut=(a,b)=>{const i=h.indexOf(a),j=h.indexOf(b,i);if(i<0||j<0)throw Error(a);return h.slice(i,j)};
const ctx=vm.createContext({window:{},URLSearchParams,location:{search:query}});
for(const n of ['kazan.js','kazan-v2.js','kazan-v3.js','kazan-v3-width.js','kazan-pit.js','kazan-look.js','shikana.js',...(paris?['paris-route.js','paris-scene.js']:[])])vm.runInContext(read('public/'+n,'utf8'),ctx);
if(paris&&process.env.EKART_PARIS_BASE_JS)vm.runInContext(read(process.env.EKART_PARIS_BASE_JS,'utf8'),ctx);
vm.runInContext(terrain,ctx);
vm.runInContext(`
const {PI,cos:C,sin:S,atan2:A,hypot:H,min,max,abs,sqrt,floor}=Math,TAU=PI*2,clamp=(n,a,b)=>min(b,max(a,n));
const gl={soft:${mode==='cpu'}},neon=[],mirrorBars=[];let verts=[],colors={};
function mesh(){const b={data:new Float32Array(verts)};verts=[];return {b,n:b.data.length/10}}
`+cut('function col(s)','// Partition static triangles')+cut('function bar3(a,b,r,paint','function neonBar(')+cut('const N=route.length,at=',"const tubes=['")+cut('function buildKazanSurfaceMask(',"let dummyTex,reflection")+`
const result=isParis?window.ekartBuildParis({route,widthAt:parisHalfWidthAt,at,theta,levelAt,slopeAt,quad,box,bar3,mesh,barriers,neon,col,look:parisLook,material:shikanaMaterial}):isShikana?window.ekartBuildShikana({route,widthAt:shikanaHalfWidthAt,at,theta,levelAt,slopeAt,quad,box,bar3,mesh,barriers,neon,col,look:shikanaLook,material:shikanaMaterial}):{scene:buildKazan(),roof:kazanRoof};
const atlas=buildKazanSurfaceMask(route,isParis?parisHalfWidthAt:isShikana?shikanaHalfWidthAt:kazanHalfWidthAt);this.result={scene:result.scene.b.data,roof:result.roof.b.data,route,neon,barriers,atlas,shots:multilevelLook.shots};
`,ctx);
const d=ctx.result;
for(const n of ['scene','roof'])write(join(out,n+'.bin'),Buffer.from(d[n].buffer));
write(join(out,'atlas.bin'),Buffer.from(d.atlas.pixels));write(join(out,'scene.json'),JSON.stringify({route:d.route,neon:d.neon,barriers:d.barriers,width:d.atlas.width,height:d.atlas.height,shots:d.shots,shikana,paris}));
vm.runInNewContext(cut('shader(gl.VERTEX_SHADER','gl.linkProgram(prog)'),{isKazan:!shikana&&!paris,isShikana:shikana,isParis:paris,surfaceNormals:true,gl:{VERTEX_SHADER:'vert',FRAGMENT_SHADER:'frag'},shader:(type,src)=>write(join(out,'game.'+type),src)});
const env=vm.createContext({console,isKazan:!shikana&&!paris,isShikana:shikana,isParis:paris,window:{},atob,Uint8Array,DataView,ArrayBuffer,Float32Array});
vm.runInContext(`let verts=[],colors={};const gl={soft:${mode==='cpu'}};const {PI,sin:S,cos:C,hypot:H,min,max,abs,atan2:A}=Math,TAU=PI*2,clamp=(x,l,h)=>Math.max(l,Math.min(x,h));function mesh(){const b=verts.slice();verts=[];return {b,n:b.length/STRIDE};}`+cut('function col(s)','// Partition static triangles')+cut('function bar3(a,b,r,paint','function neonBar(')+cut('function tube(x,y,z,r,w,s,n','const playerModels=')+read(pilots,'utf8'),env);
if(paris)for(const n of ['pki-near.js','pki-ultra.js','pki-model.js'])vm.runInContext(read('public/'+n,'utf8'),env);
const kart=vm.runInContext(paris?'parisModel("ultra",true)':shikana?'kart(garage[1],true)':'kart(garage[4],true)',env);
write(join(out,'kart.bin'),Buffer.from(new Float32Array(kart.b).buffer));
if(paris&&process.env.EKART_PKI_FINISH_QA==='1'){
 const near=vm.runInContext("parisModel('near',true)",env);
 write(join(out,'pkiNear.bin'),Buffer.from(new Float32Array(near.b).buffer));
}

if(process.env.EKART_KART_QA==='1')for(const [n,expr] of [['teen','kart(garage[2],true)'],['teenEmpty','kart(garage[2],true,true)'],['adult','kart(garage[3],true)'],['sportEmpty','kart(garage[4],true,true)'],['adultEmpty','kart(garage[3],true,true)']]){
 const k=vm.runInContext(expr,env);write(join(out,n+'.bin'),Buffer.from(new Float32Array(k.b).buffer));
}
if(paris&&process.env.EKART_PARIS_SEAT_QA==='1'){
 for(const [name,lod] of [['AdultSeat','near'],['SportSeat','ultra'],['TeenSeat','near']]){
  const rig=vm.runInContext(`parisSeatRig('${lod}')`,env),nose=vm.runInContext(`parisSeatNose('${lod}')`,env),old=vm.runInContext("parisModel('ultra',false,true,true)",env);
  write(join(out,name+'.bin'),Buffer.from(new Float32Array(rig.b).buffer));write(join(out,name+'.rig'),Buffer.from(rig.rigData));
  write(join(out,name+'Nose.bin'),Buffer.from(new Float32Array(nose.b).buffer));write(join(out,name+'OldNose.bin'),Buffer.from(new Float32Array(old.b).buffer));
 }
 for(const part of env.window.EkartPkiGeometry.ultra.filter(p=>p.name.startsWith('wheel-')&&p.name.includes('front'))){
  const wheel=vm.runInContext(`decodePkiPart(window.EkartPkiGeometry.ultra.find(p=>p.name===${JSON.stringify(part.name)}),false)`,env);
  write(join(out,part.name+'.bin'),Buffer.from(wheel.buffer));
 }
 write(join(out,'wheels.json'),JSON.stringify(env.window.EkartPkiGeometry.ultra.filter(p=>p.name.startsWith('wheel-')&&p.name.includes('front')).map(p=>({name:p.name,pivot:p.pivot}))));
}
if(!paris&&process.env.EKART_RSX_SEAT_QA==='1'){
 vm.runInContext(cut('const noses=garage.map(s=>','for(const m of [...noses'),env);
 for(const [name,i] of [...(shikana?[['TeenSeat',0],['AdultSeat',1],['SportSeat',7]]:[['TeenSeat',2],['AdultSeat',3],['SportSeat',4]])]){
  const k=vm.runInContext(`kirovSeatRig(garage[${i}])`,env),nose=vm.runInContext(`kirovPhysicalNose(garage[${i}])`,env),old=vm.runInContext(`noses[${i}]`,env);
  write(join(out,name+'.bin'),Buffer.from(new Float32Array(k.b).buffer));write(join(out,name+'.rig'),Buffer.from(k.rigData));
  write(join(out,name+'Nose.bin'),Buffer.from(new Float32Array(nose.b).buffer));write(join(out,name+'OldNose.bin'),Buffer.from(new Float32Array(old.b).buffer));
 }
}
console.log(mode,query,d.scene.length/30,d.roof.length/30);
