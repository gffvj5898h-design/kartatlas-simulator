import vm from 'node:vm';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
const h=readFileSync('public/index.html','utf8'),code=h.slice(h.indexOf('shader(gl.VERTEX_SHADER'),h.indexOf('gl.linkProgram(prog)')),out=process.argv[2]||'/tmp/ekart-shader-check';
for(const venue of ['kirov','kazan','shikana','paris'])for(const surfaceNormals of [false,true]){
 const dir=out+'/'+venue+'-'+Number(surfaceNormals);mkdirSync(dir,{recursive:true});
 vm.runInNewContext(code,{isKazan:venue==='kazan',isShikana:venue==='shikana',isParis:venue==='paris',surfaceNormals,gl:{VERTEX_SHADER:'vert',FRAGMENT_SHADER:'frag'},shader:(type,src)=>writeFileSync(dir+'/game.'+type,src)});
}
