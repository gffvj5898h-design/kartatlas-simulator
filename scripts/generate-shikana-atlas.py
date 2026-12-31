"""Original game decals inspired by official Shikana PRO, child and TWIN product photos.
No external image pixels included; dimensions match native decalCoord UV tiles."""
from PIL import Image,ImageDraw,ImageFont
from pathlib import Path
import sys
bold='/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf'; italic='/usr/share/fonts/truetype/dejavu/DejaVuSans-BoldOblique.ttf'
race='--race' in sys.argv
A=Image.open('public/shikana-atlas.png').convert('RGBA') if race else Image.new('RGBA',(2048,4096));d=ImageDraw.Draw(A)
rows=[('PRO','01','#c71764','#242971','#e65d91'),('PRO','02','#212820','#769d28','#bcf43c'),('PRO','03','#242971','#c71764','#8fb9ff'),('PRO','04','#769d28','#161e23','#e3ffac'),('MINI','01','#a21632','#1c1720','#ef4356'),('TWIN','30','#d52432','#541c2b','#f4e4e0'),('TWIN','30','#166188','#172644','#52d0f0')]
def textfit(draw,box,label,size,ink,outline='#111622',stroke=2,style=italic):
 x,y,X,Y=box
 for n in range(size,8,-1):
  f=ImageFont.truetype(style,n);p=draw.textbbox((0,0),label,font=f,stroke_width=stroke)
  if p[2]-p[0]<X-x and p[3]-p[1]<Y-y:break
 draw.text((int((x+X-p[2]+p[0])/2-p[0]),int((y+Y-p[3]+p[1])/2-p[1])),label,font=f,fill=ink,stroke_width=stroke,stroke_fill=outline)
entries=[(4,('PRO','05','#156874','#10292e','#61e4e6')),(5,('PRO','06','#bd6420','#27252d','#ffd08a'))] if race else list(enumerate(rows))
for i,(kind,num,main,accent,flash) in entries:
 y=i*512
 for x,w in [(0,1024),(1024,512),(1536,512)]:
  # Base paint, no alpha holes in active trim. Abstract diagonal JDM-style geometry.
  im=Image.new('RGBA',(w,512),main);g=ImageDraw.Draw(im)
  for k in range(-2,9):
   x0=k*180;g.polygon([(x0,0),(x0+65,0),(x0+230,512),(x0+165,512)],fill=accent)
   g.line([(x0+70,0),(x0+235,512)],fill=flash,width=8)
  # The adult PRO body is a hot-pink/indigo checker mosaic in club photos;
  # use subdued shallow facets and an original checker layout, not a copied image.
  if kind=='PRO':
   im=Image.new('RGBA',(w,512),main if x!=1024 else accent);g=ImageDraw.Draw(im)
   base=main if x!=1024 else accent
   for r in range(7):
    for c in range(-1,15):
     if (r+c)%2:continue
     a=c*85+r*24-40;b=r*77-18
     g.polygon([(a,b),(a+49,b+6),(a+63,b+46),(a+14,b+41)],fill=accent if x!=1024 else main)
   g.polygon([(0,385),(w,310),(w,512),(0,512)],fill='#171a20')
   g.line([(0,381),(w,306)],fill=flash,width=9)
   if x==0:
    g.polygon([(34,107),(w-33,107),(w-64,278),(60,278)],fill=main)
    textfit(g,(122,118,899,265),'PRO',160,'#f8f6f7',stroke=1)
    textfit(g,(60,315,750,404),'SHIKANA',69,'#f5f4ed',stroke=1)
    g.rounded_rectangle((857,337,986,480),radius=12,fill='#e8e7e2')
    textfit(g,(863,342,983,476),num,86,accent,outline='#e8e7e2',stroke=1,style=bold)
   elif x==1024:
    # Compact number instead of a giant plate over the long central nose.
    g.polygon([(144,0),(368,0),(342,310),(170,310)],fill=accent)
    textfit(g,(124,67,390,166),'PRO',95,'#f4f4ef',stroke=1)
    textfit(g,(150,172,362,243),num,67,'#f5f4ef',stroke=0,style=bold)
    textfit(g,(55,285,457,354),'SHIKANA',64,'#f4f4ef',stroke=1)
   else:
    textfit(g,(60,92,452,220),'PRO',120,'#f5f4ef',stroke=1)
   A.paste(im,(x,y))
   continue
  if x==0:
   for k in range(5):
    g.rectangle((20+k*64,18,59+k*64,53),fill=accent);g.rectangle((52+k*64,53,89+k*64,89),fill=accent)
   g.rounded_rectangle((94,125,920,284),radius=30,fill=main,outline=flash,width=4)
   textfit(g,(122,130,890,273),kind,133,'#f8f6f7',stroke=4)
   textfit(g,(120,309,850,405),'SHIKANA',88,'#f5f4ed',stroke=3)
   g.rounded_rectangle((868,330,994,475),radius=16,fill='#f4f3ef')
   textfit(g,(875,337,988,468),num,86,accent,outline='#ffffff',stroke=1,style=bold)
  elif x==1024:
   g.rounded_rectangle((104,70,408,272),radius=22,fill='#f1efeb')
   textfit(g,(120,80,392,262),num,150,accent,outline='#ffffff',stroke=1,style=bold)
   textfit(g,(48,290,464,411),'DINO',100,'#f7f6f2',stroke=3)
  else:
   g.polygon([(200,0),(312,0),(340,512),(172,512)],fill=accent)
   textfit(g,(20,90,492,218),kind,120,'#f7f6f3',stroke=3)
   textfit(g,(36,310,476,425),'SHIKANA',88,'#f7f6f3',stroke=3)
  A.paste(im,(x,y))
# Independent unused 8th row: grey DINO seat-back plate.
if not race:
 d=ImageDraw.Draw(A)
 d.rounded_rectangle((16,3596,496,3784),radius=20,fill='#69737b',outline='#303940',width=7)
 textfit(d,(43,3606,471,3775),'DINO',126,'#243047',stroke=1,outline='#243047')
A.save('public/shikana-race-atlas.png' if race else 'public/shikana-atlas.png',optimize=True)
