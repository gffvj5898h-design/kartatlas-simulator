import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {getTrack} from '../relay/kirov-physics.mjs';
const html=readFileSync('public/index.html','utf8');
const src=html.slice(html.indexOf('let mapBackground=null'),html.indexOf('const fx=',html.indexOf('let mapBackground=null')));
const walls=JSON.parse(html.split('const walls=')[1].split(',kirovRoute=')[0]);
const wallSrc=html.slice(html.indexOf('const finishRail=[]'),html.indexOf('for(let W of raceWalls)'))+';raceWalls';
const raceWalls=vm.runInNewContext(wallSrc,{walls});
function canvas(){
 const c={calls:[],path:[],strokes:[]};
 for(const n of ['clearRect','beginPath','moveTo','lineTo','closePath','stroke','fill','arc','save','translate','rotate','fillRect','restore','drawImage','strokeText','fillText']){
  c[n]=(...a)=>{c.calls.push([n,...a]);if(n==='lineTo'||n==='moveTo')c.path.push(a);if(n==='stroke')c.strokes.push([c.strokeStyle,c.lineWidth]);};
 }
 return {getContext:()=>c,c};
}
function setup(track,layout='legacy'){
 const q=getTrack(track,layout),visible=canvas(),bg=canvas(),context=vm.createContext({
  ctx:visible.c,document:{createElement:()=>bg},route:q.route,minimapRaceWalls:raceWalls,barriers:q.barriers,
  dir:1,isParis:track==='paris',isShikana:track==='shikana',isKazan:track.startsWith('kazan'),isMultilevel:q.multi,
  PI:Math.PI,TAU:Math.PI*2,theta:q.theta,levelAt:q.levelAt,onlineRace:false,contactMode:true,demo:null,state:'go',
  pack:[{x:9,z:8,a:0,finish:false},{x:7,z:6,a:0,finish:true}],packPalette:['red','blue'],race:true,x:12,z:13,a:.4,
  // Deliberately keep progress constant while testing lateral movement: the HUD must not use it to position the kart.
  progress:0
 });
 vm.runInContext(src,context);return {q,visible,bg,context};
}
const plain=x=>JSON.parse(JSON.stringify(x));
const close=(a,b)=>Math.abs(a-b)<1e-7;
const closePt=(a,b)=>close(a[0],b[0])&&close(a[1],b[1]);
const translate=c=>c.calls.filter(x=>x[0]==='translate').at(-1)?.slice(1);
const multiSupported=(()=>{try{getTrack('kazan');return true}catch{return false}})();
const tracks=[['kirov','legacy'],...(multiSupported?[['kazan','legacy'],['kazan-v3','legacy'],['kazan-v3','wide'],['shikana','legacy'],['paris','legacy']]:[])];
for(const [track,layout] of tracks){
 test(`${track}/${layout}: actual HUD rail endpoints fit one transform, no centreline, cached direction`,()=>{
  const {q,visible,bg,context}=setup(track,layout);
  context.minimap();
  const g=vm.runInContext('mapGeometry',context),t=vm.runInContext('mapTransform',context),segments=plain(g.segments);
  const expected=q.multi?q.barriers:q.barriers.slice(0,-3);assert.deepEqual(segments,plain(expected),'actual collision rails, excluding Kirov three pit service segments');
  assert.ok(t.scale>0&&Number.isFinite(t.scale));
  const drawn=new Set(bg.c.path.map(p=>p.map(x=>Math.round(x*1e6)).join(',')));
  for(const [x,z,dx,dz] of g.segments){
   for(const [X,Z] of [[x,z],[x+dx,z+dz]]){
    const px=t.MX(X),py=t.MZ(Z);assert.ok(px>=14-1e-8&&px<=226+1e-8&&py>=14-1e-8&&py<=446+1e-8,'rail fits map');
    assert.ok(drawn.has([px,py].map(x=>Math.round(x*1e6)).join(',')),'actual rail endpoint appears in drawing');
   }
  }
  assert.equal(g.loops.length,q.multi?0:5);if(q.multi){assert.ok(g.runs.some(r=>r.upper)&&g.runs.some(r=>!r.upper),'two decks');}
  // Static geometry is cached, world coordinate shift and yaw are dynamic and use one unchanged map transform.
  const count=bg.c.path.length;assert.equal(visible.c.calls.filter(x=>x[0]==='arc').length,1);const first=translate(visible.c);assert.ok(closePt(first,[t.MX(12),t.MZ(13)]));
  visible.c.calls=[];context.x=20;context.z=19;context.a=1.2;context.minimap();assert.equal(bg.c.path.length,count);assert.equal(visible.c.calls.filter(x=>x[0]==='drawImage').length,1);assert.ok(closePt(translate(visible.c),[t.MX(20),t.MZ(19)]));assert.equal(visible.c.calls.filter(x=>x[0]==='rotate').at(-1)[1],1.2);
  context.dir=-1;visible.c.calls=[];context.minimap();assert.equal(bg.c.path.length,count*2);assert.ok(closePt(translate(visible.c),[t.MX(20),t.MZ(19)]));const rotates=bg.c.calls.filter(x=>x[0]==='rotate');assert.ok(close(rotates[1][1]-rotates[0][1],Math.PI));
  context.dir=1;context.minimap();assert.equal(bg.c.path.length,count*3);
  context.onlineRace=true;context.contactMode=false;context.race=false;visible.c.calls=[];context.minimap([[9,8,0,false,0,1],[7,6,0,true,0,2],[4,5,0,false,0,5],[NaN,0,0,false,0,3]]);
  assert.equal(visible.c.calls.filter(x=>x[0]==='arc').length,2);assert.ok(closePt(translate(visible.c),[t.MX(20),t.MZ(19)]));assert.equal(bg.c.path.length,count*3);
 });
 test(`${track}/${layout}: distinct lateral kart positions at the same progress lie between the actual rails`,()=>{
  const {q,visible,context}=setup(track,layout);context.minimap();
  const t=vm.runInContext('mapTransform',context),g=vm.runInContext('mapGeometry',context),start=q.route[0],heading=q.theta(0);
  const gate=context.minimapGate(g.segments,start,heading,q.multi?q.levelAt(0):null);assert.ok(gate,'start normal must hit both actual walls');
  const [L,R]=gate;assert.ok(Math.hypot(L[0]-R[0],L[1]-R[1])>3);
  const near=([x,z],b)=>{let p=((x-b[0])*b[2]+(z-b[1])*b[3])/b[4];p=Math.max(0,Math.min(p,1));return Math.hypot(x-b[0]-p*b[2],z-b[1]-p*b[3]);};
  for(const side of gate)assert.ok(g.segments.some(b=>near(side,b)<1e-7),'start gate endpoint is on a real rail');
  const points=[.2,.8].map(u=>[L[0]+u*(R[0]-L[0]),L[1]+u*(R[1]-L[1])]);
  const rendered=points.map(([x,z])=>{visible.c.calls=[];context.x=x;context.z=z;context.minimap();return translate(visible.c);});
  const mapLeft=[t.MX(L[0]),t.MZ(L[1])],mapRight=[t.MX(R[0]),t.MZ(R[1])];
  assert.ok(closePt(rendered[0],mapLeft.map((v,i)=>v+.2*(mapRight[i]-v))));assert.ok(closePt(rendered[1],mapLeft.map((v,i)=>v+.8*(mapRight[i]-v))));
  assert.ok(Math.hypot(rendered[0][0]-rendered[1][0],rendered[0][1]-rendered[1][1])>=t.scale*1.8,'visible lateral displacement');
  context.dir=-1;visible.c.calls=[];context.minimap();assert.ok(closePt(translate(visible.c),rendered[1]),'reverse does not reflect or move the kart');
 });
}
test('HUD uses actual scene race wall capture before service rails and mobile CSS fits current landscape',()=>{
 assert.match(html,/minimapRaceWalls=raceWalls;\s*for\(let arr of/);assert.match(html,/let barriers=\[\],minimapRaceWalls=null/);
 assert.match(html,/#map\{width:clamp\(60px,19vh,94px\);top:63px\}/);assert.match(html,/#map\{filter:drop-shadow\(0 2px 6px #000b\);width:clamp\(76px,12vw,138px\);pointer-events:none\}/);
 assert.doesNotMatch(src,/for\s*\(let \[X,Z\] of route\)/);assert.doesNotMatch(src,/dot\(.*progress/);
 const H=320,W=Math.max(60,Math.min(94,.19*H));assert.ok(63+W*460/240<H-80,'mini map stays above touch controls at 320px landscape');
});
