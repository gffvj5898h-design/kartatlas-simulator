"""Generate vector sign-face trapezoids from DejaVu Sans Condensed Bold.
Only the four existing captions, not the font. No runtime font dependency.
Output normalized coordinates in [0,1] with 5 decimal places. Sweep per glyph
preserves counters/holes by even-odd intersection, using line segments of
adaptively flattened quadratic/cubic outline curves."""
import sys,json,math
from fontTools.ttLib import TTFont
from fontTools.pens.basePen import BasePen
font=TTFont(sys.argv[1] if len(sys.argv)>1 else '/usr/share/fonts/truetype/dejavu/DejaVuSansCondensed-Bold.ttf')
glyphs=font.getGlyphSet();cmap=font.getBestCmap()
TEXTS=['ELECTRO KARTING','ЭМОЦИИ НАС ОБЪЕДИНЯЮТ','КАРТИНГ — НАЧАЛО ПУТИ','#WE ♥ KARTING']
def midpoint(a,b):return tuple((u+v)*.5 for u,v in zip(a,b))
def distance(p,a,b):
    dx=b[0]-a[0];dy=b[1]-a[1];l=math.hypot(dx,dy)
    return abs((p[0]-a[0])*dy-(p[1]-a[1])*dx)/l if l else math.dist(p,a)
class Flatten(BasePen):
    def __init__(self):super().__init__(glyphs);self.contours=[];self.path=[]
    def _moveTo(self,p):self.path=[p]
    def _lineTo(self,p):self.path.append(p)
    def _qCurveToOne(self,c,b):
        def walk(a,c,b,depth=0):
            if depth>=12 or distance(c,a,b)<=8:self.path.append(b);return
            ac=midpoint(a,c);cb=midpoint(c,b);m=midpoint(ac,cb)
            walk(a,ac,m,depth+1);walk(m,cb,b,depth+1)
        walk(self.path[-1],c,b)
    def _curveToOne(self,c,d,b):
        def walk(a,c,d,b,depth=0):
            if depth>=12 or max(distance(c,a,b),distance(d,a,b))<=8:self.path.append(b);return
            ac=midpoint(a,c);cd=midpoint(c,d);db=midpoint(d,b);u=midpoint(ac,cd);v=midpoint(cd,db);m=midpoint(u,v)
            walk(a,ac,u,m,depth+1);walk(m,v,db,b,depth+1)
        walk(self.path[-1],c,d,b)
    def _closePath(self):
        if len(self.path)>2:self.contours.append(self.path)
        self.path=[]
    def _endPath(self):self._closePath()
def sweep(contours):
    edges=[];levels=set()
    for c in contours:
        for i,a in enumerate(c):
            b=c[(i+1)%len(c)];levels.add(a[1]);levels.add(b[1])
            if a[1]!=b[1]:edges.append((a,b) if a[1]<b[1] else (b,a))
    ys=sorted(levels);out=[]
    for lo,hi in zip(ys,ys[1:]):
        mid=(lo+hi)/2
        def x(e,y):a,b=e;return a[0]+(b[0]-a[0])*(y-a[1])/(b[1]-a[1])
        active=sorted([e for e in edges if e[0][1]<mid<e[1][1]],key=lambda e:x(e,mid))
        assert not len(active)%2
        for a,b in zip(active[::2],active[1::2]):
            l,r=x(a,lo),x(b,lo);L,R=x(a,hi),x(b,hi)
            assert l<=r+1e-7 and L<=R+1e-7
            if (r-l)+(R-L)>1e-7:out.append([lo,hi,l,r,L,R])
    return out
all_data={}
for text in TEXTS:
    offset=0;contours=[];traps=[]
    for ch in text:
        glyph=glyphs[cmap[ord(ch)]];pen=Flatten();glyph.draw(pen)
        cs=[[(x+offset,y) for x,y in c] for c in pen.contours]
        contours+=cs;traps+=sweep(cs);offset+=glyph.width
    xs=[x for c in contours for x,y in c];ys=[y for c in contours for x,y in c]
    l,r,b,t=min(xs),max(xs),min(ys),max(ys)
    # Exact area match to independently integrated signed outline area.
    area=sum((hi-lo)*((R-L)+(rr-ll))/2 for lo,hi,ll,rr,L,R in traps)
    outline=abs(sum(sum(c[i][0]*c[(i+1)%len(c)][1]-c[(i+1)%len(c)][0]*c[i][1] for i in range(len(c)))/2 for c in contours))
    assert abs(area-outline)<1e-5*max(1,outline),(text,area,outline)
    q=lambda x:round(x,5)
    normalized=[[q((lo-b)/(t-b)),q((hi-b)/(t-b)),*[q((v-l)/(r-l)) for v in [ll,rr,L,R]]] for lo,hi,ll,rr,L,R in traps]
    all_data[text]=normalized
    print(text,len(normalized),f'outline area fraction {area/((r-l)*(t-b)):.6f}',file=sys.stderr)
print(json.dumps(all_data,ensure_ascii=False,separators=(',',':')))
