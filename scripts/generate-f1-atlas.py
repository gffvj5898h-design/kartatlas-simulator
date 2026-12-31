"""Original native-pixel fan artwork for team-inspired kart vinyl and racewear."""
from PIL import Image,ImageDraw,ImageFont
import sys,math
im=Image.new('RGBA',(2048,4096));d=ImageDraw.Draw(im)
F='/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf'
N='/usr/share/fonts/truetype/liberation2/LiberationSans-Bold.ttf'
I='/usr/share/fonts/truetype/dejavu/DejaVuSans-BoldOblique.ttf'
W='#f6fafb'; B='#15242d'
teams=[
 dict(team='AMG PETRONAS',main='PETRONAS',second='AMG',sub=['INEOS','adidas','Microsoft'],name='RUSSELL',kart='63',driver='63',fg=B,cloth=W,accent='#19c9b8',marks=['adidas','INEOS','PETRONAS','AMG','CrowdStrike','Microsoft'],arms=['PETRONAS','TeamViewer','UBS','INEOS','Snapdragon','adidas']),
 dict(team='SCUDERIA FERRARI',main='FERRARI',second='SCUDERIA',sub=['HP','Shell','PUMA'],name='LECLERC',kart='16',driver='16',fg=W,cloth=W,accent='#ffdf35',marks=['PUMA','Shell','HP','SCUDERIA FERRARI','IBM','UniCredit'],arms=['Shell','PUMA','HP','UniCredit','IBM','Ray-Ban']),
 dict(team='ORACLE RED BULL',main='Red Bull',second='ORACLE',sub=['Mobil 1','FORD','TAG HEUER'],name='VERSTAPPEN',kart='3',driver='3',fg=W,cloth=W,accent='#ffdc44',marks=['Castore','Ford','ORACLE','Red Bull','Mobil 1','TAG HEUER'],arms=['Mobil 1','Castore','Ford','Gate.io','TAG HEUER','ORACLE']),
 dict(team='McLaren Mastercard',main='McLaren',second='Mastercard',sub=['OKX','Chrome','Monster'],name='NORRIS',kart='4',driver='1',fg='#171c20',cloth='#171c20',accent=W,marks=['OKX','Chrome','Mastercard','McLaren','Monster Energy','OKX'],arms=['OKX','McLaren','Chrome','Mastercard','Monster','OKX']),
 dict(team='ASTON MARTIN',main='aramco',second='ASTON MARTIN',sub=['Valvoline','BOSS','OMP'],name='ALONSO',kart='14',driver='14',fg=W,cloth=W,accent='#d2f66d',marks=['BOSS','OMP','aramco','ASTON MARTIN','Valvoline','Pepperstone'],arms=['Valvoline','BOSS','OMP','aramco','Pepperstone','BOSS']),
 dict(team='BWT ALPINE',main='ALPINE',second='BWT',sub=['eToro','Eni','MSC'],name='COLAPINTO',kart='43',driver='43',fg=W,cloth=W,accent='#ffa9d7',marks=['Alpinestars','Eni','BWT','ALPINE','eToro','Avature'],arms=['MSC','Qatar Airways','Valvoline','eToro','Avature','Eni']),
 dict(team='ATLASSIAN WILLIAMS',main='Atlassian',second='WILLIAMS',sub=['Gulf','Sparco','Barclays'],name='ALBON',kart='23',driver='23',fg=W,cloth=W,accent='#d9edfb',marks=['Sparco','Barclays','Atlassian','WILLIAMS','Kraken','Claude'],arms=['Sparco','Atlassian','Barclays','Kraken','Claude','Sparco'])
]
def word(box,txt,fg,font=N,maxsize=180,stroke=0,edge='#201e26'):
 x0,y0,x1,y1=box
 for sz in range(maxsize,5,-1):
  f=ImageFont.truetype(font,sz);b=d.textbbox((0,0),txt,font=f,stroke_width=stroke)
  if b[2]-b[0]<=x1-x0 and b[3]-b[1]<=y1-y0:break
 d.text(((x0+x1-b[2]+b[0])/2-b[0],(y0+y1-b[3]+b[1])/2-b[1]),txt,font=f,fill=fg,stroke_width=stroke,stroke_fill=edge)
