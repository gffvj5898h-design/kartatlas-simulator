"""Pack exact user-supplied wall emblem and approved cutout in existing sponsor atlas.
Existing DAM upper 512 rows are preserved pixel-for-pixel."""
from pathlib import Path
from PIL import Image,ImageDraw
import shutil
root=Path(__file__).resolve().parents[1]
dst=root/'public/kirov-sponsors-hd.png'
atlas=Image.open(dst).convert('RGBA')
layer=Image.new('RGBA',(2048,512))
im=Image.open(root/'artwork/IMG_8612.jpeg').convert('RGBA')
mask=Image.new('L',(640*4,640*4),0)
ImageDraw.Draw(mask).ellipse((22*4,22*4,618*4,618*4),fill=255)
mask=mask.resize(im.size,Image.Resampling.LANCZOS)
im.putalpha(mask)
im=im.crop((20,20,620,620)).resize((504,504),Image.Resampling.LANCZOS)
layer.paste(im,(4,4))
cut=Image.open(root/'artwork/bani-klepa-standee.png').convert('RGBA')
box=cut.getchannel('A').point(lambda v:255 if v>128 else 0).getbbox()
cut=cut.crop((max(0,box[0]-5),max(0,box[1]-5),min(cut.width,box[2]+5),min(cut.height,box[3]+5)))
cut=cut.resize((256,504),Image.Resampling.LANCZOS)
layer.paste(cut,(528,4))
atlas.paste(layer,(0,512))
atlas.save(dst,optimize=True)
# Optional Bani kart texture: keep all six existing advertising UV rectangles untouched.
# Broad gold edge stripes and a large barrel badge on dark forest green.
if __import__('os').environ.get('BANI_KART')=='1':
    atlas=Image.open(dst).convert('RGBA')
    def plaque(w,h,logo_w,logo_h):
        img=Image.new('RGBA',(w,h),(15,41,31,255));dr=ImageDraw.Draw(img)
        dr.polygon([(0,0),(w*.24,0),(w*.36,h),(w*.11,h)],fill='#294f39')
        dr.polygon([(w*.76,0),(w,0),(w*.89,h),(w*.66,h)],fill='#294f39')
        dr.polygon([(0,h*.10),(w,h*.20),(w,h*.25),(0,h*.15)],fill='#c7a66e')
        dr.polygon([(0,h*.85),(w,h*.75),(w,h*.80),(0,h*.90)],fill='#c7a66e')
        emblem=im.resize((logo_w,logo_h),Image.Resampling.LANCZOS)
        img.alpha_composite(emblem,((w-logo_w)//2,(h-logo_h)//2))
        return img
    atlas.paste(plaque(504,504,164,376),(800,516))
    atlas.paste(plaque(504,504,362,362),(1320,516))
    atlas.save(dst,optimize=True)
    # Face photographed from the isolated figure; UV-projected on a curved
    # ellipsoidal mesh, not a billboard. Crop excludes the stand and body.
    face=Image.open(root/'artwork/bani-klepa-standee.png').convert('RGBA').crop((375,336,707,572)).resize((204,240),Image.Resampling.LANCZOS)
    m=Image.new('L',(816,960));ImageDraw.Draw(m).ellipse((4,4,812,956),fill=255)
    face.putalpha(m.resize(face.size,Image.Resampling.LANCZOS))
    atlas.paste(face,(1836,516))
    atlas.save(dst,optimize=True)
