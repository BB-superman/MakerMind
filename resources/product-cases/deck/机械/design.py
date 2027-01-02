import cadquery as cq,json,itertools,os,struct,collections
from pathlib import Path
os.chdir(Path(__file__).parent)
W=cq.Workplane
def B(x,y,z,w,d,h,r=0):
 a=W().box(w,d,h,centered=(True,True,False))
 return (a.edges('|Z').fillet(r) if r else a).translate((x,y,z))
def C(x,y,z,r,h):return W().circle(r).extrude(h).translate((x,y,z))
holes=[(4,4),(86,4),(4,65),(86,81)]
keys=list(itertools.product([25.95,45,64.05],[12,31.05]))
A=cq.Assembly(name='MakerDeck');P={}
def add(n,a,c='454851'):
 P[n]=a.val();A.add(a,name=n,color=cq.Color(*[int(c[i:i+2],16)/255 for i in (0,2,4)]))
def shell(z,h):return B(45,45.5,z,96,97,h,7).cut(B(45,45.5,-11.4,92,93,24,2))
base=shell(-13.6,19.2).edges('<Z').chamfer(1.6)
lid=shell(5.6,9).edges('>Z').fillet(1.8)
portY=77.294
portZ=3.25
def aperture(x,length,w,h,r):
 return W('YZ',origin=(x,portY,portZ)).rect(w,h).extrude(length).edges('|X').fillet(r)
usb=aperture(-4,5,9.55,3.90,1.24)
base=base.cut(usb).cut(B(92,36,1.45,6,6.6,2.4))
seat=aperture(-4,2.45,16,9,2)
base=base.cut(seat)
lid=lid.cut(seat)
jack=cq.importers.importStep('Port.step').val()
add('LeftPort',W().newObject([jack]),'BCC2CA')
# fork open toward switch. Outside finger pad is the printing base
slide=B(91.2,36.85,1.8,4.0,4,1.7).cut(B(89.85,36.85,1.4,2.1,1.7,2.5))
slide=slide.union(B(94,36.85,.5,1.6,9.6,4.3,.55))
add('Slider',slide,'E9874C')
lid=lid.cut(B(45,21.525,4,59.6,40.6,15,3.2)).cut(B(45,55,10,25,15,8,1.5))
for x in (12,78):lid=lid.cut(C(x,54.25,5,6.5,12))
for x in range(46,71,4):base=base.cut(B(x,93,1,1.8,5,6,.85))
panel=B(45,55,14.6,88,23,.45,11.4).cut(B(45,55,14,25,15,2,2))
for x in (12,78):panel=panel.cut(C(x,54.25,14,6.6,2))
add('Fascia',panel,'101419')
for x in (12,78):add('Trim'+str(x),C(x,54.25,15.05,10,.12).cut(C(x,54.25,15,9.45,1)),'C49969')
board=B(45,42.5,0,90,85,1.6).cut(jack)
for i,(x,y) in enumerate(holes):
 base=base.union(C(x,y,-11.4,2.65,11.4)).cut(C(x,y,-15,1.25,16)).cut(C(x,y,-15,2.55,3.5))
 lid=lid.union(C(x,y,1.6,2.65,11.2)).cut(C(x,y,0,.85,11))
 board=board.cut(C(x,y,-1,1.2,4))
 add('M2_'+str(i),C(x,y,-11.5,.81,20).union(C(x,y,-13.1,2,1.6)).cut(B(x,y,-13.2,3,.6,.7)),'171B21')
for x in (18,72):base=base.union(B(x,32,-11.4,1.6,36,7.6,.6))
for y in (11,53):base=base.union(B(43,y,-11.4,47,1.6,7.6,.6))
add('Cell',B(45,32,-11,50,38,6,2),'91A1B0')
add('Insulator',B(45,32,-3.8,56,44,.6,2),'D8DFDF')
plate=B(45,21.525,5.1,58,39,1.5,2)
for i,(x,y) in enumerate(keys):
 plate=plate.cut(B(x,y,4,14.2,14.2,4))
 add('Switch'+str(i),B(x,y,2.2,13.8,13.8,9,.5),'475363')
 cap=B(x,y,11.2,18,18,9.2,3.2).edges('>Z').fillet(2.6)
 add('Key'+str(i),cap,'E9874C' if i==4 else 'E6E0D6')
for i,x in enumerate((12,78)):
 add('Encoder'+str(i),B(x,54.25,1.6,12.6,12,4.5).union(C(x,54.25,6.1,4,8)).union(C(x,54.25,14.1,3,12)),'808994')
 add('Dial'+str(i),C(x,54.25,16.6,9,12).edges('>Z').chamfer(.65).cut(C(x,54.25,16,3.15,10.6)),'ABA59C')
 add('Index'+str(i),B(x,60,28.6,.85,4,.1,.35),'17232C')
add('Display',B(45,55,10.6,27,26,1.6,1),'101A24')
add('Glass',B(45,55,12.2,23,13,.35,1),'13232C')
add('Module',B(29,78.3,1.6,18,25.5,3.12),'ADB4BC')
add('PCB',board,'191B20')
# Official MakerMind artwork, SVG viewBox 12 28 75 44
paths=[[(12,72),(40,28),(56,28),(28,72)],[(36,72),(64,28),(80,28),(52,72)],[(65.727,63),(80,40.571),(87,72),(76,72),(74,63)]]
def imprint(body,y,z,size,flip):
 for poly in paths:
  pts=[(45+(x-49.5)*size/75,y+flip*(v-50)*size/75) for x,v in poly]
  body=body.cut(W().polyline(pts).close().extrude(.6).translate((0,0,z)))
 return body
base=imprint(base,45.5,-13.8,28,1)
lid=imprint(lid,78,14.2,12,-1)
foot=B(0,0,-15.3,24,10,1.6,3)
for i in range(-3,4):
 x=i*2.8
 pts=[(x-1.6,-4),(x+.5,0),(x-1.6,4),(x-.5,4),(x+1.6,0),(x-.5,-4)]
 foot=foot.cut(W().polyline(pts).close().extrude(.7).translate((0,0,-15.5)))
for i,(x,y) in enumerate([(21,7),(69,7),(21,84),(69,84)]):
 a=foot.translate((x,y,0))
 if i>=2:a=a.rotate((x,y,0),(x,y,1),180)
 add('Grip'+str(i),a,'444851')
 add('Tape'+str(i),B(x,y,-13.7,23.6,9.6,.1,2.9),'17191E')

add('Tray',base,'21232A');add('Cover',lid);add('Plate',plate,'566272')
if __name__=='__main__':
 for n in ['Tray','Cover','Plate','Slider']:
  a=P[n]
  if n=='Slider':a=a.rotate((0,0,0),(0,1,0),90)
  if n=='Cover':a=a.rotate((0,0,0),(1,0,0),180)
  a=a.translate((0,0,-a.BoundingBox().zmin))
  a.exportStl(n+'.stl',.02,.1)
 grips=cq.Compound.makeCompound([P['Grip'+str(i)] for i in range(4)])
 grips.rotate((0,0,0),(1,0,0),180).translate((0,0,-13.7)).exportStl('Grips.stl',.02,.1)
 jack.exportStep('Left.step')
 A.save('Mini.step')
 print('exported',flush=True)