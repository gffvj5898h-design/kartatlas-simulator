/* Timing screens: decorative meshes only, no track or timing rules. */
const kazanLapTvPosition=((typeof isKazan!=='undefined'&&isKazan)||(typeof isShikana!=='undefined'&&isShikana))&&typeof route!=='undefined'?(()=>{
 // Reel: scoreboard on the left before the ramp. Choose a safe nearby mounting
 // point outside all lanes; no invented collision geometry.
 const first=route.findIndex(p=>p[2]>.2);
 for(let i=first-5;i>=Math.max(0,first-90);i-=5){
  const widthAt=typeof isShikana!=='undefined'&&isShikana?shikanaHalfWidthAt:kazanHalfWidthAt;
  const [x,z,y]=route[i],a=theta(i),off=widthAt(i)+.9;
  const px=x+Math.sin(a)*off,pz=z-Math.cos(a)*off;
  let margin=Infinity,head=Infinity;
  for(let j=0;j<route.length;j++){
    const [u,v,h]=route[j],d=Math.hypot(u-px,v-pz);
    if(h<1.8)margin=Math.min(margin,d-widthAt(j));
    else if(d<widthAt(j)+.8)head=Math.min(head,h);
  }
  if(margin>.65&&head>2.65)return {x:px,y:1.75,z:pz,a};
 }
 return null;
})():null;
const lapTvPosition={x:36.55,y:2.08,z:48,pillarX:37.3,gap:.39,angle:.28};
const lapTvDigits={
 '0':'abcdef','1':'bc','2':'abdeg','3':'abcdg','4':'bcfg','5':'acdfg','6':'acdefg','7':'abc','8':'abcdefg','9':'abcdfg','-':'g'
};
const lapTvLabels={
 'К':[17,18,20,24,20,18,17],'Р':[30,17,17,30,16,16,16],'У':[17,17,17,15,1,1,14],
 'Г':[31,16,16,16,16,16,16],'П':[31,17,17,17,17,17,17],'О':[14,17,17,17,17,17,14],
 'С':[15,16,16,16,16,16,15],'Л':[7,9,9,9,9,9,17],'Е':[31,16,16,30,16,16,31],
 'Д':[14,10,10,10,18,31,17],'Н':[17,17,17,31,17,17,17],'И':[17,17,19,21,25,17,17],
 'Й':[10,4,0,17,19,21,25],'Ф':[4,14,21,21,21,14,4],'Ш':[21,21,21,21,21,21,31],
 'L':[16,16,16,16,16,16,31],'A':[14,17,17,31,17,17,17],'P':[30,17,17,30,16,16,16],
 'R':[30,17,17,30,20,18,17],'E':[31,16,16,30,16,16,31],'V':[17,17,17,17,17,10,4],
};
function tvTime(s){
 if(!Number.isFinite(s)||s<0)return '-:--,---';
 const ms=Math.min(Math.round(s*1000),5999999);
 return Math.floor(ms/60000)+':'+String(Math.floor(ms/1000)%60).padStart(2,'0')+','+String(ms%1000).padStart(3,'0');
}
function timingTvData(state,t,last,laps,beginning){
 const elapsed=state==='menu'||beginning?null:state==='finish'&&Number.isFinite(last)?last:t;
 return {current:tvTime(elapsed),previous:tvTime(last),lap:Math.max(1,laps||1)};
}
function lapTvFace(s,u,v,d=0){
 if(kazanLapTvPosition){
  const {x,y,z,a}=kazanLapTvPosition,c=Math.cos(a),q=Math.sin(a);
  return [x+s*q*u*.58-s*c*(.09+d),y+v*.78,z-s*c*u*.58-s*q*(.09+d)];
 }
 const {x,y,z,gap,angle}=lapTvPosition,c=Math.sqrt(1-angle*angle);
 return [x+s*c*u-angle*d,y+v,z+s*gap+angle*u+s*c*d];
}
function lapTvRect(sign,l,b,r,t,d,tone,emit=false){
 const p=(u,v)=>lapTvFace(sign,u,v,d);
 quad(p(l,b),p(r,b),p(r,t),p(l,t),tone,1,null,emit?1.31:.12);
}
function lapTvWord(sign,text,x,y,w,h,tone){
 // International LED board uses standard racing abbreviations; no missing font glyphs.
 if(typeof document!=='undefined'&&document.documentElement.lang!=='ru'){if(text==='КРУГ')text='LAP';else if(text==='ПРЕД')text='PREV';}
 const words=text.length*6-1;
 for(let j=0;j<text.length;j++){
  const shape=lapTvLabels[text[j]];
  if(!shape)continue;
  for(let q=0;q<7;q++)for(let n=0;n<5;n++){
   if(!(shape[q]&(16>>n)))continue;
   const a=x+w*(j*6+n)/words,b=y-h*q/7;
   lapTvRect(sign,a,b-h*.91/7,a+w*.91/words,b,.115,tone,true);
  }
 }
}
function lapTvNumbers(sign,text,x,y,w,h,ink){
 const char=text.split('').map(c=>c===':'||c===','?.32:.93),sum=char.reduce((a,b)=>a+b,0);
 const ux=w/sum;let offset=0;
 for(let i=0;i<text.length;i++){
  const size=char[i],key=text[i],xx=x+offset*ux;
  const P=(u,v)=>lapTvFace(sign,xx+u*ux,y+v*h,.120);
  const led=(list)=>{
   const q=list.map(([l,t])=>P(l,t));quad(...q,ink,1,null,1.31);
  };
  if(key===':'||key===','){
   const dots=key===':'?[.340,.656]:[.088];
   for(const v of dots)led([[.073,v],[.212,v],[.212,v+.098],[.073,v+.098]]);
  }else{
   const pieces={
    a:[.110,.839,.740,.958], b:[.659,.509,.790,.897],c:[.659,.101,.790,.483],
    d:[.110,.037,.740,.156],e:[.053,.101,.183,.483],f:[.053,.509,.183,.897],g:[.109,.440,.741,.559]
   };
   for(const seg of lapTvDigits[key]??''){
    const [l,b,r,t]=pieces[seg];
    led([[l,b],[r,b],[r,t],[l,t]]);
   }
  }
  offset+=size;
 }
}
function buildLapTv(){
 if(isKazan||(typeof isShikana!=='undefined'&&isShikana)){
  if(!kazanLapTvPosition)return null;
  const {x,y,z,a}=kazanLapTvPosition;
  box(x,.84,z,.085,1.68,.085,'52666b');
  box(x,y,z,1.01,.70,.18,'171f28',a+PI/2);
  lapTvRect(1,-.817,-.393,.817,.393,.019,'07131b',true);
  lapTvRect(1,-.758,.171,.758,.179,.088,'275a69',true);
  lapTvRect(1,-.758,-.131,.758,-.123,.088,'1b424c',true);
  lapTvWord(1,'КРУГ',-.734,.349,.27,.112,'a7dcf2');
  lapTvWord(1,'ПРЕД',-.732,-.213,.327,.105,'c5dbea');
  return mesh();
 }
 const {x,y,z,pillarX,gap,angle}=lapTvPosition;
 box((x+pillarX)*.5,y-.23,z,pillarX-x,.12,.19,'20262e');
 for(const s of [-1,1]){
  const faceZ=z+s*gap,a=A(angle,s*Math.sqrt(1-angle*angle));
  box(x,y,faceZ,1.72,.87,.11,'171f28',a);
  box(x,y-.185,z+s*.224,.15,.09,.38,'232b36');
  lapTvRect(s,-.817,-.393,.817,.393,.070,'07131b',true);
  lapTvRect(s,-.758,.171,.758,.179,.088,'275a69',true);
  lapTvRect(s,-.758,-.131,.758,-.123,.088,'1b424c',true);
  lapTvWord(s,'КРУГ',-.734,.349,.27,.112,'a7dcf2');
  lapTvWord(s,'ПРЕД',-.732,-.213,.327,.105,'c5dbea');
  lapTvRect(s,.716,-.377,.755,-.357,.091,'2dcca0',true);
 }
 return mesh();
}
const lapTvStand=buildLapTv(),lapTvDynamic=[null,null];
function drawLapTv(X,Z,value){
 const P=kazanLapTvPosition||lapTvPosition;
 if(!lapTvStand||!inLens(P.x,P.z,1.2))return;
 draw(lapTvStand);
 for(const sign of kazanLapTvPosition?[1]:[-1,1]){
  // Each camera sees the front of the screen facing it, never mirrored numerals.
  const [x,,z]=lapTvFace(sign,0,0,.071);
  if(kazanLapTvPosition){
    if((X-x)*(-Math.cos(P.a))+(Z-z)*(-Math.sin(P.a))<.017)continue;
  }else if((X-x)*(-lapTvPosition.angle)+(Z-z)*sign*Math.sqrt(1-lapTvPosition.angle**2)<.017)continue;
  const idx=sign===1?1:0,stamp=[value.current,value.previous,value.lap].join('|');
  let active=lapTvDynamic[idx];
  if(!active?.stamp||active.stamp!==stamp){
   // One small reused buffer per physical display. No per-frame WebGL allocations.
   const old=verts;verts=[];
   lapTvNumbers(sign,value.current,-.740,-.101,1.53,.263,'c5fff5');
   lapTvNumbers(sign,value.previous,-.320,-.350,1.055,.157,'d2e7fa');
   lapTvNumbers(sign,String(value.lap),.45,.223,.275,.123,'76f4c6');
   if(!active)active=lapTvDynamic[idx]={b:gl.createBuffer(),n:0,stamp:''};
   gl.bindBuffer(gl.ARRAY_BUFFER,active.b);
   gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(verts),gl.DYNAMIC_DRAW);
   active.n=verts.length/STRIDE;active.stamp=stamp;verts=old;
  }
  draw(active);
 }
}
