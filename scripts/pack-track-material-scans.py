#!/usr/bin/env python3
'''Pack CC0 PBR maps into the existing 1024² browser budget. Source maps remain
1K; use relative grayscale since the game's actual paint/brand hue is separate.
Source manifests are official Poly Haven API with MD5/SHA256 evidence.'''
import argparse,hashlib,json
from pathlib import Path
import numpy as np
from PIL import Image
p=argparse.ArgumentParser();p.add_argument('source',type=Path);p.add_argument('atlas',type=Path);p.add_argument('manifest',type=Path);o=p.parse_args()
old=np.array(Image.open(o.atlas).convert('RGBA'));N=248;G=4
src=json.loads((o.source/'provenance-smooth_concrete_floor.json').read_text());manifest={}
spec=[(0,'smooth_concrete_floor',.68,1.9,.45,.79),(1,'rough_concrete',.74,.90,.70,.90),(2,'blue_metal_plate',.60,1.75,.28,.66),(3,'rubberized_track',.38,1.12,.72,.92),(6,'asphalt_track',.77,1.34,.72,.91),(7,'gravel',.86,1.05,.80,.99),(8,'leafy_grass',.78,.84,.68,.89),(12,'concrete',.92,1.30,.64,.85)]
def arr(asset,map):
 f=o.source/(asset+'-'+map+'.jpg');record=next(r for r in src if r['asset']==asset and r['map']==map)
 assert hashlib.sha256(f.read_bytes()).hexdigest()==record['sha256'];return np.array(Image.open(f).convert('RGB').resize((N,N),Image.Resampling.LANCZOS),dtype=float)/255
for i,a,k,s,rlo,rhi in spec:
 d,n,r,ao=[arr(a,m) for m in ['Diffuse','nor_gl','Rough','AO']]
 l=d@np.array([.2126,.7152,.0722]);p05,p95=np.percentile(l,[5,95]);mid=np.median(l)
 alpha=np.clip(.5+k*(l-mid)/max(.10,p95-p05),.10,.90)
 oc=ao[:,:,0];alpha=np.clip(alpha*(.80+.20*oc/np.max(oc)),.06,.94)
 xy=(n[:,:,:2]-.5)*2;xy[:,:,1]*=-1 # normal GL +V mapped to texture row-down
 sl=np.clip(xy/np.maximum(.25,n[:,:,2:3]*2-1)*s,-.90,.90)
 rough=np.clip(r[:,:,0],rlo,rhi)
 tile=np.round(np.stack([alpha,.5+sl[:,:,0]*.5,.5+sl[:,:,1]*.5,rough],axis=-1)*255).astype('uint8')
 padded=np.pad(tile,((G,G),(G,G),(0,0)),mode='wrap');x=i%4*256;y=i//4*256;old[y:y+256,x:x+256]=padded
 manifest[str(i)]={'asset':a,'asset_url':'https://polyhaven.com/a/'+a,'licence':'CC0 1.0','source_resolution':'1k','relative_albedo_contrast':k,'normal_slope_scale':s,'roughness_range':[rlo,rhi],'maps':[q for q in src if q['asset']==a]}
Image.fromarray(old).save(o.atlas,optimize=True)
o.manifest.write_text(json.dumps({'licence':'https://polyhaven.com/en/license','transform':'Luminosity-relative diffuse with 20% micro-AO, GL tangent slopes with V flip, clamped material-specific roughness, 248px Lanczos downsample + wrapped 4px border. Original non-replaced tiles retained.','tiles':manifest,'atlas_sha256':hashlib.sha256(o.atlas.read_bytes()).hexdigest()},indent=2))
print(o.atlas.stat().st_size)
