(()=>{
'use strict';
const clamp=(v,l,h)=>Math.max(l,Math.min(h,v));
const tactics={
 easy:{view:5,delta:.72,turn:.24,laneRate:.86,hold:.8,interval:.23},
 normal:{view:8,delta:.30,turn:.43,laneRate:1.28,hold:1.15,interval:.14},
 hard:{view:11,delta:.09,turn:.64,laneRate:1.60,hold:1.45,interval:.09}
};
function contact(left,right,nx,nz,u,w){
 const common=(q,arm)=>{
  const sx=-Math.sin(q.a),sz=Math.cos(q.a),r=arm*(sx*nx+sz*nz);
  return {r,along:q.vx*nx+q.vz*nz+q.yaw*r};
 };
 const l=common(left,u),r=common(right,w),closing=l.along-r.along;
 if(closing>=0)return {j:0,closing:0,l:l.r,r:r.r};
 const inv=1/left.mass+1/right.mass+l.r*l.r/left.inertia+r.r*r.r/right.inertia;
 return {j:Math.min(850,-1.08*closing/inv),closing:-closing,l:l.r,r:r.r};
}
// A race distance may differ by one or two entire laps while the physical
// karts are adjacent. Wrap only tactical traffic distance, never standings.
function trafficGap(a,b,lap,step){
 const d=a-b;
 return ((d+lap*.5)%lap+lap)%lap*step-lap*.5*step;
}
function snapshotTraffic(field){
 return field.filter(q=>!q.finish).map(q=>({ref:q,p:q.p,lane:q.lane,speed:q.speed,
  lateral:Number.isFinite(q.lateral)?q.lateral:(q.laneMotion||0)+(q.side||0),
  intent:Number.isFinite(q.attack?.lane)?q.attack.lane:null}));
}
function trafficFor(snapshot,bot,lap,step){
 return snapshot.filter(q=>q.ref!==bot).map(q=>({gap:trafficGap(q.p,bot.p,lap,step),lane:q.lane,speed:q.speed,lateral:q.lateral,intent:q.intent}));
}
const safeSpeed=(gap,lead,brake,react)=>{
 // Compare stopping distances if the lead kart brakes sharply. Allow a
 // speed-dependent reaction delay and a physical bumper clearance of 2.22m.
 const free=Math.max(0,gap-2.22),leadDist=Math.max(0,lead)**2/(2*7.2),delay=brake*react;
 return Math.max(0,Math.sqrt(delay*delay+2*brake*(free+leadDist))-delay);
};
function strategy({bot,rivals,lo,hi,turn,t,level,pace,brake=5.8}){
 const cfg=tactics[level]||tactics.normal;
 brake=clamp(brake,.40,10.5);
 const style=Math.sin(bot.p*.013+bot.index*1.7),wander=Math.sin(bot.p*.033+bot.index*2.35);
 // Set up on the outside, then move toward the apex when the bend is close.
 const line=clamp(-turn*.47+.19*style+.13*wander,-.68,.68);
 let lane=clamp(line,lo,hi),speed=pace;
 const own=Math.max(0,bot.speed),reaction=cfg.interval+.16;
 const view=Math.max(cfg.view,Math.min(40,2.7+own*reaction+own*own/(2*brake)));
 // Do not accelerate through a rival that is actually drifting across our
 // lane. In low grip or a bend, begin braking farther behind.
 const forward=rivals.filter(q=>q.gap>.05&&q.gap<view&&Math.min(Math.abs(q.lane-bot.lane),Math.abs(q.lane+clamp(q.lateral||0,-2.5,2.5)*.4-bot.lane),Number.isFinite(q.intent)?Math.abs(q.intent-bot.lane):Infinity)<1.50).sort((a,b)=>a.gap-b.gap);
 for(const q of forward){
  const follow=Math.max(0,q.speed+(q.gap-2.22)*1.58);
  speed=Math.min(speed,follow,safeSpeed(q.gap,q.speed,brake,reaction));
 }
 const ahead=forward.find(q=>q.gap<cfg.view&&Math.abs(q.lane-bot.lane)<1.50);
 // Sweep a prospective target lane over the time required to reach it. A
 // fast rear kart or slower kart just beyond the old 2.8m blind box can
 // occupy it before we arrive. Include observed lateral motion/attack intent.
 const occupied=v=>{
  const horizon=clamp(.24+Math.abs(v-bot.lane)/cfg.laneRate,.55,2.3);
  const slow=Math.max(0,Math.min(own,speed)),fast=Math.max(own,speed);
  return rivals.some(q=>{
   const far=q.gap+(q.speed-fast)*horizon,near=q.gap+(q.speed-slow)*horizon;
   if(Math.min(q.gap,far,near)>=2.8||Math.max(q.gap,far,near)<=-2.35)return false;
   const lateral=q.lane+clamp(q.lateral||0,-3,3)*Math.min(.7,horizon);
   const desired=Number.isFinite(q.intent)?q.intent:lateral;
   const low=Math.min(q.lane,lateral,desired),high=Math.max(q.lane,lateral,desired);
   return v>low-1.37&&v<high+1.37;
  });
 };
 let attack=bot.attack;
 // Never force an expired or aborted move back into occupied traffic.
 if(!attack||attack.until<t||occupied(attack.lane)||attack.lane<lo-.03||attack.lane>hi+.03)attack=null;
 if(!attack&&ahead&&Math.abs(turn)<cfg.turn&&Math.max(bot.speed,pace)-ahead.speed>cfg.delta){
  const lanes=[lo+.06,hi-.06].filter(v=>v>=lo&&v<=hi&&Math.abs(v-ahead.lane)>1.42&&!occupied(v));
  const inside=Math.sign(turn||style);
  lanes.sort((a,b)=>Math.abs(b-ahead.lane)-Math.abs(a-ahead.lane)+(b-a)*inside*.09);
  if(lanes.length)attack={lane:lanes[0],until:t+cfg.hold};
 }
 if(attack)lane=clamp(attack.lane,lo,hi);
 if(!attack&&occupied(lane)&&Math.abs(lane-bot.lane)>.06)lane=clamp(bot.lane,lo,hi);
 return {lane,speed,attack};
}
window.EkartContactAI={contact,strategy,tactics,trafficGap,snapshotTraffic,trafficFor,safeSpeed};
})();
