"""Render four low-resolution reflection probes from actual in-game Kirov hall
geometry and GLSL. Pack 252x48 panoramas into the unused y=588..639 rows of
the existing directional AO atlas. No photos, new GPU samplers or realtime
reflection passes. Reproducible: python scripts/bake-kirov-environment.py
<exported baseline scene directory> <base AO png> <output AO png>.
"""
from pathlib import Path
import sys, importlib.util, math, ctypes as C
import numpy as np
from PIL import Image
if len(sys.argv)!=4: raise SystemExit(__doc__)
root,base,out=map(Path,sys.argv[1:])
# Import the existing actual GLSL harness without invoking its render CLI.
args=sys.argv[:];sys.argv=[sys.argv[0]]
sp=importlib.util.spec_from_file_location('game_render',Path(__file__).with_name('render-kirov-gles.py'))
r=importlib.util.module_from_spec(sp);sp.loader.exec_module(r);sys.argv=args
W=H=160
p=r.program(root)
def u(name,*v):
 l=r.loc(p,name.encode())
 if l>=0:r.uf[len(v)](l,*v)
# Render actual hall colors and luminous objects to a cubemap using the
# existing ground and static hall shader (film=0 to avoid recursive reflection).
import json
scene=json.loads((root/'scene.json').read_text())
def data_asset(name):
 path=root/name
 return path if path.exists() else root.parent/name
r.texture(p,1,'pavement',scene['width'],scene['height'],(root/'asphalt.bin').read_bytes())
for unit,name,file,rep,mip,premul in [(2,'gravel','asphalt-01.jpg',True,True,False),(3,'decalAtlas','livery-atlas.png',False,True,True),(4,'signAtlas','dam-sign-hd.png',False,True,False),(5,'rentalPrint','rental-suit-print.png',False,True,True),(6,'bumperMaterial','kirov-bumper-material.png',True,True,False),(7,'kartAOVolume','kirov-kart-ao.png',False,False,False)]:
 if r.loc(p,name.encode())>=0:
  w,h,data=r.data_png(data_asset(file),premul);r.texture(p,unit,name,w,h,data,rep,mip)
dummy=r.texture(p,0,'mirror',1,1,bytes(4))
fb=r.generate(r.genFB);r.bindFB(0x8D40,fb)
target=r.texture(p,0,None,W,H);r.fbTex(0x8D40,0x8CE0,0x0DE1,target,0)
depth=r.generate(r.genRB);r.bindRB(0x8D41,depth);r.rstore(0x8D41,0x81A6,W,H);r.fbRB(0x8D40,0x8D00,0x8D41,depth)
assert r.fbStatus(0x8D40)==0x8CD5
r.active(0x84C0);r.bindTex(0x0DE1,dummy)
meshes=[]
for name in ['ground','hall','neonMesh']:
 data=(root/(name+'.bin')).read_bytes();b=r.generate(r.genBuf);r.bindBuf(0x8892,b)
 c=C.create_string_buffer(data);r.bufData(0x8892,len(data),C.cast(c,r.P),0x88E4);meshes.append((b,len(data)//40))
def draw():
 for b,n in meshes:
  r.bindBuf(0x8892,b)
  for attr,size,off in [('p',3,0),('c',3,12),('normalIn',3,24),('coatIn',1,36)]:
   l=r.aloc(p,attr.encode())
   if l>=0:r.enableAttr(l);r.ptr(l,size,0x1406,0,40,r.P(off))
  k=r.aloc(p,b'rigKey')
  if k>=0:r.disableAttr(k);r.attrib1(k,0)
  r.draw(4,0,n)
r.enable(0x0B71);r.viewport(0,0,W,H);r.clearColor(.09,.13,.20,1)
u('screen',W,H);u('res',1,1);u('modern',1);u('film',0);u('tail',0);u('rivalPos',-100,-100,1,0);u('contact',-100,-100,1,0)
u('obj',0,0,0);u('rot',1,0);u('floorShadowMode',0);u('moving',0);u('photo',0)
bases=[
 ((1,0,0),(0,0,1),(0,1,0)),
 ((-1,0,0),(0,0,-1),(0,1,0)),
 ((0,0,1),(-1,0,0),(0,1,0)),
 ((0,0,-1),(1,0,0),(0,1,0)),
 ((0,1,0),(0,0,1),(-1,0,0)),
 ((0,-1,0),(0,0,1),(1,0,0))]
bases=np.asarray(bases,dtype=float)
P=252;Q=48
uu,vv=np.meshgrid((np.arange(P)+.5)/P,(np.arange(Q)+.5)/Q)
az=(uu-.5)*2*math.pi;el=(vv-.5)*math.pi
dirs=np.stack([np.cos(el)*np.cos(az),np.sin(el),np.cos(el)*np.sin(az)],axis=-1)
dot=np.einsum('yxd,fd->yxf',dirs,bases[:,0,:]);idx=dot.argmax(axis=2)
def panorama(faces):
 result=np.zeros((Q,P,3),float)
 for i,(f,rr,up) in enumerate(bases):
  mask=idx==i;d=dirs[mask];z=d@f
  x=np.clip(((d@rr/z)*.5+.5)*W-.5,0,W-1);y=np.clip(((d@up/z)*.5+.5)*H-.5,0,H-1)
  x0=x.astype(int);y0=y.astype(int);x1=np.minimum(W-1,x0+1);y1=np.minimum(H-1,y0+1)
  a=(x-x0)[:,None];b=(y-y0)[:,None];im=faces[i]
  result[mask]=(1-b)*((1-a)*im[y0,x0]+a*im[y0,x1])+b*((1-a)*im[y1,x0]+a*im[y1,x1])
 return np.clip(np.round(result),0,255).astype('uint8')
# Four fixed indoor positions are sample locations, not surveyed photometry.
probes=[(10,.62,18),(28,.62,18),(10,.62,58),(28,.62,58)]
atlas=np.asarray(Image.open(base).convert('RGB')).copy();assert atlas.shape==(1024,1024,3)
for j,pos in enumerate(probes):
 faces=[]
 for f,rr,up in bases:
  r.clear(0x4000|0x100);u('eye',*pos);u('front',*f);u('right',*rr);u('up',*up);draw()
  buf=C.create_string_buffer(W*H*4);r.read(0,0,W,H,0x1908,0x1401,buf);r.check('probe')
  faces.append(np.frombuffer(buf.raw,np.uint8).reshape(H,W,4)[:,:,:3].copy())
 im=panorama(faces)
 # Horizontal wraps; vertical clamps. 2 px gutters isolate tiles and AO.
 tile=np.pad(im,((2,2),(0,0),(0,0)),mode='edge')
 tile=np.pad(tile,((0,0),(2,2),(0,0)),mode='wrap')
 assert tile.shape==(52,256,3)
 atlas[588:640,j*256:(j+1)*256]=tile
 print('probe',j,pos,'mean',im.mean(axis=(0,1)).round(2).tolist(),flush=True)
Image.fromarray(atlas).save(out,optimize=True)
