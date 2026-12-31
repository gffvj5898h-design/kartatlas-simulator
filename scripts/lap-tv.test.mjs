import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const code=readFileSync('public/lap-tv.js','utf8');
function testTv(isKazan=false){
 const c=vm.createContext({isKazan,console});
 vm.runInContext(`
 let verts=[],seen=[],boxes=[],writes=0,displayFrames=0;
 const STRIDE=1,PI=Math.PI,A=Math.atan2;
 function box(...args){boxes.push(args)}
 function quad(...args){verts.push(args.length);}
 function mesh(){const b={data:verts};verts=[];return {b,n:b.data.length,stand:true}}
 function draw(m){if(!m.stand)displayFrames++;seen.push(m);}
 function inLens(){return true}
 const gl={createBuffer:()=>({}),bindBuffer:()=>{},bufferData:()=>writes++};
 `+code,c);
 return (script)=>vm.runInContext(script,c);
}
test('lap screens show valid current and last times, including rollover and initial state',()=>{
 const run=testTv();
 assert.equal(run('tvTime(59.9998)'),'1:00,000');
 assert.equal(run("timingTvData('go',13.7,25.811,8,false).previous"),'0:25,811');
 assert.equal(run("timingTvData('go',13.7,25.811,8,false).current"),'0:13,700');
 assert.equal(run("timingTvData('finish',0,25.811,3,false).current"),'0:25,811');
 assert.equal(run("timingTvData('go',0,undefined,1,true).current"),'-:--,---');
});
test('opposing monitors face each approach and reuse their buffers; Kazan unchanged',()=>{
 const run=testTv();
 assert.equal(run('lapTvFace(1,.5,0,0)[0]>lapTvFace(1,-.5,0,0)[0]'),true);
 assert.equal(run('lapTvFace(-1,.5,0,0)[0]<lapTvFace(-1,-.5,0,0)[0]'),true);
 run("const data=timingTvData('go',12,25.91,2,false);drawLapTv(32,56,data);drawLapTv(32,40,data);drawLapTv(32,40,data)");
 assert.equal(run('displayFrames'),3);
 assert.equal(run('writes'),2);
 assert.equal(run('boxes.filter(b=>b[3]===1.72).length'),2);
 assert.equal(testTv(true)('lapTvStand===null'),true);
});