def poly(x,y,s,pts,fill):
 d.polygon([(x+a*s,y+b*s) for a,b in pts],fill=fill)
def icon(box,kind,fg):
 x,y,X,Y=box;s=min(X-x,Y-y);x=(x+X-s)/2;y=(y+Y-s)/2
 if kind=='AMG':
  d.ellipse((x+s*.08,y+s*.08,x+s*.92,y+s*.92),outline=fg,width=max(2,int(s*.045)))
  for k in range(3):
   a=-math.pi/2+k*math.tau/3; a1=a+.14; a2=a-.14
   poly(x,y,s,[(.5,.5),(.5+.12*math.cos(a1+math.pi/2),.5+.12*math.sin(a1+math.pi/2)),(.5+.4*math.cos(a),.5+.4*math.sin(a)),(.5+.12*math.cos(a2-math.pi/2),.5+.12*math.sin(a2-math.pi/2))],fg)
 elif kind=='Ferrari':
  poly(x,y,s,[(.16,.06),(.84,.06),(.8,.66),(.5,.96),(.2,.66)],'#ffd832')
  poly(x,y,s,[(.16,.06),(.39,.06),(.39,.16),(.16,.16)],'#33a050')
  poly(x,y,s,[(.39,.06),(.61,.06),(.61,.16),(.39,.16)],W)
  poly(x,y,s,[(.61,.06),(.84,.06),(.84,.16),(.61,.16)],'#df2937')
  # stylized original SF monogram, not low-res copied horse
  word((x+s*.23,y+s*.22,x+s*.77,y+s*.73),'SF','#16191b',I,maxsize=int(s*.64))
 elif kind=='Red Bull':
  d.ellipse((x+s*.22,y+s*.22,x+s*.78,y+s*.78),fill='#ffdb35')
  for sign in (-1,1):
   pts=[(.5+sign*u,v) for u,v in [(0,.46),(.15,.37),(.29,.38),(.39,.28),(.42,.35),(.34,.52),(.24,.57),(.13,.7),(.1,.62),(.2,.52),(.07,.55)]]
   poly(x,y,s,pts,'#e32733')
 elif kind=='McLaren':
  poly(x,y,s,[(.08,.40),(.73,.18),(.94,.27),(.67,.60),(.43,.64),(.65,.39)],'#ff7517')
 elif kind=='Aston':
  poly(x,y,s,[(.04,.28),(.35,.34),(.50,.40),(.65,.34),(.96,.28),(.91,.42),(.74,.49),(.61,.52),(.50,.72),(.39,.52),(.26,.49),(.09,.42)],fg)
  poly(x,y,s,[(.22,.39),(.5,.46),(.78,.39),(.65,.45),(.5,.54),(.35,.45)],'#226553')
 elif kind=='Alpine':poly(x,y,s,[(.1,.78),(.48,.13),(.65,.13),(.95,.78),(.74,.78),(.54,.40),(.31,.78)],fg);poly(x,y,s,[(.34,.59),(.76,.59),(.85,.70),(.28,.70)],fg)
 elif kind=='Williams':
  poly(x,y,s,[(.10,.28),(.27,.28),(.40,.58),(.52,.28),(.65,.28),(.73,.51),(.86,.28),(.98,.28),(.75,.78),(.62,.78),(.54,.55),(.41,.78),(.28,.78)],fg)
 elif kind=='HP':
  d.ellipse((x+3,y+3,x+s-3,y+s-3),fill='#00a6e0');word((x+s*.13,y+s*.12,x+s*.87,y+s*.83),'hp',W,I,maxsize=int(s*.65))
 elif kind=='Shell':
  d.ellipse((x+s*.05,y+s*.05,x+s*.95,y+s*.82),fill='#ed1c24')
  d.ellipse((x+s*.12,y+s*.13,x+s*.88,y+s*.75),fill='#ffdb30')
  d.rectangle((x+s*.32,y+s*.67,x+s*.68,y+s*.86),fill='#ed1c24');d.rectangle((x+s*.37,y+s*.64,x+s*.63,y+s*.78),fill='#ffdb30')
  for a in range(5): 
   ang=(a+1)*math.pi/6;d.line((x+s*.5,y+s*.79,x+s*(.5+.40*math.cos(ang)),y+s*(.77-.54*math.sin(ang))),fill='#ed1c24',width=max(1,int(s*.025)))
 elif kind=='Mastercard':
  d.ellipse((x+s*.03,y+s*.22,x+s*.60,y+s*.79),fill='#ea001b');d.ellipse((x+s*.40,y+s*.22,x+s*.97,y+s*.79),fill='#f79d1d')
  d.ellipse((x+s*.40,y+s*.40,x+s*.60,y+s*.61),fill='#ff651a')
 elif kind=='adidas':
  for j,l in enumerate([.34,.51,.69]):poly(x,y,s,[(.12+j*.23,.78),(.29+j*.23,.78),(.29+j*.23,.78-l),(.12+j*.23,.88-l)],fg)
