"""Existing venue wordmark and original, high-resolution rental helmet graphics.
Upper half: supplied local E-KART wordmark. Lower half: original graphic, no
manufacturer logo or tracing of a specific person's helmet.
"""
from PIL import Image,ImageDraw
from pathlib import Path
import math
root=Path(__file__).resolve().parents[1]
art=Image.open(root/'public/ekart-wordmark.webp').convert('RGBA')
assert art.size==(850,133)
tile=Image.new('RGBA',(1024,512));tile.alpha_composite(art,(87,61))
S=3
helmet=Image.new('RGBA',(1024*S,256*S));d=ImageDraw.Draw(helmet)
def line(pts,fill,width):
 d.line([(round(x*S),round(y*S)) for x,y in pts],fill=fill,width=round(width*S),joint='curve')
def polygon(pts,fill):
 d.polygon([(round(x*S),round(y*S)) for x,y in pts],fill=fill)
# Mirrored swept graphic over temples and crown. Tapered bands and narrow detail
# strokes print crisply on the curved white helmet instead of vertex-color blur.
for side in [-1,1]:
 def p(x,y):return (x if side>0 else 1024-x,y)
 polygon([p(x,y) for x,y in [(27,28),(132,38),(190,82),(265,118),(345,127),(305,144),(228,139),(164,109),(111,64),(69,49)]],(25,31,34,255))
 polygon([p(x,y) for x,y in [(74,19),(172,25),(231,60),(268,86),(320,102),(267,102),(216,81),(155,42),(111,30)]],(56,63,67,255))
 for k in range(5):
  pts=[p(x,y) for x,y in [(145+k*15,23+k*6),(194+k*12,32+k*7),(245+k*14,60+k*8),(291+k*16,80+k*7),(339+k*14,87+k*6)]]
  line(pts,(41,48,50,210),1.25)
 for k in range(4):
  pts=[p(x,y) for x,y in [(100+k*9,173+k*5),(168+k*12,166+k*5),(220+k*14,179+k*5),(274+k*12,190+k*5),(341+k*12,194+k*5)]]
  line(pts,(35,42,45,230),2 if k==1 else 1.15)
 polygon([p(x,y) for x,y in [(50,198),(146,203),(218,219),(300,219),(345,208),(316,230),(240,238),(155,222),(83,211)]],(30,36,39,255))
line([(440,18),(470,65),(512,85),(554,65),(584,18)],(30,37,42,255),4)
line([(462,24),(487,52),(512,65),(537,52),(562,24)],(66,75,79,255),2)
tile.alpha_composite(helmet.resize((1024,256),Image.Resampling.LANCZOS),(0,256))
tile.save(root/'public/rental-suit-print.png',optimize=True)
