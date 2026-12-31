import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {generateKeyPairSync,randomBytes} from 'node:crypto';
import {createReportOutbox} from './report-outbox.mjs';
import {createResultSigner,canonicalResult} from './receipt.mjs';
const a='a'.repeat(64),b='b'.repeat(64),idA='a'.repeat(16),idB='b'.repeat(16);
const signer=createResultSigner(generateKeyPairSync('ed25519').privateKey);
function signed(id=randomBytes(16).toString('hex'),delta=0){
 const result={version:'ekart-race-result-v1',raceId:id,roomCode:'FACE1234',config:{track:'kirov',hp:6,dir:1,layout_revision:'legacy',laps:3,protocol:'ekart-authority-v1',kartId:null,identity:'verified-v1'},startAt:5000,closedAt:65000+delta,simulationMs:60000+delta,status:'final',drivers:[{id:idA,nick:'One',slot:0,status:'withdrawn',position:null,finishMs:null,lapTimes:[],penaltyMs:0,progress:0},{id:idB,nick:'Two',slot:1,status:'timeout',position:null,finishMs:null,lapTimes:[],penaltyMs:0,progress:0}]};
 return signer.signVerified(result,[{id:idA,subject:a},{id:idB,subject:b}]);
}
test('report survives process restart and lost ack; delete only on verified acknowledgment',async()=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'ekart-spool-'));let one,two;
 try{
  await fs.writeFile(path.join(dir,'note.txt'),'unrelated');
  const r=signed(),id=r.result.raceId,file=path.join(dir,id+'.json');let delivered=[];
  one=await createReportOutbox({directory:dir,intervalMs:0,send:async r=>{delivered.push(r);return false;}});
  assert.equal(await one.submit(r),false);assert.equal(one.state(id),'pending');
  assert.equal((await fs.stat(file)).mode&0o777,0o600);assert.equal(await fs.readFile(file,'utf8'),canonicalResult(r));
  assert.equal(one.status().pending,1);await one.stop();one=null;
  two=await createReportOutbox({directory:dir,intervalMs:0,send:async r=>{delivered.push(r);return true;}});
  assert.equal(two.status().pending,1);await two.drainOnce();assert.equal(two.state(id),'accepted');assert.equal(two.status().pending,0);assert.deepEqual(delivered,[r,r]);
  assert.equal(await fs.readFile(path.join(dir,'note.txt'),'utf8'),'unrelated');await assert.rejects(fs.stat(file),{code:'ENOENT'});
  assert.equal(await two.submit(r),true);assert.equal(delivered.length,2);
  await assert.rejects(two.submit(signed(id,1)),/conflicting acknowledged/);
 }finally{await one?.stop();await two?.stop();await fs.rm(dir,{recursive:true,force:true})}
});
test('bounded admission, simultaneous duplicate and conflicting report never overwrite; invalid/symlink files retained',async()=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'ekart-spool-'));let out;
 try{
  const r=signed(),id=r.result.raceId,file=path.join(dir,id+'.json');
  const invalid='1'.repeat(32)+'.json';await fs.writeFile(path.join(dir,invalid),'bad',{mode:0o600});
  const symlink='2'.repeat(32)+'.json';await fs.writeFile(path.join(dir,'unrelated'),'do not read');await fs.symlink(path.join(dir,'unrelated'),path.join(dir,symlink));
  let attempts=0;out=await createReportOutbox({directory:dir,intervalMs:0,maxItems:4,send:async()=>{attempts++;return false;}});
  assert.equal(out.canAccept(),false);await out.drainOnce();assert.equal(attempts,0);assert.equal(out.status().invalid,2);
  const responses=await Promise.all([out.submit(r),out.submit(r)]);assert.deepEqual(responses,[false,false]);assert.equal(out.status().pending,3);assert.equal(await fs.readFile(file,'utf8'),canonicalResult(r));
  await assert.rejects(out.submit(signed(id,1)),/conflicting pending/);
  assert.equal(await fs.readFile(file,'utf8'),canonicalResult(r));
  await out.submit(signed());await assert.rejects(out.submit(signed()),/full/);
  assert.equal(await fs.readFile(path.join(dir,invalid),'utf8'),'bad');assert.equal((await fs.lstat(path.join(dir,symlink))).isSymbolicLink(),true);
 }finally{await out?.stop();await fs.rm(dir,{recursive:true,force:true})}
});
test('private directory access required',async()=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'ekart-spool-'));try{await fs.chmod(dir,0o755);await assert.rejects(createReportOutbox({directory:dir,intervalMs:0,send:async()=>true}),/private non-symlink/);}finally{await fs.rm(dir,{recursive:true,force:true})}
});
