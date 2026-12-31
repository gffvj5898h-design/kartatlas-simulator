"""Bake RSX directional visibility from actual revised Sport mesh. Same
64×40×48/64-ray layout as Kirov, occupied and empty; no runtime rays.
Validate occupancy agreement for adult and teen before sharing volume."""
from pathlib import Path
import numpy as np
from PIL import Image,ImageDraw,ImageFilter
from scipy import ndimage
import sys,json,time
src=Path(sys.argv[1])
out=Path(sys.argv[2] if len(sys.argv)>2 else 'public/rsx-kart-ao.png')
NX,NY,NZ=64,40,48
MIN=np.array([-1.12,-.035,-.84],np.float32);STEP=.035
SH=(NX,NY,NZ)
# 7 x 7 tiles, 1 pixel gutters. Four 462 x 294 page spaces, packed in 1024x1024.
TILE=(NX+2,NY+2);PAGE=(7*TILE[0],7*TILE[1]);ATLAS=(1024,1024)
# 64 Fibonacci rays per voxel, near occluders matter more than far ones.
DIRECTIONS=[]
for i in range(64):
 y=1-2*(i+.5)/64;angle=i*np.pi*(3-np.sqrt(5));r=np.sqrt(1-y*y)
 DIRECTIONS.append(np.array([r*np.cos(angle),y,r*np.sin(angle)],np.float32))
dirs=np.array(DIRECTIONS)
axes=np.vstack((np.eye(3),-np.eye(3))).astype(np.float32)
weights=np.maximum(axes@dirs.T,0);wsum=weights.sum(axis=1)
def voxelize(path):
 a=np.fromfile(path,dtype='<f4').reshape(-1,3,10)[:,:,:3]
 assert np.isfinite(a).all()
 occupancy=np.zeros(SH,dtype=bool)
 lens=np.max(np.stack([np.linalg.norm(a[:,1]-a[:,0],axis=1),np.linalg.norm(a[:,2]-a[:,1],axis=1),np.linalg.norm(a[:,0]-a[:,2],axis=1)]),axis=0)
 # Dense barycentric surface samples ensure thin shell and tubular rails participate.
 n=np.clip(np.ceil(lens/(STEP*.48)).astype(int),1,256)
 for count in np.unique(n):
  t=a[n==count]
  for i in range(0,len(t),384):
   tri=t[i:i+384]
   ij=np.array([(u/count,v/count) for u in range(count+1) for v in range(count+1-u)],np.float32)
   for at in range(0,len(ij),1024):
    uv=ij[at:at+1024]
    pts=tri[:,0,None,:]+(tri[:,1]-tri[:,0])[:,None,:]*uv[None,:,0,None]+(tri[:,2]-tri[:,0])[:,None,:]*uv[None,:,1,None]
    q=np.round((pts.reshape(-1,3)-MIN)/STEP).astype(np.int32)
    q=q[((q>=0)&(q<np.array(SH))).all(axis=1)]
    occupancy[q[:,0],q[:,1],q[:,2]]=True
 return occupancy
def visibility(occ):
 blocked=np.zeros((6,*SH),np.float32)
 for j,d in enumerate(dirs):
  hit=np.zeros(SH,np.float32)
  last=None
  for s in [1.8,2.7,3.8,5.1,6.6,8.2,9.5]:
   delta=tuple(np.rint(-d*s).astype(int))
   if delta==last:continue
   last=delta
   ray=ndimage.shift(occ,delta,order=0,mode='constant',cval=0,prefilter=False)
   hit=np.maximum(hit,ray*(1.-s*.069))
  blocked+=weights[:,j,None,None,None]*hit
 access=1.-1.18*blocked/wsum[:,None,None,None]
 # Mild filter across volume reduces quantization on boundaries, preserving
 # cavities. Exterior standing surfaces retain their visual brightness.
 return np.clip(np.stack([ndimage.gaussian_filter(x,.55) for x in access]),.25,1)
atlas=np.full((ATLAS[1],ATLAS[0],3),255,np.uint8)
stats={}
for model,name in enumerate(['kart','sportEmpty']):
 t=time.time();occ=voxelize(src/(name+'.bin'));a=visibility(occ)
 alternatives=['adult','teen'] if model==0 else ['adultEmpty','teenEmpty']
 for variant in alternatives:
  other=voxelize(src/(variant+'.bin'));iou=(occ&other).sum()/(occ|other).sum()
  stats[variant]=dict(iou=float(iou),voxels=int(other.sum()))
  assert iou>.95,(variant,iou)
 for sign in [0,1]:
  page=model*2+sign;ox=(page%2)*PAGE[0];oy=(page//2)*PAGE[1]
  for z in range(NZ):
   tile=np.transpose(a[sign*3:(sign+1)*3,:,:,z],(2,1,0))
   tile=np.pad(tile,((1,1),(1,1),(0,0)),mode='edge')
   x=ox+(z%7)*TILE[0];y=oy+(z//7)*TILE[1]
   atlas[y:y+TILE[1],x:x+TILE[0]]=np.uint8(np.round(tile*255))
 stats[name]={'occupied_voxels':int(occ.sum()),'mean_visibility':float(a.mean()),'min':float(a.min()),'seconds':round(time.time()-t,2)}

out.parent.mkdir(parents=True,exist_ok=True)
Image.fromarray(atlas).save(out,optimize=True)
print(json.dumps({'grid':SH,'origin':MIN.tolist(),'step':STEP,'rays':len(dirs),'atlas':ATLAS,'stats':stats},indent=2))
