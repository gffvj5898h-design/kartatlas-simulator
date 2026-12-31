"""Generate conservative smooth half widths from the existing 420m geometry; geometry unchanged.
Requires numpy/scipy (only to generate asset, not runtime).
"""
from pathlib import Path
import json
import numpy as np
from scipy.spatial.distance import cdist
p=Path(__file__).resolve().parents[1]/'public'
raw=(p/'kazan-v3.js').read_text().split('window.EkartKazanV3=')[1].strip().rstrip(';')
r=np.array(json.loads(raw))
n=len(r)
step=420/n
xy=r[:,:2]
s=np.arange(n)*step
arc=np.abs(s[:,None]-s[None,:]);arc=np.minimum(arc,420-arc)
height=np.abs(r[:,2,None]-r[None,:,2])
far=(arc>14)&(height<2.6)
d=cdist(xy,xy)
nearest=np.where(far,d,np.inf).min(1)
# Radius estimated over multiple centered neighborhoods to avoid trying to widen
# wheel-base sized turns from smoothed long-arc estimates alone.
radii=[]
for k in (2,3,5,8):
 v=np.roll(xy,-k,axis=0)-np.roll(xy,k,axis=0)
 hd=np.arctan2(v[:,1],v[:,0])
 dh=(np.roll(hd,-k)-np.roll(hd,k)+np.pi)%(2*np.pi)-np.pi
 radii.append(2*k*step/np.maximum(np.abs(dh),1e-8))
radius=np.min(radii,axis=0)
# 3.60 m target half-width. Retain the proven 2.90 m in the very tight bends.
# Same-level centerline pair margin: each receives a 0.40 m reserve.
limit=np.maximum(2.90,np.minimum.reduce([np.full(n,3.60),radius-.45,nearest/2-.40]))
# Limit half-width change to 5 cm per m along the lap and smooth the profile
# slightly with a centered kernel, then clamp again so smoothing cannot violate limits.
half_width=np.min(limit[None,:]+.05*arc,axis=1)
k=np.arange(-5,6);w=np.exp(-k*k/7);w/=sum(w)
smooth=sum(t*np.roll(half_width,i) for i,t in zip(k,w))
# Subtract a small rounding margin at profile caps but never narrow proven baseline.
width=np.maximum(2.9,np.minimum(half_width,smooth))
width=np.floor((width+1e-8)*10000)/10000
margin=np.min(np.where(far,d-width[:,None]-width[None,:],np.inf))
print('width min/P10/P50/P90/max',np.percentile(2*width,[0,10,50,90,100]),'gap',margin)
print('max half-width gradient',np.max(np.abs(width-np.roll(width,1)))/step)
(p/'kazan-v3-width.js').write_text('/* Variable half-width, metres; conservative clearance profile for Kazan v3. */\nwindow.EkartKazanV3HalfWidth='+json.dumps(width.tolist(),separators=(',',':'))+';\n',encoding='utf-8')
