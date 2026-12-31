"""Deterministic abrasion field for Kirov's scraped black polymer impact rail.
R: exposed abrasion, G: roughness variation, B: relief. Original procedural data,
not a photograph or measured physical surface. 1024×512 mipmapped texture.
"""
from pathlib import Path
import numpy as np
from PIL import Image,ImageDraw,ImageFilter
rng=np.random.default_rng(6324);W,H=1024,512
def octave(w,h,sigma):
 a=Image.fromarray(np.uint8(np.clip(rng.normal(128,sigma,(h,w)),0,255)))
 return np.asarray(a.resize((W,H),Image.Resampling.BICUBIC),dtype=float)/255
broad=octave(16,12,52);grain=octave(256,128,26);fine=octave(W,H,20)
# Broken horizontal scrape lines, groups of micro-scratches and uneven changes
# in direction from repeated contact, with occasional deeper local gouges.
marks=Image.new('L',(W,H));d=ImageDraw.Draw(marks)
for k in range(4300):
 x=int(rng.integers(0,W));y=int(rng.integers(3,H-3));length=int(np.clip(rng.lognormal(2.4,.95),2,190));dy=float(rng.normal(0,1.9))
 ink=int(rng.uniform(35,230));width=1 if rng.random()<.93 else 2
 for off in (-W,0,W):
  pts=[(x+off,y),(x+length*.35+off,y+dy*.43),(x+length*.72+off,y+dy*.8),(x+length+off,y+dy)]
  d.line(pts,fill=ink,width=width)
for k in range(80):
 x=int(rng.integers(0,W));y=int(rng.integers(10,H-10));ln=int(rng.integers(9,45));dy=int(rng.integers(-12,13))
 d.line((x,y,x+ln,y+dy),fill=int(rng.integers(110,225)),width=int(rng.integers(1,3)))
score=np.asarray(marks,dtype=float)/255
soft=np.asarray(marks.filter(ImageFilter.GaussianBlur(2.1)),dtype=float)/255
p=np.clip((broad-.29)*1.8,0,1)
wear=np.clip((.09+.18*grain+.95*score+.43*soft)*(.35+.89*p),0,1)
rough=np.clip(.26+.39*broad+.20*grain+.16*score,0,1)
relief=np.clip(.52+.20*(fine-.5)+.22*(grain-.5)-.44*score,0,1)
a=np.uint8(np.round(np.stack((wear,rough,relief),axis=-1)*255))
Image.fromarray(a,'RGB').save(Path(__file__).resolve().parents[1]/'public/kirov-bumper-material.png',optimize=True)
