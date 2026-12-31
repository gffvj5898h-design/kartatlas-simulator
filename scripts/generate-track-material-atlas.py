"""Original, deterministic tileable material fields. RGBA = relative albedo,
world projection slope X and Y, roughness. No third-party image inputs."""
from pathlib import Path
import numpy as np
from scipy.ndimage import gaussian_filter
from scipy.spatial import cKDTree
from PIL import Image,ImageDraw
N=248; T=256; G=4; SIZE=1024
rng=np.random.default_rng(20261228); Y,X=np.mgrid[0:N,0:N].astype(float)
def norm(a):
 a=a-a.mean();return np.clip(a/(a.std()+1e-8),-2.8,2.8)
def fractal(scales,weights):
 a=rng.normal(size=(N,N));o=np.zeros_like(a)
 for s,w in zip(scales,weights):o+=w*norm(gaussian_filter(a,s,mode='wrap'))
 return norm(o)
def noise(s):return norm(gaussian_filter(rng.normal(size=(N,N)),s,mode='wrap'))
def voronoi(n):
 pts=rng.uniform(0,N,size=(n,2));d,ind=cKDTree(pts,boxsize=N).query(np.column_stack([X.ravel(),Y.ravel()]),k=2)
 d=d.reshape(N,N,2);ind=ind.reshape(N,N,2)
 val=rng.uniform(-1,1,n)[ind[:,:,0]];edge=np.clip((d[:,:,1]-d[:,:,0])*.65,0,1)
 return val,edge
def scratches(n,length,width,axis='x'):
 # Wrap a set of non-identical diagonal/curved lines across each tile border.
 high=Image.new('L',(N*3,N*3),0);d=ImageDraw.Draw(high)
 for i in range(n):
  x,y=rng.uniform(0,N,2);l=rng.uniform(.25,1)*length;tilt=rng.uniform(-.12,.12)
  if axis=='y':dx,dy=tilt*l,l
  else:dx,dy=l,tilt*l
  for u in (-N,0,N):
   for v in (-N,0,N):d.line([(x+N+u,y+N+v),(x+dx+N+u,y+dy+N+v)],fill=int(rng.integers(100,256)),width=width)
 return np.asarray(high.crop((N,N,2*N,2*N)),dtype=float)/255
def tile(albedo,height,rough):
 # Tileable slopes, with realistic clamping. Not a calibrated photogrammetric normal.
 gx=-(np.roll(height,-1,axis=1)-np.roll(height,1,axis=1))*.5
 gy=-(np.roll(height,-1,axis=0)-np.roll(height,1,axis=0))*.5
 return np.stack([np.clip(albedo,0,1),.5+.5*np.clip(gx,-1,1),.5+.5*np.clip(gy,-1,1),np.clip(rough,0,1)],axis=-1)
