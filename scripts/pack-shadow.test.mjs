import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync as read} from 'node:fs';
import {grid,getTrack} from '../relay/kirov-physics.mjs';
const html=read('public/index.html','utf8');
const code=html.slice(html.indexOf('function packShadowPoses('),html.indexOf('function paintPack()'));
const ctx=vm.createContext({C:Math.cos,S:Math.sin});vm.runInContext(code,ctx);
const select=ctx.packShadowPoses,plain=v=>JSON.parse(JSON.stringify(v));
test('actual six kart grid on every venue: four additional unique displayed poses, exact heading and height',()=>{
 for(const id of ['kirov','kazan-v3','shikana','paris'])for(const dir of [1,-1]){
  const q=getTrack(id),g=grid(6,dir,q),me=g.pop(),field=g.map(r=>[r.x,r.z,r.a,0,q.levelAt(r.p*dir)]),nearest=field.reduce((a,b)=>Math.hypot(a[0]-me.x,a[1]-me.z)<Math.hypot(b[0]-me.x,b[1]-me.z)?a:b);
  const old=plain(field),extra=plain(select(field,nearest,true));
  assert.equal(extra.length,4);assert.deepEqual(extra,plain(field.filter(p=>p!==nearest).map(p=>[p[0],p[1],Math.cos(p[2]),Math.sin(p[2]),p[4]])));
  assert.deepEqual(plain(field),old);assert.equal(select(field,nearest,false).length,0);
 }
});
test('completed, malformed, missing and nearest rivals cannot accidentally leave stale shadows',()=>{
 const field=[[1,2,0,0,0],[3,4,0,1,0],[4,2,NaN,0,0],[4,2,0,0,NaN],[5,4,Math.PI,0,2.85],[8,8,Math.PI/2,0]];
 assert.deepEqual(plain(select(field,field[0],true)),[[5,4,-1,Math.sin(Math.PI),2.85],[8,8,Math.cos(Math.PI/2),1,0]]);
 assert.equal(select([field[0]],field[0],true).length,0);
 assert.equal(select([],null,true).length,0);
 assert.match(html,/packShadowPoses\(field,other,hasPack&&frameGfx\.shadows!=='basic'&&\(maximumQuality\|\|frameGfx\.shadows==='detail'\)&&!classic&&\(isMultilevel\|\|kartAOReady\)\)/);
 assert.match(html,/gl\.uniform1f\(U\.packShadowCount,extra\.length\)/);
 assert.match(html,/if\(!gl\.soft\)\{\s*const extra=packShadowPoses/);
 assert.match(html,/packShadowLevels,extra\[0\]\?\.\[4\]\?\?-100/);
});
test('actual shader code keeps extra occlusion bounded and same deck, no additional samplers or passes',()=>{
 const code=html.slice(html.indexOf('shader(gl.VERTEX_SHADER'),html.indexOf('gl.linkProgram(prog)'));
 for(const venue of ['kirov','kazan','shikana','paris'])for(const normal of [true,false]){
  let frag;
  vm.runInNewContext(code,{isKazan:venue==='kazan',isShikana:venue==='shikana',isParis:venue==='paris',surfaceNormals:normal,gl:{VERTEX_SHADER:'vert',FRAGMENT_SHADER:'frag'},shader:(type,src)=>{if(type==='frag')frag=src}});
  assert.match(frag,/uniform vec4 packShadow0,packShadow1,packShadow2,packShadow3;/);
  for(let i=0;i<4;i++){assert.match(frag,new RegExp('if\\(packShadowCount>'+ (i===0?'\\.5':i+'\\.5')+'\\)allOcclusion=max'));}
  assert.match(frag,/float allOcclusion=max\(playerOcclusion,rivalOcclusion\)/);
  assert.match(frag,/if\(floorShadowMode>\.5&&film>\.5&&packShadowCount>\.5\)/);
  assert.match(frag,/if\(max\(abs\(q\.x\),abs\(q\.y\)\)>=2\.8\)return vec3\(0\.\)/);
  if(venue!=='kirov'){
   assert.match(frag,/if\(deltaY>=\.76\)return 0\./);
   assert.match(frag,/packDeckShadow\(packShadow3,packShadowLevels\.w\)/);
   assert.match(frag,/tone\*=1\.-opponentOcclusion;/);
  }else assert.doesNotMatch(frag,/uniform vec4 packShadowLevels/);
 }
});
