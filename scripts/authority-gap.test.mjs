import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync as read} from 'node:fs';
const js=read('public/authority-game.js','utf8'),html=read('public/index.html','utf8');
const lib=new Function(js.slice(js.indexOf('function makeAuthorityRouteDistance('),js.indexOf('let authorityGapRoute='))+';return {makeAuthorityRouteDistance,authorityGapStatus}')();
test('actual directed centreline distance wraps laps and reverses uneven levels without jumping at grid',()=>{
 const points=[[0,0,0],[3,0,4],[3,4,4],[0,4,0]],forward=lib.makeAuthorityRouteDistance(points,1),reverse=lib.makeAuthorityRouteDistance(points,-1);
 // Edge lengths 5,4,5,4; reverse order 4,5,4,5.
 assert.equal(forward(1),5);assert.equal(forward(2),9);assert.equal(reverse(1),4);assert.equal(reverse(2),9);
 assert.equal(forward(4),18);assert.equal(reverse(4),18);assert.equal(forward(-1),-4);assert.equal(reverse(-1),-5);
 assert.equal(forward(4.5),20.5);assert.equal(forward(-.5),-2);assert.equal(forward(NaN),null);
});
test('gap uses server places and directed route distance, DNF excluded, stale network not guessed',()=>{
 const d=lib.makeAuthorityRouteDistance([[0,0],[10,0],[10,10],[0,10]],1),net={connected:true,snapshotAgeMs:100,serverLagMs:0};
 const drivers=[{id:'me',place:3,state:{progress:3.5}},{id:'leader',place:1,state:{progress:4.7}},{id:'ahead',place:2,state:{progress:4}},{id:'dnf',place:4,dnf:true,state:{progress:100}}];
 const r={players:drivers};
 assert.equal(lib.authorityGapStatus(r,'me',net,d),'До лидера ≈12 м · до следующего ≈5,0 м');
 assert.equal(lib.authorityGapStatus(r,'leader',net,d),'Лидер · за вами ≈7,0 м');
 assert.equal(lib.authorityGapStatus(r,'me',{...net,snapshotAgeMs:351},d),'Разрывы · нет свежих данных');
 assert.equal(lib.authorityGapStatus(r,'me',{...net,connected:false},d),'Разрывы · нет свежих данных');
 assert.equal(lib.authorityGapStatus(r,'me',{...net,serverLagMs:251},d),'Разрывы · нет свежих данных');
 assert.equal(lib.authorityGapStatus(r,'dnf',net,d),'');
});
test('online minimap takes the same remote field, stable slots, and preserves offline path',()=>{
 const code=html.slice(html.indexOf('function minimap(field='),html.indexOf("const fx=$('lightfx')"));
 assert.match(code, /if\(onlineRace&&!demo\)/);assert.match(code,/p\[5\]/);assert.match(code,/else if\(contactMode&&!demo\)/);
 assert.match(html,/minimap\(field\)/);assert.match(html,/if\(typeof paintAuthorityGap==='function'\)paintAuthorityGap\(\);paintBoost\(\);drawStart\(performance.now\(\)\);requestAnimationFrame\(frame\)/);assert.match(html,/id="authorityGap" hidden/);
});
