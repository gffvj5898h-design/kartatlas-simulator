import {readFileSync as read} from 'node:fs';
import vm from 'node:vm';import assert from 'node:assert/strict';import {test} from 'node:test';
const html=read('public/index.html','utf8'),pilots=read('public/pilots.js','utf8');
const cut=(a,b)=>{const i=html.indexOf(a),j=html.indexOf(b,i);assert.ok(i>=0&&j>=0,a);return html.slice(i,j);};
function ctx(soft=false,venue='kirov'){
 const e=vm.createContext({console,isKazan:venue==='kazan',isShikana:venue==='shikana',isParis:false,window:{},atob,Uint8Array,DataView,ArrayBuffer,Float32Array});
 vm.runInContext(`let verts=[],colors={},damPaintPending=false;const gl={soft:${soft}};const {PI,sin:S,cos:C,hypot:H,min,max,abs,atan2:A}=Math,TAU=PI*2,clamp=(x,l,h)=>Math.max(l,Math.min(x,h));function mesh(){const b=verts.slice(),damPaint=damPaintPending;damPaintPending=false;verts=[];return {b,n:b.length/STRIDE,damPaint};}`+cut('function col(s)','// Partition static triangles')+cut('function bar3(a,b,r,paint','function neonBar(')+cut('function tube(x,y,z,r,w,s,n','const playerModels=')+pilots,e);return e;
}
const R=(e,s)=>vm.runInContext(s,e);
const DAM=k=>k<=-8388609&&k>=-12582912;
test('DAM Racing 75 appends a selectable Kirov skin and preserves original named F1 teams',()=>{
 const e=ctx();const s=R(e,'garage[15]');assert.equal(s.id,'dam');assert.equal(s.raceNumber,'75');assert.ok(s.dam);assert.equal(R(e,'originalGarageSize'),11);assert.equal(R(e,'Object.keys(ekPilotSets).length'),7);
 const a=read('public/dam-racing-atlas.png');assert.equal(a.readUInt32BE(16),2048);assert.equal(a.readUInt32BE(20),2048);assert.equal(a[25],6);
 assert.match(read('public/sw.js','utf8'),/dam-racing-atlas\.png/);
 for(const venue of ['kazan','shikana'])assert.equal(R(ctx(false,venue),'garage.some(s=>s.dam)'),false);
});
test('body, helmet, sleeves, chest and back map independent exact DAM UVs; GPU and CPU LODs stay bounded',()=>{
 for(const soft of [true,false]){
  const e=ctx(soft),p=R(e,'kart(garage[15],true)');assert.ok(p.damPaint);const a=p.b;
  assert.ok(a.every(Number.isFinite)&&a.length/30<70000);
  let body=0,helmet=0,cloth=0;
  for(let i=0;i<a.length;i+=30){const keys=[a[i+9],a[i+19],a[i+29]];if(keys.some(DAM)){
    assert.ok(keys.every(k=>DAM(k)&&Math.fround(k)===k),'mixed DAM triangle');
    const kind=Math.floor((-keys[0]-8388609)/2048);
    if(kind>=1536)cloth++;else if(a[i+1]>.8)helmet++;else body++;
  }}
  assert.ok(body>800&&helmet>1800&&cloth>300,JSON.stringify({soft,body,helmet,cloth}));
  const far=R(e,'farKart(15)');assert.ok(far.damPaint);assert.ok(far.b.length/30<10000);
  const ordinary=R(e,'kart(garage[5],true)');assert.equal(ordinary.damPaint,false);assert.equal(ordinary.b.some((v,i)=>i%10===9&&DAM(v)),false);
  const pilot=R(e,'verts=[];makePilot(garage[15],false);verts.length/30');assert.ok(pilot<14600,`${soft} pilot triangles: ${pilot}`);
 }
});
test('same five-slot sampler and CPU pixels are restored after each DAM draw',()=>{
 const code=cut('let damTexture=null,damPrint=null','let vinylAsset=null');
 const actions=[];const gl={soft:false,TEXTURE0:33984,TEXTURE_2D:3553,activeTexture:n=>actions.push(['unit',n]),bindTexture:(n,t)=>actions.push(['bind',t])};
 const g=vm.createContext({gl,rentalPrintTex:'ORIGINAL'});vm.runInContext(code+`damPrint={complete:true};damTexture='DAM';const restore=beginDamPaint();restore();`,g);
 assert.deepEqual(actions,[['unit',33989],['bind','DAM'],['unit',33984],['unit',33989],['bind','ORIGINAL'],['unit',33984]]);
 const cpu=vm.createContext({gl:{soft:true}});
 vm.runInContext(`let helmetPixels='ORIGINAL',helmetRasterSize=1024;`+code+`damPrint={complete:true};damPixels='DAM';damRasterSize=2048;const restore=beginDamPaint();if(helmetPixels!=='DAM'||helmetRasterSize!==2048)throw Error('wrong bind');restore();if(helmetPixels!=='ORIGINAL'||helmetRasterSize!==1024)throw Error('wrong restore');`,cpu);
 assert.match(html,/if\(coatIn<=-8388609\.\)/);
 assert.match(html,/raw<=-8388609\?8388609:4194305/);
 assert.match(html,/finally\{if\(blendHelmet\)gl\.disable\(gl\.BLEND\);if\(restoreDam\)restoreDam\(\)/);
});
