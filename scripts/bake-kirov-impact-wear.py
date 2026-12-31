"""Original polymer impact wear: broad chalked abrasion clusters containing
fine impact scratches, with roughness and height aligned in the same texture.
Preserves earlier high-frequency data. Photo-inspired, not a copied photo."""
from pathlib import Path
import numpy as np
from PIL import Image,ImageDraw,ImageFilter
import sys
p=Path(sys.argv[1])
a=np.array(Image.open(p).convert('RGB'),dtype=np.float32)/255
h,w=a.shape[:2];rng=np.random.default_rng(6604)
m=Image.new('L',(w,h));dr=ImageDraw.Draw(m)
# Clusters have a consistent physical direction, but irregular intensity and
# height. Wrap the horizontal perimeter so the front-side seam is continuous.
for _ in range(75):
    cx=int(rng.integers(0,w));cy=int(rng.integers(70,h-70))
    rx=float(rng.uniform(14,86));ry=float(rng.uniform(8,65))
    for j in range(int(rng.integers(12,65))):
        x=cx+float(rng.normal(0,rx*.48));y=cy+float(rng.normal(0,ry*.38))
        length=float(np.clip(rng.lognormal(np.log(rx*.65),.7),2,160))
        dy=float(rng.normal(0,2.4));wid=int(rng.integers(1,8));value=int(rng.integers(60,225))
        for shift in (-w,0,w):
            dr.line([(x-length*.5+shift,y),(x+shift,y+dy*.3),(x+length*.5+shift,y+dy)],fill=value,width=wid)
cluster=np.asarray(m.filter(ImageFilter.GaussianBlur(.55)),dtype=np.float32)/255
a[:,:,0]=np.clip(a[:,:,0]*.89+cluster*.83,0,1)
a[:,:,1]=np.clip(a[:,:,1]+cluster*.20,0,1)
a[:,:,2]=np.clip(a[:,:,2]-cluster*.21,0,1)
Image.fromarray(np.uint8(a*255+.5)).save(p,optimize=True)
