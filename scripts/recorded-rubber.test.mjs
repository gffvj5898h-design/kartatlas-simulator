import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const src=readFileSync('public/tires.js','utf8');
const sample=readFileSync('public/kart-rubber-squeal.mp3');
const env={};vm.runInNewContext(src,{window:env});
const {axle,mixTargets,create}=env.EkartRubber;
test('synthetic placeholder is a small MP3, service worker precaches it',()=>{
 assert.ok(sample.length>20000&&sample.length<180000);
 assert.equal(sample.subarray(0,3).toString(),'ID3');
 assert.match(readFileSync('public/sw.js','utf8'),/kart-rubber-squeal\.mp3/);
});
test('loaded contact squeals before skid; roll and locked brake behavior remain gated by slip and speed',()=>{
 const zero=mixTargets(12,axle(.5,1000,.3,0,0,1400,0,false,12),[0,0,0],100);
 assert.equal(zero.edge,0);
 const mild=axle(.5,850,.065,.66,0,1200,0,false,11),tough=axle(.5,1150,.10,1.05,0,1200,0,false,11);
 const low=mixTargets(11,mild,mild,100),high=mixTargets(11,tough,tough,100);
 assert.ok(low.edge>0&&high.edge>low.edge);assert.ok(high.rubberRate>=.86&&high.rubberRate<=1.13);
 const halted=mixTargets(0,tough,tough,100);assert.equal(halted.edge,0);
 const locked=axle(.5,600,.08,.2,220,900,1200,true,9),live=mixTargets(9,locked,locked,100);assert.ok(live.edge>0);
});
test('WebAudio decodes the rubber sample and replaces only two of four tire sources; motor stays unchanged',async()=>{
 const node=()=>({connect(){},disconnect(){},start(){this.started=true},stop(){this.stopped=true}}),param=()=>({value:0,events:[],setTargetAtTime(v){this.events.push(v)},cancelScheduledValues(){}});
 const sources=[],gains=[],osc=[];let fetched='';const window={fetch:async(url)=>{fetched=url;return {ok:true,arrayBuffer:async()=>new ArrayBuffer(90000)}}};
 vm.runInNewContext(src,{window});const ac={sampleRate:4000,currentTime:1,state:'running',destination:{},createBuffer:(c,n)=>({getChannelData:()=>new Float32Array(n)}),decodeAudioData:async()=>({duration:6.4}),createBufferSource(){const v={...node(),playbackRate:param()};sources.push(v);return v},createBiquadFilter:()=>({...node(),frequency:param(),Q:param()}),createGain(){const g={...node(),gain:param()};gains.push(g);return g},createOscillator(){const n={...node(),frequency:param()};osc.push(n);return n},createDynamicsCompressor:()=>({...node(),threshold:param(),knee:param(),ratio:param(),attack:param(),release:param()})};
 const s=window.EkartRubber.create(ac);assert.equal(sources.length,4);
 await new Promise(resolve=>setImmediate(resolve));assert.equal(fetched,'./kart-rubber-squeal.mp3');assert.equal(sources.length,6);
 assert.ok(sources[2].stopped&&sources[3].stopped&&!sources[0].stopped&&!sources[1].stopped);
 assert.equal(sources[4].buffer.duration,6.4);assert.ok(sources[4].loop&&sources[5].loop&&sources[4].started&&sources[5].started);
 s.update(100,11,[.88,.75,0],[.54,.28,0],100,{wheel:11,force:450});assert.ok(sources[4].playbackRate.events.at(-1)>0&&sources[5].playbackRate.events.at(-1)>0);assert.equal(osc.length,3);s.silence();assert.ok(gains.slice(0,7).every(n=>n.gain.events.at(-1)===0));
});
