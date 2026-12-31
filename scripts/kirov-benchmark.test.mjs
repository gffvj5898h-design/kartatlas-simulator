import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync as read} from 'node:fs';
import {benchmarkCases,physicsFingerprint,runLap} from './benchmark-kirov-lap.mjs';
const ctx={window:{}};vm.runInNewContext(read('public/kirov-benchmark.js','utf8'),ctx);
const data=JSON.parse(JSON.stringify(ctx.window.EkartKirovBenchmark)),html=read('public/index.html','utf8');
test('the checked-in Kirov diagnostic matches the exact physics source and all 16 controlled conditions',()=>{
 assert.equal(data.source,physicsFingerprint());
 assert.equal(data.rows.length,16);assert.equal(data.step,1/180);
 assert.ok(Math.abs(data.centerlineMetres-209.1215287838952)<1e-8);
 assert.deepEqual(data.initial,{soc:100,remaining:100,heat:55,grip:100,stock:true,limiter:true});
 for(const [i,r] of data.rows.entries()){
  const opts=benchmarkCases()[i];for(const k of Object.keys(opts))assert.equal(r[k],opts[k]);
  assert.equal(r.completed,2);assert.equal(r.wallImpacts,0);assert.ok(r.clearance>.10);
  assert.ok(r.results.every(l=>l.seconds>20&&l.seconds<35&&l.clearance>.10&&l.wallImpacts===0&&l.maxKmh>=l.avgKmh&&l.meters>200));
  assert.ok(r.results[1].seconds<r.results[0].seconds);
  if(r.coast)assert.ok(r.results.every(l=>l.brakePct===0));
  else assert.ok(r.results.every(l=>l.brakePct>0));
  if(r.fidelity){let prev=0;for(const l of r.results){
   const b=l.resources;assert.ok(b.batteryWh>prev&&Math.abs(b.batteryWh-b.mechanicalWh-b.lossWh-b.auxWh)<.005);
   prev=b.batteryWh;
  }}else assert.ok(r.results.every(l=>l.resources===null));
 }
 assert.match(html,/kirov-benchmark\.js\?v=\d+/);
 assert.match(read('public/sw.js','utf8'),/kirov-benchmark\.js/);
 assert.match(html,/if\(\$\('kirovBench'\)&&window\.EkartKirovBenchmark&&!isKazan&&!isShikana&&!isParis\)/);
});
test('re-run actual rigid-body Kirov stock 6hp coast and 9hp fidelity braking, exact model laps and energy',()=>{
 for(const index of [1,14]){
  const expected=data.rows[index],actual=runLap(benchmarkCases()[index]);
  assert.deepEqual(JSON.parse(JSON.stringify(actual)),expected);
 }
});
