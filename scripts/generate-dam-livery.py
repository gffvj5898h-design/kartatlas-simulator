"""Original Racing 75 livery using the existing licensed DAM sign as exact wordmark.
Visual reference: user's corporate merch Library images, see artwork/dam-livery-reference.md.
No external asset fetch. Atlas remains a separate 2048² texture; existing seven teams unchanged.
"""
from pathlib import Path
from PIL import Image,ImageDraw,ImageFont
import numpy as np
import sys
root=Path(__file__).resolve().parents[1]
source=Image.open(root/'public/dam-sign-hd.png').convert('RGBA')
assert source.size==(2048,512)
a=np.array(source,dtype=np.float32)
# Isolate original red vector raster, removing white wall and the sign bottom rule.
mask=np.clip((a[:,:,0]-a[:,:,1])/196,0,1)*a[:,:,3]/255
mask[486:,:]=0
m=Image.fromarray(np.uint8(mask*255),'L');bounds=m.getbbox();assert bounds
logo=Image.new('RGBA',source.size,(227,31,37));logo.putalpha(m);logo=logo.crop(bounds)
# White wordmark with original emblem retained in its official red hue (merch lockup).
# Find exact gap between the mark and the first word from the actual source pixels.
columns=np.sum(np.array(logo)[:,:,3]>128,axis=0);runs=[i for i in range(350,550) if columns[i]==0]
if runs: split=max(runs)+1
else: split=450
white=np.array(logo);white[:,split:,:3]=(244,247,249)
lockup=Image.fromarray(white,'RGBA');emblem=logo.crop((0,0,split,logo.height))
assert emblem.getbbox() and lockup.size==logo.size
F='/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf'; I='/usr/share/fonts/truetype/dejavu/DejaVuSans-BoldOblique.ttf'
W='#f1f3f5'; RED='#e31f25'; METAL='#a6adb7'; DARK='#14191e'; CHARCOAL='#353c46'
A=Image.new('RGBA',(2048,2048));d=ImageDraw.Draw(A)
def pic(im,box):
 x,y,X,Y=box;s=im.copy();s.thumbnail((X-x,Y-y),Image.Resampling.LANCZOS);A.alpha_composite(s,(round((x+X-s.width)/2),round((y+Y-s.height)/2)))
def text(box,value,fill=W,font=I,size=90):
 x,y,X,Y=box
 for n in range(size,6,-1):
  f=ImageFont.truetype(font,n);b=d.textbbox((0,0),value,font=f)
  if b[2]-b[0]<=X-x and b[3]-b[1]<=Y-y:break
 d.text(((x+X-b[2]+b[0])/2-b[0],(y+Y-b[3]+b[1])/2-b[1]),value,font=f,fill=fill)
def poly(offset,pts,fill):
 x,y=offset;d.polygon([(x+u,y+v) for u,v in pts],fill=fill)
# Bilateral side pods. Directional panel UV automatically mirrors the design per side.
poly((0,0),[(0,8),(98,8),(395,510),(278,510)],CHARCOAL)
poly((0,0),[(0,10),(43,10),(339,510),(286,510)],METAL)
poly((0,0),[(72,12),(104,12),(402,510),(370,510)],RED)
poly((0,0),[(850,5),(1008,5),(1018,162),(939,162)],RED)
poly((0,0),[(778,365),(1017,50),(1017,106),(853,326),(1017,326),(1017,388),(777,388)],CHARCOAL)
poly((0,0),[(622,436),(1016,436),(1016,500),(573,500)],RED)
poly((0,0),[(622,413),(1016,413),(1016,423),(614,423)],METAL)
# Dark trapezoid gives white typography high contrast against any nearby stripe.
poly((0,0),[(96,66),(886,66),(964,232),(147,232)],DARK)
pic(lockup,(116,78,930,223));text((262,250,809,328),'ЛУКОЙЛ  GENESIS',W,I,70)
text((353,358,722,402),'КОРПОРАТИВНЫЕ ПРОДАЖИ',METAL,F,29)
# Nose cowl: flat graphite with high-readability #75, exact red icon.
pic(emblem,(1138,22,1414,166));text((1080,180,1480,430),'75',W,I,310)
poly((1024,0),[(20,454),(208,454),(180,501),(20,501)],METAL);poly((1024,0),[(220,454),(490,454),(490,501),(191,501)],RED)
# Tapering front bib; narrow typography/repeating arrows.
poly((1536,0),[(6,8),(110,8),(368,504),(270,504)],CHARCOAL)
poly((1536,0),[(2,7),(47,7),(322,499),(273,499)],METAL)
poly((1536,0),[(73,8),(117,8),(401,498),(354,498)],RED)
pic(lockup,(1580,25,2004,129));text((1630,160,1975,223),'GENESIS',W,I,88)
pic(emblem,(1660,251,1932,471))
# Wings: simple longer slash not repeated text.
poly((0,512),[(12,5),(238,5),(546,510),(380,510)],CHARCOAL)
poly((0,512),[(80,5),(178,5),(486,510),(402,510)],METAL)
poly((0,512),[(212,5),(272,5),(592,510),(529,510)],RED)
poly((0,512),[(681,505),(965,95),(1017,95),(1017,207),(815,505)],RED)
pic(emblem,(720,540,929,730))
# Helmet wrap: angular Genesis-style silver/red chevrons, no other team likeness.
H=Image.new('RGBA',(1024,512),DARK);hd=ImageDraw.Draw(H)
for off in (0,512):
 hd.polygon([(off+4,10),(off+105,10),(off+460,502),(off+349,502)],fill=CHARCOAL)
 hd.polygon([(off+30,10),(off+68,10),(off+430,502),(off+391,502)],fill=METAL)
 hd.polygon([(off+84,10),(off+126,10),(off+488,502),(off+446,502)],fill=RED)
A.alpha_composite(H,(1024,512));
for cx in (1280,1792):pic(lockup,(cx-183,602,cx+183,719));text((cx-118,752,cx+118,906),'75',W,I,190)
pic(emblem,(1490,540,1568,624));text((1432,951,1616,1007),'GENESIS',W,I,48)
# Pilot chest / back / sleeves: authentic merch patch layout and sharp diagonal red/silver details.
for cx in (0,512):
 poly((cx,1536),[(12,504),(340,175),(398,175),(69,504)],CHARCOAL)
 poly((cx,1536),[(105,504),(407,201),(454,201),(150,504)],METAL)
 poly((cx,1536),[(172,504),(476,200),(503,200),(503,231),(211,504)],RED)
 if cx==0:
  pic(lockup,(cx+134,1572,cx+378,1702));text((cx+134,1728,cx+378,1791),'ЛУКОЙЛ GENESIS',W,I,58)
  text((cx+119,1812,cx+393,1852),'КОРПОРАТИВНЫЕ ПРОДАЖИ',W,F,30)
 else:
  pic(lockup,(cx+36,1560,cx+476,1705));text((cx+80,1724,cx+432,1912),'75',W,I,220)
  text((cx+46,1920,cx+466,1965),'КОРПОРАТИВНЫЕ ПРОДАЖИ',W,F,35)
for cx in (1024,1536):
 poly((cx,1536),[(0,50),(512,10),(512,67),(0,107)],RED)
 poly((cx,1536),[(0,120),(512,80),(512,144),(0,187)],METAL)
 pic(lockup,(cx+35,1730,cx+477,1848));text((cx+34,1890,cx+477,1970),'GENESIS',W,I,78)
A.save(root/'public/dam-racing-atlas.png',optimize=True)
print('exact lockup source bbox',bounds,'emblem split',split,'atlas',A.size)
