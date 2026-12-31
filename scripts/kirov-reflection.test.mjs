import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const html=readFileSync('public/index.html','utf8');
const alloc=html.slice(html.indexOf('function allocateReflectionDepth('),html.indexOf('function reflectScene('));
function rig(statuses){
 const calls=[],gl={FRAMEBUFFER:1,RENDERBUFFER:2,DEPTH_ATTACHMENT:3,DEPTH_STENCIL:4,DEPTH_STENCIL_ATTACHMENT:5,DEPTH_COMPONENT16:6,FRAMEBUFFER_COMPLETE:7,
 bindRenderbuffer(...a){calls.push(['bind',...a])},renderbufferStorage(...a){calls.push(['storage',...a])},framebufferRenderbuffer(...a){calls.push(['attach',...a])},checkFramebufferStatus(){return statuses.shift()}};
 const c=vm.createContext({gl,depthBuf:88});vm.runInContext('let reflectionPacked=true;'+alloc,c);
 return {calls,run:()=>vm.runInContext('allocateReflectionDepth(320,200)',c)};
}
test('packed reflection depth uses same attachment when complete, preserving color framebuffer',()=>{
 const r=rig([7]);assert.equal(r.run(),true);
 assert.deepEqual(r.calls,[['bind',2,88],['attach',1,3,2,null],['storage',2,4,320,200],['attach',1,5,2,88]]);
});
test('incomplete packed fallback detaches combined target then reuses 16 bit format on resize',()=>{
 const r=rig([0,7,7]);assert.equal(r.run(),true);assert.equal(r.run(),true);
 assert.deepEqual(r.calls.filter(x=>x[0]==='storage').map(x=>x[2]),[4,6,6]);
 assert.ok(r.calls.some(x=>x[0]==='attach'&&x[2]===5&&x[4]===null));
});
test('incomplete fallback returns false and scene falls back to unreflected ground',()=>{
 const r=rig([0,0]);assert.equal(r.run(),false);
 assert.match(html,/if\(!reflectionReady\)\{[\s\S]*?bindFramebuffer\(gl.FRAMEBUFFER,null\)[\s\S]*?gl.uniform1f\(U.film,0\);\s*draw\(ground\);return;/);
});
