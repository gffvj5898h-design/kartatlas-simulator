(()=>{
'use strict';
// Visual-only, local dry-floor tire haze. No forces, grip, audio, telemetry or RNG
// belonging to the race are changed. Only sustained hot, loaded slip can emit.
const CAP=32,STRIDE=6,MAX_POINT=44;
const clamp=(v,l=0,h=1)=>Math.max(l,Math.min(h,v));
function smooth(a,b,v){const t=clamp((v-a)/(b-a));return t*t*(3-2*t)}
function severity(speed,slip,temp,axle,braking){
 if(!Number.isFinite(speed)||!Number.isFinite(slip)||!Number.isFinite(temp)||!axle||!Number.isFinite(axle[0])||!Number.isFinite(axle[1]))return 0;
 const load=smooth(.12,.27,axle[0]),edge=smooth(.35,.58,axle[1]);
 const skid=Math.max(smooth(.45,.88,slip),braking?edge*.83:0);
 return smooth(3.0,7.0,speed)*smooth(49,77,temp)*load*edge*skid;
}
function create(){
 const p=Array.from({length:CAP},()=>({age:2})),out=new Float32Array(CAP*STRIDE),order=new Int8Array(CAP);
 let seed=0x6ac932f,next=0,last=null;const held=[0,0],credit=[0,0],wheelSide=[0,0];
 const rnd=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296};
 function clear(){last=null;held.fill(0);credit.fill(0);wheelSide.fill(0);for(const q of p)q.age=2;next=0;}
 function spawn(s,axle,power){
  const q=p[next];next=(next+1)%CAP;const c=Math.cos(s.a),n=Math.sin(s.a),d=axle===0?.54:-.59,side=((wheelSide[axle]^=1)?1:-1)*.52;
  q.x=s.x+d*c-side*n+(rnd()-.5)*.045;q.z=s.z+d*n+side*c+(rnd()-.5)*.045;q.y=s.y+.07+.025*rnd();q.age=0;q.life=.63+.42*rnd();
  q.dx=(s.forward*c-s.side*n)*.10+(rnd()-.5)*.24;q.dz=(s.forward*n+s.side*c)*.10+(rnd()-.5)*.24;
  q.up=.10+.13*rnd();q.size=.21+.10*rnd();q.alpha=(.13+.095*power)*(.84+.16*rnd());q.seed=rnd();
 }
 function step(s){
  if(!s||!s.enabled||![s.dt,s.time,s.x,s.y,s.z,s.a,s.forward,s.side].every(Number.isFinite)||s.dt<=0||s.dt>.16){clear();return 0;}
  if(last&&(s.time<last.time||s.time-last.time>.22||Math.hypot(s.x-last.x,s.z-last.z)>Math.max(1.05,Math.hypot(s.forward,s.side)*s.dt+1.05))){clear();last={x:s.x,z:s.z,time:s.time};return 0;}
  last={x:s.x,z:s.z,time:s.time};const dt=s.dt,drag=Math.exp(-dt*3.4),speed=Math.hypot(s.forward,s.side);
  for(const q of p)if(q.age<q.life){q.age+=dt;q.x+=q.dx*dt;q.z+=q.dz*dt;q.dx*=drag;q.dz*=drag;q.y+=q.up*dt;}
  for(let i=0;i<2;i++){
   const power=severity(speed,s.slip,i===0?s.frontTemp:s.rearTemp,i===0?s.front:s.rear,s.braking);
   if(!(power>.22)){held[i]=Math.max(0,held[i]-dt*3);credit[i]=0;continue;}
   held[i]=Math.min(.6,held[i]+dt);if(held[i]<.17)continue;
   // At most 18 points/sec per axle, and at most two new points per frame.
   credit[i]=Math.min(2,credit[i]+dt*18*power);while(credit[i]>=1){credit[i]--;spawn(s,i,power);}
  }
  return p.reduce((n,q)=>n+Number(q.age<q.life),0);
 }
 function vertices(camera){
  let count=0;
  // Depth-sort the tiny fixed pool, far to near. No per-particle allocation.
  for(let i=0;i<CAP;i++){const q=p[i];if(!(q.age<q.life))continue;const d=(q.x-camera.x)*camera.fx+(q.y-camera.y)*camera.fy+(q.z-camera.z)*camera.fz;if(d<.38||d>18)continue;q.depth=d;let k=count;while(k>0&&p[order[k-1]].depth<d){order[k]=order[k-1];k--;}order[k]=i;count++;}
  for(let i=0;i<count;i++){const q=p[order[i]],t=q.age/q.life,j=i*STRIDE;out[j]=q.x;out[j+1]=q.y;out[j+2]=q.z;out[j+3]=q.size+.50*t;out[j+4]=q.alpha*smooth(0,.15,t)*(1-smooth(.25,1,t));out[j+5]=q.seed;}
  return {count,data:out};
 }
 return {step,clear,vertices};
}
const vertex=`attribute vec3 xyz;attribute vec3 material;uniform vec3 eye,front,right,up;uniform vec2 res;uniform float pixelScale;varying mediump float alpha,seed;
void main(){vec3 d=xyz-eye;float z=dot(d,front);gl_Position=vec4(dot(d,right)*res.x,dot(d,up)*res.y,z*1.0016-.141,z);gl_PointSize=clamp(material.x*pixelScale/max(.38,z),1.,44.);alpha=material.y;seed=material.z;}`;
const fragment=`precision mediump float;varying mediump float alpha,seed;
void main(){vec2 p=gl_PointCoord*2.-1.;float t=seed*6.283;vec2 q=vec2(dot(p,vec2(cos(t),sin(t))),dot(p,vec2(-sin(t),cos(t))))*vec2(.90,1.22);float r2=dot(q,q);float mottling=sin(q.x*6.+t+q.y*3.)*sin(q.y*7.-t);float edge=1.-smoothstep(.72,1.,dot(p,p));float cloud=1.-smoothstep(.10,.99,r2+.16*mottling*smoothstep(.04,.50,r2));float a=clamp(alpha*cloud*cloud*edge*(.84+.16*mottling),0.,.225);gl_FragColor=vec4(vec3(.57,.60,.63),a);}`;
// The sole call site is the final 3D pass, after depth-writing karts and ghosts.
// A private OES VAO isolates the point attributes from the main scene layout.
// The caller's documented terminal state is main program/default VAO, depth
// test on, depth writes on, blending off. Restore that state on every draw.
function renderer(gl,vaoApi,main){
 if(!gl||gl.soft||!vaoApi||typeof gl.bufferSubData!=='function')return null;
 let program=null,vao=null,buffer=null,vs=null,fs=null;
 function clean(){if(vs)gl.deleteShader(vs);if(fs)gl.deleteShader(fs);if(buffer)gl.deleteBuffer(buffer);if(vao)vaoApi.deleteVertexArrayOES(vao);if(program)gl.deleteProgram(program);}
 try{
  const shader=(type,source)=>{const s=gl.createShader(type);if(!s)throw Error('point shader');gl.shaderSource(s,source);gl.compileShader(s);if(!gl.getShaderParameter(s,gl.COMPILE_STATUS)){gl.deleteShader(s);throw Error('point shader compile');}return s;};
  vs=shader(gl.VERTEX_SHADER,vertex);fs=shader(gl.FRAGMENT_SHADER,fragment);program=gl.createProgram();if(!program)throw Error('point program');gl.attachShader(program,vs);gl.attachShader(program,fs);gl.bindAttribLocation(program,0,'xyz');gl.bindAttribLocation(program,1,'material');gl.linkProgram(program);if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error('point link');gl.deleteShader(vs);gl.deleteShader(fs);vs=fs=null;
  vao=vaoApi.createVertexArrayOES();buffer=gl.createBuffer();if(!vao||!buffer)throw Error('point buffers');vaoApi.bindVertexArrayOES(vao);gl.bindBuffer(gl.ARRAY_BUFFER,buffer);gl.bufferData(gl.ARRAY_BUFFER,CAP*STRIDE*4,gl.DYNAMIC_DRAW);gl.vertexAttribPointer(0,3,gl.FLOAT,false,STRIDE*4,0);gl.enableVertexAttribArray(0);gl.vertexAttribPointer(1,3,gl.FLOAT,false,STRIDE*4,12);gl.enableVertexAttribArray(1);
  const u=Object.fromEntries(['eye','front','right','up','res','pixelScale'].map(k=>[k,gl.getUniformLocation(program,k)]));
  return {draw(batch,camera){
   if(!batch.count)return 0;const count=Math.min(CAP,batch.count);
   try{gl.useProgram(program);vaoApi.bindVertexArrayOES(vao);gl.bindBuffer(gl.ARRAY_BUFFER,buffer);gl.bufferSubData(gl.ARRAY_BUFFER,0,batch.data.subarray(0,count*STRIDE));gl.uniform3f(u.eye,camera.x,camera.y,camera.z);gl.uniform3f(u.front,camera.fx,camera.fy,camera.fz);gl.uniform3f(u.right,camera.rx,camera.ry,camera.rz);gl.uniform3f(u.up,camera.ux,camera.uy,camera.uz);gl.uniform2f(u.res,camera.sx,camera.sy);gl.uniform1f(u.pixelScale,camera.height*camera.sy*.5);gl.depthMask(false);gl.enable(gl.BLEND);gl.blendFuncSeparate(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA,gl.ONE,gl.ONE_MINUS_SRC_ALPHA);gl.drawArrays(gl.POINTS,0,count);return count;}
   finally{gl.depthMask(true);gl.disable(gl.BLEND);vaoApi.bindVertexArrayOES(null);gl.bindBuffer(gl.ARRAY_BUFFER,null);gl.useProgram(main);}
  },dispose:clean};
 }catch{clean();return null;}finally{vaoApi.bindVertexArrayOES(null);gl.bindBuffer(gl.ARRAY_BUFFER,null);gl.useProgram(main);}
}
const api={CAP,STRIDE,MAX_POINT,severity,create,vertex,fragment,renderer};
if(typeof module!=='undefined'&&module.exports)module.exports=api;else window.EkartTyreHaze=api;
})();
