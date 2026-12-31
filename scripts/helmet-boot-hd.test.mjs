import {readFileSync as read} from 'node:fs';
import vm from 'node:vm';import assert from 'node:assert/strict';import {test} from 'node:test';
const h=read('public/index.html','utf8'),p=read('public/pilots.js','utf8');const cut=(a,b)=>h.slice(h.indexOf(a),h.indexOf(b,h.indexOf(a)));
function ctx(soft=false,source=p){const e=vm.createContext({console,isKazan:false,isShikana:false,isParis:false,window:{},atob,Uint8Array,DataView,ArrayBuffer,Float32Array});vm.runInContext(`let verts=[],colors={};const gl={soft:${soft}};const {PI,sin:S,cos:C,hypot:H,min,max,abs,atan2:A}=Math,TAU=PI*2,clamp=(x,l,h)=>Math.max(l,Math.min(x,h));function mesh(){const b=verts.slice();verts=[];return {b,n:b.length/STRIDE};}`+cut('function col(s)','// Partition static triangles')+cut('function bar3(a,b,r,paint','function neonBar(')+cut('function tube(x,y,z,r,w,s,n','const playerModels=')+source,e);return e;}
const R=(e,s)=>vm.runInContext(s,e);
test('seven native 1024×512 wrap islands, precise distinct float keys and original rental slot',()=>{
 const png=read('public/helmet-print-hd.png');assert.equal(png.readUInt32BE(16),2048);assert.equal(png.readUInt32BE(20),2048);assert.equal(png[25],6);
 const e=ctx();const keys=R(e,`Object.values(ekPilotSets).map(s=>[pilotHelmetPrintKey(s,0,0),pilotHelmetPrintKey(s,1,1)])`);
 for(let i=0;i<7;i++)for(let j=0;j<2;j++){const v=keys[i][j],k=-v-4194305,x=k%2048,y=Math.floor(k/2048);assert.equal(v,Math.fround(v));assert.equal(x,((i+1)%2)*1024+j*1023);assert.equal(y,Math.floor((i+1)/2)*512+j*511);}
 assert.match(h,/if\(coatIn<=-4194305\.\)/);assert.match(h,/helmetPixels=x\.getImageData/);assert.match(h,/helmetTexture=true/);assert.match(read('public/sw.js','utf8'),/helmet-print-hd\.png/);
});
test('new sponsor wrap geometry in GPU and CPU, all Kirov team boots distinct; feet stay within fitted envelope',()=>{
 for(const soft of [true,false]){const e=ctx(soft);const rows=R(e,`garage.filter(s=>s.style).map(s=>{verts=[];pilotHelmet(s,pilotSet(s),false);const head=verts.slice();verts=[];kirovRacingBoot([[.377,.190,.216,.037,.039],[.402,.191,.216,.047,.049],[.451,.193,.216,.051,.056],[.506,.191,.215,.041,.054],[.553,.176,.213,.029,.048],[.575,.175,.21,.012,.033]],pilotSet(s),1);return {h:head,b:verts.slice()}})`);
  const names=new Set();for(const {h,b} of rows){assert.ok(h.every(Number.isFinite)&&b.every(Number.isFinite));assert.ok(h.filter((v,i)=>i%10===9&&v<=-4194305).length>6000);let c=[0,0,0];for(let i=0;i<b.length;i+=10){assert.ok(b[i]>.36&&b[i]<.59&&b[i+1]>.145&&b[i+1]<.28&&b[i+2]>.14&&b[i+2]<.29);for(let j=0;j<3;j++)c[j]+=b[i+3+j];}names.add(c.map(Math.round).join(':'));}assert.equal(names.size,7);
 }
});
test('mechanical pedals sit just ahead of boot landmark, both left/right pads visible in CPU and GPU',()=>{
 for(const soft of [false,true]){const e=ctx(soft);const m=R(e,'verts=[];rentalFootwell(garage[0]);verts.slice()');for(const side of [-1,1]){const rows=[];for(let i=0;i<m.length;i+=10)if(m[i+9]===1.44&&m[i]>.55&&m[i]<.595&&m[i+1]>.175&&m[i+1]<.29&&side*m[i+2]>.14&&side*m[i+2]<.28)rows.push(m.slice(i,i+3));assert.ok(rows.length>=50);}}
 assert.match(h,/gearFeet\)\{X\+=\.48\*C\(a\)/);assert.match(h,/feetFocus/);assert.match(h,/rentalFootwell\(skin,animatedFeet\);/);
});
test('Maximum garage helmet gets a dense curved mesh without changing race LOD',()=>{
 for(const soft of [true,false]){
  const e=ctx(soft);const rows=R(e,`let helmetShowcaseDetail=false;[false,true,false].map(flag=>{helmetShowcaseDetail=flag;verts=[];pilotHelmet(garage[0],pilotSet(garage[0]),false);return {total:verts.length/30,wrap:verts.filter((v,i)=>i%10===9&&v<=-4194305).length/3,finite:verts.every(Number.isFinite)}})`);
  assert.deepEqual(rows[0],rows[2]);assert.ok(rows[1].finite);assert.ok(rows[1].wrap>rows[0].wrap*1.9);assert.ok(rows[1].total<11000);
 }
 assert.match(h,/menu&&gearView&&!gearFeet&&maximumQuality&&!isMultilevel\?gearPilotMesh\(\)/);
 assert.match(h,/helmetShowcaseDetail=false;\}/);
});
test('software native texture is only allocated when size changes, returns to racing size',()=>{
 const sizes=[];let reads=0;
 const e=vm.createContext({cv:{dataset:{}},document:{createElement(){const c={width:0,height:0,getContext(){return {drawImage(){sizes.push(c.width)},getImageData(){reads++;return {data:{size:c.width}}}}}};return c}}});
 vm.runInContext('let helmetPixels=null,helmetRasterSize=1024,helmetPrintImage={complete:true,naturalWidth:2048,naturalHeight:2048},lastStill=null;'+cut('function prepareHelmetPrint(native)','if(gl.soft&&!isMultilevel){helmetPrintImage=new Image();'),e);
 R(e,'prepareHelmetPrint(false);prepareHelmetPrint(false);prepareHelmetPrint(true);prepareHelmetPrint(true);prepareHelmetPrint(false)');
 assert.deepEqual(sizes,[1024,2048,1024]);assert.equal(reads,3);assert.equal(e.cv.dataset.helmetPrint,'512×256');
});
test('Russell visor brow has its own cyan-wrap UV strip, no triangle crosses atlas seam',()=>{
 for(const soft of [true,false]){
  const e=ctx(soft),rows=R(e,`verts=[];pilotHelmet(garage[0],pilotSet(garage[0]),false);let out=[];for(let i=0;i<verts.length;i+=30){const tri=[verts[i+9],verts[i+19],verts[i+29]];if(tri.every(k=>k<=-4194305)){const tex=tri.map(k=>-k-4194305),xy=tex.map(k=>[k%2048-1024,Math.floor(k/2048)]);if(xy.every(([x,y])=>y>=222&&y<=250&&(x<=223||x>=800)))out.push(xy);}}out`);
  assert.ok(rows.length>40);assert.ok(rows.every(t=>Math.max(...t.map(q=>q[0]))-Math.min(...t.map(q=>q[0]))<225));
 }
});
test('Russell visor is fitted within 5 mm of shell; printed band shares the exact glass boundary',()=>{
 const instrumented=p.replace(' const normalAt=(p,a,v)=>{',' globalThis.visorProbe={visor,pt};\n const normalAt=(p,a,v)=>{');
 for(const soft of [true,false]){
  const e=ctx(soft,instrumented);
  const x=R(e,`verts=[];pilotHelmet(garage[0],pilotSet(garage[0]),false);const {visor}=visorProbe;
  const samples=[];for(let i=0;i<=24;i++)for(let j=0;j<=16;j++){let a=-1.36+2.72*i/24,v=j/16,q=visor(a,v,0),r=visor(a,v);samples.push(H(...r.map((v,k)=>v-q[k])));}
  const glass=new Set(),ink=new Set();for(let i=0;i<verts.length;i+=10){const key=verts[i+9],point=verts.slice(i,i+3).map(v=>v.toFixed(7)).join(':');if(key===.97)glass.add(point);if(key<=-4194305){const tex=-key-4194305;if(Math.floor(tex/2048)===250)ink.add(point);}}
  const edge=[];const n=gl.soft?34:44;for(let i=0;i<=n;i++){const a=-1.36+2.72*i/n;edge.push(visor(a,.19).map(v=>v.toFixed(7)).join(':'));}
  ({min:Math.min(...samples),max:Math.max(...samples),edge:edge.length,joined:edge.filter(k=>glass.has(k)&&ink.has(k)).length})`);
  assert.ok(x.min>.004&&x.max<.0048,JSON.stringify(x));assert.equal(x.joined,x.edge);
 }
});
test('Russell clear spoiler follows crown-to-nape contour and stays exclusive to AMG',()=>{
 for(const soft of [true,false]){
  const e=ctx(soft),x=R(e,`garage.filter(s=>s.style).map(s=>{verts=[];pilotHelmet(s,pilotSet(s),false);const q=[];for(let i=0;i<verts.length;i+=10)if(verts[i+9]>1.235&&verts[i+9]<1.255)q.push([verts[i],verts[i+1],verts[i+2],verts[i+9]]);return {style:s.style,count:q.length,lo:q.length?Math.min(...q.map(p=>p[1])):0,hi:q.length?Math.max(...q.map(p=>p[1])):0,edge:q.filter(p=>p[3]===1.25).length};})`);
  for(const s of x)if(s.style==='amg'){assert.ok(s.count>500&&s.edge>0);assert.ok(s.hi-s.lo>.24,JSON.stringify(s));}else assert.equal(s.count,0);
 }
 assert.match(h,/gl\.blendFuncSeparate\(gl\.SRC_ALPHA,gl\.ONE_MINUS_SRC_ALPHA/);
 assert.match(h,/if\(blendHelmet\)gl\.disable\(gl\.BLEND\)/);
});
test('CPU transparent clear spoiler composites existing pixels rather than painting over them',()=>{
 const e=vm.createContext({});vm.runInContext(`let w=8,h=8;let pix=new Uint32Array(64).fill(0xff302010),depth=new Float32Array(64),spanLeft=new Int32Array(8).fill(8),spanRight=new Int32Array(8).fill(0);const V={};const C=[200,220,240];`+cut('function tri(','// Exact conservative alpha occupancy'),e);
 const vals=R(e,`tri(1,1,1,6,1,1,1,6,1,0,C,C,C,null,null,null,false,false,1);[pix[2+2*w]&255,(pix[2+2*w]>>>8)&255,(pix[2+2*w]>>>16)&255,depth[2+2*w]]`);
 assert.deepEqual(Array.from(vals),[43,60,76,1]);
});
test('Russell spoiler upper ramp is a straight longitudinal plane with a distinct kick',()=>{
 const source=p.replace(' const normalAt=(u,t,lower)=>{',' globalThis.tailProbe={point,ridge};\n const normalAt=(u,t,lower)=>{');
 const e=ctx(false,source),x=R(e,`verts=[];pilotHelmet(garage[0],pilotSet(garage[0]),false);const {point,ridge}=tailProbe,pa=point(0,0),pb=point(0,ridge),pc=point(0,1),pd=point(0,ridge*.5);
 ({line:H(...pd.map((x,k)=>x-(pa[k]+pb[k])*.5)),kick:H(...pb.map((x,k)=>x-(pa[k]+(pc[k]-pa[k])*ridge))),z:pd[2]})`);
 assert.ok(x.line<1e-9);assert.ok(x.kick>.025);
});
test('new boot toe front is angled and matches both pedal planes in the real geometry',()=>{
 for(const soft of [true,false]){
  const e=ctx(soft);const rows=R(e,`[-1,1].map(k=>{verts=[];kirovRacingBoot([[.377,.190,.216,.037,.039],[.402,.191,.216,.047,.049],[.451,.193,.216,.051,.056],[.506,.191,.215,.041,.054],[.553,.176,.213,.029,.048],[.575,.175,.21,.012,.033]],pilotSet(garage[0]),k);let a=[];for(let i=0;i<verts.length;i+=10){const [x,y,z]=verts.slice(i,i+3);if(x>.56&&y>.215&&y<.255)a.push({gap:.584-.024*(y-.177)/.107-x,z:k*z,y})}return a})`);
  for(const a of rows){assert.ok(a.length>20);assert.ok(a.every(q=>q.gap>.002&&q.gap<.014&&q.z>=.16&&q.z<=.27));}
 }
});
