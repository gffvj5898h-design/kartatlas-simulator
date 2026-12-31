import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync as read} from 'node:fs';
const html=read('public/index.html','utf8');
const cut=(a,b)=>{let i=html.indexOf(a),j=html.indexOf(b,i);assert.ok(i>=0&&j>i,a);return html.slice(i,j)};
function harness(support=true,allocationFailure=false,soft=false){
 const make=()=>({attributes:{},elements:null}),def=make(),trace=[],calls={};let vao=def,array=null,constRig=0,rigMotion,seq=0,failDraw=false;
 const tick=k=>calls[k]=(calls[k]??0)+1;
 const extension={createVertexArrayOES(){tick('create');return allocationFailure?null:{...make(),id:++seq}},
 bindVertexArrayOES(v){tick('vao');vao=v||def},deleteVertexArrayOES(v){tick('deleteVao');v.deleted=true}};
 const gl={soft,ARRAY_BUFFER:1,ELEMENT_ARRAY_BUFFER:2,FLOAT:3,UNSIGNED_BYTE:4,TRIANGLES:5,
 getExtension:key=>support&&key==='OES_vertex_array_object'?extension:null,
 bindBuffer(t,b){tick('bind');if(t===1)array=b;else vao.elements=b;},
 enableVertexAttribArray(i){tick('enable');(vao.attributes[i]??={}).enabled=true},
 disableVertexAttribArray(i){tick('disable');(vao.attributes[i]??={}).enabled=false},
 vertexAttribPointer(i,n,type,normalize,stride,offset){tick('pointer');Object.assign(vao.attributes[i],{array:array.name,n,type,normalize,stride,offset})},
 vertexAttrib1f(i,v){assert.equal(i,5);constRig=v;tick('constant')},
 uniform4f(k,...v){if(k==='rigMotion')rigMotion=v;},
 uniform1f(){},uniform2f(){},uniform3f(){},deleteBuffer(){tick('deleteBuffer')},
 drawArrays(...args){draw('arrays',args)},drawElements(...args){draw('elements',args)}};
 function draw(kind,args){
  if(failDraw)throw Error('draw failed');
  const attrs=Object.fromEntries(Object.entries(vao.attributes).filter(([,p])=>p.enabled).map(([k,p])=>[k,{...p}]));
  trace.push({kind,args,attrs,element:kind==='elements'?vao.elements?.name:null,rig:attrs[5]?rigMotion:constRig});
 }
 const api=new Function('gl','loc','rigLoc','STRIDE','U','C','S',
 'const max=Math.max,min=Math.min;let rigBound=false,maximumQuality=false,kartAOReady=false,isKazan=false,softKartAOActive=false;let frustum={},inLens=x=>x!==1;'+
 cut('function visibleRuns(','// Preserve every float attribute bit')+cut('let frameDraws=','function mesh(')+
 cut('const vaoExtension=','// Static light candidates')+cut('function draw(m,','const ink=')+cut('function disposeKartMesh(','function rigMotionFor(')+
 ';return {draw,disposeKartMesh,bindVertexLayout,clearLens:()=>{frustum={}}}')(gl,[0,1,-1,3],soft?-1:5,10,{rigMotion:'rigMotion'},Math.cos,Math.sin);
 return {api,trace,calls,gl,defaultBound:()=>vao===def,fail:()=>{failDraw=true},reset:()=>{for(const key of Object.keys(calls))delete calls[key];trace.length=0},make:(n,rig,indexed,spatial)=>({n:9,b:{name:n,staticIndex:indexed?{buffer:{name:n+'-index'},type:9,bytes:2}:undefined,cells:spatial?[[0,0,1,0],[1,0,1,3],[2,0,1,6]]:undefined},rig:rig?{name:n+'-rig'}:null})};
}
function pass(h,m){
 h.api.draw(m.hall);
 h.api.draw(m.kart,1,2,3,4,[.1,.2,.3,.4]);
 h.api.draw(m.wheel,1,2,3,4,[.2,.3,.4,.5]);
 h.api.draw(m.kart); // same rig mesh, but frozen in menu/reflection
 h.api.draw(m.hall);
 h.api.draw(m.wheel,1,2,3,4,[.3,.4,.5,.6]);
 h.api.draw(m.far);assert.ok(h.defaultBound());
}
const meshes=h=>({hall:h.make('hall',false,true,true),kart:h.make('kart',true,true,false),wheel:h.make('wheel',true,false,false),far:h.make('far',false,false,false)});
test('cached layouts match every issued indexed/unindexed draw and actual binding through rig transitions',()=>{
 const raw=harness(false),va=harness(true),a=meshes(raw),b=meshes(va);
 pass(raw,a);pass(va,b);assert.deepEqual(va.trace,raw.trace);
 raw.reset();va.reset();for(let i=0;i<100;i++){pass(raw,a);pass(va,b)}
 assert.deepEqual(va.trace,raw.trace);assert.equal(va.calls.pointer,undefined);assert.equal(va.calls.enable,undefined);
 const count=h=>Object.values(h.calls).reduce((a,b)=>a+b,0);
 assert.ok(count(va)<count(raw)*.4,[raw.calls,va.calls]);
 console.log({draws:va.trace.length,rawStateCalls:count(raw),cachedStateCalls:count(va),raw:raw.calls,cached:va.calls});
});
test('allocation failure and missing extension retain raw layout; software untouched',()=>{
 const raw=harness(false),fail=harness(true,true),soft=harness(false,false,true);
 pass(raw,meshes(raw));pass(fail,meshes(fail));assert.deepEqual(raw.trace,fail.trace);
 const m=soft.make('cpu',false,false,true);soft.api.draw(m);assert.equal(soft.trace.length,1);assert.equal(soft.trace[0].kind,'arrays');
});
test('mesh disposal deletes both VAOs and buffers; lazy uploads and exceptions do not leak bound VAO',()=>{
 const h=harness(true),m=meshes(h);pass(h,m);
 assert.equal(Object.keys(m.kart.vertexLayouts).length,2);
 const layouts=Object.values(m.kart.vertexLayouts);assert.ok(layouts.every(v=>!v.deleted));
 h.api.disposeKartMesh(m.kart);assert.ok(layouts.every(v=>v.deleted));assert.equal(m.kart.vertexLayouts,undefined);
 assert.ok(h.defaultBound());h.gl.bindBuffer(h.gl.ELEMENT_ARRAY_BUFFER,{name:'new-upload'});
 h.api.draw(m.hall);assert.equal(h.trace.at(-1).element,'hall-index');
 h.fail();assert.throws(()=>h.api.draw(m.hall),/draw failed/);assert.ok(h.defaultBound());
});
