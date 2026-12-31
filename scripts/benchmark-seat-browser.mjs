/** Generates a silent local-only browser fixture for actual Canvas2D pixel/time
 * comparison against a previous HTML source. Never part of the production site.
 * node scripts/benchmark-seat-browser.mjs baseline.html output.html
 */
import {readFileSync as read,writeFileSync as write} from 'node:fs';
const base=read(process.argv[2],'utf8'),next=read('public/index.html','utf8');
import {seatRendererBody as body} from './seat-benchmark-source.mjs';
const code=`
(async()=>{
 const atlas=document.getElementById('atlas');await atlas.decode();
 const makeOld=new Function('atlas','size',${JSON.stringify(body(base,false))}),makeNew=new Function('atlas','size',${JSON.stringify(body(next,true))});
 const sizes=[{w:844,h:390,dpr:3,tray:382,kirov:true},{w:390,h:844,dpr:3,tray:740,kirov:true},{w:1363,h:936,dpr:1.3,tray:928,kirov:false},{w:844,h:390,dpr:3,tray:382,kirov:false}];
 const rows=[];
 for(const size of sizes){
  const a=makeOld(atlas,size),b=makeNew(atlas,size);
  for(const sweep of [-.82,0,.82,1.25,1.28]){
   a.run(sweep,84);b.run(sweep,84);const A=a.crop(),B=b.crop(),old=a.ctx.getImageData(0,0,A.cw,A.ch).data,cur=b.ctx.getImageData(0,0,B.width,B.height).data;
   let changed=0,alphaChanged=0,clipped=0,maxDelta=0,nOver8=0,opaque=0;
   for(let y=0;y<A.ch;y++)for(let x=0;x<A.cw;x++){
    const i=4*(y*A.cw+x);if(old[i+3])opaque++;
    if(x<B.left||x>=B.left+B.width||y<B.top||y>=B.top+B.height){if(old[i+3])clipped++;continue;}
    const j=4*((y-B.top)*B.width+x-B.left);let delta=0;for(let k=0;k<4;k++)delta=Math.max(delta,Math.abs(old[i+k]-cur[j+k]));
    if(delta)changed++;if(delta>8)nOver8++;if(old[i+3]!==cur[j+3])alphaChanged++;maxDelta=Math.max(maxDelta,delta);
   }
   rows.push({size:[size.w,size.h],kirov:size.kirov,sweep,oldPixels:A.cw*A.ch,newPixels:B.width*B.height,opaque,changed,alphaChanged,nOver8,maxDelta,clipped});
  }
 }
 const size=sizes[1],a=makeOld(atlas,size),b=makeNew(atlas,size);
 function bench(p,moving){const start=performance.now();for(let i=0;i<30;i++){p.run(moving?Math.sin(i*.27)*.73:0,moving?84+(i%7):84);p.ctx.getImageData(0,0,1,1);}return performance.now()-start;}
 const median=x=>x.slice().sort((a,b)=>a-b)[Math.floor(x.length/2)];
 const times={};for(const moving of [false,true]){const old=[],fresh=[];bench(a,moving);bench(b,moving);for(let i=0;i<3;i++){if(i%2){fresh.push(bench(b,moving));old.push(bench(a,moving));}else{old.push(bench(a,moving));fresh.push(bench(b,moving));}}times[moving?'moving':'identical']={old,fresh,oldMedian:median(old),newMedian:median(fresh)};}
 document.getElementById('result').textContent=JSON.stringify({rows,times},null,2);document.title='Seat comparison complete';
})().catch(e=>{document.getElementById('result').textContent=e.stack;document.title='Seat comparison failed'});
`;
write(process.argv[3],'<!doctype html><meta charset="utf-8"><title>Comparing seat</title><img id="atlas" src="/cockpit.webp" hidden><pre id="result">running</pre><script>'+code+'</script>');
