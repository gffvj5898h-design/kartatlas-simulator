#!/usr/bin/env python3
'''Directional irradiance field for the existing Kirov neon/ceiling fixtures.
Static CPU precomputation, six axis directions, 8 vertical slices, .75m cells.
Approximate area-light visibility by modeled pillar cores, not measured photometry.'''
import json,sys,hashlib,time
from pathlib import Path
import numpy as np
from PIL import Image
p=Path(sys.argv[1]);out=Path(sys.argv[2]);scene=json.loads(p.read_bytes());W,H,L=64,128,8
X,Z=np.meshgrid(-4+(np.arange(W)+.5)*.75,-4+(np.arange(H)+.5)*.75)
xz=np.stack([X.ravel(),Z.ravel()],1);posts=np.array([i[:2] for i in scene['pillars']],dtype=np.float64)
# Existing neon sample points, power relative to existing simulated fixtures.
lights=[(np.array([x,y,z]),np.array(rgb)**1.7,power*.46,5.8) for x,y,z,rgb,power in scene['neon']]
for x,z in scene['luminaires']:
 for off in (-.92,0,.92):lights.append((np.array([x+off,4.326,z]),np.array([1.,.985,.949])**1.7,.45,7.8))
# Approximate fixture directional response. Downward white diffusers already have
# real x/z positions; colored tubes are not point stars. Sample their existing list.
arr=np.zeros((1024,512,4),dtype=np.uint8)
axis=np.array([[1,0,0],[-1,0,0],[0,1,0],[0,-1,0],[0,0,1],[0,0,-1]],dtype=np.float64)
for li,y in enumerate(np.linspace(.05,4.85,L)):
 points=np.column_stack([xz[:,0],np.full(len(xz),y),xz[:,1]]);field=np.zeros((len(points),6,3),float)
 # AO approximates small-scale contact with actual columns, soffit beam and wall boundaries.
 postDist=np.sqrt(((xz[:,None,:]-posts[None,:,:])**2).sum(2)).min(1)
 wallDist=np.minimum.reduce([abs(xz[:,0]+2),abs(xz[:,0]-39),abs(xz[:,1]+2),abs(xz[:,1]-80)])
 ao=np.clip(1.-.30*np.exp(-np.maximum(0,postDist-.32)/.70)-.20*np.exp(-wallDist/.66)-.13*np.exp(-abs(y)/.25),.52,1.)
 for pos,rgb,power,radius in lights:
  # Only nearby cells are processed; no expensive per-frame loops.
  delta=pos-points;dist2=(delta**2).sum(1);where=np.flatnonzero(dist2<radius*radius)
  if not len(where):continue
  q=points[where];d=delta[where];dist=np.sqrt(dist2[where]);direction=d/np.maximum(dist[:,None],.12)
  dxy=d[:,[0,2]];s=q[:,[0,2]];length=np.linalg.norm(dxy,axis=1);unit=dxy/np.maximum(.05,length[:,None]);
  # Soft shadow from the actual pillar cores; skip endpoints inside the small
  # emitter/receiver shells (volume interpolation crosses the surface).
  diff=posts[None,:,:]-s[:,None,:];along=(diff*unit[:,None,:]).sum(2);perp=np.abs(diff[:,:,0]*unit[:,None,1]-diff[:,:,1]*unit[:,None,0]);
  valid=(along>.43)&(along<length[:,None]-.43);pen=.10+.014*np.minimum(length[:,None],np.maximum(along,0));shadow=np.clip((.31+pen-perp)/(2*pen),0,1)*valid
  vis=1.-.88*(shadow*shadow*(3.-2.*shadow)).max(1)
  f=(1.-dist*dist/(radius*radius))**2*power/(dist*dist+.25)*vis
  # A tube point sample illuminates local receiving faces by the cosine term.
  fdir=np.maximum(0,direction@axis.T)*f[:,None]
  field[where]+=fdir[:,:,None]*rgb[None,None,:]
 enc=np.sqrt(np.clip(field*.82,0,1))
 # Each tile is 64 x 128; axes are rows, vertical y slices columns, no mipmap.
 for ai in range(6):
  rgb=np.clip(enc[:,ai],0,1).reshape(H,W,3);A=np.round(ao.reshape(H,W)*255).astype('uint8');arr[ai*H:(ai+1)*H,li*W:(li+1)*W,:3]=np.round(rgb*255).astype('uint8');arr[ai*H:(ai+1)*H,li*W:(li+1)*W,3]=A
 print('slice',li,'y',round(y,3),'field p50/90/99',np.percentile(enc,[50,90,99]).round(3).tolist(),flush=True)
Image.fromarray(arr).save(out,optimize=True);print(out.name,out.stat().st_size,hashlib.sha256(out.read_bytes()).hexdigest())
