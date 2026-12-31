/** Native Skia Canvas2D comparison using the already installed canvas runtime.
 * Does not open/control a browser. Original game asset only. No external files.
 * node scripts/benchmark-seat-canvas.mjs baseline.html
 */
import {readFileSync as read} from 'node:fs';
import {createRequire} from 'node:module';
import {seatRendererBody} from './seat-benchmark-source.mjs';
const require=createRequire(import.meta.url),{createCanvas,Path2D,loadImage}=require('@napi-rs/canvas');
const base=read(process.argv[2],'utf8'),next=read('public/index.html','utf8'),atlas=await loadImage('public/cockpit.webp');
const document={createElement(type){
 if(type==='canvas'){const c=createCanvas(1,1);c.style={};return c;}
 return {style:{},classList:{toggle(){}}};
}};
const create=(h,flag,size)=>new Function('atlas','size','document','Path2D',seatRendererBody(h,flag))(atlas,size,document,Path2D);
const sizes=[{w:844,h:390,dpr:3,tray:382,kirov:true},{w:390,h:844,dpr:3,tray:740,kirov:true},{w:1363,h:936,dpr:1.3,tray:928,kirov:false},{w:844,h:390,dpr:3,tray:382,kirov:false}];
const rows=[];
for(const size of sizes){
 const a=create(base,false,size),b=create(next,true,size);
 for(const sweep of [-.82,0,.82,1.25,1.28]){
  a.run(sweep,84);b.run(sweep,84);const A=a.crop(),B=b.crop(),old=a.ctx.getImageData(0,0,A.cw,A.ch).data,cur=b.ctx.getImageData(0,0,B.width,B.height).data;
  let changed=0,alphaChanged=0,clipped=0,maxDelta=0,nOver8=0,opaque=0,absSum=0;
  for(let y=0;y<A.ch;y++)for(let x=0;x<A.cw;x++){
   const i=4*(y*A.cw+x);if(old[i+3])opaque++;
   if(x<B.left||x>=B.left+B.width||y<B.top||y>=B.top+B.height){if(old[i+3])clipped++;continue;}
   const j=4*((y-B.top)*B.width+x-B.left);let delta=0;for(let k=0;k<4;k++){const d=Math.abs(old[i+k]-cur[j+k]);delta=Math.max(delta,d);absSum+=d;}
   if(delta)changed++;if(delta>8)nOver8++;if(old[i+3]!==cur[j+3])alphaChanged++;maxDelta=Math.max(maxDelta,delta);
  }
  rows.push({size:[size.w,size.h],kirov:size.kirov,sweep,oldPixels:A.cw*A.ch,newPixels:B.width*B.height,opaque,changed,alphaChanged,nOver8,maxDelta,clipped,meanAbs:absSum/(4*A.cw*A.ch)});
 }
}
const size=sizes[1],a=create(base,false,size),b=create(next,true,size);
function bench(p,moving){const start=performance.now();for(let i=0;i<30;i++){p.run(moving?Math.sin(i*.27)*.73:0,moving?84+(i%7):84);p.ctx.getImageData(0,0,1,1);}return performance.now()-start;}
const median=x=>x.slice().sort((a,b)=>a-b)[Math.floor(x.length/2)];
const times={};for(const moving of [false,true]){const old=[],fresh=[];bench(a,moving);bench(b,moving);for(let i=0;i<3;i++){if(i%2){fresh.push(bench(b,moving));old.push(bench(a,moving));}else{old.push(bench(a,moving));fresh.push(bench(b,moving));}}times[moving?'moving':'identical']={old,fresh,oldMedian:median(old),newMedian:median(fresh)};}
console.log(JSON.stringify({backend:'native Skia Canvas2D',rows,times},null,2));
if(rows.some(r=>r.clipped))throw Error('Visible alpha clipped');
