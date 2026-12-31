"""Generate high-contrast, unofficial team-inspired 2048x4096 decal artwork.
Usage: python scripts/generate-livery-atlas.py BASE_PNG OUTPUT_PNG
Reuses the existing small team emblems, and original game car numbers.
"""
from PIL import Image,ImageDraw,ImageFont
import sys
base=Image.open(sys.argv[1]).convert('RGBA')
assert base.size==(512,1024)
S=4
atlas=Image.new('RGBA',(base.width*S,base.height*S))
d=ImageDraw.Draw(atlas)
bold='/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf'
italic='/usr/share/fonts/truetype/dejavu/DejaVuSans-BoldOblique.ttf'
teams=[
 dict(main='PETRONAS',second='AMG',sub=['INEOS','adidas','Microsoft'],front=['AMG','PETRONAS','INEOS','adidas'],num='63',fg='#112d31',edge='#f5fbfb',accent='#17d9c4',dark='#12252a'),
 dict(main='FERRARI',second='SCUDERIA',sub=['HP','Shell','PUMA'],front=['SCUDERIA','FERRARI','HP','Shell'],num='16',fg='#fff8e4',edge='#761821',accent='#ffe04a',dark='#55151a'),
 dict(main='Red Bull',second='ORACLE',sub=['Mobil 1','FORD','Red Bull'],front=['ORACLE','Red Bull','Mobil 1','RACING'],num='3',fg='#fff2d6',edge='#13213d',accent='#ffd243',dark='#162442'),
 dict(main='McLaren',second='RACING',sub=['Mastercard','OKX','Chrome'],front=['McLaren','Mastercard','OKX','Chrome'],num='4',fg='#14191f',edge='#ffdfb8',accent='#fff3e4',dark='#171b1f'),
 dict(main='ASTON MARTIN',second='aramco',sub=['Valvoline','BOSS','RACING'],front=['ASTON MARTIN','aramco','Valvoline','BOSS'],num='14',fg='#f8ffed',edge='#123a32',accent='#c3f65c',dark='#153c31'),
 dict(main='ALPINE',second='BWT',sub=['eToro','Alpine','RACING'],front=['ALPINE','BWT','eToro','RACING'],num='43',fg='#f7faff',edge='#11315a',accent='#ff7fc8',dark='#13325c'),
 dict(main='WILLIAMS',second='Atlassian',sub=['Gulf','RACING','Williams'],front=['Atlassian','WILLIAMS','Gulf','RACING'],num='23',fg='#f6fbff',edge='#123361',accent='#ff9a37',dark='#162d4d'),
]
def word(box,txt,maxpx,fg,stroke,sw=1,font=bold):
 x0,y0,x1,y1=[v*S for v in box];maxpx*=S;sw*=S
 for size in range(maxpx,6*S,-1):
  f=ImageFont.truetype(font,size);b=d.textbbox((0,0),txt,font=f,stroke_width=sw)
  if b[2]-b[0]<=x1-x0 and b[3]-b[1]<=y1-y0:break
 x=(x0+x1-b[2]+b[0])/2-b[0];y=(y0+y1-b[3]+b[1])/2-b[1]
 d.text((round(x),round(y)),txt,font=f,fill=fg,stroke_width=sw,stroke_fill=stroke)
def line(a,b,c,y,fill):
 d.rounded_rectangle(tuple(v*S for v in (a,y,b,y+c)),radius=S,fill=fill)
for i,t in enumerate(teams):
 y=i*128
 # Sidepod: title on the crown; second sponsor on the outside slope and small strip on skirt.
 word((11,y+8,245,y+54),t['main'],46,t['fg'],t['edge'],2,italic)
 line(32,224,2,y+55,t['accent'])
 word((16,y+57,240,y+91),t['second'],33,t['accent'] if i in (0,2,4,5,6) else t['fg'],t['dark'],2,italic)
 for j,label in enumerate(t['sub']):
  x=5+j*82
  word((x,y+96,x+82,y+118),label,20,'#ffffff','#151d25',1,bold)
 # Keep the existing supplied team emblems, then redraw consistent large numbers.
 em=base.crop((280,y+2,360,y+54));bb=em.getbbox()
 if bb:
  em=em.crop(bb);em.thumbnail((75,49),Image.Resampling.LANCZOS)
  em=em.resize((em.width*S,em.height*S),Image.Resampling.LANCZOS)
  atlas.alpha_composite(em,(320*S-em.width//2,(y+4)*S+(49*S-em.height)//2))
 word((265,y+53,375,y+114),t['num'],66,'#ffffff','#121820',2,italic)
 # Front bib tapers sharply. A longitudinal wordmark fits its exposed tip,
 # unlike four thin horizontal words distorted by the CAD surface.
 for j,label in enumerate(t['front'][1:3]):
  fy=y+4+j*22
  word((391,fy,505,fy+20),label,18,t['fg'] if i in (0,3) else '#ffffff',t['edge'] if i in (0,3) else t['dark'],1,bold)
 label=t['front'][0];tmp=Image.new('RGBA',(72*S,42*S));td=ImageDraw.Draw(tmp)
 for sz in range(32*S,8*S,-1):
  f=ImageFont.truetype(italic,sz);b=td.textbbox((0,0),label,font=f,stroke_width=S)
  if b[2]-b[0]<=68*S and b[3]-b[1]<=39*S:break
 td.text(((tmp.width-b[2]+b[0])/2-b[0],(tmp.height-b[3]+b[1])/2-b[1]),label,font=f,fill=t['fg'] if i in (0,3) else '#ffffff',stroke_width=S,stroke_fill=t['edge'] if i in (0,3) else t['dark'])
 tmp=tmp.transpose(Image.Transpose.ROTATE_270)
 atlas.alpha_composite(tmp,(448*S-tmp.width//2,(y+51)*S))
atlas.save(sys.argv[2],optimize=True)
