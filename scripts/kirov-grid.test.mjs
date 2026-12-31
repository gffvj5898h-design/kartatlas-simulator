import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const html=readFileSync('public/index.html','utf8');
test('finish rail meets both existing side rails, with no branches into the old pit',()=>{
 const walls=JSON.parse(html.split('const walls=')[1].split(',kirovRoute=')[0]);
 const source=html.slice(html.indexOf('const finishRail=[]'),html.indexOf('for(let W of raceWalls)'));
 const ctx={walls};vm.runInNewContext(source+';this.result={finishRail,raceWalls}',ctx);
 const {finishRail,raceWalls}=ctx.result;
 assert.strictEqual(finishRail[0],raceWalls[7].at(-1));
 assert.deepEqual(Array.from(finishRail.at(-1)),raceWalls[6].at(-1));
 for(let i=1;i<finishRail.length;i++){
  const [x,z]=finishRail[i],[u,v]=finishRail[i-1];
  assert.ok(Math.hypot(x-u,z-v)<1.02);
 }
 assert.match(html,/oldX===37\.3&&oldZ>=32\?38\.05/);
 assert.match(html,/oldZ===70\.5\?72\.04/);
 assert.match(html,/startGantryPosts=\[61\.75,72\.05\]/);
});
test('six Kirov grid boxes are generated from spawn poses in both directions, clear of the stripe',()=>{
 const source=html.slice(html.indexOf('const kartMass='),html.indexOf('function startContactGrid'));
 for(const dir of [-1,1]){
  const strips=[],positions=[];
  const ctx={isKazan:false,dir,contactMode:true,contactCount:6,floor:Math.floor,H:Math.hypot,C:Math.cos,S:Math.sin,
    clamp:(x,a,b)=>Math.max(a,Math.min(x,b)),laneBounds:()=>[-1.16,1.16],
    gridPose:(p,lane)=>({x:.18*p*dir,z:lane*dir,a:dir===1?0:Math.PI}),
    quad:(...q)=>strips.push(q.slice(0,4)),mesh:()=>strips.length,draw:n=>positions.push(n)};
  vm.runInNewContext(source+';drawKirovStartGrid();drawKirovStartGrid()',ctx);
  assert.deepEqual(positions,[18,18]);
  for(const strip of strips)for(const [x,y,z] of strip){
   assert.ok(x*dir<-.48&&y>0&&Math.abs(z)<1.65);
  }
 }
});
