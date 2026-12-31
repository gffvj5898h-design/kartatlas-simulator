import test from 'node:test';
import assert from 'node:assert/strict';
import {generateKeyPairSync} from 'node:crypto';
import {AuthorityRoom} from './room-authority.mjs';
import {canonicalResult,createResultSigner,verifyRaceReceipt} from './receipt.mjs';
function room(){const r=new AuthorityRoom({track:'kirov',hp:6,dir:1});const a=r.join('First',1),b=r.join('Second',2),s=r.start(a.token,a.lease,3);return {r,a,b,s};}
test('cancelled before green, immutable result without any ranked place',()=>{
 const {r,a,b,s}=room();r.leave(a.token,a.lease,4);const x=r.leave(b.token,b.lease,5);
 assert.equal(x.result.status,'cancelled');assert.equal(x.result.simulationMs,0);
 assert.ok(x.result.drivers.every(p=>p.status==='withdrawn'&&p.position===null));
 assert.strictEqual(r.advance(s.startAt+100).result,x.result);
});
test('synthetic equal finish ticks share a place; finishers never become DNF',()=>{
 const {r,a,b,s}=room();r.advance(s.startAt+50);
 for(const p of r.players){p.finishMs=100000;p.lapTimes=[33000,33000,34000];}
 r.closed=true;const x=r.snapshot();
 assert.deepEqual(x.result.drivers.map(p=>p.position),[1,1]);
 assert.equal(r.leave(a.token,a.lease,s.startAt+60).players[0].dnf,false);
 assert.strictEqual(r.reconnect(b.token,s.startAt+70).room.result,x.result);
});
test('signed immutable receipt verifies against trusted relay key; rejects mutation, wrong key and invalid numbers',()=>{
 const {r,a,b}=room();r.leave(a.token,a.lease,4);const {result}=r.leave(b.token,b.lease,5);
 const keys=generateKeyPairSync('ed25519'),other=generateKeyPairSync('ed25519');
 const signer=createResultSigner(keys.privateKey),receipt=signer.sign(result);
 assert.equal(verifyRaceReceipt(receipt,keys.publicKey),true);
 assert.equal(verifyRaceReceipt(receipt,other.publicKey),false);
 assert.equal(verifyRaceReceipt({...receipt,kid:'0'.repeat(32)},keys.publicKey),false);
 assert.equal(verifyRaceReceipt({...receipt,result:{...result,simulationMs:1}},keys.publicKey),false);
 assert.equal(verifyRaceReceipt({...receipt,result:{...result,drivers:[{...result.drivers[0],nick:'changed'},result.drivers[1]]}},keys.publicKey),false);
 assert.equal(canonicalResult({b:1,a:[2,3]}),canonicalResult({a:[2,3],b:1}));
 assert.equal(verifyRaceReceipt({...receipt,result:Object.fromEntries(Object.entries(result).reverse())},keys.publicKey),true);
 assert.throws(()=>signer.sign({...result,simulationMs:NaN}),/invalid number/);
 assert.throws(()=>signer.sign({...result,drivers:[]}),/invalid server result/);
 assert.throws(()=>createResultSigner(generateKeyPairSync('ec',{namedCurve:'prime256v1'}).privateKey),/Ed25519/);
 assert.equal(signer.sign(result).signature,receipt.signature);
});
