"""Offscreen QA: actual exported game triangles and GLSL, 4x multisampling,
native texture data and low-resolution planar reflection. Not a phone benchmark."""
from pathlib import Path
import ctypes as C,os,sys,math,json,re,time,hashlib,statistics
import numpy as np
from PIL import Image
os.environ['EGL_PLATFORM']='surfaceless'
os.environ['MESA_SHADER_CACHE_DISABLE']='true'
E=C.CDLL('libEGL.so.1');G=C.CDLL('libGLESv2.so.2')
I=C.c_int;P=C.c_void_p;U=C.c_uint;F=C.c_float;S=C.c_char_p
def fn(lib,n,args,result=None):
 f=getattr(lib,n);f.argtypes=args;f.restype=result;return f
def egl(n,args,result=P):return fn(E,n,args,result)
def gl(n,args,result=None):return fn(G,'gl'+n,args,result)
GET=egl('eglGetDisplay',[P]);INIT=egl('eglInitialize',[P,C.POINTER(I),C.POINTER(I)],U)
CHOOSE=egl('eglChooseConfig',[P,C.POINTER(I),C.POINTER(P),I,C.POINTER(I)],U)
CREATE=egl('eglCreateContext',[P,P,P,C.POINTER(I)]);SURF=egl('eglCreatePbufferSurface',[P,P,C.POINTER(I)])
MAKE=egl('eglMakeCurrent',[P,P,P,P],U)
d=GET(None);major=I();minor=I();assert INIT(d,C.byref(major),C.byref(minor))
attrs=(I*5)(0x3033,1,0x3040,0x40,0x3038);cfg=P();count=I();assert CHOOSE(d,attrs,C.byref(cfg),1,C.byref(count)) and count.value
ctx=CREATE(d,cfg,None,(I*3)(0x3098,3,0x3038));surf=SURF(d,cfg,(I*5)(0x3057,1,0x3056,1,0x3038));assert ctx and surf and MAKE(d,surf,surf,ctx)
newShader=gl('CreateShader',[U],U);source=gl('ShaderSource',[U,I,C.POINTER(S),C.POINTER(I)]);compile=gl('CompileShader',[U]);status=gl('GetShaderiv',[U,U,C.POINTER(I)]);log=gl('GetShaderInfoLog',[U,I,C.POINTER(I),P])
newProgram=gl('CreateProgram',[],U);attach=gl('AttachShader',[U,U]);link=gl('LinkProgram',[U]);pstat=gl('GetProgramiv',[U,U,C.POINTER(I)]);plog=gl('GetProgramInfoLog',[U,I,C.POINTER(I),P]);use=gl('UseProgram',[U])
loc=gl('GetUniformLocation',[U,S],I);aloc=gl('GetAttribLocation',[U,S],I)
uf={n:gl('Uniform'+str(n)+'f',[I]+[F]*n) for n in (1,2,3,4)};ui=gl('Uniform1i',[I,I])
genTex=gl('GenTextures',[I,C.POINTER(U)]);active=gl('ActiveTexture',[U]);bindTex=gl('BindTexture',[U,U]);tparam=gl('TexParameteri',[U,U,I]);timage=gl('TexImage2D',[U,I,I,I,I,I,U,U,P]);mip=gl('GenerateMipmap',[U])
genFB=gl('GenFramebuffers',[I,C.POINTER(U)]);bindFB=gl('BindFramebuffer',[U,U]);fbTex=gl('FramebufferTexture2D',[U,U,U,U,I]);fbStatus=gl('CheckFramebufferStatus',[U],U)
genRB=gl('GenRenderbuffers',[I,C.POINTER(U)]);bindRB=gl('BindRenderbuffer',[U,U]);rstore=gl('RenderbufferStorage',[U,U,I,I]);multistore=gl('RenderbufferStorageMultisample',[U,I,U,I,I]);fbRB=gl('FramebufferRenderbuffer',[U,U,U,U]);blit=gl('BlitFramebuffer',[I,I,I,I,I,I,I,I,U,U])
getInt=gl('GetIntegerv',[U,C.POINTER(I)]);genBuf=gl('GenBuffers',[I,C.POINTER(U)]);bindBuf=gl('BindBuffer',[U,U]);bufData=gl('BufferData',[U,C.c_ssize_t,P,U]);enableAttr=gl('EnableVertexAttribArray',[U]);disableAttr=gl('DisableVertexAttribArray',[U]);attrib1=gl('VertexAttrib1f',[U,F]);ptr=gl('VertexAttribPointer',[U,I,U,C.c_ubyte,I,P]);draw=gl('DrawArrays',[U,I,I]);drawElements=gl('DrawElements',[U,I,U,P]);finish=gl('Finish',[])
enable=gl('Enable',[U]);disable=gl('Disable',[U]);blendSeparate=gl('BlendFuncSeparate',[U,U,U,U]);clearColor=gl('ClearColor',[F,F,F,F]);clear=gl('Clear',[U]);viewport=gl('Viewport',[I,I,I,I]);read=gl('ReadPixels',[I,I,I,I,U,U,P]);getString=gl('GetString',[U],S);getError=gl('GetError',[],U)
genVAO=gl('GenVertexArrays',[I,C.POINTER(U)]);bindVAO=gl('BindVertexArray',[U]);deleteVAO=gl('DeleteVertexArrays',[I,C.POINTER(U)])
def check(where):
 e=getError()
 if e:raise RuntimeError(f'{where}: GL {hex(e)}')
