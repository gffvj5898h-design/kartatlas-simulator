// Virtual overhead TV mounts for the flat Kirov hall. No physics or recording changes.
(function(root){
 'use strict';
 const H=Math.hypot,clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
 const height=3.15;
 // Precomputed by tracing the actual route and checking the hall columns.
 const KIROV_PLAN=[[{"m":[34.2,70.6],"id":108},{"m":[30.6,70.6],"id":107},{"m":[34.2,66.8],"id":98},{"m":[27,70.6],"id":106},{"m":[16.2,70.6],"id":103},{"m":[23.4,70.6],"id":105},{"m":[34.2,63],"id":94},{"m":[19.8,70.6],"id":104},{"m":[12.6,70.6],"id":102},{"m":[9,70.6],"id":101},{"m":[16.2,63],"id":91},{"m":[12.6,63],"id":90}],[{"m":[34.2,66.8],"id":98},{"m":[30.6,66.8],"id":97},{"m":[34.2,70.6],"id":108},{"m":[30.6,70.6],"id":107},{"m":[27,47.8],"id":73},{"m":[34.2,63],"id":94},{"m":[16.2,47.8],"id":72},{"m":[19.8,59.2],"id":86},{"m":[19.8,44],"id":67},{"m":[23.4,55.4],"id":81},{"m":[23.4,51.6],"id":75},{"m":[23.4,59.2],"id":87}],[{"m":[34.2,28.8],"id":52},{"m":[27,55.4],"id":82},{"m":[27,51.6],"id":76},{"m":[27,47.8],"id":73},{"m":[34.2,32.6],"id":59},{"m":[30.6,25],"id":47},{"m":[34.2,25],"id":48},{"m":[23.4,55.4],"id":81},{"m":[27,32.6],"id":58},{"m":[16.2,47.8],"id":72},{"m":[19.8,44],"id":67},{"m":[23.4,51.6],"id":75}],[{"m":[34.2,21.2],"id":40},{"m":[34.2,17.4],"id":33},{"m":[34.2,25],"id":48},{"m":[34.2,28.8],"id":52},{"m":[27,13.6],"id":25},{"m":[34.2,13.6],"id":26},{"m":[23.4,13.6],"id":24},{"m":[30.6,21.2],"id":39},{"m":[23.4,17.4],"id":32},{"m":[19.8,17.4],"id":31},{"m":[30.6,25],"id":47},{"m":[34.2,32.6],"id":59}],[{"m":[34.2,25],"id":48},{"m":[34.2,21.2],"id":40},{"m":[30.6,25],"id":47},{"m":[34.2,28.8],"id":52},{"m":[34.2,17.4],"id":33},{"m":[34.2,6],"id":10},{"m":[27,32.6],"id":58},{"m":[34.2,32.6],"id":59},{"m":[23.4,13.6],"id":24},{"m":[23.4,9.8],"id":16},{"m":[19.8,9.8],"id":15},{"m":[34.2,2.2],"id":6}],[{"m":[34.2,2.2],"id":6},{"m":[34.2,6],"id":10},{"m":[30.6,2.2],"id":5},{"m":[12.6,2.2],"id":3},{"m":[9,2.2],"id":2},{"m":[16.2,2.2],"id":4},{"m":[9,6],"id":9},{"m":[34.2,9.8],"id":18},{"m":[27,13.6],"id":25},{"m":[27,9.8],"id":17},{"m":[16.2,17.4],"id":30},{"m":[23.4,17.4],"id":32}],[{"m":[5.4,2.2],"id":1},{"m":[9,2.2],"id":2},{"m":[12.6,2.2],"id":3},{"m":[9,6],"id":9},{"m":[1.8,13.6],"id":19},{"m":[5.4,13.6],"id":20},{"m":[5.4,6],"id":8},{"m":[23.4,13.6],"id":24},{"m":[19.8,13.6],"id":23},{"m":[1.8,2.2],"id":0},{"m":[19.8,9.8],"id":15},{"m":[9,9.8],"id":13}],[{"m":[5.4,21.2],"id":35},{"m":[5.4,17.4],"id":28},{"m":[23.4,25],"id":46},{"m":[9,25],"id":43},{"m":[23.4,28.8],"id":51},{"m":[12.6,32.6],"id":54},{"m":[9,32.6],"id":53},{"m":[19.8,28.8],"id":50},{"m":[16.2,32.6],"id":55},{"m":[9,21.2],"id":36},{"m":[19.8,32.6],"id":56},{"m":[9,9.8],"id":13}],[{"m":[12.6,36.4],"id":61},{"m":[1.8,25],"id":41},{"m":[9,36.4],"id":60},{"m":[19.8,28.8],"id":50},{"m":[5.4,25],"id":42},{"m":[1.8,28.8],"id":49},{"m":[19.8,25],"id":45},{"m":[19.8,21.2],"id":37},{"m":[16.2,17.4],"id":30},{"m":[1.8,44],"id":66},{"m":[23.4,25],"id":46},{"m":[12.6,40.2],"id":65}],[{"m":[1.8,51.6],"id":74},{"m":[1.8,47.8],"id":68},{"m":[5.4,47.8],"id":69},{"m":[9,55.4],"id":77},{"m":[12.6,55.4],"id":78},{"m":[1.8,44],"id":66},{"m":[16.2,36.4],"id":62},{"m":[9,47.8],"id":70},{"m":[12.6,47.8],"id":71},{"m":[19.8,44],"id":67},{"m":[19.8,32.6],"id":56},{"m":[9,25],"id":43}],[{"m":[5.4,47.8],"id":69},{"m":[27,32.6],"id":58},{"m":[9,47.8],"id":70},{"m":[9,55.4],"id":77},{"m":[1.8,47.8],"id":68},{"m":[16.2,47.8],"id":72},{"m":[12.6,55.4],"id":78},{"m":[23.4,32.6],"id":57},{"m":[16.2,55.4],"id":79},{"m":[19.8,55.4],"id":80},{"m":[19.8,59.2],"id":86},{"m":[23.4,51.6],"id":75}],[{"m":[27,32.6],"id":58},{"m":[27,51.6],"id":76},{"m":[23.4,32.6],"id":57},{"m":[27,55.4],"id":82},{"m":[23.4,28.8],"id":51},{"m":[27,59.2],"id":88},{"m":[23.4,55.4],"id":81},{"m":[27,36.4],"id":63},{"m":[23.4,59.2],"id":87},{"m":[19.8,55.4],"id":80},{"m":[19.8,44],"id":67},{"m":[16.2,55.4],"id":79}],[{"m":[12.6,40.2],"id":65},{"m":[9,40.2],"id":64},{"m":[19.8,44],"id":67},{"m":[5.4,47.8],"id":69},{"m":[19.8,55.4],"id":80},{"m":[27,55.4],"id":82},{"m":[27,51.6],"id":76},{"m":[27,47.8],"id":73},{"m":[12.6,55.4],"id":78},{"m":[1.8,47.8],"id":68},{"m":[1.8,51.6],"id":74},{"m":[9,36.4],"id":60}],[{"m":[1.8,47.8],"id":68},{"m":[5.4,47.8],"id":69},{"m":[1.8,44],"id":66},{"m":[1.8,51.6],"id":74},{"m":[9,40.2],"id":64},{"m":[1.8,66.8],"id":95},{"m":[1.8,70.6],"id":99},{"m":[12.6,59.2],"id":84},{"m":[16.2,47.8],"id":72},{"m":[5.4,66.8],"id":96},{"m":[9,59.2],"id":83},{"m":[5.4,70.6],"id":100}],[{"m":[5.4,70.6],"id":100},{"m":[1.8,70.6],"id":99},{"m":[1.8,66.8],"id":95},{"m":[19.8,70.6],"id":104},{"m":[9,70.6],"id":101},{"m":[16.2,70.6],"id":103},{"m":[12.6,70.6],"id":102},{"m":[23.4,70.6],"id":105},{"m":[1.8,63],"id":89},{"m":[27,70.6],"id":106},{"m":[19.8,63],"id":92},{"m":[9,59.2],"id":83}]];
 const mod=(a,n)=>((a%n)+n)%n;
 function distanceToSegment(px,pz,x,z,u,v){
  const dx=u-x,dz=v-z,t=clamp(((px-x)*dx+(pz-z)*dz)/Math.max(1e-8,dx*dx+dz*dz),0,1);
  return H(px-x-dx*t,pz-z-dz*t);
 }
 function visible(m,x,z,pillars){
  const d=H(x-m[0],z-m[1]);
  if(d<3.6||d>23)return false;
  return !pillars.some(p=>distanceToSegment(p[0],p[1],m[0],m[1],x,z)<.69);
 }
 function plan(route,pillars){
  if(!Array.isArray(route)||route.length<100)return null;
  const n=route.length,at=i=>route[mod(Math.round(i),n)];
  // Virtual positions beside the outer walls or above the protected infield.
  // Aim is read-only and determined by the recorded lap, not playback time.
  const mounts=[];
  for(let z=2.2;z<=73;z+=3.8)for(let x=1.8;x<=36.8;x+=3.6){
   if(pillars.some(p=>H(p[0]-x,p[1]-z)<1.12))continue;
   if(route.some(p=>H(p[0]-x,p[1]-z)<2.6))continue;
   mounts.push([x,z]);
  }
  const count=15,segments=[];
  for(let j=0;j<count;j++){
   const start=Math.floor(j*n/count),end=Math.floor((j+1)*n/count),samples=[];
   for(let i=start;i<=end;i+=4){
    const p=at(i),a=at(i-3),b=at(i+3),d=H(b[0]-a[0],b[1]-a[1])||1;
    for(const s of [-.65,0,.65])samples.push([p[0]-(b[1]-a[1])*s/d,p[1]+(b[0]-a[0])*s/d]);
   }
   const ranked=mounts.map((m,id)=>{
    let good=0,cost=0;
    for(const [x,z] of samples){const d=H(x-m[0],z-m[1]);if(visible(m,x,z,pillars))good++;cost+=Math.abs(d-10.5)+Math.max(0,d-17)*2;}
    return {m,id,good,cost};
   }).sort((a,b)=>b.good-a.good||a.cost-b.cost||a.id-b.id);
   segments.push(ranked.slice(0,12));
  }
  return segments;
 }
 function create(route,pillars,segments=null){
  if(!Array.isArray(route)||route.length!==1164)return null;
  const n=route.length,count=15;
  segments=segments??KIROV_PLAN;
  function pose(progress,x,z,asp){
   if(![progress,x,z,asp].every(Number.isFinite)||asp<=0)return null;
   const section=Math.min(count-1,Math.floor(mod(progress,n)*count/n));
   const ranking=segments[section];
   // A recovery or off-centre line can leave the planned view. Select a
   // deterministic visible alternative or let the caller use chase camera.
   const shot=ranking.find(r=>visible(r.m,x,z,pillars));
   if(!shot)return null;
   const [X,Z]=shot.m,dx=x-X,dz=z-Z,dist=H(dx,dz);
   const hd=Math.atan2(dz,dx),pitch=Math.atan2(height-.47,dist);
   const zoom=clamp(dist*.155,1.05,2.95)*clamp(asp/.95,.58,1);
   return {X,Z,height,hd,pitch,zoom,section,mount:shot.id};
  }
  return {pose,count};
 }
 root.EkartReplayCamera={create,visible,plan};
})(typeof window==='undefined'?globalThis:window);
