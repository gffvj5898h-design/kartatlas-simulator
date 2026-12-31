import test from 'node:test';import assert from 'node:assert/strict';import vm from 'node:vm';import {readFileSync as read} from 'node:fs';
const html=read(process.env.CANDIDATE_HTML||'public/index.html','utf8'),ctx=vm.createContext({window:{},atob,Uint8Array,DataView,ArrayBuffer,Float32Array});
for(const n of ['pki-near.js','pki-ultra.js','pki-model.js'])vm.runInContext(read('public/'+n,'utf8'),ctx);
const G=ctx.window.EkartPkiGeometry;
const totals=lod=>G[lod].reduce((a,p)=>a+p.vertices,0)+atob(ctx.window.EkartPkiPilots[lod]).length/40;
test('near source has more than 7x original geometry, front-wheel pivots and roster unchanged',()=>{
 assert.equal(totals('near'),94929);assert.equal(totals('ultra'),13080);
 for(const a of G.near){const b=G.ultra.find(x=>x.name===a.name);assert.ok(b);assert.deepEqual(a.pivot,b.pivot);}
 assert.match(html,/function parisShowcaseModel\(\)\{if\(!pkiShowcase\)pkiShowcase=parisModel\('near',false,false\)/);
 assert.match(html,/parisShowcaseActive=!!\(isParis&&gl\.soft&&menu&&seeKart&&maximumQuality&&\$\('ekWelcome'\)\.hidden&&!\$\('menu-garage'\)\.hidden\)/);
 assert.match(html,/parisShowcaseActive\?parisShowcaseFrontWheels\(\):parisWheels/);
 assert.match(html,/return parisModel\(gl\.soft&&!empty\?'ultra':'near',rival,empty\)/);
 assert.match(html,/modelData=\(isParis\?parisShowcaseModel\(\):/);
});
