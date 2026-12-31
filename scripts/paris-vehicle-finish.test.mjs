import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync as read} from 'node:fs';
const html=read('public/index.html','utf8');
function shaders(h,k,s,p,normals){
 const parts={};const a=h.indexOf('shader(gl.VERTEX_SHADER,'),b=h.indexOf('gl.linkProgram(prog)',a);
 vm.runInNewContext(h.slice(a,b),{isKazan:k,isShikana:s,isParis:p,surfaceNormals:normals,gl:{VERTEX_SHADER:'v',FRAGMENT_SHADER:'f'},shader:(key,v)=>parts[key]=v});return parts;
}
const clean=s=>s.replace(/\s+/g,'');
test('Paris modern vehicle uses actual finite fixtures, filtered material classes and lower-deck mask; old branch retained',()=>{
 for(const norm of [true,false]){
  const {f}=shaders(html,false,false,true,norm);
  assert.match(f,/vec3 parisVehicleFinish/);assert.match(f,/parisLampDistance\(a,0\.\)/);assert.match(f,/parisLampDistance\(b,1\.\)/);
  assert.match(f,/1\.-lower\*clamp\(deck\.b\*\.86,0\.,\.86\)/);
  assert.match(f,/step\(\.175,coating\)\*step\(coating,\.185\)/);
  assert.match(f,/if\(modern>\.5\)\{\s*vec3 finish=parisVehicleFinish[\s\S]*?return;\s*\}\s*vec3 pkiColor=pkiMaterial/);
  if(!norm)assert.doesNotMatch(f,/fwidth\(local\.y\*760/);
  for(const [k,s,p] of [[true,false,false],[false,true,false],[false,false,false]])assert.doesNotMatch(shaders(html,k,s,p,norm).f,/parisVehicleFinish/);
 }
});
if(process.env.PKI_FINISH_BASE_HTML)test('paired original moving shader, byte-exact vertex and all six non-Paris shader variants',()=>{
 const old=read(process.env.PKI_FINISH_BASE_HTML,'utf8');
 for(const norm of [true,false]){
  for(const [k,s,p] of [[true,false,false],[false,true,false],[false,false,false],[false,false,true]]){
   const a=shaders(old,k,s,p,norm),b=shaders(html,k,s,p,norm);assert.equal(clean(a.v),clean(b.v));
   if(!p)assert.equal(clean(a.f),clean(b.f));
   else {
    // Drop exactly the modern branch and helper; Classic/ghost/static shaders unchanged.
    const trimmed=b.f.replace(/\/\/ PKI moving surfaces[\s\S]*?(?=vec3 pkiMaterial)/,'').replace(/if\(modern>\.5\)\{\s*vec3 finish=parisVehicleFinish[\s\S]*?return;\s*\}/,'');
    assert.equal(clean(a.f),clean(trimmed));
   }
  }
 }
});