def generate(f):
 b=U();f(1,C.byref(b));return b.value
def program(root):
 p=newProgram()
 for ext,typ in [('vert',0x8B31),('frag',0x8B30)]:
  sh=newShader(typ);ss=S((root/('game.'+ext)).read_bytes());source(sh,1,C.byref(ss),None);compile(sh);ok=I();status(sh,0x8B81,C.byref(ok))
  if not ok.value:
   msg=C.create_string_buffer(32768);log(sh,len(msg),None,msg);raise RuntimeError(msg.value.decode())
  attach(p,sh)
 link(p);ok=I();pstat(p,0x8B82,C.byref(ok))
 if not ok.value:
  msg=C.create_string_buffer(32768);plog(p,len(msg),None,msg);raise RuntimeError(msg.value.decode())
 use(p);return p
def texture(p,unit,name,w,h,data=None,repeat=False,mipmap=False):
 t=generate(genTex);active(0x84C0+unit);bindTex(0x0DE1,t)
 for k in (0x2802,0x2803):tparam(0x0DE1,k,0x2901 if repeat else 0x812F)
 tparam(0x0DE1,0x2801,0x2703 if mipmap else 0x2601);tparam(0x0DE1,0x2800,0x2601)
 b=C.create_string_buffer(data) if data is not None else None
 timage(0x0DE1,0,0x1908,w,h,0,0x1908,0x1401,C.cast(b,P) if b else None)
 if mipmap:mip(0x0DE1)
 if name:
  l=loc(p,name.encode())
  if l>=0:ui(l,unit)
 return t
def data_png(name,premul=False):
 im=Image.open(name).convert('RGBA')
 if premul:
  a=np.array(im,dtype=np.uint16);a[:,:,:3]=(a[:,:,:3]*a[:,:,3:4]+127)//255
  return im.width,im.height,a.astype(np.uint8).tobytes()
 return im.width,im.height,im.tobytes()
