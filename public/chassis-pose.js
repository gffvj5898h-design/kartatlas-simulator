/* Local 3D load-transfer experiment. Dimensions and inertias are conservative
 * simulator assumptions, not measured kart parameters. No vertical impulse
 * is invented from the horizontal wall normal. Outside wheels form the pivot;
 * only the opposite side can lift under a sufficient roll moment. */
(function(root){
 'use strict';
 const clamp=(n,lo,hi)=>Math.max(lo,Math.min(hi,n)),finite=n=>Number.isFinite(n)?n:0;
 const g=9.81,track=1.04,supportHalf=.62,cg=.32,contactHeight=.13,rollRadius=.35;
 const maxRoll=.30,flex=.018,maxPilot=.23;
 function create(){return {roll:0,omega:0,lean:0,leanV:0,pitch:0,pitchV:0,load:0,impact:0}}
 function reset(s){Object.assign(s,create());return s}
 function spring(q,w,target,rate,dt,max){
  w+=(rate*rate*(target-q)-2*rate*w)*dt;
  const raw=q+w*dt,next=clamp(raw,-max,max);if(raw!==next&&Math.sign(w)===Math.sign(raw))w=0;
  return [next,w];
 }
 function tick(s,dt,ay,ax,enabled=true){
  dt=clamp(finite(dt),0,.012);ay=clamp(finite(ay),-20,20);ax=clamp(finite(ax),-18,18);
  // Below the static overturn threshold, tyre/frame flex absorbs the
  // moment without any wheel leaving the road. Only the excess moment or
  // a transient impact can exceed that small compliant angle.
  const transfer=Math.abs(ay)*cg/(track*g);
  const target=-Math.sign(ay)*(Math.min(flex*.90,Math.abs(ay/g)*.018)+Math.max(0,transfer-.5)*.27);
  if(enabled){
   [s.roll,s.omega]=spring(s.roll,s.omega,target,s.impact>0?7.5:12,dt,maxRoll);
   s.load=clamp(.5-Math.abs(ay)*cg/(track*g)-Math.abs(s.omega)*.025,0,.5);
  }else{s.roll=s.omega=0;s.load=.5}
  [s.lean,s.leanV]=spring(s.lean,s.leanV,-clamp(ay/g,-1.5,1.5)*.13,11,dt,maxPilot);
  [s.pitch,s.pitchV]=spring(s.pitch,s.pitchV,clamp(ax/g,-1.4,1.4)*.10,12,dt,.17);
  s.impact=Math.max(0,s.impact-dt*2.7);
  return s;
 }
 function impact(s,{closing=0,dForward=0,dSide=0,slip=0,mass=175,enabled=true}={}){
  closing=Math.max(0,finite(closing));dSide=finite(dSide);dForward=finite(dForward);slip=Math.abs(finite(slip));
  if(closing<.85)return s;
  // Human body response from actual impulse per unit mass, not frame-rate noise.
  s.leanV=clamp(s.leanV-dSide*.65,-2.8,2.8);
  s.pitchV=clamp(s.pitchV+dForward*.46,-2.1,2.1);
  // A glancing scrape or low-slip contact is not sufficient to tip a rigid kart.
  if(!enabled||s.impact>0||closing<2.2||(slip<.65&&Math.abs(dSide)<3.8)||Math.abs(dSide)<1.9)return s;
  mass=clamp(finite(mass)||175,80,400);
  const j=mass*dSide, inertia=mass*rollRadius*rollRadius;
  // Moment of the horizontal impulse below the assumed loaded centre of gravity.
  const omega=-(cg-contactHeight)*j/inertia;
  // Energy bound: do not convert more than 30% of lost lateral kinetic energy.
  const budget=Math.sqrt(.30*mass*dSide*dSide/inertia);
  s.omega=clamp(s.omega+clamp(omega,-budget,budget),-4.1,4.1);s.impact=1;
  return s;
 }
 function pose(s,enabled=true){
  const r=enabled?clamp(Math.sign(s.roll)*Math.max(0,Math.abs(s.roll)-flex),-maxRoll,maxRoll):0;
  // Rotate around the grounded side tyre contact. The opposite tyre rises,
  // but the kart does not acquire an unsupported ballistic vertical velocity.
  const lift=supportHalf*Math.abs(Math.sin(r));
  return {roll:r,lift,lean:clamp(s.lean,-maxPilot,maxPilot),pitch:clamp(s.pitch,-.17,.17),insideLoad:r!==0?0:clamp(s.load??.5,0,.5),wheelLift:track*Math.abs(Math.sin(r))};
 }
 function grip(s){const p=pose(s),loss=clamp(p.wheelLift/.22,0,1);return 1-.30*loss}
 function replay(a,b,u){if(!Array.isArray(a)||!Array.isArray(b)||a.length!==4||b.length!==4||!a.every(Number.isFinite)||!b.every(Number.isFinite))return pose(create(),false);u=clamp(finite(u),0,1);return {roll:a[0]+(b[0]-a[0])*u,lift:a[1]+(b[1]-a[1])*u,lean:a[2]+(b[2]-a[2])*u,pitch:a[3]+(b[3]-a[3])*u}}
 function rotate(point,roll,pitch=0){const [x,y,z]=point,c=Math.cos(roll),s=Math.sin(roll),d=Math.cos(pitch),t=Math.sin(pitch),Y=c*y-s*z;return [d*x-t*Y,t*x+d*Y,s*y+c*z]}
 function wheel(x,z,a,localX,localZ,p){const q=rotate([localX,0,localZ],p.roll);return [x+q[0]*Math.cos(a)-q[2]*Math.sin(a),z+q[0]*Math.sin(a)+q[2]*Math.cos(a),q[1]+p.lift]}
 const api={create,reset,tick,impact,pose,grip,replay,rotate,wheel,constants:{g,track,supportHalf,cg,contactHeight,rollRadius,maxRoll,flex}};
 if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.EkartChassisPose=api;
})(typeof window==='undefined'?globalThis:window);
