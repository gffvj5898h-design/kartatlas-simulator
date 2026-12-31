import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const html=readFileSync('public/index.html','utf8');
const terrain=html.match(/<script>\nconst isKazan=[\s\S]*?<\/script>/)[0].slice(8,-9);
const source=html.slice(html.indexOf('const N=route.length,at='),html.indexOf("const tubes=['"));
for (const query of ['?track=kazan&layout=2','?track=kazan&layout=3&width=legacy','?track=kazan&layout=3&width=wide']){
 test('Kazan refreshed static scenery emits finite geometry without changing barriers: '+query,()=>{
  const ctx=vm.createContext({window:{},URLSearchParams,location:{search:query}});
  for(const name of ['kazan.js','kazan-v2.js','kazan-v3.js','kazan-v3-width.js','kazan-pit.js','kazan-look.js']) vm.runInContext(readFileSync('public/'+name,'utf8'),ctx);
  vm.runInContext(terrain,ctx);
  const result=vm.runInContext(`
  const {PI,cos:C,sin:S,atan2:A,hypot:H,min,max,abs}=Math;
  const neon=[];
  let triangles=0,boxes=0,finite=true;
  const col=s=>[1,1,1];
  function quad(a,b,c,d){triangles+=2;finite&&=[a,b,c,d].flat().every(Number.isFinite);}
  function box(...args){boxes++;finite&&=args.slice(0,6).every(Number.isFinite);}
  function bar3(a,b,r){finite&&=[...a,...b,r].every(Number.isFinite);}
  function mesh(){return {triangles,boxes};}
  `+source+`
  buildKazan();
  ({triangles,boxes,finite,barriers,N,expected:Math.ceil(N/5)*2})`,ctx);
  assert.ok(result.finite);assert.ok(result.triangles>20000);assert.equal(result.barriers.length,result.expected);
  console.log(query,result.triangles,result.boxes);
 });
}
test('Kazan scoreboard safely mounts left of the first ramp on each layout and uses live timing',()=>{
 const tv=readFileSync('public/lap-tv.js','utf8');
 for(const query of ['?track=kazan&layout=2','?track=kazan&layout=3&width=legacy','?track=kazan&layout=3&width=wide']){
  const ctx=vm.createContext({window:{},URLSearchParams,location:{search:query}});
  for(const name of ['kazan.js','kazan-v2.js','kazan-v3.js','kazan-v3-width.js','kazan-pit.js','kazan-look.js']) vm.runInContext(readFileSync('public/'+name,'utf8'),ctx);
  vm.runInContext(terrain,ctx);
  const r=vm.runInContext(`
   const {PI,atan2:A,cos:C,sin:S}=Math,N=route.length;
   const at=i=>route[(Math.round(i)%N+N)%N],theta=(i,d=1,k=5)=>{const a=at(i-d*k),b=at(i+d*k);return A(b[1]-a[1],b[0]-a[0])};
   let verts=[],drawn=0;
   const STRIDE=1,gl={createBuffer:()=>({}),bindBuffer:()=>{},bufferData:()=>{}};
   function box(){} function quad(){} function mesh(){return {stand:true}} function inLens(){return true}
   function draw(m){if(!m.stand)drawn++}
  `+tv+`
   const P=kazanLapTvPosition;
   drawLapTv(P.x-5*C(P.a),P.z-5*S(P.a),timingTvData('go',8.4,29.3,2,false));
   ({P,drawn,face:lapTvFace(1,.5,0),minMargin:Math.min(...route.map(([x,z,y],i)=>y>=1.8?Infinity:Math.hypot(x-P.x,z-P.z)-kazanHalfWidthAt(i)))})`,ctx);
  assert.ok(r.P);assert.ok(r.minMargin>.65);assert.equal(r.drawn,1);
 }
});
