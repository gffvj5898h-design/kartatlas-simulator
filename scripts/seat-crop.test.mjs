import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync as read} from 'node:fs';
const html=read('public/index.html','utf8');
const cut=(a,b)=>{const i=html.indexOf(a),j=html.indexOf(b,i);assert.ok(i>=0&&j>=0,a);return html.slice(i,j)};
const core='const {sin:S,cos:C,hypot:H,atan2:A,PI,min,max,abs}=Math,TAU=2*PI,clamp=(n,l,h)=>max(l,min(h,n));';
const c=vm.createContext({});vm.runInContext(core+cut('function wheelProjection(','function positionSeatDash(')+cut('function seatCrop(','let seatLayoutKey='),c);
const project=c.wheelProjection,crop=c.seatCrop;
test('exact full glove image rectangles and all wheel geometry fit the fixed seat crop throughout allowed sweep',()=>{
 let lowX=Infinity,lowY=Infinity,highX=-Infinity,highY=-Infinity;
 function include(x,y){lowX=Math.min(lowX,x);lowY=Math.min(lowY,y);highX=Math.max(highX,x);highY=Math.max(highY,y);}
 for(let i=0;i<=2500;i++){
  const sweep=-1.25+i*.001,p=project(sweep),{cos:C,sin:S,atan2:A,hypot:H,PI}=Math;
  for(let k of [-1,1]){
   const cx=275+184*k,{hand,cuff,shoulder,elbow,phi,length}=c.seatOverlayPose(p,k);
   const upper=H(elbow[0]-shoulder[0],elbow[1]-shoulder[1]),lower=H(cuff[0]-elbow[0],cuff[1]-elbow[1]);
   assert.ok(Math.abs(upper-length)<1e-7&&Math.abs(lower-length)<1e-7,JSON.stringify({sweep,k,upper,lower}));
   assert.ok(Math.abs(H(cuff[0]-hand[0],cuff[1]-hand[1])-H(13,104))<1e-7);
   for(const [from,to,width] of [[elbow,shoulder,132],[cuff,elbow,116]]){
    const ang=A(to[1]-from[1],to[0]-from[0])-PI/2;
    for(const x of [-width/2,width/2])for(const y of [-8,length+8])include(from[0]+C(ang)*x-S(ang)*y,from[1]+S(ang)*x+C(ang)*y);
   }
   for(const x of [-cx,-cx+550])for(const y of [-220,149])include(hand[0]+C(phi)*x-S(phi)*y,hand[1]+S(phi)*x+C(phi)*y);
  }
  for(const z of [-49,30])for(const a of [-1,1])for(const b of [-1,1])include(...p(a*210,b*210,z));
 }
 assert.ok(lowX>-486&&highX<486&&lowY>-396&&highY<801,JSON.stringify({lowX,lowY,highX,highY}));
 console.log({lowX,lowY,highX,highY});
});
test('integer backing crop is inside original surface, preserves CSS geometry, and falls back outside validated angle',()=>{
 for(const [W,H,D,scale,midY] of [[844,390,2.7,.25,345],[390,844,2.7,.32,650],[1363,936,1.3,.57,885],[1179,2556,1.3,.7,2300]]){
  const r=crop(W,H,D,scale,W/2,midY,.5),f=crop(W,H,D,scale,W/2,midY,2);
  assert.ok(r.width*r.height<f.width*f.height);
  assert.ok(r.left>=0&&r.top>=0&&r.left+r.width<=r.cw&&r.top+r.height<=r.ch);
  assert.equal(f.left,0);assert.equal(f.top,0);assert.equal(f.width,f.cw);assert.equal(f.height,f.ch);
  // Device pixel center has identical global CSS coordinate after translation.
  const global=(r.left+10)*W/r.cw,local=r.left*W/r.cw+10*(r.width*W/r.cw)/r.width;
  assert.ok(Math.abs(global-local)<1e-10);
  console.log({W,H,D,full:f.width*f.height,crop:r.width*r.height});
 }
});
test('actual seat renderer avoids identical redraw, invalidates on steering, RGB, glove and layout',()=>{
 const g={addColorStop(){}};let clears=0;
 const ctx=new Proxy({clearRect(){clears++},createLinearGradient:()=>g,createRadialGradient:()=>g},{get:(o,k)=>k in o?o[k]:()=>{},set:(o,k,v)=>(o[k]=v,true)});
 const seatCanvas={width:0,height:0,style:{}};
 const x=vm.createContext({ctx,seatCanvas});
 vm.runInContext(core+cut('function wheelProjection(','function positionSeatDash(')+cut('function rimPoint(','function steeringRing(')+`
 let seatCtx=ctx,innerWidth=844,innerHeight=390,devicePixelRatio=2,ultra=true;
 let gloves=[{},{}],gloveSkin=0,selectedKart=0,steer=0,rgb=84,isKazan=false,isShikana=false,isParis=false;
 const suede={},carbon={},seatSide=960,atlasScale=960/550;
 function prepareAtlas(){gloveSkin=selectedKart;gloves=[{},{}]}
 function cockpitLight(){return [rgb,50,60]}
 const graphicsOptions={},replayVideoTask=null;function activeGraphicsOptions(){return {cast:false}}
 function positionSeatDash(W,H){return {scale:.25,midX:W/2,midY:H-20}}
 `+cut('function seatCrop(','// Third-person camera.')+`
 this.draw=()=>renderSeat(false,0);this.change=(kind)=>{if(kind==='steer')steer=.1;else if(kind==='rgb')rgb++;else if(kind==='glove')gloves=[{},{}];else if(kind==='layout')innerHeight+=10;else if(kind==='skin')selectedKart++};
 `,x);
 x.draw();assert.equal(clears,1);x.draw();assert.equal(clears,1);
 for(const [i,kind] of ['steer','rgb','glove','layout','skin'].entries()){x.change(kind);x.draw();assert.equal(clears,i+2);x.draw();assert.equal(clears,i+2);}
 assert.ok(parseFloat(seatCanvas.style.width)>0&&parseFloat(seatCanvas.style.width)<100&&seatCanvas.style.width.endsWith('%'));
});
