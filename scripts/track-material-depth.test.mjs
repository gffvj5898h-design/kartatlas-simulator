import {test} from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync as read} from 'node:fs';
const html=read('public/index.html','utf8'),sw=read('public/sw.js','utf8');
test('material atlas is licensed packaged POT resource, extra sampler only on capable Kirov hardware',()=>{
 const png=read('public/track-materials.png');assert.equal(png.readUInt32BE(16),1024);assert.equal(png.readUInt32BE(20),1024);assert.ok(png.length<3_000_000);
 assert.match(html,/const trackMaterialCapable=!gl.soft&&!isMultilevel&&gl.getParameter\(gl.MAX_TEXTURE_IMAGE_UNITS\)>=11/);
 assert.match(html,/sampler\(10,'trackMaterials'/);assert.match(html,/texture.src='.\/track-materials\.png\?v=2'/);
 assert.match(sw,/track-materials\.png/);assert.match(sw,/materialAtlas2/);
 const source=html.slice(html.indexOf('shader(gl.FRAGMENT_SHADER,'),html.indexOf('gl.linkProgram(prog)'));
 for(const cap of [false,true]){let glsl='';vm.runInNewContext(source,{isKazan:false,isShikana:false,isParis:false,isBetaCircuit:false,trackMaterialCapable:cap,surfaceNormals:true,gl:{FRAGMENT_SHADER:0},shader:(_,s)=>glsl=s});
  if(!cap){assert.doesNotMatch(glsl,/uniform sampler2D trackMaterials;/);continue;}
  assert.match(glsl,/uniform sampler2D trackMaterials;/);assert.match(glsl,/atlasWorldMaterial\(w,N,tile,vec2\(scale\),grad,mat,rough\)/);
  assert.match(glsl,/grad-=norm\*dot\(norm,grad\)/);assert.match(glsl,/roughness=mix\(roughness,clamp\(floorMat.a/);assert.match(glsl,/atlasFloorSlope/);assert.match(glsl,/materialAtlasTex\(v\*vec2\(\.50\),0\.\)/);
 }
});
test('optional separately culled hall microgeometry, ordinary hall and physics untouched',()=>{
 const a=html.indexOf('// Industrial finish detail on the existing slab'),b=html.indexOf('// Two-colour silhouette',a);const s=html.slice(a,b<0?html.indexOf('const hall=mesh(true)',a):b);
 assert.match(s,/const detailVertices=verts\.splice\(detailStart\)/);
 assert.match(s,/verts=detailVertices;kirovDetailMesh=mesh\(true\);verts=baseHall/);
 assert.doesNotMatch(s,/barriers\.push|route\.push|minimapRaceWalls=/);
 assert.match(html,/kirovDetailMesh&&!classic&&cinematic&&frameGfx.effects!==\'off\'&&!frameGfx.cast&&frameGfx.lod!==\'low\'/);
 assert.match(html,/trackMaterialCpu\?\.\[0\]/);
});
