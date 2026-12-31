"""Original wrap artwork; no downloaded photos or textures in output."""
from PIL import Image,ImageDraw,ImageFont
from pathlib import Path
import math,random
S=2; W,H=1024,512
F='/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf'; I='/usr/share/fonts/truetype/dejavu/DejaVuSans-BoldOblique.ttf'
TEAMS=[('RUSSELL','63','#15181d','#efeff0','#41d9d4',['SOLERA','CROWDSTRIKE','PETRONAS','Y-3','G42','SIGNIFY','AKKODIS','BELL']),('LECLERC','16','#c51f31','#fff1e9','#161d26',['HP','SCUDERIA FERRARI','SHELL','PUMA','RICHARD MILLE','CEVA','FERRARI','BELL']),('VERSTAPPEN','3','#e7e9ef','#1d3971','#e13240',['ORACLE','RED BULL','MOBIL 1','FORD','VISA','TAG HEUER','RED BULL','SCHUBERTH']),('NORRIS','1','#c4f13e','#13191c','#ff831a',['OKX','MCLAREN','MASTERCARD','CHROME','MONSTER','PAPAYA','MCLAREN','BELL']),('ALONSO','14','#5cb6df','#eed257','#d72f33',['ARAMCO','ASTON MARTIN','VALVOLINE','BOSS','CITI','BOSS','ASTON MARTIN','BELL']),('COLAPINTO','43','#69c8e9','#193b77','#f296c4',['BWT','ALPINE','ENI','ETORO','MSC','ALPINE','BWT','BELL']),('ALBON','23','#f2f3f5','#244e9d','#66bade',['ATLASSIAN','WILLIAMS','GULF','PUMA','BARCLAYS','DURACELL','WILLIAMS','BELL'])]
def X(p):return tuple(round(v*S) for v in p)
def tile(i):
 name,no,base,fg,accent,marks=TEAMS[i];im=Image.new('RGBA',(W*S,H*S),base);d=ImageDraw.Draw(im);rng=random.Random(63+i)
 def poly(points,c):d.polygon([X(p) for p in points],fill=c)
 def line(points,c,w=2):d.line([X(p) for p in points],fill=c,width=max(1,int(w*S)),joint='curve')
 def oval(box,fill,outline=None,w=1):d.ellipse(X(box),fill=fill,outline=outline,width=max(1,int(w*S)))
 def text(box,t,c,fs=60,ital=False,stroke=0,edge='#15191e'):
  a,b,C,D=X(box);font=I if ital else F
  for sz in range(fs*S,7,-1):
   f=ImageFont.truetype(font,sz);q=d.textbbox((0,0),t,font=f,stroke_width=stroke*S)
   if q[2]-q[0]<=C-a and q[3]-q[1]<=D-b:break
  d.text(((a+C-q[2]-q[0])/2,(b+D-q[3]-q[1])/2),t,font=f,fill=c,stroke_width=stroke*S,stroke_fill=edge)
 # Team-specific continuous panels and fine outlines. Keep front seam congruent.
 if i==0:
  # User's four photographs: cyan Russell 63, black two-tier sponsor panels,
  # sculpted blue chin sweep, dark outlined number and cyan visor brow.
  cyan='#38bfe7';black='#10151c';white='#f3f5f5';navy='#163f7d'
  im.paste(cyan,(0,0,W*S,H*S))
  # Mirror the painted shapes, not the lettering. The front sits on the UV seam.
  def sides(points,c):
   poly(points,c);poly([(1024-x,y) for x,y in points],c)
  def side_line(points,c,w=2):
   line(points,c,w);line([(1024-x,y) for x,y in points],c,w)
  sides([(72,95),(145,85),(285,94),(425,110),(503,121),(503,166),(403,160),(249,153),(125,154),(90,147)],black)
  sides([(87,157),(125,164),(255,167),(410,174),(503,179),(503,222),(402,216),(242,213),(125,211),(99,196)],black)
  side_line([(76,86),(152,63),(255,67),(345,77),(430,83)],black,2)
  side_line([(77,72),(147,38),(265,42),(326,55)],black,2)
  side_line([(160,28),(227,18),(264,28)],black,2)
  for x in [263,761]:
   text((x-118,106,x+118,153),'SOLERA',white,52,True)
   text((x-123,174,x+123,209),'CROWDSTRIKE',white,36,True)
   poly([(x-125,176),(x-141,168),(x-133,184),(x-117,191)],'#e04748')
  # Angular Motorsport 63 numerals, drawn as paths rather than a font.
  six=[(0,12),(9,0),(78,0),(78,21),(28,21),(23,34),(68,34),(78,44),(78,83),(68,94),(2,94),(-6,82),(-6,24)]
  three=[(0,0),(75,0),(84,10),(84,33),(73,45),(85,55),(85,83),(75,94),(0,94),(0,74),(57,74),(57,56),(24,56),(24,37),(57,37),(57,21),(0,21)]
  def number63(cx,cy,scale):
   def shape(pts,dx=0):
    return [(cx+scale*(dx+x-86+(94-y)*.12),cy+scale*(y-47)) for x,y in pts]
   for pts,dx in [(six,0),(three,88)]:
    q=shape(pts,dx);poly(q,cyan);line(q+[q[0]],black,4*scale)
   q=shape([(20,55),(51,55),(51,74),(20,74)])
   poly(q,cyan);line(q+[q[0]],black,3.8*scale)
  for x in [343,681]:number63(x,294,1.04)
  # Black side sponsor islands and stretched pointed chin panels.
  sides([(68,316),(190,315),(224,329),(220,366),(111,372),(75,350)],black)
  sides([(115,374),(206,374),(269,386),(317,438),(231,442),(168,410)],black)
  sides([(0,347),(60,349),(108,373),(80,443),(0,451)],black)
  for x in [151,873]:
   text((x-70,329,x+70,361),'Signify',white,34)
  for x in [200,824]:
   text((x-65,387,x+65,415),'AKKODIS',white,31,True)
  side_line([(0,296),(102,303),(175,290),(220,297),(238,311)],navy,3)
  side_line([(0,304),(100,311),(177,299),(218,305),(232,319)],'#46a2fa',4)
  side_line([(5,371),(104,378),(174,371),(233,376),(295,391),(379,399),(460,398)],black,3)
  side_line([(1,481),(128,478),(190,482),(296,489),(500,493)],black,5)
  # Rear lock-up is our symmetric interpretation (no full rear photo supplied).
  text((441,247,583,310),'63',cyan,70,True,3,black)
  text((431,378,593,407),'RUSSELL',black,30,True)
  # Mercedes three-point star on cyan brow; periodic seam is continuous.
  for cx in [0,1024]:
   cy=125;rr=34
   oval((cx-rr,cy-rr,cx+rr,cy+rr),None,'#263845',3)
   oval((cx-rr+2,cy-rr+2,cx+rr-2,cy+rr-2),None,'#c7e1e9',1)
   for q in [-math.pi/2,math.pi/6,5*math.pi/6]:
    poly([(cx+rr*math.cos(q),cy+rr*math.sin(q)),(cx+5*math.cos(q+math.pi/2),cy+5*math.sin(q+math.pi/2)),(cx-5*math.cos(q+math.pi/2),cy-5*math.sin(q+math.pi/2))],'#263845')
  # The iris strip occupies the atlas region hidden behind the visor. Its
  # two halves are applied to the separate optical visor mesh, not the shell.
  strip=Image.new('RGBA',(444*S,28*S),cyan);sd=ImageDraw.Draw(strip)
  f=ImageFont.truetype(F,27*S);label='PETRONAS';q=sd.textbbox((0,0),label,font=f)
  sd.text(((strip.width-q[2]-q[0])/2,(strip.height-q[3]-q[1])/2),label,font=f,fill=black)
  ff=ImageFont.truetype(I,17*S)
  for xx in [22,386]:sd.text((xx*S,1*S),'G42',font=ff,fill=black)
  for cx in [94,349]:
   for i2 in range(3):
    sd.polygon([X((cx+i2*9,24)),X((cx+i2*9+6,24)),X((cx+i2*9+1,19-i2*5)),X((cx+i2*9-5,19-i2*5))],fill=black)
  im.paste(strip.crop((0,0,222*S,28*S)),((1024-222)*S,222*S));im.paste(strip.crop((222*S,0,444*S,28*S)),(0,222*S))
  # Front chin mark on another continuous strip.
  chin=Image.new('RGBA',(160*S,44*S),black);cd=ImageDraw.Draw(chin);f=ImageFont.truetype(F,36*S);q=cd.textbbox((0,0),'nuvei',font=f)
  cd.text(((chin.width-q[2]-q[0])/2,(chin.height-q[3]-q[1])/2),'nuvei',font=f,fill=white)
  im.paste(chin.crop((0,0,80*S,44*S)),(944*S,365*S));im.paste(chin.crop((80*S,0,160*S,44*S)),(0,365*S))
  return im.resize((W,H),Image.Resampling.LANCZOS)
 else:
  for x in [0,512,1024]:
   poly([(x-252,90),(x-120,64),(x+248,164),(x+248,201),(x-120,115),(x-252,138)],fg)
   poly([(x-252,347),(x-56,299),(x+248,375),(x+248,427),(x-50,353),(x-252,404)],fg)
   line([(x-250,341),(x-53,293),(x+250,369)],accent,9)
   line([(x-250,151),(x-120,124),(x+250,210)],accent,6)
  for x in [256,768]:text((x-72,260,x+72,343),no,fg if i!=2 else '#172b53',84,True,2,base)
  text((384,371,640,414),name,'#f6f7f8' if i in (0,1,3,5) else '#15223c',42,True,2,base)
 # Branding uses clean native type, not a copied photographic decal. Rear and side texts.
 ink='#f5f6f7' if i in (0,1,5) else '#141d29'
 for x in [256,768]:
  text((x-118,128,x+118,171),marks[0],ink,47,True,1,base)
  text((x-112,182,x+112,206),marks[1],ink,31,False,1,base)
  text((x-83,350,x+83,370),marks[5],ink,27,True,1,base)
  text((x-84,420,x+84,446),marks[6],ink,29,True,1,base)
 text((433,104,591,151),no,ink,56,True,1,base)
 text((395,156,629,190),marks[3],ink,36,False,1,base)
 text((450,450,574,480),marks[7],ink,39,True,1,base)
 # Visor brow/front name repeats across the seam on a periodic banner. Draw full wrap-safe front lettering on a temporary strip.
 front=Image.new('RGBA',(232*S,40*S),'#15191e');fd=ImageDraw.Draw(front);font=ImageFont.truetype(F,25*S);label=marks[2];q=fd.textbbox((0,0),label,font=font);fd.text(((front.width-q[2]-q[0])/2,(front.height-q[3]-q[1])/2),label,font=font,fill='#f8f8f7');
 im.paste(front.crop((0,0,116*S,40*S)),((W-116)*S,166*S));im.paste(front.crop((116*S,0,232*S,40*S)),(0,166*S))
 return im.resize((W,H),Image.Resampling.LANCZOS)
if __name__=='__main__':
 out=Image.new('RGBA',(2048,2048));out.paste(Image.open('public/rental-suit-print.png').convert('RGBA'),(0,0))
 for i in range(7):
  page=i+1;out.paste(tile(i),((page%2)*W,(page//2)*H))
 out.save('public/helmet-print-hd.png',optimize=True)
