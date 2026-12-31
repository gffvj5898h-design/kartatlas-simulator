from bisect import bisect_right
from pathlib import Path
import math,json
# Original reconstruction, informed by the upper-level hairpins in the PSD concept.
# Interleaved yards, a high deck and the low crossing are represented separately.
nodes=[
# main straight and lower technical sector
(67,72,0),(88,72,0),(105,69,0),(113,61,0),(113,54,0),(107,48,0),(96,48,0),(90,53,0),(84,51,0),(83,43,0),(89,38,0),(102,37,0),(110,33,0),(111,24,0),(105,18,0),(93,18,0),
# ascent into the three-lobe upper switchback
(80,19,.05),(72,22,.95),(64,26,2.1),(54,31,2.8),(46,31,2.8),(41,26,2.8),(42,20,2.8),(47,16,2.8),(61,16,2.8),(69,12,2.8),(69,5,2.8),(63,2,2.8),(54,3,2.8),(38,9,2.8),(28,15,2.8),(25,23,2.8),(30,31,2.8),(40,37,2.8),
# switchback onto the deck crossing; descend on leaving the deck
(49,40,2.8),(57,43,2.8),(60,48,2.8),(55,53,2.8),(38,54,2.8),(28,61,2.7),(19,63,1.9),(12,57,.8),(9,50,.03),
# lower left and return underneath the upper deck
(10,42,0),(17,38,0),(25,41,0),(31,39,0),(32,30,0),(25,26,0),(17,27,0),(13,22,0),(14,15,0),(22,12,0),(31,16,0),(38,24,0),(45,32,0),(52,40,0),(56,49,0),(56,57,0),(57,65,0),(61,70,0)
]
def spl(a,b,c,d,t):
 return ((1-t)**3*a+(3*t**3-6*t*t+4)*b+(-3*t**3+3*t*t+3*t+1)*c+t**3*d)/6
p=[];tags=[]
for i in range(len(nodes)):
 a,b,c,d=(nodes[j%len(nodes)] for j in (i-1,i,i+1,i+2))
 for j in range(90):
  t=j/90
  p.append([spl(a[k],b[k],c[k],d[k],t) for k in (0,1)]+[(1-t)*b[2]+t*c[2]])
  # Smooth the slope at flat deck / ground entries, but not within the ramp.
  p[-1][2]=max(0,min(2.8,spl(a[2],b[2],c[2],d[2],t)))
  tags.append(i)
p.append(p[0]);tags.append(0)
lens=[0.0]
for a,b in zip(p,p[1:]):lens.append(lens[-1]+math.dist(a[:2],b[:2]))
n=round(420/.18); norm=420/lens[-1]
def smooth(t):
 t=min(1,max(0,t));return t*t*(3-2*t)
r=[]
for i in range(n):
 t=i*lens[-1]/n;j=bisect_right(lens,t)-1
 u=(t-lens[j])/(lens[j+1]-lens[j])
 v=[a+(b-a)*u for a,b in zip(p[j],p[j+1])]
 # Center geometry in the existing hall. Uniform horizontal scale preserves the reference shape.
 y=2.8*smooth((i-648)/177)*smooth((1712-i)/177)
 r.append([round(60+(v[0]-60)*norm,3),round(44+(v[1]-44)*norm,3),round(y,3)])
def cross(a,b,c,d):
 u,v=(b[0]-a[0],b[1]-a[1]),(d[0]-c[0],d[1]-c[1])
 f=(c[0]-a[0],c[1]-a[1]); det=u[0]*v[1]-u[1]*v[0]
 if abs(det)<1e-8:return None
 s=(f[0]*v[1]-f[1]*v[0])/det;t=(f[0]*u[1]-f[1]*u[0])/det
 return (s,t) if 0<s<=1 and 0<t<=1 else None
for i in range(0,n,3):
 a,b=r[i],r[(i+3)%n]
 for j in range(i+24,n,3):
  c,d=r[j],r[(j+3)%n];sol=cross(a,b,c,d)
  if sol:
   s,t=sol;print('cross',i,j,a,c,'vertical',round(abs(a[2]+s*(b[2]-a[2])-c[2]-t*(d[2]-c[2])),2))
print('bounds', [(min(a[i] for a in r),max(a[i] for a in r))for i in (0,1)],'scale',norm)
Path(__file__).resolve().parents[1].joinpath('public/kazan-v2.js').write_text('/* Kazan revision 2: original reconstruction; horizontal chart length 420 m. */\nwindow.EkartKazanV2='+json.dumps(r,separators=(',',':'))+';\n')
