"""Render actual Kazan exported scene using production GLSL, native 4x MSAA.
Same fixed camera positions, actual atlas and model. No browser/FPS claim."""
from pathlib import Path
import sys,importlib.util,ctypes as C,math,json,os
from PIL import Image
args=sys.argv[1:];sys.argv=sys.argv[:1]
spec=importlib.util.spec_from_file_location('gles',Path(__file__).with_name('render-kirov-gles.py'))
g=importlib.util.module_from_spec(spec);spec.loader.exec_module(g)
def render(root):
    parisSeat=os.environ.get('EKART_PARIS_SEAT_QA')=='1';seat=os.environ.get('EKART_RSX_SEAT_QA')=='1' or parisSeat;portrait=seat and os.environ.get('EKART_SEAT_PORTRAIT')=='1';W,H=(780,1688) if portrait else (1440,900);p=g.program(root)
    def u(name,*v):
        l=g.loc(p,name.encode())
        if l>=0:g.uf[len(v)](l,*v)
    resolve=g.generate(g.genFB);g.bindFB(0x8D40,resolve)
    color=g.texture(p,0,None,W,H);g.fbTex(0x8D40,0x8CE0,0x0DE1,color,0)
    assert g.fbStatus(0x8D40)==0x8CD5
    main=g.generate(g.genFB);g.bindFB(0x8D40,main)
    for attachment,fmt in [(0x8CE0,0x8058),(0x8D00,0x81A6)]:
        rb=g.generate(g.genRB);g.bindRB(0x8D41,rb);g.multistore(0x8D41,4,fmt,W,H);g.fbRB(0x8D40,attachment,0x8D41,rb)
    assert g.fbStatus(0x8D40)==0x8CD5
    n=g.I();g.getInt(0x80A9,C.byref(n));assert n.value==4
    scene=json.loads((root/'scene.json').read_text());route=scene['route'];shikana=scene.get('shikana',False);paris=scene.get('paris',False)
    g.texture(p,1,'pavement',scene['width'],scene['height'],(root/'atlas.bin').read_bytes())
    for unit,name,path,repeat,premul in [(2,'gravel','public/asphalt-01.jpg',True,False),(3,'decalAtlas','public/pki-decal-atlas.png' if paris else 'public/shikana-race-atlas.png' if shikana else 'public/sodi-rsx-decal-atlas.png',False,True),(4,'signAtlas','public/dam-sign-hd.png',False,False),(5,'rentalPrint','public/rental-suit-print.png',False,True)]:
        if g.loc(p,name.encode())>=0:
            w,h,data=g.data_png(path,premul);g.texture(p,unit,name,w,h,data,repeat,True)
    g.texture(p,0,'mirror',1,1,bytes(4))
    useAO=os.environ.get('EKART_RSX_AO')=='1'
    if useAO:
        w,h,data=g.data_png('public/rsx-kart-ao.png');g.texture(p,7,'kartAOVolume',w,h,data,False,False)
    buffers={}
    karts=os.environ.get('EKART_KART_QA')=='1';pkiFinish=paris and os.environ.get('EKART_PKI_FINISH_QA')=='1'
    rigs={}
    wheels=json.loads((root/'wheels.json').read_text()) if parisSeat else []
    for name in ['scene','roof','kart']+(['pkiNear'] if pkiFinish else [])+[q['name'] for q in wheels]+(['adult','sportEmpty','adultEmpty'] if karts else [])+([x+y for x in ['AdultSeat','SportSeat','TeenSeat'] for y in ['', 'Nose','OldNose']] if seat else []):
        raw=(root/(name+'.bin')).read_bytes();vb=g.generate(g.genBuf);g.bindBuf(0x8892,vb);a=C.create_string_buffer(raw);g.bufData(0x8892,len(raw),C.cast(a,g.P),0x88E4);buffers[name]=(vb,len(raw)//40)
        rig=root/(name+'.rig')
        if rig.exists():
            raw=rig.read_bytes();rb=g.generate(g.genBuf);g.bindBuf(0x8892,rb);a=C.create_string_buffer(raw);g.bufData(0x8892,len(raw),C.cast(a,g.P),0x88E4);rigs[name]=rb
    def draw(name):
        vb,n=buffers[name];g.bindBuf(0x8892,vb)
        for attr,size,off in [('p',3,0),('c',3,12),('normalIn',3,24),('coatIn',1,36)]:
            l=g.aloc(p,attr.encode())
            if l>=0:g.enableAttr(l);g.ptr(l,size,0x1406,0,40,g.P(off))
        k=g.aloc(p,b'rigKey')
        if k>=0:
            if name in rigs:g.bindBuf(0x8892,rigs[name]);g.enableAttr(k);g.ptr(k,1,0x1401,0,0,g.P(0))
            else:g.disableAttr(k);g.attrib1(k,0)
        g.draw(4,0,n)
    g.enable(0x0B71);g.clearColor(.09,.13,.20,1);u('screen',W,H);u('modern',0 if os.environ.get('EKART_CLASSIC_QA')=='1' else 1);u('film',1);u('rivalPos',-100,-100,1,0);u('tail',0)
    signs=os.environ.get('EKART_SIGN_QA')=='1'
    packqa=os.environ.get('EKART_PACK_SHADOW_QA')=='1'
    for j,i in enumerate(([scene['shots'][0]]*4+[scene['shots'][2]] if parisSeat else [0]*5) if seat else [scene['shots'][0]]*3+[scene['shots'][2]]*3 if pkiFinish else [0,0] if packqa else [0]*6 if karts else [0,0] if signs else scene['shots']):
        i%=len(route);kx,kz,L=route[i];a=route[(i-5)%len(route)];b=route[(i+5)%len(route)];hd=math.atan2(b[1]-a[1],b[0]-a[0]);co,si=math.cos(hd),math.sin(hd)
        X,Z,Y=kx-3.2*co,kz-3.2*si,L+1.68;pitch=.12
        if signs:
            if j==0:X,Z,Y=kx-4.0*co,kz-4.0*si,1.8;pitch=math.atan2(Y-3.01,4.0)
            else:X,Z,Y=14.5,46.,3.;hd=math.pi;pitch=math.atan2(Y-3.55,14.5-3.14)
        model='kart'
        pack=[]
        if packqa:
            poses=json.loads((root/'pack-grid.json').read_text())[['forward','reverse'][j]]
            player=poses[-1];kx,kz,L,hd=player['x'],player['z'],player['level'],player['a'];co,si=math.cos(hd),math.sin(hd)
            pack=poses[:-1];nearest=min(pack,key=lambda q:(q['x']-kx)**2+(q['z']-kz)**2)
            extras=[q for q in pack if q is not nearest]
            u('rivalPos',nearest['x'],nearest['z'],math.cos(nearest['a']),math.sin(nearest['a']))
            u('packShadowCount',len(extras) if os.environ.get('EKART_PACK_EXTRAS') in ('1','other-deck') else 0)
            for k,q in enumerate(extras):u('packShadow'+str(k),q['x'],q['z'],math.cos(q['a']),math.sin(q['a']))
            u('packShadowLevels',*[q['level']+ (3.0 if os.environ.get('EKART_PACK_EXTRAS')=='other-deck' else 0) for q in extras])
            X,Z,Y=kx-4.3*co,kz-4.3*si,L+3.45;tx=sum(q['x'] for q in poses)/6;tz=sum(q['z'] for q in poses)/6
            hd=math.atan2(tz-Z,tx-X);pitch=math.atan2(Y-L-.30,math.hypot(tx-X,tz-Z))
        if karts:
            # Front/side/rear three-quarter fixed views, and empty bucket.
            fx,fz,Yoff,model=[(1.95,-1.30,1.35,'kart'),(-.25,-2.36,1.40,'kart'),(-1.95,-1.30,1.48,'kart'),(1.95,-1.30,1.35,'adult'),(-1.70,-1.18,1.75,'sportEmpty'),(1.78,-1.25,1.70,'adultEmpty')][j]
            X,Z,Y=kx+fx*co-fz*si,kz+fx*si+fz*co,L+Yoff
            hd=math.atan2(kz-Z,kx-X);pitch=math.atan2(Y-L-.43,math.hypot(X-kx,Z-kz))
        if pkiFinish:
            model='pkiNear'
            fx,fz,Yoff=[(2.15,-1.45,1.32),(.10,-2.58,1.36),(-2.10,-1.50,1.43)][j%3]
            X,Z,Y=kx+fx*co-fz*si,kz+fx*si+fz*co,L+Yoff
            hd=math.atan2(kz-Z,kx-X);pitch=math.atan2(Y-L-.54,math.hypot(X-kx,Z-kz))
        if seat:
            model=['AdultSeat','AdultSeat','AdultSeat','AdultSeat','SportSeat'][j];X,Z,Y=kx-((.35 if portrait else .49) if parisSeat else .40)*co,kz-((.35 if portrait else .49) if parisSeat else .40)*si,L+((1.06 if portrait else .96) if parisSeat else 1.035 if shikana else .988);pitch=.105 if parisSeat else .08
        c,s=math.cos(pitch),math.sin(pitch);cc,ss=math.cos(hd),math.sin(hd)
        # Match chase projection or fixed architectural close-up of actual sign.
        zoom=(.82 if portrait else 1.31) if seat else 1.6;u('res',zoom/(W/H),zoom);u('eye',X,Y,Z);u('front',cc*c,-s,ss*c);u('right',-ss,0,cc);u('up',cc*s,c,ss*s)
        u('trackLevels',L,nearest['level'] if packqa else -100);u('contact',kx,kz,co,si)
        lights=sorted(scene['neon'],key=lambda v:(v[0]-kx)**2+(v[2]-kz)**2)
        for k,l in enumerate(lights[:2]):u('light'+str(k),l[0],l[1],l[2],l[4]);u('tint'+str(k),*l[3])
        g.bindFB(0x8D40,main);g.viewport(0,0,W,H);g.clear(0x4000|0x100);u('moving',0);u('vehicleAO',0);u('obj',0,0,0);u('rot',1,0);draw('scene');draw('roof')
        u('moving',1);u('obj',kx,L,kz);u('rot',co,si);u('vehicleDetail',0);u('vehicleAO',(2 if 'Empty' in model else 1) if useAO else 0)
        if seat:
            u('vehicleAO',0);u('rigMotion',0,0,0,0);draw(model+('OldNose' if j==0 else 'Nose'))
            if j: u('vehicleAO',1 if useAO else 0);u('rigMotion',(-.51 if j==2 else .51 if j==3 else 0)*1.64,0,0,0);draw(model)
        else:draw(model)
        if parisSeat:
            steer= -.51 if j==2 else .51 if j==3 else 0
            for q in wheels:
                pivot=q['pivot'];u('obj',kx+pivot[0]*co-pivot[2]*si,L+pivot[1],kz+pivot[0]*si+pivot[2]*co)
                u('rot',math.cos(hd+steer),math.sin(hd+steer));draw(q['name'])
        for q in pack:
            u('obj',q['x'],q['level'],q['z']);u('rot',math.cos(q['a']),math.sin(q['a']));draw('kart')
        g.bindFB(0x8CA8,main);g.bindFB(0x8CA9,resolve);g.blit(0,0,W,H,0,0,W,H,0x4000,0x2600);g.check('resolve')
        g.bindFB(0x8D40,resolve);raw=C.create_string_buffer(W*H*4);g.read(0,0,W,H,0x1908,0x1401,raw);g.check('read')
        Image.frombytes('RGBA',(W,H),raw.raw).transpose(Image.Transpose.FLIP_TOP_BOTTOM).convert('RGB').save(root/f'{"seat-portrait" if portrait else "seat" if seat else "pack" if packqa else "kart" if karts else "sign" if signs else "pki-close" if pkiFinish else "view"}{j}.png')
    print(root,'six kart close views' if karts else 'two actual sign views' if signs else 'five RSX seat views' if seat else 'six actual views',g.getString(0x1F01).decode(),flush=True)
for path in args:render(Path(path))
