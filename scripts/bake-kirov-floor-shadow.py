"""Geometry-projected soft floor shadows, packed into unused rows 896-1023
of the v65 AO/roughness atlas. 9 directional maps + hemispherical coverage
per independent occupied/unoccupied mesh. No runtime render targets."""
from pathlib import Path
import math,sys
import numpy as np
from PIL import Image,ImageDraw,ImageFilter
src,atlas_path=map(Path,sys.argv[1:3])
atlas=np.array(Image.open(atlas_path).convert('RGB'))
assert atlas.shape==(1024,1024,3)
N=124; SS=2; WIDTH=5.6; scale=N*SS/WIDTH
def silhouette(tri,sx,sz):
    xy=tri[:,:,[0,2]]-tri[:,:,1:2]*np.array([sx,sz])
    xy=np.rint((xy+WIDTH/2)*scale).astype(int)
    image=Image.new('L',(N*SS,N*SS));draw=ImageDraw.Draw(image)
    for t in xy:
        draw.polygon([tuple(p) for p in t],fill=255)
    return np.asarray(image.resize((N,N),Image.Resampling.LANCZOS),dtype=np.float32)/255
def soft(a,sigma):
    return np.asarray(Image.fromarray(np.uint8(np.clip(a,0,1)*255)).filter(ImageFilter.GaussianBlur(sigma)),dtype=np.float32)/255
def pack(a,tile):
    a=np.pad(np.uint8(np.clip(a,0,1)*255+.5),((2,2),(2,2),(0,0)),mode='constant')
    atlas[896:1024,tile*128:(tile+1)*128]=a
for m,name in enumerate(['occupied','empty']):
    tri=np.fromfile(src/(name+'.bin'),dtype='<f4').reshape(-1,3,10)[:,:,:3]
    assert np.isfinite(tri).all()
    # Direction of light from kart to ceiling (horizontal distance / height).
    direct=[soft(silhouette(tri,x,z),1.25) for z in [-.8,0,.8] for x in [-.8,0,.8]]
    # Integrate 24 cosine-distributed hemisphere rays for separate diffuse occlusion.
    samples=[]
    for i in range(24):
        r=math.sqrt((i+.5)/24);theta=i*math.pi*(3-math.sqrt(5))
        slope=min(1.7,r/math.sqrt(1-r*r))
        samples.append(silhouette(tri,slope*math.cos(theta),slope*math.sin(theta)))
    ambient=soft(np.mean(samples,axis=0),.7)
    for i in range(3):pack(np.stack(direct[i*3:i*3+3],axis=-1),m*4+i)
    pack(np.stack([ambient,np.zeros_like(ambient),np.zeros_like(ambient)],axis=-1),m*4+3)
    print(name,'projected map pixels',int((ambient>.5).sum()),'max',float(ambient.max()),flush=True)
Image.fromarray(atlas).save(atlas_path,optimize=True)