def render(root):
 brand_qa=os.environ.get('EKART_BRAND_QA')=='1';feet_qa=os.environ.get('EKART_FEET_QA')=='1';index_qa=os.environ.get('EKART_INDEX_QA')=='1';seat_qa=os.environ.get('EKART_SEAT_QA')=='1';portrait=seat_qa and os.environ.get('EKART_SEAT_PORTRAIT')=='1';W,H=(780,1688) if portrait else (1440,900);rw,rh=(520,1125) if portrait else (771,482) if index_qa else (964,603);p=program(root)
 pose_qa=os.environ.get('EKART_CHASSIS_POSE_QA')=='1';motion_qa=os.environ.get('EKART_SHADOW_MOTION_QA')=='1'
 if motion_qa:W,H=960,600;rw,rh=600,375
 def uniform(name,*args):
  l=loc(p,name.encode())
  if l>=0:uf[len(args)](l,*args)
 def camera(X,Y,Z,hd,pitch,mirror=False):
  c,s=math.cos(hd),math.sin(hd);cp,sp=math.cos(pitch),math.sin(pitch)
  uniform('eye',X,-Y if mirror else Y,Z)
  uniform('front',c*cp,sp if mirror else -sp,s*cp)
  uniform('right',-s,0,c)
  uniform('up',c*sp,-cp if mirror else cp,s*sp)
 # Resolve target uses a scratch bind on unit zero; the real mirror is bound later.
 resolve=generate(genFB);bindFB(0x8D40,resolve)
 color=texture(p,0,None,W,H);fbTex(0x8D40,0x8CE0,0x0DE1,color,0);assert fbStatus(0x8D40)==0x8CD5
 mainfb=generate(genFB);bindFB(0x8D40,mainfb)
 mcolor=generate(genRB);bindRB(0x8D41,mcolor);multistore(0x8D41,4,0x8058,W,H);fbRB(0x8D40,0x8CE0,0x8D41,mcolor)
 mdepth=generate(genRB);bindRB(0x8D41,mdepth);multistore(0x8D41,4,0x81A6,W,H);fbRB(0x8D40,0x8D00,0x8D41,mdepth)
 assert fbStatus(0x8D40)==0x8CD5
 n=I();getInt(0x80A9,C.byref(n));print(root.name,'MSAA samples',n.value,flush=True)
 shader_source=(root/'game.frag').read_text();scene=json.loads((root/'scene.json').read_text());route=scene['route'];sodi=scene.get('qa_model')=='sodi'
 texture(p,1,'pavement',scene['width'],scene['height'],(root/'asphalt.bin').read_bytes())
 sign_path='kirov-sponsors-hd.png' if 'kirovSponsorAtlas' in (root/'game.vert').read_text() else 'dam-sign-hd.png'
 for unit,name,path,repeat,mmp,premul in [(2,'gravel','asphalt-01.jpg',True,True,False),(3,'decalAtlas','livery-atlas.png',False,True,True),(4,'signAtlas',sign_path,False,True,False),(5,'rentalPrint','helmet-print-hd.png' if '-4194305.' in (root/'game.vert').read_text() else 'rental-suit-print.png',False,True,True),(6,'bumperMaterial','kirov-bumper-material.png',True,True,False),(7,'kartAOVolume','kirov-kart-ao.png',False,False,False)]:
  if loc(p,name.encode())>=0:
   if (root/path).exists():path=root/path
   a,b,data=data_png(path,premul);texid=texture(p,unit,name,a,b,data,repeat,mmp)
   if unit==5:rental_print_id=texid
 if brand_qa:
  a,b,data=data_png('kartatlas-paint.png',True);dam_print_id=texture(p,5,None,a,b,data,False,True);active(0x84C0+5);bindTex(0x0DE1,rental_print_id)
 dummy=texture(p,0,'mirror',1,1,bytes(4));mirror=texture(p,0,'mirror',rw,rh)
 fb=generate(genFB);bindFB(0x8D40,fb);fbTex(0x8D40,0x8CE0,0x0DE1,mirror,0)
 mb=generate(genRB);bindRB(0x8D41,mb);rstore(0x8D41,0x88F0,rw,rh);fbRB(0x8D40,0x8D00,0x8D41,mb);assert fbStatus(0x8D40)==0x8CD5
 if loc(p,b'kartEnvironmentHD')>=0:
  tex_path='kirov-environment-hd.png'
  if (root/tex_path).exists():tex_path=str(root/tex_path)
  aw,ah,data=data_png(tex_path);assert (aw,ah)==(2048,1024)
  texture(p,9,'kartEnvironmentHD',aw,ah,data,False,True);uniform('environmentHDReady',1 if os.environ.get('EKART_ENV_HD')=='1' else 0)
 shadow_qa=os.environ.get('EKART_SHADOW_QA')=='1' and loc(p,b'dynamicKartShadow')>=0
 if loc(p,b'dynamicKartShadow')>=0:
  shadow_dummy=texture(p,8,'dynamicKartShadow',1,1,bytes([255,0,0,255]))
 if shadow_qa:
  shadow_tex=texture(p,8,'dynamicKartShadow',512,512)
  for k in (0x2801,0x2800):tparam(0x0DE1,k,0x2600)
  shadow_fb=generate(genFB);bindFB(0x8D40,shadow_fb);fbTex(0x8D40,0x8CE0,0x0DE1,shadow_tex,0)
  depth=generate(genRB);bindRB(0x8D41,depth);rstore(0x8D41,0x81A5,512,512);fbRB(0x8D40,0x8D00,0x8D41,depth);assert fbStatus(0x8D40)==0x8CD5
 active(0x84C0)
 meshes={};indexed={};index_mode=False;camera_lens=None
 index_info=json.loads((root/'static-index.json').read_text()) if index_qa else {}
 for name in ['hall','neonMesh','ground','kart11','kartAMG','kartEmpty','kart11Far','kartAMGFar','kartEmptyFar']+([name for name in ['kartDAM','kartDAMFar','kartBani','kartBaniFar'] if (root/(name+'.bin')).exists()] if brand_qa else [])+(['Seat11','SeatAMG','Seat11Nose','SeatAMGNose','Seat11OverlayNose','SeatAMGOverlayNose','SeatWheel'] if seat_qa else [])+(['FootAMG','Foot11'] if feet_qa else []):
  data=(root/(name+'.bin')).read_bytes();b=generate(genBuf);bindBuf(0x8892,b)
  a=C.create_string_buffer(data);bufData(0x8892,len(data),C.cast(a,P),0x88E4);meshes[name]=(b,len(data)//40)
 if index_qa:
  for name,k in index_info.items():
   if name not in meshes:continue
   v=(root/(name+'.indexed.bin')).read_bytes();idx=(root/(name+'.indices.bin')).read_bytes()
   vb=generate(genBuf);bindBuf(0x8892,vb);raw=C.create_string_buffer(v);bufData(0x8892,len(v),C.cast(raw,P),0x88E4)
   ib=generate(genBuf);bindBuf(0x8893,ib);raw=C.create_string_buffer(idx);bufData(0x8893,len(idx),C.cast(raw,P),0x88E4)
   indexed[name]=(vb,ib,k['indexBytes'])
 rigs={};indexed_rigs={}
 for name,(b,n) in meshes.items():
  file=root/(name+'.rig')
  if file.exists():
   data=file.read_bytes();assert len(data)==n
   rb=generate(genBuf);bindBuf(0x8892,rb);a=C.create_string_buffer(data);bufData(0x8892,len(data),C.cast(a,P),0x88E4);rigs[name]=rb
   compact_file=root/(name+'.indexed.rig')
   if index_qa and name in indexed and compact_file.exists():
    keys=compact_file.read_bytes();assert len(keys)==index_info[name]['unique']
    rb=generate(genBuf);bindBuf(0x8892,rb);a=C.create_string_buffer(keys);bufData(0x8892,len(keys),C.cast(a,P),0x88E4);indexed_rigs[name]=rb
 vao_mode=False;vaos={}
 def drawmesh(name):
  dam=brand_qa and name in ('kartDAM','kartDAMFar')
  if dam:active(0x84C0+5);bindTex(0x0DE1,dam_print_id);active(0x84C0)
  clear_helmet=(name in ('kartAMG','kartDAM')) and 'coat>1.235' in shader_source
  if clear_helmet:enable(0x0BE2);blendSeparate(0x0302,0x0303,1,0x0303)
  b,n=meshes[name];idx=indexed.get(name) if index_mode else None
  key=(name,index_mode);fresh=not vao_mode or key not in vaos
  if vao_mode:
   if fresh:vaos[key]=generate(genVAO)
   bindVAO(vaos[key])
  if fresh:
   bindBuf(0x8892,idx[0] if idx else b)
   for attr,size,off in [('p',3,0),('c',3,12),('normalIn',3,24),('coatIn',1,36)]:
    l=aloc(p,attr.encode())
    if l>=0:enableAttr(l);ptr(l,size,0x1406,0,40,P(off))
   k=aloc(p,b'rigKey')
   if k>=0 and name in rigs:bindBuf(0x8892,indexed_rigs.get(name,rigs[name]) if idx else rigs[name]);enableAttr(k);ptr(k,1,0x1401,0,0,P(0))
   elif k>=0:disableAttr(k)
   if idx:bindBuf(0x8893,idx[1])
  k=aloc(p,b'rigKey')
  if k>=0 and name not in rigs:attrib1(k,0)
  runs=[(0,n)]
  if name in index_info and 'regions' in index_info[name] and camera_lens is not None:
   X,Z,ch,sh,span,margin,extra=camera_lens
   runs=[];start=None
   for x,z,r,a,b in index_info[name]['regions']:
    dx,dz=x-X,z-Z;d=dx*ch+dz*sh
    visible=d+r>-2.5 and d-r<67 and abs(dz*ch-dx*sh)<=d*span+margin*r+extra+.4
    if visible:
     if start is None:start=a
    elif start is not None:runs.append((start,a-start));start=None
   if start is not None:runs.append((start,n-start))
  for first,count in runs:
   if idx:drawElements(4,count,0x1405 if idx[2]==4 else 0x1403,P(first*idx[2]))
   else:draw(4,first,count)
  if clear_helmet:disable(0x0BE2)
  if dam:active(0x84C0+5);bindTex(0x0DE1,rental_print_id);active(0x84C0)
  if vao_mode:bindVAO(0)
 enable(0x0B71);clearColor(.09,.13,.20,1);uniform('screen',W,H);uniform('res',1.72/(W/H),1.72);uniform('modern',0 if os.environ.get('EKART_CLASSIC_QA')=='1' else 1);uniform('film',1);uniform('tail',0);uniform('rivalPos',-100,-100,1,0);uniform('startMark',*route[0])
 i=200;a=route[(i-5)%len(route)];b=route[(i+5)%len(route)];a0=math.atan2(b[1]-a[1],b[0]-a[0]);kx,kz=route[i];c0,s0=math.cos(a0),math.sin(a0)
 nearby=sorted(scene['neon'],key=lambda L:(L[0]-kx)**2+(L[2]-kz)**2+(5 if L[1]>3 else 1))
 first=nearby[0];second=next((x for x in nearby if x[3]!=first[3]),first)
 for n,L in enumerate([first,second]):uniform('light'+str(n),L[0],L[1],L[2],L[4]);uniform('tint'+str(n),*L[3])
 if 'mirrorBars' in scene:
  origin=np.array([kx,.45,kz])
  def distance(bar):
   a=np.array(bar[0]);d=np.array(bar[1])-a;t=np.clip(np.dot(origin-a,d)/max(.0001,np.dot(d,d)),0,1)
   return np.sum((origin-a-d*t)**2)
  for n,bar in enumerate(sorted(scene['mirrorBars'],key=distance)[:2]):
   uniform('barA'+str(n),*bar[0]);uniform('barB'+str(n),*bar[1]);uniform('barRGB'+str(n),*(int(c)/255 for c in re.findall(r'\d+',bar[2])))
 shots=[('close','kart11',(1.90,-1.25)),('side','kart11',(.4,-2.4)),('amg','kartAMG',(1.90,-1.25)),('empty','kartEmpty',(1.90,-1.25))]
 if sodi:shots += [('rear','kart11',(-1.90,-1.25)),('rear-empty','kartEmpty',(-1.90,-1.25))]
 if rigs and not sodi:shots += [('turn-left','kart11',(1.90,-1.25)),('turn-right','kart11',(1.90,-1.25)),('amg-turn','kartAMG',(1.90,-1.25))]
 if index_qa or os.environ.get('EKART_INTERIOR_QA')=='1':shots += [('race-'+str(i),'kart11',(-3.2,0)) for i in [0,190,425,720,1010]]
 if os.environ.get('EKART_SPONSOR_QA')=='1':shots=[('sponsor-left','kart11',(0,0)),('sponsor-right','kart11',(0,0)),('sponsor-back','kart11',(0,0))]
 if os.environ.get('EKART_GALLERY_QA')=='1':shots=[('gallery-'+str(i),'kart11',(0,0)) for i in [14,25]]
 pack_qa=os.environ.get('EKART_PACK_SHADOW_QA')=='1'
 if pack_qa:shots=[('pack-forward','kart11',(-4.3,0)),('pack-reverse','kart11',(-4.3,0))]
 ghost_qa=os.environ.get('EKART_GHOST_QA')=='1'
 if feet_qa:shots=[('feet-amg','FootAMG',(.13,0)),('feet-gray','Foot11',(.13,0)),('feet-amg-side','FootAMG',(.15,-.38))]
 if seat_qa:shots=[('seat-'+('portrait-' if portrait else '')+mode,model,(-.40,0)) for mode,model in [('baseline','SeatAMG'),('straight','SeatAMG'),('left','SeatAMG'),('right','SeatAMG'),('gray','Seat11')]]
 if ghost_qa:shots=[('ghost-'+mode+'-'+direction,'kart11',(-3.2,0)) for direction in ['forward','reverse'] for mode in (['off','on'] if os.environ.get('EKART_GHOST_ON')=='1' else ['off'])]
 if brand_qa:
  shots=[]
  for prefix,model in [('dam','kartDAM'),('bani','kartBani')]:
   if model in meshes:shots.extend([(prefix+'-front',model,(1.90,-1.25)),(prefix+'-side',model,(.4,-2.4)),(prefix+'-rear',model,(-1.90,-1.25)),('helmet-'+prefix,model,(.86,-.60))])
 if os.environ.get('EKART_GEOMETRY_QA')=='1':
  shots=[('geometry-body','kart11',(1.60,-1.13)),('geometry-wheel','kart11',(.66,-1.01))]
  if 'kartDAM' in meshes:shots.append(('geometry-brand','kartDAM',(1.60,-1.13)))
  if os.environ.get('EKART_CURATED_QA')=='1':
   shots=[('geometry-amg','kartAMG',(1.60,-1.13)),('geometry-brand','kartDAM',(1.60,-1.13)),('geometry-bani','kartBani',(1.60,-1.13))]
 if pose_qa:shots=[('pose-'+m,'kartDAM',(1.90,-1.25)) for m in ['neutral','corner','impact','recovered']]
 if motion_qa:shots=[('race-'+str(i),'kartAMG',(-3.2,0)) for i in range(454,482,2)]
 if os.environ.get('EKART_HELMET_QA')=='1':shots=[('helmet-front','kartAMG',(.86,-.60)),('helmet-side','kartAMG',(-.22,-.92)),('helmet-rear','kartAMG',(-1.18,-.34))]
 def shot(tag,model,offset,readback=True):
  nonlocal camera_lens
  if tag.startswith('race-'):
   i=int(tag.split('-')[1]);aa=route[(i-5)%len(route)];bb=route[(i+5)%len(route)];a0=math.atan2(bb[1]-aa[1],bb[0]-aa[0]);kx,kz=route[i];c0,s0=math.cos(a0),math.sin(a0)
  else:
   i=200;aa=route[(i-5)%len(route)];bb=route[(i+5)%len(route)];a0=math.atan2(bb[1]-aa[1],bb[0]-aa[0]);kx,kz=route[i];c0,s0=math.cos(a0),math.sin(a0)
  pack=[];extras=[];ghost=None
  if tag.startswith("ghost-"):
   ghost_fixture=json.loads((root/"ghost-poses.json").read_text())["1" if tag.endswith("forward") else "-1"]
   player=ghost_fixture["player"];kx,kz,a0=player["x"],player["z"],player["a"];c0,s0=math.cos(a0),math.sin(a0)
   if "-on-" in tag:ghost=ghost_fixture["ghost"]
  if tag.startswith('pack-'):
   poses=json.loads((root/'pack-grid.json').read_text())[tag.split('-')[1]]
   player=poses[-1];kx,kz,a0=player['x'],player['z'],player['a'];c0,s0=math.cos(a0),math.sin(a0)
   pack=poses[:-1];nearest=min(pack,key=lambda q:(q['x']-kx)**2+(q['z']-kz)**2)
   uniform('rivalPos',nearest['x'],nearest['z'],math.cos(nearest['a']),math.sin(nearest['a']))
   extras=[q for q in pack if q is not nearest]
   uniform('packShadowCount',len(extras) if os.environ.get('EKART_PACK_EXTRAS')=='1' else 0)
   for j,q in enumerate(extras):uniform('packShadow'+str(j),q['x'],q['z'],math.cos(q['a']),math.sin(q['a']))
  body_pose=json.loads((root/'chassis-poses.json').read_text())[tag] if pose_qa else [0,0,0,0]
  uniform('bodyPose',0,0,0,0)
  turn=-.51 if tag=='turn-left' or seat_qa and tag.endswith('-left') else .51 if tag in ('turn-right','amg-turn') or seat_qa and tag.endswith('-right') else 0
  uniform('rigMotion',turn*1.64,-turn*.48,(-2.31 if turn else 0),(-2.52 if turn else 0))
  fx,fz=offset;X=kx+fx*c0-fz*s0;Z=kz+fx*s0+fz*c0;Y=1.48;hd=math.atan2(kz-Z,kx-X);pitch=math.atan2(Y-.52,math.hypot(X-kx,Z-kz))
  zoom=1.72
  if tag.startswith('geometry-'):
   if tag.endswith('-wheel'):
    tx=kx+.54*c0+.48*s0;tz=kz+.54*s0-.48*c0;Y=.36;target=.165;zoom=1.65
   else:
    tx=kx+.19*c0;tz=kz+.19*s0;Y=1.05;target=.39;zoom=1.85
   hd=math.atan2(tz-Z,tx-X);pitch=math.atan2(Y-target,math.hypot(tx-X,tz-Z))
  if tag.startswith('helmet-'):
   tx=kx-.275*c0;tz=kz-.275*s0;Y=1.66 if tag=='helmet-rear' else 1.23;hd=math.atan2(tz-Z,tx-X);pitch=math.atan2(Y-1.0,math.hypot(tx-X,tz-Z));zoom=1.95
  if feet_qa:
   Y=.88;hd=a0;pitch=1.05;zoom=1.24
   if tag.endswith('-side'):
    tx=kx+.47*c0;tz=kz+.47*s0;Y=.67;hd=math.atan2(tz-Z,tx-X);pitch=math.atan2(Y-.21,math.hypot(tx-X,tz-Z));zoom=1.42
  if seat_qa:
   Y=.928 if tag.endswith('-baseline') else .988;pitch=.124 if tag.endswith('-baseline') else .12;hd=a0;zoom=(.82 if portrait else 1.31) if tag.endswith('-baseline') else (.79 if portrait else 1.23)
   if tag.endswith('-baseline'):X=kx-.385*c0;Z=kz-.385*s0
  if tag.startswith('race-') or tag.startswith('ghost-'):Y=1.68;pitch=.249;zoom=1.60
  if tag.startswith('gallery-'):
   # Track-centre viewpoint nearest the requested x, looking towards the existing
   # viewing area at positive z; player remains on its real route pose elsewhere.
   rx=float(tag.split('-')[1]);X,Z=min(route,key=lambda q:(q[0]-rx)**2+(q[1]-67.)**2)
   Y=1.60;hd=math.pi/2;pitch=.025;zoom=1.42
  if tag.startswith('sponsor-'):
   X,Z,Y,hd={'sponsor-left':(10.,25.7,1.72,math.pi),'sponsor-right':(27.,23.4,1.72,0.),'sponsor-back':(20.5,63.0,1.72,math.pi/2)}[tag]
   pitch=-math.atan2(.95,11.4);zoom=1.42
  if tag.startswith('pack-'):
   Y=3.45;tx=sum(q['x'] for q in pack+[player])/6;tz=sum(q['z'] for q in pack+[player])/6
   hd=math.atan2(tz-Z,tx-X);pitch=math.atan2(Y-.30,math.hypot(tx-X,tz-Z));zoom=1.54
  uniform('res',zoom/(W/H),zoom);span=math.cos(pitch)*(W/H)/zoom
  camera_lens=(X,Z,math.cos(hd),math.sin(hd),span,math.sqrt(1+span*span),math.sin(pitch)*(W/H)/zoom*5)
  uniform('contact',kx,kz,c0,s0);uniform('photo',0 if seat_qa or tag.startswith(('race-','ghost-')) else 1);uniform('floorShadowMode',0 if sodi else 2 if model=='kartEmpty' else 1);uniform('moving',0);uniform('rot',1,0);uniform('obj',0,0,0);uniform('vehicleAO',0)
  uniform('shadowEnabled',0)
  if shadow_qa:
   center=np.array([kx,.45,kz])
   def nearest_point(bar):
    a=np.array(bar[0]);d=np.array(bar[1])-a
    return a+d*np.clip(np.dot(center-a,d)/max(.0001,np.dot(d,d)),0,1)
   lights=sorted((nearest_point(bar) for bar in scene['mirrorBars']),key=lambda pos:np.sum((pos-center)**2))
   lp=lights[0];lp=lp+(lights[1]-lp)*(.5*np.clip(1-(np.linalg.norm(lights[1]-center)-np.linalg.norm(lp-center))/.55,0,1))
   zv=center-lp;zv/=np.linalg.norm(zv)
   xv=np.array([1,-zv[0]/zv[1],0]) if abs(zv[1])>.98 else np.array([-zv[2],0,zv[0]])
   xv/=np.linalg.norm(xv);yv=np.cross(zv,xv)
   uniform('shadowCenter',*center);uniform('shadowX',*xv);uniform('shadowY',*yv);uniform('shadowZ',*zv)
   active(0x84C0+8);bindTex(0x0DE1,shadow_dummy);active(0x84C0)
   bindFB(0x8D40,shadow_fb);viewport(0,0,512,512);clearColor(1,0,0,1);clear(0x4000|0x100)
   uniform('shadowPass',1);uniform('moving',1);uniform('obj',kx,0,kz);uniform('rot',c0,s0);uniform('bodyPose',*body_pose);drawmesh(model);uniform('bodyPose',0,0,0,0)
   uniform('shadowPass',0);uniform('moving',0);uniform('obj',0,0,0);uniform('rot',1,0)
   bindFB(0x8D40,fb);active(0x84C0+8);bindTex(0x0DE1,shadow_tex);active(0x84C0)
   clearColor(.09,.13,.2,1);uniform('shadowEnabled',1);check('shadow')
  bindFB(0x8D40,fb);active(0x84C0);bindTex(0x0DE1,dummy);viewport(0,0,rw,rh);clear(0x4000|0x100);camera(X,Y,Z,hd,pitch,True);drawmesh('hall');drawmesh('neonMesh')
  if model!='kartEmpty' and not seat_qa and not feet_qa:
   uniform('moving',1);uniform('obj',kx,0,kz);uniform('rot',c0,s0);uniform('bodyPose',*body_pose);drawmesh(model+'Far');uniform('bodyPose',0,0,0,0)
   for j,q in enumerate(pack):
    uniform('obj',q['x'],0,q['z']);uniform('rot',math.cos(q['a']),math.sin(q['a']));drawmesh(('kartAMG' if j%2==0 else 'kart11')+'Far')
   uniform('moving',0);uniform('obj',0,0,0);uniform('rot',1,0)
  bindFB(0x8D40,mainfb);viewport(0,0,W,H);clear(0x4000|0x100);bindTex(0x0DE1,mirror);camera(X,Y,Z,hd,pitch,False);drawmesh('ground');drawmesh('hall');drawmesh('neonMesh')
  uniform('moving',1);uniform('obj',kx,0,kz);uniform('rot',c0,s0);uniform('vehicleAO',0 if sodi else 2 if model=='kartEmpty' else 1);uniform('vehicleDetail',1)
  uniform('bodyPose',*body_pose)
  if seat_qa:
   uniform('vehicleAO',0);drawmesh(model+('OverlayNose' if tag.endswith('-baseline') else 'Nose'));uniform('vehicleAO',1)
   if not tag.endswith('-baseline'):drawmesh(model)
   uniform('vehicleAO',0)
   for side in [-1,1]:
    uniform('obj',kx+.54*c0-side*.52*s0,0,kz+.54*s0+side*.52*c0);uniform('rot',math.cos(a0+turn),math.sin(a0+turn));drawmesh('SeatWheel')
  else:drawmesh(model)
  uniform('bodyPose',0,0,0,0)
  for j,q in enumerate(pack):
   uniform('obj',q['x'],0,q['z']);uniform('rot',math.cos(q['a']),math.sin(q['a']));drawmesh('kartAMG' if j%2==0 else 'kart11')
  if ghost:
   uniform('ghostMode',1);uniform('obj',ghost['x'],ghost['y'],ghost['z']);uniform('rot',math.cos(ghost['a']),math.sin(ghost['a']));drawmesh(model+'Far');uniform('ghostMode',0)
  bindFB(0x8CA8,mainfb);bindFB(0x8CA9,resolve);blit(0,0,W,H,0,0,W,H,0x4000,0x2600);check('resolve')
  finish()
  if not readback:bindFB(0x8D40,0);return None
  bindFB(0x8D40,resolve);pixels=C.create_string_buffer(W*H*4);read(0,0,W,H,0x1908,0x1401,pixels);check('read');bindFB(0x8D40,0)
  return pixels.raw
 if os.environ.get('EKART_VAO_QA')=='1':
  index_mode=index_qa
  for tag,model,offset in shots:
   vao_mode=False;shot(tag,model,offset,False);a=shot(tag,model,offset);vao_mode=True;b=shot(tag,model,offset)
   if a!=b:
    delta=np.abs(np.frombuffer(a,dtype=np.uint8).astype(np.int16)-np.frombuffer(b,dtype=np.uint8).astype(np.int16));raise RuntimeError(f'{tag}: VAO changed resolved pixels, {np.count_nonzero(delta)} channels, peak {delta.max()}')
   print('VAO exact',tag,hashlib.sha256(a).hexdigest(),flush=True)
  for vao in vaos.values():deleteVAO(1,C.byref(U(vao)))
  check('VAO cleanup');print('VAO layouts',len(vaos),'renderer',getString(0x1F01).decode(),flush=True)
  return
 if index_qa and os.environ.get('EKART_INTERIOR_BENCH')!='1':
  for tag,model,offset in shots:
   index_mode=False;a=shot(tag,model,offset);index_mode=True;b=shot(tag,model,offset)
   delta=np.abs(np.frombuffer(a,dtype=np.uint8).astype(np.int16)-np.frombuffer(b,dtype=np.uint8).astype(np.int16));changed=int(np.count_nonzero(delta));peak=int(delta.max())
   if peak>2 or changed>len(a)*.001:raise RuntimeError(f'{tag}: differs {changed} max {peak}')
   print('matched',tag,{'changed_channels':changed,'max':peak,'mean':float(delta.mean()),'baseline':hashlib.sha256(a).hexdigest(),'indexed':hashlib.sha256(b).hexdigest()},flush=True)
  if os.environ.get('EKART_RIG_INDEX_QA')=='1':return
  race=[v for v in shots if v[0].startswith('race-')]
  times=[[],[]]
  for round in range(7):
   for mode in ([False,True] if round%2==0 else [True,False]):
    index_mode=mode;start=time.perf_counter()
    for tag,model,offset in race:shot(tag,model,offset,False)
    times[int(mode)].append(1000*(time.perf_counter()-start))
  print('paired full render incl mirror and MSAA resolve, 5 race views',json.dumps({'baseline':times[0],'indexed':times[1],'baselineMedian':statistics.median(times[0][1:]),'indexedMedian':statistics.median(times[1][1:])}),flush=True)
 elif os.environ.get('EKART_INTERIOR_BENCH')=='1':
  # Timed actual render+mirror+MSAA, no screenshot/JPEG cost.
  index_mode=index_qa
  race=[('race-'+str(i),'kart11',(-3.2,0)) for i in [0,190,425,720,1010]]
  elapsed=[]
  for j in range(5):
   t=time.perf_counter()
   for tag,model,offset in race:shot(tag,model,offset,False)
   elapsed.append(1000*(time.perf_counter()-t))
  print('5 actual race views',json.dumps({'samplesMs':elapsed,'medianMs':statistics.median(elapsed[1:])}),flush=True)
 else:
  for tag,model,offset in shots:
   started=time.perf_counter();pixels=shot(tag,model,offset)
   if motion_qa:print('motion',tag,'native_ms',f'{1000*(time.perf_counter()-started):.1f}',flush=True)
   im=Image.frombytes('RGBA',(W,H),pixels).transpose(Image.Transpose.FLIP_TOP_BOTTOM).convert('RGB')
   if pose_qa or pack_qa or ghost_qa:im.save(root/(tag+'.png'))
   else:im.save(root/(tag+'.jpg'),quality=95)
 print(root,'rendered',getString(0x1F01).decode(),flush=True)
for path in sys.argv[1:]:render(Path(path))
