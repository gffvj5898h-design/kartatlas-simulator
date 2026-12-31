/* Original web meshes. Season 2026 palette references: FIA British GP media kit,
   Bell Racing 2026, team releases and Alex Albon's official season helmet reveal.
   These are game interpretations, not scan data or certified gear. */
const ekPilotSets={};
const damPilotStyle={dam:true,name:'Пилот KARTATLAS',no:'',suit:'f3f5f8',panels:'e6edf7',trim:'0645ff',gloves:'123075',lid:'f4f5f8',ink:'0645ff',mark:'KARTATLAS',shell:[1,1,1]};
function damPaintKey(zone,u,v){
 // Disjoint signed exact-float range [-12582912,-8388609], existing sampler 5 rebound per DAM mesh.
 const boxes={side:[0,0,1024,512],nose:[1024,0,512,512],front:[1536,0,512,512],wing:[0,512,1024,512],helmet:[1024,512,1024,512],sideOther:[0,1024,1024,512],noseOther:[1024,1024,512,512],clothFront:[0,1536,512,512],clothBack:[512,1536,512,512],clothLeft:[1024,1536,512,512],clothRight:[1536,1536,512,512]};
 const q=boxes[zone];if(!q)throw Error('unknown DAM print zone');
 const [x,y,w,h]=q,X=x+4+Math.round(clamp(u,0,1)*(w-9)),Y=y+4+Math.round(clamp(v,0,1)*(h-9));
 if(typeof damPaintPending!=='undefined')damPaintPending=true;
 return -8388609-X-2048*Y;
}
function pilotSet(s){
 if(s.dam)return damPilotStyle;
 if(s.bani)return {bani:true,name:'Пилот',no:'44',suit:'523921',panels:'78573a',trim:'8a6544',gloves:'e1a16e',lid:'37612b',ink:'c7a06b',mark:'',shell:[1,1,1]};
 return ekPilotSets[s.style]??{
  name:'Пилот',no:s.number??'',suit:s.number==='5'?'222e4c':s.body,
  panels:s.pods??s.trim,trim:s.trim,gloves:s.trim,lid:s.number==='5'?'adb8c9':s.number==='11'?'efeee7':s.number==='6'?'e4e9ec':'222a35',
  ink:s.trim,mark:'',shell:[1,1,1]};
}
const ekGlyph={
 A:[14,17,17,31,17,17,17],C:[15,16,16,16,16,16,15],E:[31,16,16,30,16,16,31],
 F:[31,16,16,30,16,16,16],G:[14,17,16,23,17,17,14],I:[31,4,4,4,4,4,31],
 K:[17,18,20,24,20,18,17],L:[16,16,16,16,16,16,31],M:[17,27,21,21,17,17,17],
 N:[17,25,25,21,19,19,17],O:[14,17,17,17,17,17,14],P:[30,17,17,30,16,16,16],
 R:[30,17,17,30,20,18,17],S:[15,16,16,14,1,1,30],T:[31,4,4,4,4,4,4],
 W:[17,17,17,21,21,27,17],'-':[0,0,0,31,0,0,0],
 0:[14,17,19,21,25,17,14],1:[4,12,4,4,4,4,14],2:[14,17,1,2,4,8,31],
 3:[30,1,1,14,1,1,30],4:[2,6,10,18,31,2,2],5:[31,16,16,30,1,1,30],
 6:[14,16,16,30,17,17,14],7:[31,1,2,4,8,8,8],8:[14,17,17,14,17,17,14],9:[14,17,17,15,1,1,14]
};
// Project the lettering onto the curved cloth or shell, not a floating plate.
function pilotMark(text,loc,tone,coat=.09){
 const full=text.length*6-1;
 for(let a=0;a<text.length;a++){
  const rows=ekGlyph[text[a]]??[];
  for(let y=0;y<rows.length;y++)for(let x=0;x<5;){
   if(!(rows[y]&(16>>x++)))continue;
   const from=x-1;
   while(x<5&&(rows[y]&(16>>x)))x++;
   const u=(a*6+from)/full,v=(a*6+x-.065)/full;
   quad(loc(u,y/7),loc(v,y/7),loc(v,(y+.91)/7),loc(u,(y+.91)/7),tone,1,null,coat);
  }
 }
}
// Pack cloth UVs into the unused last 512 rows of the existing atlas.
function pilotGearKey(outfit,zone,u,v){
 if(outfit.dam)return damPaintKey('cloth'+zone[0].toUpperCase()+zone.slice(1),u,v);
 const i=Object.values(ekPilotSets).indexOf(outfit);
 if(i<0)return null;
 const x=i*292+4+(zone==='right'?146:0),y=zone==='front'?3588:zone==='back'?3764:3912;
 const w=zone==='front'||zone==='back'?284:136,h=zone==='front'?168:zone==='back'?140:172;
 return 4+x+Math.round(clamp(u,0,1)*(w-1))+2048*(y+Math.round(clamp(v,0,1)*(h-1)));
}
function pilotLoft(rings,N,point,paint,coat,vertexPaint=null,decal=null,reverse=false){
 const meshPoints=rings.map((r,j)=>Array.from({length:N},(_,i)=>point(r,i*TAU/N,j)));
 const p=(j,i)=>meshPoints[clamp(j,0,rings.length-1)][(i+N)%N];
 const normal=(j,i)=>{
  const a=p(j,i-1),b=p(j,i+1),c=p(j-1,i),d=p(j+1,i);
  const x=b[0]-a[0],y=b[1]-a[1],z=b[2]-a[2],u=d[0]-c[0],v=d[1]-c[1],w=d[2]-c[2];
  return reverse?norm(z*v-y*w,x*w-z*u,y*u-x*v):norm(y*w-z*v,z*u-x*w,x*v-y*u);
 };
 const normals=meshPoints.map((r,j)=>r.map((_,i)=>normal(j,i)));
 for(let j=0;j<rings.length-1;j++)for(let i=0;i<N;i++){
  const ni=(i+1)%N,style=paint((i+.5)*TAU/N,j,i);
  if(style===null)continue;
  const [ink,shade]=style;
  const corners=[[j,i],[j,i+1],[j+1,i+1],[j+1,i]],uv=decal?decal((i+.5)*TAU/N,j,corners.map(([r,k])=>[p(r,k),k*TAU/N,r])):null;
  const pp=[p(j,i),p(j,i+1),p(j+1,i+1),p(j+1,i)],nn=[normals[j][i],normals[j][ni],normals[j+1][ni],normals[j+1][i]];
  const order=reverse?[0,3,2,1]:[0,1,2,3];
  quad(...order.map(k=>pp[k]),ink,shade,order.map(k=>nn[k]),coat,uv?order.map(k=>uv[k]):null);
  if(vertexPaint){
   const swatches=[[j,i],[j,i+1],[j+1,i+1],[j+1,i]].map(([r,v])=>col(vertexPaint(v*TAU/N,r)));
   const start=verts.length-6*STRIDE;
   [0,1,2,0,2,3].forEach((n,corner)=>{
    const k=start+corner*STRIDE+3;
    for(let i=0;i<3;i++)verts[k+i]=swatches[n][i]*shade;
   });
  }
 }
}
// Original 4-point rental restraint inspired by the Kirov venue's real
// black webbing. Project on the rendered polygonal torso, not a floating rod.
function kirovHarness(rings,pt,n,distant,venue='kirov'){
 const surface=(j,z,off=.006)=>{
  const side=z<0?-1:1,az=abs(z);let a=pt(rings[j],0,j),b=a;
  for(let i=1;i<=Math.ceil(n/4);i++){
   b=pt(rings[j],side*TAU*i/n,j);
   if(abs(b[2])>=az){const u=clamp((az-abs(a[2]))/max(1e-8,abs(b[2])-abs(a[2])),0,1);return [a[0]+(b[0]-a[0])*u+off,a[1]+(b[1]-a[1])*u,z];}
   a=b;
  }
  return [a[0]+off,a[1],a[2]];
 };
 // Same cloth-ring indices in both LODs. A thin dark bevel and muted stitching
 // communicate flat woven 45 mm webbing without covering central sponsor marks.
 const shikana=venue==='shikana',R=shikana?[[13,.109],[12,.127],[11,.137],[10,.137],[9,.129],[8,.116],[7,.105],[6,.093],[5,.083],[4,.073],[3,.064],[2,.052]]:[ [13,.109],[12,.123],[11,.137],[10,.141],[9,.132],[8,.120],[7,.110],[6,.101],[5,.091],[4,.082],[3,.072],[2,.056] ];
 const strip=(left,right,paint,shade=1)=>{for(let i=1;i<left.length;i++)quad(left[i-1],left[i],right[i],right[i-1],paint,shade,null,.112);};
 for(const k of [-1,1]){
  const A=[],B=[];
  for(const [j,z] of R){A.push(surface(j,k*(z-.022)));B.push(surface(j,k*(z+.022)));}
  // Wrap over the shoulder and toward the existing seatback mounting area.
  if(shikana){
   // Adult PRO's visible higher hoop anchor, drawn as black webbing over
   // the adjusted shoulder; fitted to the same actual torso triangles below.
   // Inverse of the existing wrist-pivot lean at the modeled hoop
   // crossbar: both edges finish on its surface, not in midair.
   A.unshift([-.597,.811,k*.093],[-.402,.832,k*.108],[-.303,.817,k*.087]);
   B.unshift([-.597,.800,k*.137],[-.402,.832,k*.152],[-.303,.817,k*.131]);
  }else{
   A.unshift([-.496,.779,k*.130],[-.420,.815,k*.115],[-.303,.825,k*.087]);
   B.unshift([-.496,.779,k*.174],[-.420,.815,k*.159],[-.303,.825,k*.131]);
  }
  strip(A,B,shikana?'242728':'292c31');
  if(!distant){
   const edge=t=>A.map((a,i)=>a.map((v,j)=>v+(B[i][j]-v)*t+(j===0?.002:0)));
   for(const side of [.10,.86])strip(edge(side).slice(3),edge(side+.035).slice(3),'45484d');
   // Flat stamped adjuster rim; mesh economy avoids hundreds of cylindrical triangles.
   const u=A[6],v=B[6],l=A[7],r=B[7],p=(t,q)=>u.map((x,j)=>x+(v[j]-x)*t+(l[j]-x)*q+(j===0?.004:0));
   for(const q of [.20,.76])quad(p(0,q),p(1,q),p(1,q+.065),p(0,q+.065),'8f9597',1,null,.31);
   for(const t of [0,.94])quad(p(t,.20),p(t+.06,.20),p(t+.06,.825),p(t,.825),'8f9597',1,null,.31);
  }
  // Two lap straps, converging with shoulder belts at the low central latch.
  const lap=[surface(2,k*.038,.010),surface(2,k*.096,.008),surface(2,k*.153,.007),[-.23,.331,k*.205],[-.343,.281,k*.249]];
  const lower=[surface(1,k*.038,.010),surface(1,k*.096,.008),surface(1,k*.145,.007),[-.23,.290,k*.204],[-.343,.246,k*.249]];
  strip(lap,lower,'303238');
 }
 const buckle=surface(2,0,.014);
 // Low profile latch, kept clear of legs and wheel; generic type, not a measured assembly.
 box(buckle[0]+.006,buckle[1]-.014,0,.018,.063,.071,'22252a');
 if(!distant){box(buckle[0]+.016,buckle[1]-.014,0,.004,.040,.048,'71777b');box(buckle[0]+.019,buckle[1]-.014,0,.004,.026,.030,'a12f32');}
}
// Fabric gathers at compressive joints rather than a uniform periodic tube.
 // Original landmark endpoints are untouched; front torso patches follow
 // the actual belt projection and art UV. Units are metres.
