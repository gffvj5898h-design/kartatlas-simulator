import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const h=fs.readFileSync(new URL('../public/index.html',import.meta.url),'utf8'),sw=fs.readFileSync(new URL('../public/sw.js',import.meta.url),'utf8');
test('HD reflection texture contains four guttered hall panoramas without changing original AO atlas',()=>{
 const png=fs.readFileSync(new URL('../public/kirov-environment-hd.png',import.meta.url));
 assert.equal(png.readUInt32BE(16),2048);assert.equal(png.readUInt32BE(20),1024);assert(png.length<2500000);
 assert(sw.includes('./kirov-environment-hd.png'));assert(h.includes('uv*vec2(1019.,507.)'));
});
test('HD probe sampling is guarded by GPU capability and loaded texture, low tier uses exact old atlas address',()=>{
 const src=h.slice(h.indexOf('shader(gl.VERTEX_SHADER'),h.indexOf('gl.linkProgram(prog)'));
 function pair(enabled){let result={};vm.runInNewContext(src,{isKazan:false,isShikana:false,isParis:false,surfaceNormals:true,realEnvironmentCapable:enabled,realShadowCapable:enabled,gl:{VERTEX_SHADER:'vert',FRAGMENT_SHADER:'frag'},shader:(k,v)=>result[k]=v});return result;}
 const off=pair(false).frag,on=pair(true).frag;
 assert(!off.includes('kartEnvironmentHD'));assert(on.includes('environmentHDReady>.5'));assert(on.includes('vec2(251.,47.)'));
 assert(h.includes('gl.getParameter(gl.MAX_TEXTURE_IMAGE_UNITS)>=10'));
 assert(h.includes("probe.naturalWidth!==2048||probe.naturalHeight!==1024"));
});
