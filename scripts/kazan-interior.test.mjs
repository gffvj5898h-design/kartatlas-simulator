import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const html=readFileSync('public/index.html','utf8');
const terrain=html.match(/<script>\nconst isKazan=[\s\S]*?<\/script>/)[0].slice(8,-9);
const source=html.slice(html.indexOf('const N=route.length,at='),html.indexOf("const tubes=['"));
function fixture(query){const ctx=vm.createContext({window:{},URLSearchParams,location:{search:query}});for(const n of ['kazan.js','kazan-v2.js','kazan-v3.js','kazan-v3-width.js','kazan-pit.js','kazan-look.js'])vm.runInContext(readFileSync('public/'+n,'utf8'),ctx);vm.runInContext(terrain,ctx);return ctx;}
test('new pit mesh remains within the service rectangle; parked kart bumpers and wheels are finite',()=>{
 for(const q of ['?track=kazan&layout=2','?track=kazan&layout=3&width=wide']){
 const ctx=fixture(q);
 const r=vm.runInContext(`const {PI,cos:C,sin:S,atan2:A,hypot:H,min,max,abs}=Math;const neon=[],points=[],colors={};const col=s=>[1,1,1];
 function quad(a,b,c,d,shade){points.push(a,b,c,d);colors[shade]=(colors[shade]||0)+1}
 function box(x,y,z,l,h,b,shade){points.push([x-l/2,y-h/2,z-b/2],[x+l/2,y+h/2,z+b/2]);colors[shade]=(colors[shade]||0)+1;}
 function bar3(a,b,r,shade){points.push(a,b);colors[shade]=(colors[shade]||0)+1}
 function mesh(){}
 `+source+`\nbuildKazanPit(); const P=isKazanV3?window.EkartKazanV3Pit:window.EkartKazanPit;({finite:points.flat().every(Number.isFinite),minX:Math.min(...points.map(p=>p[0]))-P.x0,maxX:Math.max(...points.map(p=>p[0]))-P.x1,minZ:Math.min(...points.map(p=>p[2]))-P.z0,maxZ:Math.max(...points.map(p=>p[2]))-P.z1,colors,points:points.length})`,ctx);
 assert.ok(r.finite&&r.points>5000);assert.ok(r.minX>-.2&&r.maxX<.2&&r.minZ>-.2&&r.maxZ<.2,JSON.stringify(r));assert.ok(r.colors['111719']>=12*12);assert.ok(r.colors['161719']>=12*4*8);assert.ok(r.colors['65dd81']>=6);assert.ok(r.colors['268241']>=1);
 }
});
test('Kazan architectural materials and bridge glow are opt-in, no extra render surface',()=>{
 assert.match(html,/bridgeGlow=\(1\.-upper\)\*smoothstep/);assert.match(html,/if\(i%6===0\)stamp\(x,z,0,halfWidth\(i\)\*1\.02,3,242\)/);assert.match(html,/Dark rectangular fascia/);assert.match(html,/Full-height balcony glazing/);assert.match(html,/Fine vertical ribbed galvanized wall cladding/);
 const script=html.slice(html.indexOf('shader(gl.FRAGMENT_SHADER,'),html.indexOf('gl.linkProgram(prog)'));let emitted='';const ctx=vm.createContext({surfaceNormals:true,isKazan:false,gl:{FRAGMENT_SHADER:0},shader:(_,s)=>{emitted=s}});vm.runInContext(script,ctx);assert.doesNotMatch(emitted,/bridgeGlow|sideWall/);ctx.isKazan=true;vm.runInContext(script,ctx);assert.match(emitted,/bridgeGlow|sideWall/);
});