function kirovSuitGather(phase,a,kind,k=1){
 const g=(mu,width)=>Math.exp(-((phase-mu)**2)/width);
 if(kind==='torso'){
  // Broad diagonal drape at the waist and lower ribs; shoulders carry
  // a shallower fold. Keep collar and bottom edge on the original shell.
  const taper=clamp(phase/1.7,0,1)*clamp((15-phase)/1.8,0,1);
  const waist=g(4.5,6.3),side=.24+.76*abs(S(a)),underarm=g(10.3,3.8)*abs(S(a))**2;
  return taper*(.0102*waist*side*S(phase*2.35+2.0*S(a)+.21*C(2*a))+.0058*underarm*S(phase*2.1-1.6*C(a)));
 }
 const center=kind==='arm'?5:5.65,compression=kind==='arm'?max(0,C(a)):max(0,-C(a));
 // Two to three irregular bend creases and long tension ridges around
 // elbows/knees. Fade at the wrist, shoulder and shoe contact.
 const taper=clamp((phase-.15)/1.6,0,1)*clamp((9.9-phase)/1.45,0,1);
 const fold=.0079*g(center,3.3)*(.26+.74*compression)*S(phase*3.4+1.6*S(a)+.18*k);
 const tension=.0038*g(center-1.4,6.5)*S(2*a+.63*phase)*(.34+.66*abs(S(a)));
 return taper*(fold+tension);
}
function seatCloth(outfit,distant,kirovBelt=false,upright=kirovBelt,shikanaBelt=false){
 const medium=typeof raceMediumDetail!=='undefined'&&raceMediumDetail;
 const n=distant?(typeof softDuoDetail!=='undefined'&&softDuoDetail?8:typeof lowVehicleDetail!=='undefined'&&lowVehicleDetail?10:12):medium?(gl.soft?14:20):gl.soft?22:34;
 // The taper between rib cage and pelvis and the forward-set shoulders read
 // like a seated adult even when all of the suit paint is shadowed.
 const rings=[
  [.302,-.233,.098,.130],[.338,-.230,.133,.165],[.38,-.238,.137,.188],[.421,-.237,.139,.189],
  [.458,-.242,.125,.179],[.486,-.249,.121,.170],[.514,-.255,.122,.174],
  [.550,-.259,.135,.183],[.596,-.253,.146,.199],[.635,-.254,.145,.212],
  [.674,-.252,.150,.221],[.712,-.250,.145,.215],[.745,-.243,.125,.195],
  [.773,-.230,.106,.157],[.791,-.215,.095,.113],[.812,-.208,.073,.085]
 ];
 const originalY=rings.map(r=>r[0]);
 const tailored=kirovBelt&&!distant&&!gl.soft&&!medium&&!outfit.bani;
 if(tailored){
  // More anatomical rib cage taper, trapezius and rounded shoulder cap.
  // Preserve seat, collar, restraint, elbow and pedal landmarks.
  for(const [j,d,w] of [[5,.008,-.006],[6,.012,-.004],[7,.014,.003],[8,.017,.007],[9,.014,.010],[10,.010,.007],[11,.008,.002],[12,.006,-.013],[13,.002,-.010]]){rings[j][2]+=d;rings[j][3]+=w;}
 }
 // Seated adult: pelvis stays on the bucket, spine follows the seat angle,
 // shoulders sit back against the support instead of folding toward the wheel.
 if(upright)for(const r of rings){
  const u=clamp((r[0]-.39)/.422,0,1),t=u*u*(3-2*u);
  r[1]-=.102*t;r[0]+=.025*t;
 }
 const pt=([y,x,depth,width],a,j,off=0)=>{
  const detailed=tailored;
  const soft=t=>Math.sign(t)*abs(t)**(detailed?.96:.80);
  const wr=distant?0:.0021*S(9*a+j*2.15)+(.004+.003*(j<7))*S(4*a+j*1.63)*(.24+.76*abs(C(a)))+(kirovBelt&&!gl.soft&&!medium?kirovSuitGather(j,a,'torso'):0);
  // Large cloth folds radiate from waist and underarm, not a featureless box.
  const waist=detailed?.018*Math.exp(-((j-4.9)**2)/5.5)*S(2.4*j+2.7*S(a))*abs(C(a)):0;
  const ribs=detailed?.012*Math.exp(-((j-9.2)**2)/6.7)*S(j*1.7+3.1*abs(S(a)))*abs(S(a)):0;
  const P=[x+(depth+wr+waist+off)*soft(C(a)),y+.006*S(2*a)*S(j*.7), (width+wr+ribs+off)*soft(S(a))];
  if(kirovBelt&&!shikanaBelt&&C(a)<0&&P[1]>=.30&&P[1]<=.766&&abs(P[2])<.255){
   // Match the molded seat centre profile, plus conservative clearance for
   // the small bounded rearward sway. The draped back cannot pass the shell.
   const profile=[[.259,-.32],[.37,-.39],[.568,-.432],[.72,-.476],[.761,-.508],[.77,-.508]];
   let q=0;while(q<profile.length-2&&P[1]>profile[q+1][0])q++;
   const [y0,x0]=profile[q],[y1,x1]=profile[q+1];
   const floorX=x0+(x1-x0)*clamp((P[1]-y0)/(y1-y0),0,1)+.070*abs(P[2]/.255)**3.1+.022;
   P[0]=max(P[0],floorX);
  }
  return P;
 };
 const paint=(a,j,i)=>{
  const side=abs(S(a)),front=C(a)>0;
  let tone=outfit===ekPilotSets.mclaren&&!front?'272c36':outfit.suit;
  if(j===0||j>=14)tone='202630';
  else if(side>.94||j>=11&&side>.83)tone=outfit.panels;
  else if((side>.83&&side<.905&&j>3)||(front&&j===11&&side>.36))tone=outfit.trim;
  else if(j===5&&!front)tone=outfit.panels;
  return [tone,kirovBelt?.95+.025*C(a-.55):.92+.067*C(a-.55)+.018*S(i*12.281+j*6.817)];
 };
 const team=!!outfit.dam||Object.values(ekPilotSets).includes(outfit);
 // Existing venue wordmark, mapped into the actual cloth triangles; no floating glyphs.
 // Keep software and other-venue rental fallback identical.
 const rentalPrint=kirovBelt&&!team&&!outfit.bani&&!distant&&!gl.soft;
 const phase=[];const clothRings=tailored?rings.flatMap((r,j)=>{
  phase.push(j);if(![3,5,8,10,12].includes(j))return [r];
  phase.push(j+.5);return [r,r.map((v,k)=>(v+rings[j+1][k])*.5)];
 }):rings;
 const atPhase=j=>tailored?phase[j]:j;
 pilotLoft(clothRings,n,(r,a,j)=>pt(r,a,atPhase(j)),(a,j,i)=>paint(a,Math.floor(atPhase(j)),i),.105,null,distant||(!team&&!rentalPrint)?null:(a,j,pts)=>{
  j=Math.floor(atPhase(j));
  if(rentalPrint){
   if(j<8||j>=13||abs(S(a))>.87)return null;
   const front=C(a)>0;
   return pts.map(([p])=>{
    const u=clamp(.5+(front?-p[2]:p[2])/.29,0,1);
    const v=clamp(.5+((front?.695:.730)-p[1])/.0725,0,1);
    return -1048577-Math.round(u*1023)-1024*Math.round(v*255);
   });
  }
  if(j<5||j>=13||abs(S(a))>.87)return null;
  const front=C(a)>0;
  return pts.map(([p,,r])=>pilotGearKey(outfit,front?'front':'back',
   .5+(front?-p[2]:p[2])/.395,(.773-p[1]+(kirovBelt?(rings[Math.floor(atPhase(r))][0]-originalY[Math.floor(atPhase(r))]):0))/.287));
 });
 if(kirovBelt||shikanaBelt)kirovHarness(rings,pt,n,distant,shikanaBelt?'shikana':'kirov');
 if(distant||medium)return;
 const surf=(a,j,off=.003)=>pt(rings[j],a,j,off);
 for(let j=3;j<14;j++){
  if(!team||j<5||j>=12)bar3(surf(0,j),surf(0,j+1),.0025,'1c2231',5);
  for(const s of [-1,1]){
   if(tailored){
    const seam=(ang,t,off=.003)=>surf(s*ang,j,off).map((v,k)=>v+(surf(s*ang,j+1,off)[k]-v)*t);
    quad(seam(.925,0),seam(.948,0),seam(.948,1),seam(.925,1),outfit.trim,.83,null,.109);
    quad(seam(.948,0),seam(.964,0),seam(.964,1),seam(.948,1),'3a3b3e',1,null,.109);
    for(let k=0;k<6;k++){const a=(k+.2)/6,b=(k+.65)/6;quad(seam(.963,a,.004),seam(.978,a,.004),seam(.978,b,.004),seam(.963,b,.004),'b6b4ae',.78,null,.109);}
   }else{
    bar3(surf(s*.94,j,.0045),surf(s*.94,j+1,.0045),.0014,outfit.trim,4);
    const p=surf(s*.96,j),q=surf(s*.96,j+1),d=p.map((v,k)=>(q[k]-v)/4);
    for(let l=0;l<3;l++)bar3(p.map((v,k)=>v+(l+.23)*d[k]),p.map((v,k)=>v+(l+.53)*d[k]),.0009,'a9aeb1',4);
   }
  }
 }
 const tab=surf(0,12,.006);box(tab[0],tab[1]-.006,0,.006,.02,.008,'9fa7ad');
 if(team||rentalPrint||outfit.bani)return;
 const rr=(h)=>{
  const j=min(rings.length-2,max(0,rings.findIndex(row=>row[0]>=h)-1)),u=(h-rings[j][0])/(rings[j+1][0]-rings[j][0]);
  return [rings[j].map((x,i)=>x+(rings[j+1][i]-x)*u),j+u];
 };
 for(const rear of [false,true]){
  const art=(u,v)=>{
   const [r,j]=rr((rear?.718:.693)-v*.047);
   return pt(r,(rear?PI:0)+(u-.5)*(rear?1.35:-1.04),j,.005);
  };
  pilotMark(outfit.mark,art,outfit.suit==='e9edf0'?'172a43':'eef0ef');
 }
}
// Bounded cubic interpolation along a tailored sleeve or trouser leg.
// Original shoulder/elbow/wrist/knee landmarks, widths and pedal contact remain.
function suitRings(rings,steps){
 if(steps===1)return rings;
 const pts=[];
 for(let j=0;j<rings.length-1;j++){
  const a=rings[max(0,j-1)],b=rings[j],c=rings[j+1],d=rings[min(rings.length-1,j+2)];
  for(let i=0;i<steps;i++){
   const t=i/steps;pts.push(b.map((v,k)=>{
    const y=v+.5*t*(c[k]-a[k]+t*(2*a[k]-5*v+4*c[k]-d[k]+t*(3*(v-c[k])+d[k]-a[k])));
    return clamp(y,min(v,c[k]),max(v,c[k]));
   }));
  }
 }
 pts.push(rings.at(-1));return pts;
}
// Closed, flat-soled racing shoe. Heel, instep, toe and sole are
// independently shaped within the original pedal envelope; no pose change.
function kirovRacingBoot(rings,style,k){
 const medium=typeof raceMediumDetail!=='undefined'&&raceMediumDetail;
 const N=medium?12:16;
 const bootPalette=style.dam?['171b20','a6adb7','e31f25','cdd2d7']:[['15191e','bec6cc','23c8c0','aab9bd'],['c81728','f2e9dc','f6f0e2','f6eee8'],['e8e9e9','203d71','d32d36','dce0e4'],['202326','f87921','f99832','ff9c46'],['bfe441','18584e','c8f061','263931'],['23242b','e78cbd','31588d','ef91be'],['e9edf0','2f5799','8ac3f0','e6e8ed']][Object.values(ekPilotSets).indexOf(style)]??null;
 // Longitudinal cross sections: x, upper shoulder, sole, width, toe taper.
 const fitted=!(typeof isKazan!=='undefined'&&isKazan)&&!(typeof isShikana!=='undefined'&&isShikana)&&!(typeof isParis!=='undefined'&&isParis);
 const sections=fitted?[[.377,.216,.149,.039],[.402,.245,.149,.049],[.451,.257,.164,.055],[.506,.265,.182,.053],[.549,.260,.202,.045],[.567,.252,.218,.027]]:[[.377,.212,.158,.039],[.402,.234,.149,.049],
  [.451,.239,.149,.055],[.506,.226,.149,.053],[.553,.196,.149,.045],[.575,.182,.153,.030]];
 const toeFace=y=>.584-.024*(y-.177)/.107-.004;
 const point=([x,top,bottom,width],a,j,lift=0)=>{
  const c=C(a),sn=S(a),soft=t=>Math.sign(t)*abs(t)**.72;
  const y=(top+bottom)/2+(top-bottom)/2*soft(c)+lift;
  return [fitted&&j===sections.length-1?toeFace(y)-.008*sn*sn:x,y,k*(rings[j][2]+width*soft(sn))];
 };
 const paint=(a,j)=>{
  const c=C(a),side=abs(S(a));
  if(c<-.40&&c>-.69)return ['454b50',.96]; // integrated sole joining seam
  if(c<-.49)return ['191c20',1];
  if(bootPalette){const [base,stripe,accent]=bootPalette;if(j===0)return [accent,.94];if(side>.72&&c<.30)return [stripe,.87];if(j===4&&side>.44)return [stripe,.92];if(fitted&&j===3&&c>.88)return [accent,.89];return [base,.96+.04*c];}
  if(j===0)return [style.trim,.91];
  if(side>.79)return [style.panels,.72+.17*c];
  if(j>=3)return ['252b32',.88+.09*c];
  return ['333b44',.92+.08*c];
 };
 pilotLoft(sections,N,point,paint,bootPalette?.115:.18,null,null,k<0);
 // Closed end caps, lower sole seam, heel pull tab, layered instep closure.
 for(const j of [0,sections.length-1]){
  const [x,t,b]=sections[j],y=(t+b)/2,center=[fitted&&j===sections.length-1?toeFace(y):x,y,k*rings[j][2]];
  for(let i=0;i<N;i++){
   const a=point(sections[j],i*TAU/N,j),q=point(sections[j],(i+1)*TAU/N,j);
   const reverse=(j===0)===(k>0),b=reverse?q:a,c=reverse?a:q;
   // Single cap triangle (no degenerate second quad triangle).
   const rgb=col(bootPalette?bootPalette[0]:'24292f'),axis=fitted&&j!==0?norm(1,.024/.107,0):[j===0?-1:1,0,0];
   for(const p of [center,b,c])verts.push(...p,...rgb,...axis,.14);
  }
 }
 if(!medium)for(const j of [1,2,3]){
  const a=point(sections[j],-.52,j,.0015),b=point(sections[j],.52,j,.0015);
  bar3(a,b,.0021,bootPalette?bootPalette[3]:'717981',5);
 }
 if(bootPalette){
  const [base,stripe,accent,lace]=bootPalette;
  // Tall flexible ankle cuff (rear of the boot) with an integrated closure,
  // visible side panel and a low-profile toe bumper matching the reference shapes.
  const cuff=(j,a)=>{const pp=point(sections[j],a,j,.0015);if(C(a)>0)pp[1]+=(j===0?.033:j===1?.020:0)*C(a);return pp;};
  const n=medium?6:10;
  for(let i=0;i<n;i++){
   const a=-1.42+2.84*i/n,b=-1.42+2.84*(i+1)/n;
   quad(cuff(0,a),cuff(0,b),cuff(1,b),cuff(1,a),base,1,null,.14);
   quad(cuff(1,a),cuff(1,b),point(sections[2],b,2,.002),point(sections[2],a,2,.002),fitted?base:accent,1,null,.16);
   quad(cuff(0,a),point(sections[0],a,0),point(sections[0],b,0),cuff(0,b),stripe,1,null,.18);
  }
  for(let j=1;j<4;j++){
   const a=point(sections[j],k*1.16,j,.0015),b=point(sections[j+1],k*1.16,j+1,.0015),c=point(sections[j+1],k*1.45,j+1,.0015),d=point(sections[j],k*1.45,j,.0015);
   quad(a,b,c,d,stripe,1,null,.17);
  }
  if(!medium){
   const top=(t,a,lift=.0026)=>{const j=Math.floor(t),u=t-j,P=point(sections[j],a,j,lift),Q=point(sections[j+1],a,j+1,lift);return P.map((x,k)=>x+(Q[k]-x)*u);};
   for(let j=0;j<5;j++){
    const t=1.05+j*.46,f=t+.36;
    bar3(top(t,-.50),top(f,.50),.0017,lace,4);bar3(top(t,.50),top(f,-.50),.0017,lace,4);
    for(const k of [-1,1]){const a=top(t,k*.57,.0021),b=top(t+.11,k*.57,.0021);bar3(a,b,.0027,'313438',4);}
   }
   if(!fitted)pilotMark(style.no,(u,v)=>{const t=.25+.65*v,a=(u-.5)*.88,A=cuff(0,a),B=cuff(1,a);return A.map((x,k)=>x+(B[k]-x)*t+(k===1?.003:0));},base,.22);
  }
 }
}
// Near GPU Kirov glove: a tailored palm, four individually curled fingers,
// and an opposing thumb follow the existing steering rim. No scale or pivot
// change; the original wrist and LODs are retained. The swept radii represent
// fabric-covered digits, not exposed joints or separate rectangular knuckles.
function kirovGripGlove(rings,style,k,rsx=false){
 const hand=style.gloves,medium=typeof raceMediumDetail!=='undefined'&&raceMediumDetail;
 const n=medium?10:16;
 // Wrist cuff, flared palm and tapered knuckle edge. The forward side
 // stops before the inner wheel surface; fingers form the curved contact.
 const sections=[ [.110,.614,.148,.029,.028], [.127,.615,.149,.032,.029],
  [.143,.615,.153,.037,.032], [.156,.614,.158,.041,.031],
  [.174,.612,.163,.039,.025], [.185,.610,.161,.033,.020], [.193,.610,.156,.020,.013] ];
 const point=([x,y,z,up,wide],a,j)=>{
  const c=C(a),sn=S(a),soft=t=>Math.sign(t)*abs(t)**.87;
  return [x,y+up*soft(c),k*(z+wide*soft(sn))];
 };
 // A low-contrast sewn cuff and grippy palmar panel, matte woven back.
 const palmPaint=(a,j)=>[j===0?'20252b':S(a)<-.47?'22292e':hand,.96+.025*C(a)];
 pilotLoft(sections,n,point,palmPaint,.105,null,null,k<0);
 // Close the forward edge cleanly (wrist merges into the sleeve).
 const end=sections.length-1,center=sections[end].slice(0,3);center[2]*=k;
 for(let j=0;j<n;j++){
  const a=point(sections[end],j*TAU/n,end),b=point(sections[end],(j+1)*TAU/n,end),rgb=col(hand);
  for(const p of k>0?[center,a,b]:[center,b,a])verts.push(...p,...rgb,1,0,0,.105);
 }
 // Make each digit a closed, round swept surface. Outward normals follow
 // the vertical and radial directions. Mirrored winding is explicit.
 function digit(rows,paint,steps=10){
  const shape=rows.map(([x,y,z,ry,rr],j)=>{
   const a=rows[max(0,j-1)],b=rows[min(rows.length-1,j+1)],dx=b[0]-a[0],dy=b[1]-a[1],dz=b[2]-a[2];
   const tangent=norm(dx,dy,k*dz),rad=norm(tangent[2],0,-tangent[0]);
   const up=norm(tangent[1]*rad[2]-tangent[2]*rad[1],tangent[2]*rad[0]-tangent[0]*rad[2],tangent[0]*rad[1]-tangent[1]*rad[0]);
   return Array.from({length:steps},(_,i)=>{const a=i*TAU/steps,N=norm(...up.map((v,j)=>v*C(a)/ry+rad[j]*S(a)/rr));return {p:[x,y,k*z].map((v,j)=>v+up[j]*ry*C(a)+rad[j]*rr*S(a)),n:N};});
  });
  for(let j=0;j<shape.length-1;j++)for(let i=0;i<steps;i++){
   const a=shape[j][i],b=shape[j][(i+1)%steps],c=shape[j+1][(i+1)%steps],d=shape[j+1][i];
   quad(a.p,d.p,c.p,b.p,paint(j,k>0?i:(steps-i-1+steps)%steps,steps),1,[a.n,d.n,c.n,b.n],.105);
  }
  // Small non-degenerate cap triangles at sewn tips, ends buried in palm.
  for(const j of [0,shape.length-1]){
   const [x,y,z]=rows[j],c=[x,y,k*z],adj=rows[j===0?1:j-1],axis=norm(x-adj[0],y-adj[1],k*(z-adj[2])),rgb=col(paint(j,0,steps));
   for(let i=0;i<steps;i++){
    const a=shape[j][i].p,b=shape[j][(i+1)%steps].p;
    for(const p of j===0?[c,a,b]:[c,b,a])verts.push(...p,...rgb,...axis,.105);
   }
  }
 }
 const ys=[.642,.622,.602,.582],maxR=.142*(184-16)/184;
 for(let f=0;f<4;f++){
  const y=ys[f],h=y-.605,xc=.174+.34*h;
  // The RSX rim is a shallower superellipse, not the Kirov ellipse.
  // Solve the same implicit curve as rimPoint at each actual finger height.
  const rsxH=.142*(184-49)/184;
  const zc=rsx?.142*max(0,1-(abs(h)/rsxH)**3.25)**(1/3.25):.142*Math.sqrt(max(0,1-(h/maxR)**2));
  const R=.024-(f===3?.002:0);
  const rows=Array.from({length:medium?6:8},(_,i)=>{
   const t=i/(medium?5:7),a=-.96+3.46*t,tip=1-.70*max(0,(t-.73)/.27)**1.5;
   return [xc+R*S(a),y-.003*t,zc+R*C(a),(.0095-f*.0005)*tip,(.0096-f*.00035)*tip];
  });
  digit(rows,(j,i,n)=>j>=rows.length-3?'283235':i>n/2&&j>=3?'344245':hand,medium?8:10);
 }
 // Opposing thumb on the driver-facing side of the upper rim, with dark
 // suede grip insert and curved tip. It never relocates the wrist or wheel.
 const thumb=[[.139,.642,.139,.014,.013],[.153,.653,.128,.014,.013],[.169,.651,.121,.011,.011],[.181,.643,.118,.008,.008],[.184,.635,.119,.0035,.004]];
 digit(thumb,(j,i,n)=>j>1?'293238':hand,medium?8:10);
 // Sewn cuff edge and understated back-of-hand panel seam, projected onto
 // the exact palm rings rather than hovering above the skin.
 if(!medium)for(const a of [.50,1.52])for(let j=1;j<5;j++)bar3(point(sections[j],a,j),point(sections[j+1],a,j+1),.0011,'536568',5);
}
function pilotLimb(rings,style,k,kind,distant,kirov=false){
 if(kirov&&!distant&&kind==='boot'){kirovRacingBoot(rings,style,k);return;}
 if(kirov&&!gl.soft&&!distant&&kind==='glove'){kirovGripGlove(rings,style,k);return;}
 const medium=typeof raceMediumDetail!=='undefined'&&raceMediumDetail;
 const refine=kirov&&!gl.soft&&!distant&&!medium&&(kind==='arm'||kind==='leg')?2:1;
 const n=distant?(typeof softDuoDetail!=='undefined'&&softDuoDetail?4:typeof lowVehicleDetail!=='undefined'&&lowVehicleDetail?6:8):medium?(gl.soft?10:14):gl.soft?16:22;
 // Each limb is one tapered mesh with a formed joint, not two overlapping cylinders.
 const geom=([x,y,z,up,wide],a,j)=>{
  const prev=rings[max(0,j-1)],next=rings[min(rings.length-1,j+1)];
  const dx=next[0]-prev[0],dy=next[1]-prev[1],ln=H(dx,dy)||1;
  const wr=distant?0:.0035*S(3*a+j*2.66)+.003*S(a*7+j*.91)+.002*C(a*13-j*1.9)+(refine===2?kirovSuitGather(j,a,kind,k):0);
  return [x-dy/ln*C(a)*(up+wr),y+dx/ln*C(a)*(up+wr),k*(z+S(a)*(wide+wr))];
 };
 // Refine only the near GPU cloth, not the gloves, boots, far meshes or
 // other venues. Blend tangents at sub-rings while keeping the original
 // landmark geometry and UV phase; gather compressive folds by the joints.
 const smooth=suitRings(rings,refine);
 const refinedGeom=refine===1?geom:([x,y,z,up,wide],a,j)=>{
  const phase=j/refine,i=Math.min(rings.length-2,Math.floor(phase)),t=phase-i;
  const tangent=n=>{const p=rings[max(0,n-1)],q=rings[min(rings.length-1,n+1)],dx=q[0]-p[0],dy=q[1]-p[1],l=H(dx,dy)||1;return [dx/l,dy/l]};
  const A=tangent(i),B=tangent(i+1),dx=A[0]*(1-t)+B[0]*t,dy=A[1]*(1-t)+B[1]*t,ln=H(dx,dy)||1;
  const joint=kind==='arm'?5.0:5.7,gather=Math.exp(-((phase-joint)**2)/2.8);
  const old=.0035*S(3*a+phase*2.66)+.003*S(a*7+phase*.91)+.002*C(a*13-phase*1.9);
  // Fabric compression is strongest inside the bend, not uniformly corrugated.
  const fold=.0026*gather*(.35+.65*max(0,-C(a)))*S(phase*8.6+1.4*S(a))*S(PI*t);
  const gathers=kirovSuitGather(phase,a,kind,k);
  const bend=kind==='arm'?max(0,-C(a)):max(0,C(a));
  const fabricFold=.0058*gather*bend*S(phase*5.2+2.2*S(a))*S(PI*t);
  const wr=old+fold+gathers*(style.bani?1:1.38)+(style.bani?0:fabricFold);
  return [x-dy/ln*C(a)*(up+wr),y+dx/ln*C(a)*(up+wr),k*(z+S(a)*(wide+wr))];
 };
 pilotLoft(smooth,n,refinedGeom,(a,j,i)=>{
  j=Math.floor(j/refine);
  let p=style.suit;
  const outer=S(a);
  if(kind==='arm'&&j>=rings.length-3)p=j===rings.length-3?style.trim:'20242e';
  else if(kind==='arm'&&j<3)p=outer>.70?style.panels:style.suit;
  else if(outer>.90)p=style.panels;
  else if(outer>.76)p=style.trim;
  if(kind==='boot')p=j<1?style.trim:outer>.75?style.panels:'1e242e';
  if(kind==='glove')p=outer<-.64?'1c2433':j===0?'141b25':style.gloves;
  return [p,kirov?.96+.025*C(a):.90+.10*C(a)+.025*C(i*9.39+j*4.92)];
 },kind==='boot'?.21:kind==='glove'?.17:.105,null,kind!=='arm'||distant||(!style.dam&&!Object.values(ekPilotSets).includes(style))?null:(a,j,pts)=>{
  const phase=j/refine;
  if(phase<1||phase>=8||S(a)<.46)return null;
  return pts.map(([,angle,r])=>pilotGearKey(style,k>0?'right':'left',.5+k*C(angle)/2,(r/refine-1)/7));
 });
 if(distant)return;
 if(kind==='arm'||kind==='leg')for(let j=1;j<rings.length-2;j++){
  const a=.62,b=geom(rings[j],a,j),c=geom(rings[j+1],a,j+1);
  bar3(b,c,.0012,style.trim,4);
 }
 if(kind==='arm'){
  // Tailored elbow insert and wrist seam, in the cloth envelope, not extra armor.
  for(const j of [4,5,8])for(let n=0;n<6;n++){
   const a=.43+n*.30,b=a+.16;
   const P=geom(rings[j],a,j),Q=geom(rings[j],b,j);
   bar3(P,Q,.0009,'747b81',4);
  }
 }
 if(kind==='glove'){
  // Four bent knuckles and a distinct opposing thumb, wrapped on the wheel.
  for(let n=0;n<4;n++){
   const y=.635-n*.020,x=.185+.006*C(n),z=.142+.003*S(n);
   bar3([x-.018,y,k*z],[x+.014,y-.009,k*(z-.022)],.0078,style.gloves,kirov?10:6);
   bar3([x-.012,y+.004,k*(z+.006)],[x+.009,y-.003,k*(z-.011)],kirov?.0012:.0018,kirov?'768184':'dce2e5',kirov?6:4);
  }
  bar3([.143,.632,k*.113],[.170,.649,k*.108],.013,'1b222d',6);
  // Shaped cuff tab and narrow seam, follow the glove instead of floating above the wrist.
  const A=geom(rings[1],1.28,1),B=geom(rings[2],1.28,2),C0=geom(rings[2],2.20,2),D=geom(rings[1],2.20,1);
  quad(A,B,C0,D,'20242b',1,null,.13);
  bar3(A,B,.0014,'88919b',4);
 }
 if(kind==='boot'){
  // Fine strap and three laces sit across the upper, scaled to the existing pedal envelope.
  for(let j=1;j<=3;j++){
   const L=geom(rings[j],-.42,j),R=geom(rings[j],.42,j);
   bar3(L,R,.0020,'434b52',4);
  }
  const pt=(j,a)=>geom(rings[j],a,j);
  bar3(pt(1,-.60),pt(2,-.60),.0014,style.trim,4);
  bar3(pt(1,.60),pt(2,.60),.0014,style.trim,4);
 }
}
// Rear helmet type occupies the previously empty vertical strip of each team atlas row.
// The number and surname remain fan-inspired styling; they do not imply an exact helmet replica.
function pilotHelmetKey(outfit,zone,u,v){
 const i=Object.values(ekPilotSets).indexOf(outfit);
 if(i<0)return null;
 return 4+1490+Math.round(clamp(v,0,1)*103)+2048*(i*512+(zone==='number'?8:270)+Math.round(clamp(u,0,1)*217));
}
// Separate 1024×512 wrap per team, encoded below every existing sign range.
// First 1024×512 slot is original rental art; eight slots share a 2048² sampler.
function pilotHelmetPrintKey(style,u,v){
 if(style.dam)return damPaintKey('helmet',u,v);
 const page=Object.values(ekPilotSets).indexOf(style)+1;if(page<1)return null;
 const x=(page%2)*1024+Math.round(clamp(u,0,1)*1023),y=Math.floor(page/2)*512+Math.round(clamp(v,0,1)*511);
 return -4194305-x-2048*y;
}
function pilotHelmetSpoiler(pt,medium,paint){
 const n=typeof helmetShowcaseDetail!=='undefined'&&helmetShowcaseDetail?18:medium?5:10,section=a=>{
  const t=(a-PI)/1.07,span=max(0,1-t*t),p=pt(a,.365*PI,.002);
  const q=[p[0]-.038*span,p[1]+.015*span,p[2]+.006*S(a)*span];
  const down=.003+.003*span;
  return [p,q,[q[0],q[1]-down,q[2]],[p[0]+.003,p[1]-down,p[2]]];
 };
 // A tapered closed aero lip, following the rear shell instead of a floating wing.
 for(let i=0;i<n;i++){
  const a=section(PI-1.07+i*2.14/n),b=section(PI-1.07+(i+1)*2.14/n);
  for(let k=0;k<4;k++)quad(a[k],b[k],b[(k+1)%4],a[(k+1)%4],k===1?'77858c':paint,k===2?.82:1,null,k===1?.93:.86);
  if(i===0)quad(...a,paint,1,null,.86);if(i===n-1)quad(...b.slice().reverse(),paint,1,null,.86);
 }
}
// Clear molded polycarbonate tail: continuous crown-to-lower-shell sweep,
// not a horizontal wing. Reference: Russell helmet side contour supplied by Roman.
function pilotRussellSpoiler(pt,medium,showcase){
 const around=showcase?20:medium?12:14,rows=showcase?15:medium?8:9;
 // Longitudinal section built from straight ruled panels: crown-to-kick
 // and kick-to-lower attachment. Each cross-section tapers to the shell
 // at its left/right mounting edges. A crisp ridge replaces the dome.
 const profile=[{v:.155,o:.0028},{v:.395,o:.043},{v:.625,o:.014},{v:.815,o:.003}];
 const end=profile.at(-1),start=profile[0],phase=v=>(v-start.v)/(end.v-start.v),ridge=phase(profile[1].v),lowerRidge=phase(profile[2].v);
 const section=(u,v,o)=>{
  const t=phase(v),wide=.79+.70*max(0,S(PI*t))**.65;
  const edge=max(0,1-u*u),a=PI+u*wide;
  return pt(a,v*PI,.0028+(o-.0028)*edge**.62);
 };
 const point=(u,t)=>{
  const j=t>lowerRidge?2:t>ridge?1:0,L=profile[j],R=profile[j+1];
  const f=(t-phase(L.v))/(phase(R.v)-phase(L.v));
  const a=section(u,L.v,L.o),b=section(u,R.v,R.o);
  const p=a.map((v,k)=>v+(b[k]-v)*f);
  // Only the side margins follow the convex helmet; the central profile
  // is planar from the crown to the distinct rear edge.
  const v=start.v+(end.v-start.v)*t;
  const shell=section(u,v,.0028),blend=abs(u)**3;
  return p.map((v,k)=>v*(1-blend)+shell[k]*blend);
 };
 const normalAt=(u,t,lower)=>{
  const lo=lower===2?lowerRidge:lower===1?ridge:0,hi=lower===2?1:lower===1?lowerRidge:ridge;
  const a=point(clamp(u-.002,-1,1),t),b=point(clamp(u+.002,-1,1),t),c=point(u,clamp(t-.002,lo,hi)),d=point(u,clamp(t+.002,lo,hi));
  const x=b[0]-a[0],y=b[1]-a[1],z=b[2]-a[2],i=d[0]-c[0],j=d[1]-c[1],k=d[2]-c[2];
  return norm(y*k-z*j,z*i-x*k,x*j-y*i);
 };
 for(let i=0;i<around;i++)for(let j=0;j<rows;j++){
  const upperRows=max(2,Math.round(rows*ridge)),midRows=max(upperRows+2,Math.round(rows*lowerRidge)),at=j=>j<=upperRows?ridge*j/upperRows:j<=midRows?ridge+(lowerRidge-ridge)*(j-upperRows)/(midRows-upperRows):lowerRidge+(1-lowerRidge)*(j-midRows)/(rows-midRows);
  const u=-1+2*i/around,v=-1+2*(i+1)/around,t=at(j),r=at(j+1),lower=j>=midRows?2:j>=upperRows?1:0;
  const q=[[u,t],[v,t],[v,r],[u,r]],edge=i===0||i===around-1||j===0||j===rows-1;
  quad(...q.map(q=>point(...q)),'c6e4ee',1,q.map(q=>normalAt(...q,lower)),edge?1.25:1.24);
 }
}
function pilotHelmet(s,style,distant){
 const medium=typeof raceMediumDetail!=='undefined'&&raceMediumDetail;
 const tiny=distant&&typeof lowVehicleDetail!=='undefined'&&lowVehicleDetail;
 const duo=tiny&&typeof softDuoDetail!=='undefined'&&softDuoDetail;
 // Rebalance the existing near pilot triangle budget toward moving cloth.
 const rsx=!s.shikana&&(s.family==='rsx'||s.family==='sport'),refinedKirov=!distant&&!gl.soft&&(!s.family&&!s.shikana&&!(typeof isParis!=='undefined'&&isParis)||rsx);
 const showcase=!distant&&typeof helmetShowcaseDetail!=='undefined'&&helmetShowcaseDetail;
 const amgNear=!distant&&!medium&&!showcase&&!gl.soft&&(s.style==='amg'||s.dam)&&!s.family&&!s.shikana&&!(typeof isParis!=='undefined'&&isParis);
 const n=showcase?80:distant?(duo?12:tiny?16:24):medium?(gl.soft?28:40):gl.soft?44:refinedKirov?56:64,m=showcase?48:distant?(duo?8:tiny?12:18):medium?(gl.soft?18:24):gl.soft?26:amgNear?30:refinedKirov?32:38;
 const [sx,sy,sz]=style.shell;
 const kirovShell=!distant&&(!gl.soft||showcase)&&!s.family&&!s.shikana&&!(typeof isParis!=='undefined'&&isParis);
 const teamWrap=!distant&&!s.family&&!s.shikana&&!(typeof isParis!=='undefined'&&isParis)&&(style.dam||Object.values(ekPilotSets).includes(style));
 const rentalHelmet=s.number==='11'&&!gl.soft&&!distant,shikanaAdult=!!s.shikana&&!s.previewOnly&&s.family!=='duo';
 // Broader brow, narrow taper at the neck and a sculpted forward chin bar.
 const pt=(a,t,o=0)=>{
  const v=t/PI,q=C(a),f=max(0,q),tail=max(0,-q);
  const rad=S(t),chin=Math.exp(-((v-.741)**2)/.018)*f**5;
  // Racing helmet differs from an ellipsoid: extended tapered chin guard,
  // rounded brow above the visor and broad lower-side cheek volume.
  // Local source-only loft, not a copied manufacturer's helmet mesh.
  const brow=kirovShell?.012*Math.exp(-((v-.362)**2)/.0038)*f**3:0;
  const chinBar=kirovShell?.021*Math.exp(-((v-.715)**2)/.012)*f**2.5:0;
  const rearTuck=kirovShell?.010*Math.exp(-((v-.64)**2)/.029)*tail**2:0;
  const cheek=kirovShell?.009*Math.exp(-((v-.702)**2)/.023)*max(0,1.0-abs(q-.45)*1.3):0;
  const lower=kirovShell?.006*Math.exp(-((v-.785)**2)/.012)*f**2:0;
  return [-.131+sx*(.154*rad*q+.060*chin-.019*tail*rad+.012*C(t)+brow+chinBar+rearTuck)+o*q,
   .942+sy*(.161*C(t)-.004*f*rad-lower)+o*.18*C(t),
   (sz*(.131*rad*(1-.076*chin)+cheek)+o)*S(a)];
 };
 const tone=(a,v)=>{
  const q=C(a),u=abs(A(S(a),q))/PI,band=v+.067*S(u*PI*2),ink=style.ink,lid=style.lid;
  // Neutral lacquered rental shell with one clean color band. Keep the
  // existing optical visor/gasket and geometry; no noise or guessed brand.
  if(shikanaAdult)return v>=.25&&v<.31?ink:v>=.31&&v<.35?'30363b':v>.78?'171c21':'23282e';
  if(rsx&&!distant)return v>=.25&&v<.34?ink:v>.73?'191e24':'262c33';
  switch(s.style){
   case 'amg':return v>.19&&v<.41&&u>.15&&u<.95||v>.81?'10151c':lid;
   case 'rosso':return (band>.42&&band<.55)||v>.69&&u<.52||u>.89&&v>.28&&v<.67?ink:v<.14?'d9243a':lid;
   case 'bull':return abs(u-.115)<.05&&v<.80?'e03539':band>.48&&band<.61||v<.155?'17396e':ink===lid?'f4f4f4':lid;
   case 'mclaren':return abs(band-.31-.12*S(u*9))<.055||v>.72&&q<.8||u>.50&&u<.70&&v>.39&&v<.65?ink:lid;
   case 'aston':return (band>.64&&band<.73)?'d83d37':band>.52&&band<.69||v>.78?ink:u>.9&&v>.27&&v<.39?'d83d37':lid;
   case 'alpine':return v<.31?((Math.floor(u*12+v*21)%4===0)?'e899c5':(Math.floor(u*18-v*9)%4===0?'27416b':'8bd9f7')):
    band>.48&&band<.61?ink:band>.64&&band<.68?'e99ac1':lid;
   case 'williams':return u>.77&&v>.46&&v<.5?'bb343f':u>.77&&v>=.5&&v<.55?'304f8a':abs(band-.61)<.035||abs(band-.29-.12*u)<.046?ink:lid;
   default:
    if(s.number==='11'){
     if(rentalHelmet)return lid;
     // White rental helmet with an original dark sweep graphic, rather than a
     // metallic team helmet or an invented manufacturer label.
     const sweep=.25+.17*S(u*PI*3.1)+.14*u;
     return (v<.35&&abs(v-sweep)<.058)||(v>.66&&v<.79&&abs(v-.72-.047*S(u*10))<.037)?'242d32':lid;
    }
    return abs(band-.36)<.047||abs(band-.67)<.038?ink:lid;
  }
 };
 pilotLoft(Array.from({length:m+1},(_,i)=>i*PI/m),n,(h,a)=>pt(a,h),(a,j)=>{
  const v=(j+.5)/m;
  return [tone(a,v),.94+.10*C(j*PI/m)+.065*C(a-.62)];
 },(s.number==='11'||shikanaAdult||rsx&&!distant) ? .86 : .77,(shikanaAdult||rsx&&!distant)?null:(a,j)=>{
  // Subsample paint boundaries on the actual curved surface, avoid jagged pixel bands.
  if(distant)return tone(a,j/m);
  const c=[0,0,0];for(const u of [-.018,0,.018])for(const v of [-.008,0,.008]){
   const rgb=col(tone(a+u,clamp(j/m+v,0,1)));for(let k=0;k<3;k++)c[k]+=rgb[k]/9;
  }return c;
 },teamWrap?(a,j,pts)=>pts.map(([,angle,r])=>pilotHelmetPrintKey(style,1-angle/TAU,r/m)):rentalHelmet?(a,j,pts)=>pts.map(([,angle,r])=>-1048577-Math.round(clamp(angle/TAU,0,1)*1023)-1024*(256+Math.round(clamp(r/m,0,1)*255))):
 distant||!Object.values(ekPilotSets).includes(style)?null:(a,j,pts)=>{
  // Apply rear number/name directly to existing shell faces. No offset overlay,
  // no color or gloss discontinuity at transparent edges of the printed island.
  if(abs(a-PI)>.56)return null;
  const v=(j+.5)/m,zone=v>=.487&&v<=.613?'number':v>=.625&&v<=.689?'surname':null;
  if(!zone)return null;
  const [lo,hi]=zone==='number'?[.487,.613]:[.625,.689];
  return pts.map(([,angle,r])=>pilotHelmetKey(style,zone,.5+(PI-angle)/1.12,(r/m-lo)/(hi-lo)));
 });
 // Russell's closed shield follows the shell curvature: a single lens and printed brow.
 const amgVisor=teamWrap&&s.style==='amg',flushVisor=amgVisor||teamWrap&&!!s.dam;
 const visor=(a,v,bump=.0095)=>{
  const q=C(a);
  // A rounded swept visor aperture, narrowing toward articulated hinge plates.
  // The glass stays on the helmet surface, including seal and latch.
  const swept=!distant&&(!s.family&&!s.shikana&&!(typeof isParis!=='undefined'&&isParis)||rsx);
  const u=clamp((abs(a)-1.04)/.39,0,1),round=swept?u*u*(3-2*u):0;
  const t=(.402+.023*(1-q)+.024*round+(.170-.024*(1-q)-.052*round)*v)*PI;
  return pt(a,t,flushVisor?bump*.48:bump);
 };
 const normalAt=(p,a,v)=>{
  const l=p(a-.002,v),r=p(a+.002,v),u=p(a,v-.002),d=p(a,v+.002);
  const x=r[0]-l[0],y=r[1]-l[1],z=r[2]-l[2],i=d[0]-u[0],j=d[1]-u[1],k=d[2]-u[2];
  return norm(y*k-z*j,z*i-x*k,x*j-y*i);
 };
 const curvedQuad=(p,a,b,u,v,tone,coat,uv=null)=>{
  const corners=[[a,u],[b,u],[b,v],[a,v]],pts=corners.map(([a,t])=>p(a,t));
  quad(...pts,tone,1,corners.map(([a,t])=>normalAt(p,a,t)),coat,uv);
 };
 const vn=showcase?64:distant?(duo?8:tiny?12:20):medium?(gl.soft?20:28):gl.soft?34:refinedKirov?44:52,vnY=showcase?10:distant?(tiny?2:4):medium?5:refinedKirov?7:9;
 const seal=(a,v)=>visor(a,v,.0055);
 for(let i=0;i<vn;i++){
  const span=flushVisor?1.39:1.43,a=-span+2*span*i/vn,b=a+2*span/vn;
  // The Russell gasket is recessed beneath the glass; only a thin perimeter is visible.
  if(flushVisor){
   // A real perimeter seal, not a solid chord across the curved lens.
   curvedQuad(seal,a,b,-.045,0,'11151c',.16);
   curvedQuad(seal,a,b,1,1.045,'11151c',.16);
  }else curvedQuad(seal,a,b,-.11,1.10,'11151c',.16);
  if(!distant)curvedQuad((a,v)=>visor(a,v,flushVisor?.0085:.0102),a,b,flushVisor?-.017:-.023,flushVisor?0:.018,'28343f',.36);
  if(!distant&&(!s.family&&!s.shikana&&!(typeof isParis!=='undefined'&&isParis)||rsx)){
   // Thin closed lower rim, softly rounded lateral shield ends.
   curvedQuad((a,v)=>visor(a,v,flushVisor?.0085:.0100),a,b,flushVisor?1:.976,flushVisor?1.019:1.027,'242c34',.31);
  }
 }
 if(flushVisor)for(const k of [-1,1]){
  const a=k<0?-1.39:1.36,b=k<0?-1.36:1.39;
  for(let j=0;j<vnY;j++)curvedQuad(seal,a,b,j/vnY,(j+1)/vnY,'11151c',.16);
 }
 const tint=s.style==='amg'?[.025,.046,.16]:s.style==='rosso'?[.053,.025,.031]:s.style==='mclaren'?[.036,.040,.048]:[.025,.040,.060];
 for(let i=0;i<vn;i++){
  const a=-1.36+2.72*i/vn,b=a+2.72/vn,mid=(a+b)*.5;
  // The printed upper band and glass meet on exactly the same sampled curve.
  // No second raised decal layer, no coplanar overlap.
  const brow=amgVisor?.19:0;
  if(amgVisor){
   const neg=(a+b)<0,uv=(a,v)=>pilotHelmetPrintKey(style,neg?-a/TAU:1-a/TAU,(222+v*28)/511);
   curvedQuad(visor,a,b,0,brow,'38bfe7',.86,[uv(a,0),uv(b,0),uv(b,1),uv(a,1)]);
  }
  for(let j=0;j<vnY;j++){
   const f=brow+(1-brow)*j/vnY,g=brow+(1-brow)*(j+1)/vnY,v=(f+g)/2;
   const sweep=(.045+.060*C(mid*2.10))*Math.exp(-((v-.31-.08*S(mid))**2)/.029);
   const shade=tint.map((c,k)=>clamp(c+sweep*(.84+k*.1),0,.22));
   curvedQuad(visor,a,b,f,g,shade,.97);
  }
 }
 if(!distant&&!s.family&&!s.shikana&&!(typeof isParis!=='undefined'&&isParis)){
  if(flushVisor)pilotRussellSpoiler(pt,medium,showcase);else pilotHelmetSpoiler(pt,medium,'526168');
 }
 if(distant||medium)return;
 // Dark recessed-looking apertures with matched outer shell lips; no floating box vents.
 const shellPatch=(a,v,o)=>pt(a,v*PI,o);
 const vent=(a,v,w,h)=>{
  const p=(u,t)=>shellPatch(u,t,.0032);
  const cut=(u,t)=>shellPatch(u,t,.005);
  if(kirovShell){
   // Continuous shallow molded rim around a dark recessed vent insert,
   // laid on the new shell curve. The vent pocket is a relief, not a
   // claimed through-hole. Lip rises 4 mm above the recessed base.
   const lip=(u,t)=>shellPatch(u,t,.0067),pocket=(u,t)=>shellPatch(u,t,.0031);
   const corners=[[a-w,v-h],[a+w,v-h],[a+w,v+h],[a-w,v+h]],inset=[[a-w*.79,v-h*.60],[a+w*.79,v-h*.60],[a+w*.79,v+h*.60],[a-w*.79,v+h*.60]];
   for(let j=0;j<4;j++){
    const q=(j+1)%4,A=lip(...corners[j]),B=lip(...corners[q]),D=pocket(...inset[j]),E=pocket(...inset[q]);
    quad(A,B,E,D,j===0?'5d666b':j===2?'222a2e':'373e43',1,null,.34);
   }
   curvedQuad(pocket,a-w*.79,a+w*.79,v-h*.60,v+h*.60,'0c1115',.09);
   curvedQuad((u,t)=>shellPatch(u,t,.0044),a-w*.72,a+w*.72,v-h*.17,v+h*.03,'30383d',.25);
  }else{
   curvedQuad(p,a-w,a+w,v-h,v+h,'25313b',.26);
   curvedQuad(cut,a-w*.78,a+w*.78,v-h*.64,v+h*.72,'0d1218',.09);
   curvedQuad((u,t)=>shellPatch(u,t,.0056),a-w*.74,a+w*.74,v-h*.9,v-h*.56,'62717a',.42);
  }
 };
 for(const k of [-1,1]){
  const [x,y,z]=visor(k*1.308,.57);
  if(flushVisor){
   tube(x,y,z+k*.002,.012,.003,'143d67',gl.soft?10:18);
   tube(x,y,z+k*.004,.007,.002,'376ba3',12);
   tube(x,y,z+k*.0055,.003,.0015,'0b172a',8);
  }else{
   tube(x,y,z+k*.006,.016,.006,'212a32',gl.soft?10:18);
   tube(x,y,z+k*.011,.010,.003,'919ca2',12);
   tube(x,y,z+k*.014,.004,.002,'0c1016',8);
  }
  // Upper intake and side extraction channels.
  if(teamWrap&&s.style==='amg'){
   for(let j=0;j<2;j++)vent(k*(.5+j*.33),.245,.046,.017);
  }else for(let j=0;j<3;j++)vent(k*(.43+j*.21),.34,.067,.027);
  vent(k*1.51,.691,.118,.023);
  vent(k*1.80,.704,.105,.019);
 }
 if(teamWrap&&s.style==='amg'){for(const k of [-1,1])vent(k*.29,.664,.104,.019);}
 else for(let i=-2;i<=2;i++)vent(i*.135,.716,.043,.028);
 // Chin latch and low black neck seal, subtle fastening details.
 if(!flushVisor)curvedQuad((a,v)=>visor(a,v,.013),-.105,.105,.91,1.02,'252e37',.28);
 for(let i=0;i<32;i++){
  const a=-PI+TAU*i/32,b=a+TAU/32;curvedQuad((a,v)=>shellPatch(a,v,.004),a,b,.900,.927,'20252b',.20);
 }
 if(!style.dam&&!Object.values(ekPilotSets).includes(style)&&style.no)pilotMark(style.no,(u,v)=>pt(PI-(u-.5)*.51,(.49+v*.122)*PI,.005),'f9f8ed',.53);
}
// Shared arm/hands builder for the full driver and physical cockpit.
function pilotArms(style,distant,kirov,upright,rsx=false,shikana=false){
 for(const k of [-1,1]){
  // Upper arm slopes down from the supported shoulder. Elbow sits at the
  // driver's flank, with a natural bend, then forearm reaches the same wrist.
  const arm=upright?[[-.354,.754,.131,.078,.073],[-.338,.736,.178,.085,.084],[-.308,.697,.209,.081,.079],[-.269,.644,.241,.069,.067],[-.225,.592,.260,.062,.060],[-.177,.556,.267,.064,.059],[-.122,.561,.247,.061,.061],[-.059,.573,.213,.054,.051],[.034,.590,.181,.048,.045],[.096,.609,.152,.040,.035],[.123,.615,.141,.032,.029]]:
   [[-.259,.731,.131,.078,.073],[-.245,.718,.178,.085,.084],[-.218,.691,.206,.081,.079],[-.180,.649,.240,.069,.067],[-.136,.604,.255,.062,.060],[-.092,.566,.260,.064,.059],[-.054,.565,.248,.061,.061],[-.004,.575,.216,.054,.051],[.044,.590,.183,.048,.045],[.096,.609,.152,.040,.035],[.123,.615,.141,.032,.029]];
  const armStart=verts.length;pilotLimb(arm,style,k,'arm',distant,kirov);
  if(upright&&!distant&&typeof rigMark==='function')rigMark(armStart,verts.length,kirov?17:16);
  const gloveStart=verts.length;if((rsx||shikana)&&!distant&&!gl.soft)kirovGripGlove(null,style,k,true);else pilotLimb([[.110,.614,.148,.029,.028],[.130,.615,.141,.035,.034],[.166,.614,.140,.038,.040],[.185,.612,.133,.039,.037],[.213,.607,.120,.024,.021]],style,k,'glove',distant,kirov);
  if(upright&&!distant&&typeof rigMark==='function')rigMark(gloveStart,verts.length,1);
 }
}
// Feet and legs use the same fitted pedal landmarks in the seat view.
function pilotLegs(style,distant,kirov,upright,rsx=false,animatePedals=false){
 // Pedal contact and fixed wrist positions are retained with the upright torso.
 for(const k of [-1,1]){
  const leg=upright?[[-.191,.393,.123,.093,.092],[-.141,.394,.146,.105,.094],[-.065,.398,.182,.099,.085],[.01,.404,.205,.087,.078],[.079,.400,.219,.079,.070],[.124,.382,.227,.072,.062],[.160,.350,.228,.069,.064],[.228,.293,.225,.067,.060],[.302,.242,.219,.055,.052],[.380,.212,.216,.042,.044],[.416,.202,.216,.038,.040]]:
   [[-.191,.393,.123,.093,.092],[-.141,.387,.146,.105,.094],[-.065,.375,.182,.099,.085],[.01,.359,.205,.087,.078],[.079,.356,.219,.079,.070],[.124,.341,.227,.072,.062],[.160,.313,.228,.069,.064],[.228,.276,.225,.067,.060],[.302,.237,.219,.055,.052],[.380,.212,.216,.042,.044],[.416,.202,.216,.038,.040]];
  const shinStart=verts.length;pilotLimb(leg,style,k,'leg',distant,kirov);
  if(animatePedals&&kirov&&upright&&!distant&&typeof rigMark==='function')rigMark(shinStart,verts.length,k<0?18:19);
  const bootStart=verts.length;pilotLimb([[.377,.190,.216,.037,.039],[.402,.191,.216,.047,.049],[.451,.193,.216,.051,.056],[.506,.191,.215,.041,.054],[.553,.176,.213,.029,.048],[.575,.175,.21,.012,.033]],style,k,'boot',distant,kirov||rsx&&!distant);
  if(animatePedals&&kirov&&upright&&!distant&&typeof rigMark==='function')rigMark(bootStart,verts.length,k<0?6:7);
 }
}
// Seated three-dimensional interpretation of the supplied Bani mascot.
// The native articulated shoulders, wrists, boots, harness and pedals are
// shared with the stock pilot. No standing placard or helmet is used.
function klepaHead(distant){
 const n=distant?7:gl.soft?9:13;
 const skin='e5a678',warm='c68155',leafColors=['287139','3b8033','55943e','83ae46','315c2b','a0c451'];
 const X=-.131,Y=.927;
 ball(X,Y,0,.117,.123,.143,skin,n);
 for(const k of [-1,1])ball(X-.017,Y-.012,k*.139,.036,.047,.021,warm,n-3);
 // The actual mascot's eyes, smile and cheeks are painted onto a curved
 // front ellipsoid surface. No flat image on a screen, and no googly eyes.
 const faceN=distant?8:gl.soft?12:16;
 const face=(u,v)=>{
  const z=(.5-u)*.263,y=(.5-v)*.224;
  const q=(z/.143)**2+(y/.123)**2;
  const relief=.005*Math.exp(-((z/.033)**2+((y+.03)/.035)**2));
  return [X+.117*Math.sqrt(Math.max(.015,1-q))+.004+relief,Y+y,z];
 };
 const faceKey=(u,v)=>-2097153-(1836+Math.round(u*203))-2048*(4+Math.round(v*239));
 for(let j=0;j<faceN;j++)for(let i=0;i<faceN;i++){
  const u=i/faceN,v=j/faceN,U=(i+1)/faceN,V=(j+1)/faceN;
  if(((u+U-1)**2+(v+V-1)**2)>1.21)continue;
  const corners=[[u,v],[U,v],[U,V],[u,V]],p=corners.map(q=>face(...q));
  const normal=p.map(q=>norm((q[0]-X)/.117**2,(q[1]-Y)/.123**2,q[2]/.143**2));
  quad(...p,skin,1,normal,.13,corners.map(q=>faceKey(...q)));
 }
 // Twig-bundle hairstyle: a compact true 3D crown with individual folded
 // leaf shapes and veins. Height fits the original roll-hoop envelope.
 ball(X-.025,Y+.092,0,.142,.094,.156,'28572b',n);
 const leaf=(base,tip,width,color)=>{
  const d=tip.map((v,k)=>v-base[k]),L=H(...d)||1;
  let p=[-d[2]/L,0,d[0]/L],plen=H(...p)||1;p=p.map(v=>v/plen);
  const stations=distant?[[0,0],[.45,1],[1,0]]:[[0,0],[.18,.45],[.33,.82],[.43,.68],[.55,1],[.67,.65],[.80,.64],[1,0]];
  const mid=(t)=>base.map((v,k)=>v+d[k]*t+(k===1?.018*S(PI*t):0));
  const side=(t,w,k)=>mid(t).map((v,j)=>v+k*w*width*p[j]-(j===1?.010*S(PI*t):0));
  for(let i=0;i<stations.length-1;i++){
   const [t,w]=stations[i],[u,b]=stations[i+1];
   quad(mid(t),side(t,w,1),side(u,b,1),mid(u),color,.92,null,.11);
   quad(mid(t),mid(u),side(u,b,-1),side(t,w,-1),color,1.08,null,.11);
  }
  if(!distant&&!gl.soft)bar3(base,mid(.67),.0014,'9dad60',3);
 };
 const tiers=distant?3:5,around=distant?9:15;
 for(let j=0;j<tiers;j++)for(let i=0;i<around;i++){
  const a=TAU*(i+.381*j)/around,phase=j/(tiers-1),v=1-.65*phase;
  const c=C(a),sn=S(a),fr=.075+.055*v,tipR=.108+.128*S(PI*(.20+.68*phase));
  const base=[X-.022+fr*c,Y+.078+.045*phase,fr*sn];
  const tip=[X-.035+tipR*c,Y+.038+.155*phase+.019*S(i*2.7+j),tipR*sn];
  leaf(base,tip,.032+.018*v,leafColors[(i+2*j)%leafColors.length]);
 }
 // A few raised upright leaves emphasize the soft green broom crown.
 for(let i=0;i<(distant?4:8);i++){
  const a=TAU*i/(distant?4:8),c=C(a),sn=S(a);
  leaf([X+.028*c,Y+.145,.034*sn],[X+.056*c,Y+.216,.062*sn],.024,leafColors[(i+2)%leafColors.length]);
 }
}
function makePilot(s,distant=false,animatePedals=false){
 const style=pilotSet(s),from=verts.length,kirov=!s.family&&!s.shikana&&!(typeof isParis!=='undefined'&&isParis),rsx=!s.shikana&&(s.family==='rsx'||s.family==='sport'),shikanaAdult=!!s.shikana&&!s.previewOnly&&s.family!=='duo',upright=kirov||rsx||shikanaAdult;
 seatCloth(style,distant,kirov,upright,shikanaAdult);
 const neck=upright?[[.796,.7,0,.102,.104],[.823,.88,0,.084,.093],[.856,1,0,.071,.074],[.877,.9,.008,.069,.065]]:
  [[.771,.7,0,.102,.104],[.798,.88,0,.084,.093],[.831,1,0,.071,.074],[.852,.9,.008,.069,.065]];
 shell(upright?-.310:-.204,0,neck,'20252d',distant?10:22,.79);
 if(kirov&&upright&&!distant&&typeof rigMark==='function')rigMark(from,verts.length,-1);
 pilotArms(style,distant,kirov,upright,rsx,shikanaAdult);
 const helmetStart=verts.length;
 if(s.bani)klepaHead(distant);else pilotHelmet(s,style,distant);
 // Head aligned over the new neck; no new pose or scale of hands, steering
 // wheel or pedals. Original helmet optical shell and artwork are preserved.
 if(upright)for(let i=helmetStart;i<verts.length;i+=STRIDE){verts[i]-=.145;verts[i+1]+=.030;}
 if(upright&&!distant&&typeof rigMark==='function')rigMark(helmetStart,verts.length,2);
 leanPilot(from);
 pilotLegs(style,distant,kirov,upright,rsx,animatePedals);
}
