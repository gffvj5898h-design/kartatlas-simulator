/* Menu navigation is independent from the selected driving mode. */
(function(root){'use strict';
 const buttons=(p,i)=>{const v=p.buttons?.[i];return typeof v==='number'?v>.5:!!v?.pressed||v?.value>.5};
 function controls(p){
  if(!p||p.connected===false||p.mapping!=='standard'||!Number.isFinite(p.axes?.[0])||!Number.isFinite(p.axes?.[1])||p.buttons?.length<10)return null;
  const dx=Number(buttons(p,15))-Number(buttons(p,14)),dy=Number(buttons(p,13))-Number(buttons(p,12));
  const x=dx||p.axes[0],y=dy||p.axes[1];
  const direction=Math.max(Math.abs(x),Math.abs(y))<.55?'':Math.abs(x)>Math.abs(y)?(x<0?'left':'right'):(y<0?'up':'down');
  return {direction,confirm:buttons(p,0),back:buttons(p,1),prev:buttons(p,4),next:buttons(p,5)};
 }
 function create(read){let identity=null,scope=null,armed=false,last={},dir='',repeatAt=0;
  function reset(){identity=null;scope=null;armed=false;last={};dir='';repeatAt=0;}
  function poll(now,activeScope){
   if(!activeScope){reset();return {connected:false,actions:[]};}
   let list;try{list=Array.from(read()||[]).filter(p=>controls(p))}catch{list=[];}
   let p=list.find(p=>p.index===identity?.index&&p.id===identity?.id)||list.find(p=>/dualshock|wireless controller|054c|playstation/i.test(p.id||''))||list[0];
   if(!p){reset();return {connected:false,actions:[]};}
   const raw=controls(p);if(activeScope!==scope||p.index!==identity?.index||p.id!==identity?.id){reset();identity={index:p.index,id:p.id};scope=activeScope;}
   if(!armed){if(!Object.values(raw).some(Boolean))armed=true;return {connected:true,actions:[]};}
   const actions=[];
   if(raw.direction){if(dir!==raw.direction){actions.push(raw.direction);repeatAt=now+320}else if(now>=repeatAt){actions.push(raw.direction);repeatAt=now+140;}}
   else repeatAt=0;
   dir=raw.direction;
   // At most one button action per frame; confirmation must be a fresh press.
   const action=['back','prev','next','confirm'].find(k=>raw[k]&&!last[k]);if(action)actions.push(action);last=raw;
   return {connected:true,actions};
  }
  return {poll,reset};
 }
 function closestInDirection(rects,index,direction){
  if(!rects.length)return -1;if(index<0||index>=rects.length)return 0;
  const axis=direction==='left'||direction==='right'?'x':'y',other=axis==='x'?'y':'x',sign=direction==='left'||direction==='up'?-1:1,base=rects[index];
  let best=-1,score=Infinity;
  for(let i=0;i<rects.length;i++){if(i===index)continue;const r=rects[i],ahead=(r[axis]-base[axis])*sign;if(ahead<=3)continue;const side=Math.abs(r[other]-base[other]),metric=ahead+2.7*side+side*side/Math.max(20,ahead);if(metric<score){score=metric;best=i}}
  if(best<0&&(direction==='up'||direction==='down'))best=(index+sign+rects.length)%rects.length;
  return best<0?index:best;
 }
 root.EkartGamepadMenu={create,controls,closestInDirection};
})(typeof window==='undefined'?globalThis:window);
