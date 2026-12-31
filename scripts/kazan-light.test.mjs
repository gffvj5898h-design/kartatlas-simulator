import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const html=readFileSync('public/index.html','utf8');
const terrain=html.match(/<script>\nconst isKazan=[\s\S]*?<\/script>/)[0].slice(8,-9);
const source=html.slice(html.indexOf('const N=route.length,at='),html.indexOf("const tubes=['"));
function fixture(query){
 const ctx=vm.createContext({window:{},URLSearchParams,location:{search:query}});
 for(const name of ['kazan.js','kazan-v2.js','kazan-v3.js','kazan-v3-width.js','kazan-pit.js','kazan-look.js']) vm.runInContext(readFileSync('public/'+name,'utf8'),ctx);
 vm.runInContext(terrain,ctx);
 return ctx;
}
test('neutral roof is a separate overhead-hidden mesh and supports/lamps are outside lanes',()=>{
 for (const q of ['?track=kazan&layout=2','?track=kazan&layout=3&width=legacy','?track=kazan&layout=3&width=wide']){
 const ctx=fixture(q);
 const r=vm.runInContext(`
 const {PI,cos:C,sin:S,atan2:A,hypot:H,min,max,abs}=Math;
 const neon=[],buffers=[],boxes=[];
 let quads=[];
 const col=s=>[1,1,1];
 function quad(a,b,c,d,s,f=1,smooth=null,coat=.13){quads.push([a,b,c,d,s,coat]);}
 function box(...args){boxes.push(args)}
 function bar3(){}
 function mesh(){const b={quads,boxes:boxes.splice(0)};quads=[];buffers.push(b);return b}
 `+source+`
 buildKazan();
 const [hall,roof]=buffers,columns=hall.boxes.filter(b=>b[6]==='b9c4c5'),lamps=roof.quads.filter(b=>b[4]==='f4f6f3'),panels=roof.quads.filter(b=>b[5]===1.63);
 const margin=Math.min(...columns.flatMap(b=>route.map(([x,z],k)=>H(b[0]-x,b[2]-z)-kazanHalfWidthAt(k))));
 const expected=[];
 for(let i=0;i<N;i+=5)for(const side of [-1,1]){
  const j=min(N,i+5),edge=k=>{const [x,z]=at(k),thetaK=theta(k),w=kazanHalfWidthAt(k)*side;return [x-w*S(thetaK),levelAt(k),z+w*C(thetaK)]};
  const a=edge(i),b=edge(j),dx=b[0]-a[0],dz=b[2]-a[2];expected.push([a[0],a[2],dx,dz,dx*dx+dz*dz,(a[1]+b[1])/2]);
 }
 const error=Math.max(...barriers.flatMap((b,i)=>b.map((v,k)=>Math.abs(v-expected[i][k]))));
 ({columnCount:columns.length,margin,lamps:lamps.length,panels:panels.length,roofMin:Math.min(...panels.flatMap(b=>b.slice(0,4).map(p=>p[1]))),roofOnHall:hall.quads.filter(b=>b[5]===1.63).length,asphalt:hall.quads.filter(b=>b[5]===1.60).length,barriers:barriers.length,error})
 `,ctx);
 assert.ok(r.columnCount>0);assert.ok(r.margin>=1.4);assert.ok(r.panels>100);assert.ok(r.lamps>150);assert.ok(r.roofMin>=7);assert.equal(r.roofOnHall,0);assert.ok(r.asphalt>450);assert.ok(r.error<1e-10);
 console.log(q,r);
 }
 assert.match(html,/draw\(kazanScene\);if\(!above\)draw\(kazanRoof\)/);
});
test('Kazan analytic static material pass is opt-in at shader construction; no extra reflection framebuffer',()=>{
 const script=html.slice(html.indexOf('shader(gl.FRAGMENT_SHADER,'),html.indexOf('gl.linkProgram(prog)'));
 let source='';
 const ctx=vm.createContext({surfaceNormals:true,isKazan:false,gl:{FRAGMENT_SHADER:0},shader:(_,s)=>{source=s}});
 vm.runInContext(script,ctx);
 assert.doesNotMatch(source,/Kazan hall uses/);
 assert.match(source,/float lx=w\.x<8\.1/);assert.match(source,/4\.45-w\.y/);
 ctx.isKazan=true;vm.runInContext(script,ctx);
 assert.match(source,/Kazan hall uses/);assert.match(source,/float lx=9\.\+8\./);assert.match(source,/6\.43-w\.y/);
 assert.match(source,/tone\+=vec3\(.22,.235,.25\)\*strip/);
 assert.doesNotMatch(source,/\$\{/);
});
test('Kazan venue reference palette retains guardrail physics and uses green shoulders, black bumpers and resin',()=>{
 const ctx=fixture('?track=kazan&layout=3&width=wide');
 const result=vm.runInContext(`const {PI,cos:C,sin:S,atan2:A,hypot:H,min,max,abs}=Math;
 const neon=[],colors={},resin=[];
 const col=s=>[1,1,1];
 function quad(a,b,c,d,shade,f=1,smooth=null,coat=.13){colors[shade]=(colors[shade]||0)+1;if(coat===1.60)resin.push(shade)}
 function box(){}function bar3(){}function mesh(){return {}}
 `+source+`\nbuildKazan();({colors,resin,barriers:barriers.length,N})`,ctx);
 assert.equal(result.barriers,Math.ceil(result.N/5)*2);
 assert.ok(result.colors['218842']>100&&result.colors['28753c']>100);
 assert.ok(result.colors['191c1e']>300&&result.colors['d7dcd8']>500);
 assert.ok(result.resin.every(s=>['545550','454744'].includes(s)));
 assert.equal(result.colors['2e3b63'],undefined);assert.equal(result.colors['293c66'],undefined);
});
