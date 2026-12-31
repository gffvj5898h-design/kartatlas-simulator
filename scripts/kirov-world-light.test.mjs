import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync as read} from 'node:fs';
const html=read('public/index.html','utf8');
test('Kirov Maximum moving materials use actual strip coordinates, three BRDF evaluations and energy-replacing wrap reflection; no other venue branch',()=>{
 const code=html.slice(html.indexOf('shader(gl.FRAGMENT_SHADER,'),html.indexOf('gl.linkProgram(prog)'));
 for(const [k,s,p] of [[false,false,false],[true,false,false],[false,true,false],[false,false,true]])for(const surfaceNormals of [false,true]){
  let f='';vm.runInNewContext(code,{isKazan:k,isShikana:s,isParis:p,surfaceNormals,gl:{FRAGMENT_SHADER:0},shader:(_,src)=>f=src});
  if(k||s||p){
   assert.doesNotMatch(f,/Kirov production lighting|Automotive clearcoat|filmWrap/);
   continue;
  }
  assert.match(f,/if\(modern>\.5&&vehicleDetail>\.5\)\{/);
  assert.match(f,/float xa=w\.x<12\.4\?3\.8:w\.x<24\.6\?12\.4:24\.6/);
  assert.match(f,/vec3\(xa,4\.326,zl\)/);
  assert.match(f,/wx=wx\*wx\*\(3\.-2\.\*wx\)/);
  const a=f.indexOf('vec3 radiance=pkiLight(n,v,dirA'),b=f.indexOf('vec3 to0=',a);
  assert.equal((f.slice(a,b).match(/pkiLight\(/g)||[]).length,3);
  assert.match(f,/float filmWrap=decal\*coatedBody/);
  assert.match(f,/lin=lin\*\(1\.-reflectionMix\)\+roomHDR\*reflectionMix\*specVisibility/);
  assert.match(f,/if\(modern>\.5&&shellDielectric>\.5&&localModel.y<\.79\)/);
  assert.match(f,/if\(modern>\.5&&\(printedHelmet>\.5\|\|opticalVisor>\.5\)\)/);
 }
});
test('CPU showroom paint reflection is bounded and replaces energy; exactly three existing probe samples',()=>{
 const code=html.slice(html.indexOf('function softwareShowroomFinish('),html.indexOf('// The software fallback uses',html.indexOf('function softwareShowroomFinish(')));
 let probes=0,room=.08;
 const e=vm.createContext({softwareKartVisibility:()=>.84,softwareKartProbe:()=>{probes++;return room}});
 vm.runInContext(code+';this.shade=softwareShowroomFinish',e);
 const out=[.82,.82,.82];e.shade(null,out,[.3,.24,.55],[0,1,0],[.4,.8,.2],.4,.81,1,12.4,28);
 assert.equal(probes,3);assert.ok(out.every(v=>Number.isFinite(v)&&v>0&&v<.82),out);
 room=.95;const bright=[.20,.20,.20];probes=0;e.shade(null,bright,[.3,.24,.55],[0,1,0],[.4,.8,.2],.4,.81,1,12.4,28);
 assert.equal(probes,3);assert.ok(bright.every(v=>Number.isFinite(v)&&v>.20&&v<1.3),bright);
 probes=0;const fabric=[.18,.18,.18];e.shade(null,fabric,[.3,.4,.15],[0,1,0],[.4,.8,.2],.4,.115,1,12.4,28);
 assert.equal(probes,0);assert.ok(fabric.every(v=>v<.18),fabric);
});
