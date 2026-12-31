import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const h=fs.readFileSync(new URL('../public/index.html',import.meta.url),'utf8');
test('Kirov projected light interpolates across real route lamp boundaries in motion',()=>{
 assert(h.includes('smoothstep(mx-2.4,mx+2.4,pose.x)'));assert(h.includes('smoothstep(az+1.6,az+6.4,pose.y)'));
 const route=JSON.parse(h.split(',kirovRoute=')[1].split(';')[0]);
 const smooth=(a,b,x)=>{const t=Math.max(0,Math.min(1,(x-a)/(b-a)));return t*t*(3-2*t)};
 const pos=(x,z,after)=>{
  if(!after)return [(x<8.1?3.8:x<18.5?12.4:x<29.3?24.6:34)-x,4+8*Math.floor((z-4)/8+.5)-z];
  const a=x<12.4?3.8:x<24.6?12.4:24.6,b=x<12.4?12.4:x<24.6?24.6:34,m=(a+b)/2,az=4+8*Math.floor((z-4)/8);
  return [a+(b-a)*smooth(m-2.4,m+2.4,x)-x,az+8*smooth(az+1.6,az+6.4,z)-z];
 };
 const jump=mode=>Math.max(...route.map(([x,z],i)=>{
  const a=pos(x,z,mode),b=pos(...route[(i+2)%route.length],mode);
  return Math.hypot(a[0]-b[0],a[1]-b[1])/4.44;
 }));
 const old=jump(false),now=jump(true);
 console.log('max direction displacement, two route samples',old,now);
 assert(old>1.5);assert(now<.28);assert(now<old*.18);
});
test('all moving frames skip full GPU shadow draw; unchanged garage reuses existing depth map',()=>{
 const text=h.slice(h.indexOf('function renderDynamicKartShadow('),h.indexOf('function reflectScene('));
 let draws=0,fb=0;const calls=[];const cv={dataset:{}};
 const gl={uniform1f:(key,v)=>calls.push([key,v]),activeTexture:()=>{},bindTexture:()=>{},bindFramebuffer:()=>fb++,TEXTURE0:0,TEXTURE_2D:0};
 const ctx=vm.createContext({realShadowCapable:true,gl,cv,U:{shadowEnabled:'enabled'},maximumQuality:true,classic:false,dynamicShadowFailed:false,kartAOReady:true,gearFeet:false,selectedKart:0,withPilot:true,steer:0,dynamicShadow:{key:'0:10000:10000:20000:0:0',tex:{}},draw:()=>draws++});
 vm.runInContext(text+';this.run=renderDynamicKartShadow;',ctx);
 ctx.run(960,600,1,2,0,false,false,null);
 assert.equal(cv.dataset.dynamicShadow,'race-baked');assert.equal(draws,0);assert.equal(fb,0);assert.deepEqual(calls.at(-1),['enabled',0]);
 ctx.run(960,600,1,2,0,true,false,null);
 assert.equal(cv.dataset.dynamicShadow,'garage-cached');assert.equal(draws,0);assert.equal(fb,0);assert.deepEqual(calls.at(-1),['enabled',1]);
});
