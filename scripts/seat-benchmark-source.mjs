const cut=(h,a,b)=>{const i=h.indexOf(a),j=h.indexOf(b,i);if(i<0||j<0)throw Error(a);return h.slice(i,j)};
export function seatRendererBody(h,newVersion){
 return `
 const {sin:S,cos:C,hypot:H,atan2:A,PI,min,max,abs}=Math,TAU=2*PI,clamp=(n,l,u)=>max(l,min(u,n));
 let innerWidth=size.w,innerHeight=size.h,devicePixelRatio=size.dpr,ultra=true;
 let steer=0,v=0,selectedKart=0,isKazan=!size.kirov,isShikana=false,isParis=false,rgb=84;
 const garage=[{}],pilotSet=()=>({gloves:'e3e3e3',suit:'0b99ac'}),col=s=>s.match(/../g).map(x=>parseInt(x,16)/255);
 const seatCanvas=document.createElement('canvas'),seatCtx=seatCanvas.getContext('2d',{willReadFrequently:true}),speedBox=document.createElement('div');
 const measureTray=()=>size.tray;
 function cockpitLight(s){return [rgb+(s>0?6:0),55,72]}
 `+cut(h,'const seatSide=960','function cockpitLight(')+cut(h,'function instrumentScale(','function renderSeat(').split('// Backing-store crop')[0]+cut(h,'function rimPoint(','function steeringRing(')+(newVersion?cut(h,'// Backing-store crop','// Third-person camera.'):cut(h,'function renderSeat(','// Third-person camera.'))+`
 return {canvas:seatCanvas,ctx:seatCtx,run(s,c){steer=s/1.4;rgb=c;renderSeat(false,0);},crop(){const W=innerWidth,H=innerHeight,D=min(2.7,devicePixelRatio,Math.sqrt(3000000/(W*H))),p=positionSeatDash(W,H);return ${newVersion?'seatCrop(W,H,D,p.scale,p.midX,p.midY,steer*1.4)':'{cw:Math.round(W*D),ch:Math.round(H*D),left:0,top:0,width:Math.round(W*D),height:Math.round(H*D)}'};}};
 `;
}
