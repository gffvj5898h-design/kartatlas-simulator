import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync as read} from 'node:fs';
const html=read('public/index.html','utf8'),a=html.indexOf('function reflectedStrip('),b=html.indexOf('let loadAvg=',a);
const {reflectedStrip,softReflectionFinish}=new Function(html.slice(a,b)+';return {reflectedStrip,softReflectionFinish}')();
test('virtual light reflection intersects the floor and clips a partial near-plane segment instead of vanishing',()=>{
 const X=0,Y=1.5,Z=0,hd=0,pitch=.2,cp=Math.cos(pitch),sp=Math.sin(pitch),ww=500,hh=340,F=240;
 const p=[12,4,-2],q=[12,4,2],hit=reflectedStrip(p,q,X,Y,Z,1,0,cp,sp,F,ww,hh);
 // The virtual source y=-4 lies behind the floor, intersection lies between eye and source.
 assert.ok(hit);assert.ok(Math.abs(hit.worldX-12*1.5/5.5)<1e-10);assert.ok(Math.abs(hit.worldZ)<1e-10);
 assert.ok(hit.a[2]>0&&hit.b[2]>0);assert.ok(hit.a[0]<hit.b[0]);
 const near=reflectedStrip([-1.9,1,-.2],[15,1,.2],X,Y,Z,1,0,.98,.2,F,ww,hh);
 assert.ok(near);assert.ok(near.a.every(Number.isFinite));
 assert.equal(reflectedStrip([-10,1,0],[-11,1,0],X,Y,Z,1,0,cp,sp,F,ww,hh),null);
});
test('rougher floor broadens and weakens a projected strip while clipping protects visible karts',()=>{
 const rough=softReflectionFinish(250,5,0),gloss=softReflectionFinish(250,5,1);
 assert.ok(rough.radius>gloss.radius);assert.ok(rough.strength<gloss.strength);
 assert.ok(softReflectionFinish(250,100,1).radius<gloss.radius);
 assert.match(html,/if\(gl\.soft&&showSoftRef&&mirrorBars\.length\)/);
 assert.match(html,/showSoftRef=softRef!=='off'/);
 assert.match(html,/gl\.floorMaskRuns\(ww,hh,F,sp,cp,Y,[^;]+;f\.clip\(\);[\s\S]*?f\.drawImage\(softReflectCanvas,0,0\)/);
 assert.match(html,/rfx\.lineCap='round'/);
});
