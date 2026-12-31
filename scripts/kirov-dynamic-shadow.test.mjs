import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const h=fs.readFileSync(new URL('../public/index.html',import.meta.url),'utf8');
const src=h.slice(h.indexOf('shader(gl.VERTEX_SHADER'),h.indexOf('gl.linkProgram(prog)'));
function shaderPair(active){
 const out={};vm.runInNewContext(src,{isKazan:false,isShikana:false,isParis:false,surfaceNormals:true,realShadowCapable:active,gl:{VERTEX_SHADER:'vert',FRAGMENT_SHADER:'frag'},shader:(k,v)=>out[k]=v});return out;
}
test('real shadow shader is opt-in and does not add a ninth sampler to fallback',()=>{
 const off=shaderPair(false),on=shaderPair(true);
 assert(!off.vert.includes('shadowPass'));assert(!off.frag.includes('dynamicKartShadow'));
 assert(on.vert.includes('dot(t,shadowX)/2.6'));assert(on.frag.includes('floor(z)/255.'));
 assert(on.frag.includes('kartDirectShadow(w,n)'));assert(on.frag.includes('kartDirectShadow(w,vec3(0.,1.,0.))'));
 assert(h.includes('gl.getParameter(gl.MAX_TEXTURE_IMAGE_UNITS)>=9'));
});
test('shadow basis is finite orthonormal even vertically below a light and at row transitions',()=>{
 const src=h.slice(h.indexOf('function localShadowBasis('),h.indexOf('function renderDynamicKartShadow('));
 const bars=[[[3,4,0],[3,4,8]],[[7,4,0],[7,4,8]]];
 const ctx=vm.createContext({Math,clamp:(v,a,b)=>Math.max(a,Math.min(v,b)),closestKartStrips:(x)=>x<=5?bars:[bars[1],bars[0]]});
 vm.runInContext(src+';this.basis=localShadowBasis;',ctx);
 const dot=(a,b)=>a.reduce((s,v,i)=>s+v*b[i],0);
 for(const x of [3,4,4.99999,5,5.00001,6,7]){
  const b=ctx.basis(x,4,0);
  for(const a of [b.X,b.Y,b.Z])assert(Math.abs(dot(a,a)-1)<1e-8);
  assert(Math.abs(dot(b.X,b.Y))+Math.abs(dot(b.X,b.Z))+Math.abs(dot(b.Y,b.Z))<1e-8);
  assert(b.Z[1]<0);
 }
 const a=ctx.basis(4.99999,4,0),b=ctx.basis(5.00001,4,0);
 assert(Math.hypot(...a.Z.map((x,i)=>x-b.Z[i]))<.001);
});
test('FBO pass binds separate sampler before drawing and restores framebuffer, viewport and color',()=>{
 const part=h.slice(h.indexOf('function renderDynamicKartShadow('),h.indexOf('function reflectScene('));
 assert.match(part,/bindTexture\(gl.TEXTURE_2D,dummy\);gl.activeTexture\(gl.TEXTURE0\)/);
 assert.match(part,/finally\{[\s\S]*shadowPass,0\);gl.bindFramebuffer\(gl.FRAMEBUFFER,null\);gl.viewport\(0,0,w,h\);gl.clearColor\(/);
 assert.match(part,/checkFramebufferStatus\(gl.FRAMEBUFFER\)===gl.FRAMEBUFFER_COMPLETE/);
 assert.match(part,/!\(maximumQuality\|\|graphicsOptions\.shadows==='detail'\|\|inspectKart\|\|kirovGarageActive&&ultra\)\|\|classic\|\|dynamicShadowFailed/);
});