def brand(box,txt,fg,sz=170):
 x,y,X,Y=box;h=Y-y
 if txt in ('HP','Shell','Mastercard','adidas'):
  iw=min(h*.9,(X-x)*.30)
  icon((x,y,x+iw,Y),txt,fg)
  word((int(x+iw+4),y,X,Y),txt if txt!='HP' else 'HP',fg,N,sz)
 else:word(box,txt,fg,I if txt in ('AMG','ALPINE','McLaren','WILLIAMS','FERRARI') else N,sz)
for i,t in enumerate(teams):
 y=i*512; fg=t['fg']
 # Clear conservative placement on each surface, avoiding folds and perimeter.
 brand((100,y+67,924,y+195),t['main'],fg,140)
 brand((170,y+251,854,y+326),t['second'],fg,83)
 for j,label in enumerate(t['sub']):brand((90+j*291,y+390,360+j*291,y+448),label,fg,59)
 # Number on central cowl, logo separately, without heavy contrasting outline.
 icon((1160,y+25,1396,y+174),['AMG','Ferrari','Red Bull','McLaren','Aston','Alpine','Williams'][i],W)
 word((1084,y+205,1476,y+456),t['kart'],W,I,265,3,'#151c25')
 for j,label in enumerate([t['main'],t['sub'][0],t['second']]):
  brand((1605,y+32+j*140,1979,y+91+j*140),label,fg,84)
 x=i*292+4; front=3588; back=3764;sleeve=3912
 c=t['cloth']; rear=W
 m=t['marks']
 # Uniform sponsor patches integrated into the original cloth, edges stay transparent.
 # Keep central logos on broad chest; shoulders, waist and sleeves are independent islands.
 brand((x+18,front+12,x+132,front+38),m[0],c,26)
 brand((x+152,front+12,x+266,front+38),m[1],c,26)
 brand((x+20,front+46,x+264,front+91),m[2],c,44)
 brand((x+29,front+97,x+255,front+125),m[3],c,29)
 brand((x+14,front+134,x+135,front+155),m[4],c,22)
 brand((x+150,front+134,x+270,front+155),m[5],c,22)
 brand((x+24,back+14,x+260,back+42),t['team'],rear,30)
 word((x+40,back+48,x+244,back+103),t['driver'],rear,I,72)
 word((x+24,back+112,x+260,back+132),t['name'],rear,N,26)
 for j in range(2):
  sx=x+j*146
  for k in range(3):brand((sx+10,sleeve+18+k*49,sx+126,sleeve+54+k*49),t['arms'][j*3+k], W if i!=3 else '#171c20',37)
# Native vector type in a formerly empty 106×512 strip between cowl and front-wing UVs.
# Transpose text islands so the long text axis follows atlas Y; no new GPU texture.
for i,t in enumerate(teams):
 for zone,width,offset in [('number',218,8),('surname',218,270)]:
  tile=Image.new('RGBA',(width,104));old=d;d=ImageDraw.Draw(tile)
  txt=t['driver'] if zone=='number' else t['name']
  fg='#f8fbff' if i in (0,1,3,4,5) else '#172336'
  edge='#172336' if fg=='#f8fbff' else '#ecf2f5'
  word((7,6,width-7,98),txt,fg,I if zone=='number' else N,92 if zone=='number' else 54,2,edge)
  d=old
  im.alpha_composite(tile.transpose(Image.Transpose.TRANSPOSE),(1490,i*512+offset))
im.save(sys.argv[1],optimize=True)
