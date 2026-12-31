import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync as read} from 'node:fs';
const html=read('public/index.html','utf8'),sw=read('public/sw.js','utf8');
const between=(a,b)=>{const i=html.indexOf(a),j=html.indexOf(b,i);assert.ok(i>=0&&j>i);return html.slice(i,j);};
test('world-space triplanar gravel uses normalized fourth-power weights and all three projections',()=>{
 const s=between('vec3 surfaceBlendWeights(', '// Dielectric Schlick Fresnel');
 assert.match(s,/q\*=q;q\*=q;return q\/max\(dot\(q,vec3\(1\.\)\),\.00001\)/);
 for(const [plane,axis] of [['zy','x'],['xz','y'],['xy','z']])assert.ok(s.includes(`texture2D(gravel,pos.${plane}*scale)*weights.${axis}`));
});
test('rail wear and streaks both sample continuous world-space material, not rotating tangent projection',()=>{
 const s=between('}else if(coat>1.685&&coat<1.705){','}else if(coat>1.645&&coat<1.685){');
 assert.match(s,/surfaceBlendWeights\(N\)/);assert.match(s,/surfaceTriGravel\(w,weights,vec2\(\.39,1\.9\)\)\.r/);assert.match(s,/surfaceTriGravel\(w,weights,vec2\(\.23,8\.5\)\)\.g/);assert.doesNotMatch(s,/dot\(w\.xz,axis\)/);
});
test('dielectric Schlick term has clamped view cosine and fifth power, scoped to rails and padded sleeves',()=>{
 assert.match(html,/float g=1\.-clamp\(cosTheta,0\.,1\.\);float g2=g\*g;\s*return f0\+\(1\.-f0\)\*g2\*g2\*g;/);
 assert.equal([...html.matchAll(/surfaceDielectricFresnel\(/g)].length,3);
 assert.match(html,/float rim=surfaceDielectricFresnel\(dot\(N,ray\),\.045\)/);assert.match(html,/float sleeveFresnel=surfaceDielectricFresnel\(dot\(normal,ray\),\.035\)/);
});
test('padded sleeves gain triplanar fine and broad detail in modern material branch only',()=>{
 const s=between('// Coated padded sleeve:', '// Padded pillar sleeve is matte textured vinyl');assert.match(s,/surfaceTriGravel\(w,sleeveWeights,vec2\(4\.4\)\)/);assert.match(s,/surfaceTriGravel\(w,sleeveWeights,vec2\(\.17\)\)/);
 assert.ok(html.lastIndexOf('if(modern>.5){',html.indexOf('// Coated padded sleeve:'))>html.lastIndexOf('void main()',html.indexOf('// Coated padded sleeve:')));
});
test('service worker invalidates previous cached shader HTML',()=>assert.match(sw,/audioFailSafe1-triplanarRail1/));