layers=[]
# 0 polished concrete floor: diffuse aggregate, occasional mineral pits and rubbed lanes.
a=fractal([.45,1.3,4,20],[.40,.26,.18,.16]);b=noise(12);cell,edge=voronoi(1250);pits=np.clip((noise(.8)-1.0)*.75,0,1)
height=.9*a+.54*cell*edge-.5*pits
layers.append(tile(.54+.17*a+.07*cell*edge-.12*pits+.08*b,height,.68+.13*b+.07*a))
# 1 cast concrete walls: pinholes, aggregate, damp marks, small hairline scratches.
a=fractal([.5,2.8,9,38],[.22,.28,.29,.21]);b=noise(1.0);pit=np.clip((b-.75)*.63,0,1)
lines=scratches(13,86,1,'y');height=.61*b+.95*a-.9*pit-.6*lines
layers.append(tile(.54+.18*a+.08*b-.17*pit-.12*lines,height,.82+.07*a+.04*b))
# 2 brushed/machined steel: directionally stretched strokes and panel grain.
a=norm(gaussian_filter(rng.normal(size=(N,N)),(.55,8),mode='wrap'));b=noise(12);scratch=scratches(50,53,1,'x')
layers.append(tile(.56+.15*a+.06*b+.08*scratch,.75*a-.62*scratch,.42+.09*a+.14*b))
# 3 dense tyre rubber: matte fine granules, directional abrasion and raised scuff.
a=fractal([.35,1.2,5,12],[.36,.29,.22,.13]);b=norm(gaussian_filter(rng.normal(size=(N,N)),(.65,7),mode='wrap'));s=scratches(28,85,1,'x')
layers.append(tile(.45+.13*a+.09*b+.10*s,.77*a+.52*b-.48*s,.79+.10*a-.08*s))
# 4 pigmented plastic barrier. Fine worn texture, thin abrasion and deposits.
a=fractal([.55,3,14],[.40,.32,.28]);s=scratches(40,71,1,'x');b=noise(21)
layers.append(tile(.57+.11*a+.09*b-.18*s,.55*a-.78*s,.49+.10*b+.17*s))
# 5 protective fabric/vinyl wrap; small woven relief and longitudinal compression.
a=noise(1.3);b=noise(14);weave=np.sin(2*np.pi*X/4)*np.sin(2*np.pi*Y/4)
layers.append(tile(.54+.13*a+.055*weave+.06*b,.66*a+.45*weave,.74+.09*b+.06*a))
# 6 exterior graphite asphalt: coarse mineral grains with real independently varying stones.
cell,edge=voronoi(830);a=noise(.48);b=noise(11)
layers.append(tile(.46+.19*cell*edge+.09*a+.10*b-.16*(1-edge),.95*edge+.75*cell*edge+.36*a,.84+.06*b+.07*cell))
# 7 pale gravel: distinct faceted stones separated by dark joints.
cell,edge=voronoi(500);a=noise(1);b=noise(9)
layers.append(tile(.54+.23*cell*edge-.31*(1-edge)+.05*a+.07*b,1.15*edge+.95*cell*edge+.22*a,.86+.05*b+.05*cell))
# 8 grass: randomized blade texture, broad soil/greenness variation.
a=norm(gaussian_filter(rng.normal(size=(N,N)),(2.4,.7),mode='wrap'));b=noise(19);c=noise(.8)
layers.append(tile(.50+.13*a+.15*b+.06*c,.9*a+.3*c,.89+.07*b))
# 9 needle/leaf foliage, individual overlapping lobes.
cell,edge=voronoi(600);a=noise(1.1);b=noise(7)
layers.append(tile(.56+.21*cell*edge-.17*(1-edge)+.08*a+.07*b,1.05*edge+.55*a,.85+.06*b))
# 10 galvanised roof: broad seams and finer sheet ridges.
ridge=np.cos(2*np.pi*X/31);a=noise(.9);b=noise(16)
layers.append(tile(.57+.11*ridge+.10*a+.08*b,1.35*ridge+.34*a,.48+.10*b+.06*a))
# 11 painted markings: original porous paint with worn spots.
a=noise(.55);b=noise(8);chips=np.clip((a-1.4)*.50,0,1)
layers.append(tile(.63+.10*a+.12*b-.35*chips,.48*a-.73*chips,.67+.10*b+.11*chips))
while len(layers)<16:layers.append(layers[1])
atlas=np.zeros((SIZE,SIZE,4),dtype=np.uint8)
for i,t in enumerate(layers):
 # Periodic wrapped gutter supports filtering around repeat boundaries.
 padded=np.pad(np.round(t*255).astype(np.uint8),((G,G),(G,G),(0,0)),mode='wrap')
 x=i%4*T;y=i//4*T;atlas[y:y+T,x:x+T]=padded
out=Path(__file__).resolve().parents[1]/'public/track-materials.png'
Image.fromarray(atlas).save(out,optimize=True)
print(out.name,out.stat().st_size)
