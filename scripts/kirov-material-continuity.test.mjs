import {test} from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync as read} from 'node:fs';
const html=read('public/index.html','utf8'),sw=read('public/sw.js','utf8');
test('Kirov continuous material pipeline is a scoped, cardinal optimized triplanar enhancement',()=>{
 const code=html.slice(html.indexOf('shader(gl.FRAGMENT_SHADER,'),html.indexOf('gl.linkProgram(prog)'));
 for(const track of ['kirov','kazan','shikana','paris']) for(const surfaceNormals of [false,true]){
  let s='';vm.runInNewContext(code,{isBetaCircuit:false,isKazan:track==='kazan',isShikana:track==='shikana',isParis:track==='paris',surfaceNormals,gl:{FRAGMENT_SHADER:0},shader:(_,src)=>s=src});
  if(track!=='kirov'){assert.doesNotMatch(s,/kirovWorldMaterial\(|kirovSurfaceDetail\(/);continue;}
  assert.match(s,/bool kirovSurfaceDetail\(float distance\)\{return kirovAirEnabled\(\)&&distance<70\.;\}/);
  const a=s.indexOf('vec4 kirovWorldMaterial('),b=s.indexOf('float kirovMaterialFresnel(',a),m=s.slice(a,b);
  for(const [axis,plane] of [['x','zy'],['y','xz'],['z','xy']])assert.ok(m.includes('if(weights.'+axis+'>.998)return texture2D(gravel,pos.'+plane+'*scale)'));
  assert.match(m,/surfaceTriGravel\(pos,weights,scale\)/);
  assert.match(s,/kirovWorldMaterial\(w,normal,vec2\(1\.45,\.95\)\)/);
  assert.match(s,/kirovWorldMaterial\(w,N,vec2\(coat<1\.715\?1\.9:4\.2\)\)/);
  assert.match(s,/kirovWorldMaterial\(w,normal,vec2\(2\.7,\.19\)\)/);
  assert.match(s,/kirovWorldMaterial\(w,normal,vec2\(\.27,9\.1\)\)/);
  assert.match(s,/kirovWorldMaterial\(w,smoothN,vec2\(\.24,8\.\)\)/);
  assert.match(s,/kirovWorldMaterial\(w,smoothN,vec2\(\.9,\.26\)\)/);
 }
 assert.match(sw,/-kirovMaterialContinuity1/);
});
test('bounded independent dielectric response and rough concrete reflection energy',()=>{
 const f=(c,f0)=>f0+(1-f0)*(1-Math.max(0,Math.min(1,c)))**5;
 for(const f0 of [.030,.035,.036,.038,.045,.075]){assert.equal(f(1,f0),f0);assert.equal(f(0,f0),1);let last=f(0,f0);for(let i=1;i<=100;i++){const now=f(i/100,f0);assert.ok(now<=last&&now>=f0&&now<=1);last=now;}}
 assert.match(html,/float concreteReflectivity=min\(\.34,fres\*roughResponse\*mix\(\.52,1\.,buff\)\)\*visibility/);
 assert.match(html,/float metalFresnel=kirovMaterialFresnel\(dot\(normal,ray\),\.075\)/);
 assert.match(html,/satinRoughness=clamp\(\.65\+\.16\*brush,\.48,\.80\)/);
});
