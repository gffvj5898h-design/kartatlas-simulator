import vm from 'node:vm';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
const software=process.argv.includes('--software'),seat=process.argv.includes('--seat'),feet=process.argv.includes('--feet'),brand=process.argv.includes('--brand'),shadow=process.argv.includes('--shadow'),envHD=process.argv.includes('--env-hd');
for(const path of process.argv.slice(2).filter(x=>x!=='--software'&&x!=='--seat'&&x!=='--feet'&&x!=='--brand'&&x!=='--shadow'&&x!=='--env-hd')){
 const h=readFileSync(path,'utf8'),out=path.replace(/\.html$/,'')+'-render';mkdirSync(out,{recursive:true});
 const walls=JSON.parse(h.split('const walls=')[1].split(',kirovRoute=')[0]),route=JSON.parse(h.split(',kirovRoute=')[1].split(';')[0]);
 const context=vm.createContext({walls,route,gl:{soft:software}});
 const cut=(a,b)=>h.slice(h.indexOf(a),h.indexOf(b,h.indexOf(a)));
 vm.runInContext(`
 const {PI,cos:C,sin:S,atan2:A,hypot:H,min,max,abs,sqrt,floor}=Math,clamp=(n,a,b)=>min(b,max(a,n)),TAU=PI*2;
 let verts=[],colors={},barriers=[];
 const ink='11161d',white='e4e9e9',lime='c2ff30',red='ff4935',blue='34bdff',steel='455164';
 const N=route.length,at=i=>route[(Math.round(i)%N+N)%N],theta=(i,d=1,k=5)=>{let a=at(i-d*k),b=at(i+d*k);return A(b[1]-a[1],b[0]-a[0])},diff=a=>A(S(a),C(a));
 function mesh(){const b={data:new Float32Array(verts)};verts=[];return {b}}
 ${cut('function col(s)','// Partition static triangles')}
 ${cut("const tubes=['bd493c'",'</script><script src="./lap-tv.js">')}
 ${cut('// Chamfered light frames.','const seasonGlows=')}
 bake();
 if(typeof bakeKirovAccumulatedRubber==='function')bakeKirovAccumulatedRubber();
 quad([-4,0,-4],[-4,0,92],[44,0,92],[44,0,-4],'373540');
 const ground=mesh();
 this.result={route,barriers,rail:overheadRails.b.data,hall:hall.b.data,detail:typeof kirovDetailMesh==='undefined'?new Float32Array(0):kirovDetailMesh?.b?.data??new Float32Array(0),fixture:typeof kirovFixtureMesh==='undefined'?new Float32Array(0):kirovFixtureMesh?.b?.data??new Float32Array(0),neonMesh:neonMesh.b.data,ground:ground.b.data,neon,mirrorBars,pillars,luminaires,asphalt,groundW,groundH};
 `,context);
 const d=context.result;
 for(const n of ['hall','detail','fixture','neonMesh','ground','rail','asphalt'])writeFileSync(out+'/'+n+'.bin',Buffer.from(d[n].buffer));
 writeFileSync(out+'/scene.json',JSON.stringify({route:d.route,barriers:d.barriers,neon:d.neon,pillars:d.pillars,luminaires:d.luminaires,mirrorBars:d.mirrorBars,width:d.groundW,height:d.groundH}));
 const shaderCode=h.slice(h.indexOf('shader(gl.VERTEX_SHADER'),h.indexOf('gl.linkProgram(prog)'));
 vm.runInNewContext(shaderCode,{isKazan:false,isShikana:false,isParis:false,surfaceNormals:true,realShadowCapable:shadow,realEnvironmentCapable:envHD,gl:{VERTEX_SHADER:'vert',FRAGMENT_SHADER:'frag'},shader:(type,src)=>writeFileSync(out+'/game.'+type,src)});
 const env=vm.createContext({console,isKazan:false,isShikana:false,isParis:false,window:{},atob,Uint8Array,DataView,ArrayBuffer,Float32Array});
 vm.runInContext(`let verts=[],colors={};const gl={soft:${software}};const {PI,sin:S,cos:C,hypot:H,min,max,abs,atan2:A}=Math,TAU=PI*2,clamp=(x,l,h)=>Math.max(l,Math.min(x,h));function mesh(){const b=verts.slice();verts=[];return {b,n:b.length/STRIDE};}`+cut('function col(s)','// Partition static triangles')+cut('function bar3(a,b,r,paint','function neonBar(')+cut('function tube(x,y,z,r,w,s,n','const playerModels=')+readFileSync('pilots.js','utf8')+readFileSync('kirov-body-asset.js','utf8'),env);
 for(const [name,i,empty] of [['kart11',5,false],['kartAMG',0,false],['kartEmpty',5,true],...(brand?['dam','bani'].flatMap(id=>{const i=vm.runInContext(`garage.findIndex(s=>s.id===${JSON.stringify(id)})`,env);return i<0?[]:[[id==='dam'?'kartDAM':'kartBani',i,false]];}):[])]){
  const k=vm.runInContext(`kart(garage[${i}],true,${empty})`,env);
  writeFileSync(out+'/'+name+'.bin',Buffer.from(new Float32Array(k.b).buffer));
  if(k.rigData)writeFileSync(out+'/'+name+'.rig',Buffer.from(k.rigData));
  const far=vm.runInContext(`farKart(${i}).b`,env);
  writeFileSync(out+'/'+name+'Far.bin',Buffer.from(new Float32Array(far).buffer));
 }
 if(feet)for(const [name,i] of [['FootAMG',0],['Foot11',5]]){
  const k=vm.runInContext(`box(.19,.109,0,1.28,.031,.748,'191b1d');rentalFootwell(garage[${i}]);pilotLegs(pilotSet(garage[${i}]),false,true,true);mesh()`,env);
  writeFileSync(out+'/'+name+'.bin',Buffer.from(new Float32Array(k.b).buffer));
 }
 if(seat){
  vm.runInContext(cut('let overlayNose=null,overlayNoseIndex=-1;','for(const m of [wheel,stopLights]'),env);
  for(const [name,i] of [['Seat11',5],['SeatAMG',0]]){
   const k=vm.runInContext(`kirovSeatRig(garage[${i}])`,env),nose=vm.runInContext(`kirovPhysicalNose(garage[${i}])`,env),overlayNose=vm.runInContext(`buildOverlayNose(garage[${i}])`,env);
   writeFileSync(out+'/'+name+'.bin',Buffer.from(new Float32Array(k.b).buffer));
   writeFileSync(out+'/'+name+'.rig',Buffer.from(k.rigData));
   writeFileSync(out+'/'+name+'Nose.bin',Buffer.from(new Float32Array(nose.b).buffer));
   writeFileSync(out+'/'+name+'OverlayNose.bin',Buffer.from(new Float32Array(overlayNose.b).buffer));
  }
  const wheel=vm.runInContext('wheel',env);
  writeFileSync(out+'/SeatWheel.bin',Buffer.from(new Float32Array(wheel.b).buffer));
  if(wheel.rigData)writeFileSync(out+'/SeatWheel.rig',Buffer.from(wheel.rigData));
 }
 console.log(path,d.hall.length/30,d.neonMesh.length/30);
}
