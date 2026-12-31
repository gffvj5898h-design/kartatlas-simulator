/* Standard Gamepad API, including browser-mapped DualShock 4. No Bluetooth access from the page. */
(function(root){'use strict';
 const zero=()=>({steer:0,gas:0,brake:0,reverse:0,boost:false,camera:false,recover:false,pause:false});
 const clamp=(n,lo=0,hi=1)=>Number.isFinite(n)?Math.min(hi,Math.max(lo,n)):0;
 function button(p,i){const b=p.buttons?.[i];return clamp(typeof b==='number'?b:Number.isFinite(b?.value)?b.value:b?.pressed?1:0)}
 function dead(value,zone){const n=clamp(value,-1,1);return Math.sign(n)*clamp((Math.abs(n)-zone)/(1-zone))}
 // Independent driver preference; no influence on keyboard, touch, menu or physics.
 function profile(value){
  const z=typeof value==='number'?value:value?.zone,c=value?.curve;
  return {zone:Number.isFinite(z)&&z>=.04&&z<=.25?Math.round(z*100)/100:.08,curve:[1,1.5,2].includes(c)?c:1};
 }
 function map(p,settings){
  if(!p||p.connected===false||p.mapping!=='standard'||!Number.isFinite(p.axes?.[0])||p.buttons?.length<10)return null;
  const cfg=profile(settings),left=button(p,14)>.5,right=button(p,15)>.5,raw=dead(p.axes[0],cfg.zone);
  const steer=left||right?Number(right)-Number(left):Math.sign(raw)*Math.pow(Math.abs(raw),cfg.curve);
  return {steer,gas:dead(button(p,7),.045),brake:dead(button(p,6),.045),reverse:button(p,0)>.5?1:0,boost:button(p,5)>.5,camera:button(p,3)>.5,recover:button(p,2)>.5,pause:button(p,9)>.5};
 }
 function actuator(pad){try{const a=pad?.vibrationActuator;return a&&typeof a.playEffect==='function'&&(!Array.isArray(a.effects)||a.effects.includes('dual-rumble'))?a:null}catch{return null}}
 // Feedback follows measured tyre contact, not steering or throttle alone.
 function feedback(speed,front,rear,slide,impact=0){
  const n=x=>clamp(x),pace=n((Math.abs(speed)-1.4)/10), scrub=n(.65*Math.max(n(front?.[0]),n(rear?.[0]))+.42*(n(front?.[0])+n(rear?.[0]))),
   edge=n(.67*Math.max(n(front?.[1]),n(rear?.[1]))+.35*(n(front?.[1])+n(rear?.[1]))),skid=n(slide),hit=n((impact-.72)/3.3);
  return hit>0?{weakMagnitude:.30+.60*hit,strongMagnitude:.36+.58*hit,duration:Math.round(95+100*hit)}:
   {weakMagnitude:n(pace*(.38*scrub+.42*edge)),strongMagnitude:n(pace*(.22*edge+.50*skid)),duration:95};
 }
 function createFeedback(){
  let target=null,failed=null,last=-Infinity,until=0,pending=0,playing=false,serial=0;
  function cancel(){pending=0;until=0;last=-Infinity;serial++;if(playing&&target){try{Promise.resolve(target.reset?.()).catch(()=>{})}catch{}}playing=false}
  function select(a){if(a!==target){cancel();target=a;failed=null;}return !!a&&failed!==a}
  function update(now,allowed,speed,front,rear,slide){
   if(!allowed||!target||failed===target){if(playing||pending)cancel();return false;}
   if(now<until||now-last<80)return false;
   const hit=pending;pending=0;
   const fx=feedback(speed,front,rear,slide,hit);
   if(fx.weakMagnitude+fx.strongMagnitude<.045){if(playing)cancel();return false;}
   last=now;until=hit>.72?now+fx.duration:0;const a=target,turn=++serial;
   const fail=()=>{if(target===a&&turn===serial){failed=a;playing=false;pending=0;}};
   try{playing=true;Promise.resolve(a.playEffect('dual-rumble',{startDelay:0,...fx})).then(()=>{if(turn===serial)playing=false},fail)}catch{fail()}
   return true;
  }
  return {select,update,cancel,impact(value){if(Number.isFinite(value)&&value>.72)pending=Math.max(pending,value)},supported(){return !!target&&failed!==target}};
 }
 function create(read){let selected=null,armed=false,last=zero(),lastProfile='',selectedActuator=null;
  const clear=()=>{armed=false;last=zero()};
  function poll(allowed,settings){
   const cfg=profile(settings),key=cfg.zone+':'+cfg.curve;if(key!==lastProfile){clear();lastProfile=key;}
   let list;try{list=Array.from(read()||[]).filter(p=>p&&p.connected!==false)}catch{list=[];selectedActuator=null;clear();return {status:'unavailable',input:zero(),edges:{},lost:false}}
   const mapped=list.filter(p=>map(p,cfg));const former=selected;
   let pad=mapped.find(p=>p.index===selected?.index&&p.id===selected?.id);
   if(!pad){clear();pad=mapped.find(p=>/dualshock|wireless controller|054c|playstation/i.test(p.id||''))||mapped[0];selected=pad?{index:pad.index,id:pad.id}:null;}
   const lost=!!former&&(!pad||former.index!==pad.index||former.id!==pad.id);
   selectedActuator=actuator(pad);
   if(!pad){const status=list.length?'mapping':'waiting';return {status,input:zero(),edges:{},lost};}
   const raw=map(pad,cfg);const physicalSteer=clamp(pad.axes[0],-1,1);const neutral=Math.pow(Math.abs(raw.steer),1/cfg.curve)<.03&&raw.gas<.025&&raw.brake<.025&&!raw.reverse&&!raw.boost&&!raw.camera&&!raw.recover&&!raw.pause;
   if(!allowed||lost){clear();return {status:'ready',id:pad.id,raw,physicalSteer,input:zero(),edges:{},lost};}
   if(!armed){if(neutral)armed=true;last=zero();return {status:armed?'active':'neutral',id:pad.id,raw,physicalSteer,input:zero(),edges:{},lost};}
   // Brake wins conflicts; reversal is separate from accelerator. Ignore trigger jitter.
   const input={...raw};if(input.brake>0){input.gas=0;input.reverse=0;input.boost=false}else if(input.gas>0)input.reverse=0;
   const edges={gas:input.gas>.025&&last.gas<=.025,reverse:!!input.reverse&&!last.reverse,boost:input.boost&&!last.boost,boostReleased:!input.boost&&last.boost,camera:input.camera&&!last.camera,recover:input.recover&&!last.recover,pause:input.pause&&!last.pause};last=input;return {status:'active',id:pad.id,raw,physicalSteer,input,edges,lost};
  }
  return {poll,actuator:()=>selectedActuator,reset:clear,disconnect(index){if(selected?.index===index){clear();selected=null;selectedActuator=null;return true}return false}};
 }
 root.EkartGamepad={create,map,profile,feedback,createFeedback};
})(typeof window==='undefined'?globalThis:window);
