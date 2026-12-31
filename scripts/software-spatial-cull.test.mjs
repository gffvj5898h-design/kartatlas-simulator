import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync as read} from 'node:fs';
const html=read('public/index.html','utf8');
const src=html.slice(html.indexOf('function softwareSpatialBlocks('),html.indexOf('function render(){',html.indexOf('function softwareSpatialBlocks(')));
const api=new Function('STRIDE','inLens',src+'; return {softwareSpatialBlocks,softwareSpatialSpans}')(10,(x)=>x!==999);
const triangle=(x,y,z)=>[x,y,z,.4,.5,.6,0,1,0,0,x+.3,y+.1,z,.4,.5,.6,0,1,0,0,x,y+.3,z+.2,.4,.5,.6,0,1,0,0];
const group=(x,y,z)=>Array.from({length:30},()=>triangle(x,y,z)).flat();
const v=Float32Array.from([...group(0,0,5),...group(0,20,5),...group(0,0,-5),...group(0,0,90),...group(0,0,.03),...group(0,0,4),...group(20,0,5),...group(0,0,5)]);
const cells=[[0,0,100,0,630],[999,0,1,630,720]],buffer={};
const select=(data=v,ranges=cells,eye=[0,0,0])=>api.softwareSpatialSpans(buffer,data,ranges,...eye,1,0,[0,0,1],[0,1,0],[1,0,0],1,1);
test('stationary groups preserve exact ordered ranges and near crossing; omit outside, behind, far, and hidden parent',()=>{
 assert.deepEqual(select(),[[0,900],[3600,5400]]); const cache=buffer.spatialBlocks;
 assert.deepEqual(select(),[[0,900],[3600,5400]]);assert.equal(buffer.spatialBlocks,cache);
 assert.notDeepEqual(select(v,cells,[0,20,0]),[[0,900],[3600,5400]]);assert.equal(buffer.spatialBlocks,cache);
 const part=Float32Array.from(v);select(part);assert.notEqual(buffer.spatialBlocks,cache);
 const groups=api.softwareSpatialBlocks(v,cells);assert.equal(groups[0].length,7);assert.equal(groups[1].length,1);
 for(const cell of groups)for(const [x,y,z,r,start,end] of cell)for(let i=start;i<end;i+=10)assert.ok(Math.hypot(v[i]-x,v[i+1]-y,v[i+2]-z)<=r);
});
test('preserve groups touching frustum planes, honor non-square projection and rotation',()=>{
 const data=Float32Array.from([...triangle(5,0,5),...triangle(0,3,5),...triangle(-.4,0,5)]);
 const cells=[[0,0,100,0,3],[0,0,100,3,6],[0,0,100,6,9]],b={};
 const go=(sx,sy,co=1,si=0)=>api.softwareSpatialSpans(b,data,cells,0,0,0,co,si,[0,0,1],[0,1,0],[1,0,0],sx,sy);
 assert.deepEqual(go(1,1),[[0,90]]);
 assert.deepEqual(go(1,.2),[[0,30],[60,90]]);
 assert.deepEqual(go(1,1,-1,0),[]);
});
