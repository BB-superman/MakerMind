from pathlib import Path
import os
import cadquery as cq
os.chdir(Path(__file__).parent)
def box(x,y,z,w,h,t,r=0):
    part=cq.Workplane().box(w,h,t,centered=(True,True,False))
    if r:
        part=part.edges('|Z').fillet(r)
    return part.translate((x,y,z))
def pin(x,y,z,r,h):
    return cq.Workplane().circle(r).extrude(h).translate((x,y,z))
assembly=cq.Assembly(name='DewAir')
def add(name,part,color,printable=False):
    shape=part.val()
    assert shape.isValid() and shape.Volume()>0,name
    assembly.add(part,name=name,color=cq.Color(*{'ivory':(.96,.93,.84),'silver':(.7,.73,.75),'seagreen':(.1,.4,.3),'slategray':(.28,.32,.36),'coral':(.96,.43,.22),'dimgray':(.18,.2,.21)}[color]))
    if printable:
        assert len(part.solids().vals())==1,name
        if name=='Face':
            shape=shape.rotate((0,0,0),(1,0,0),180)
        elif name=='Stand':
            shape=shape.rotate((0,0,0),(1,0,0),75)
        elif name.startswith('Button'):
            shape=shape.rotate((0,0,0),(0,1,0),90)
        shape.translate((0,0,-shape.BoundingBox().zmin)).exportStl(name+'.stl',.03,.12)
board=cq.importers.importStep('Board.step')
add('PCBA',board,'seagreen')
# Board coordinates relative to the original JLC assembly.
def shell(z,t):
    return box(48,7,z,112,82,t,7)
tray=shell(-14,32).cut(box(48,7,-11.8,108,78,32,5))
tray=tray.cut(box(100,18.415,0,12,11,6.8,1))
for i in range(6):
    tray=tray.cut(box(-7,3+i*2.8,-3,6,1.4,11))
    tray=tray.cut(box(8+i*2.4,-8.9,-16,1.2,9,6))
# Edge rails, battery pocket and four lid screw bosses.
for y in [-19.8,29.2]:
    for x in [10,83]:
        tray=tray.union(box(x,y,-11.8,7,3.4,11.8))
for x in [-1,97.65]:
    tray=tray.union(box(x,0,-11.8,1.7,8,13.4))
for x in [19,77]:
    tray=tray.union(box(x,8,-11.8,1.6,38,5))
for y in [-20,32]:
    tray=tray.union(box(48,y,-11.8,54,1.6,5))
# Adafruit 4694. Dimensions derived from Adafruit's Eagle board.
display=cq.Assembly(name='Adafruit4694')
carrier=box(48,7,14,63.5,55.88,1.6,2.54)
# Cable notch on the bottom edge.
carrier=carrier.cut(box(48,-21,13,50.8,8.516,4,1.77))
mounts=[(x,y) for x in (18.79,77.21) for y in (-18.4,32.4)]
for x,y in mounts:
    carrier=carrier.cut(pin(x,y,13,1.25,4))
for i in range(9):
    x=58.16-2.54*i
    carrier=carrier.cut(pin(x,32.4,13,.5,4))
    pad=pin(x,32.4,15.6,.889,.035).cut(pin(x,32.4,15,.5,2))
    display.add(pad,name='JP1_'+str(i+1),color=cq.Color(.94,.73,.25))
display.add(carrier,name='Breakout',color=cq.Color(.07,.12,.15))
glass=box(48,7.35,15.6,62.8,43,1.4,.35)
display.add(glass,name='LCD',color=cq.Color(.18,.2,.21))
display.add(box(48,7.35,17,58.8,35.3,.05),name='ActiveArea',color=cq.Color(.65,.69,.65))
display.add(box(48,-10,11.9,10,4.4,2.1),name='ZIF',color=cq.Color(.85,.85,.8))
display.save('Adafruit-4694.step')
assembly.add(display)
# GlobTek Rev G maximum pack size. Standalone model has straight leads.
def battery(straight):
    pack=cq.Assembly(name='BL1200P4054481S1PCAC')
    pack.add(box(45.5,6,-11.4,49,48.5,4.1,1.1),name='Pouch',color=cq.Color(.72,.74,.76))
    pack.add(box(72.5,6,-11.4,5,48.5,4.1,.6),name='PCM',color=cq.Color(.82,.55,.19))
    for index,color in enumerate(((.9,.08,.04),(.06,.06,.06),(.95,.76,.07))):
        wire=cq.Workplane('YZ',origin=(75,-16.8+index*1.5,-9.35)).circle(.42).extrude(102 if straight else 10)
        pack.add(wire,name=['BAT','GND','NTC'][index],color=cq.Color(*color))
    return pack
battery(True).save('GlobTek-BL1200P4054481S1PCAC.step')
assembly.add(battery(False))
lid=shell(18,2.4).cut(box(48,7.35,17,60,36.5,5,.5))
for x,y in mounts:
    lid=lid.union(pin(x,y,15.6,2.3,2.4)).cut(pin(x,y,15,.85,4))
for x in [-2,98]:
    for y in [-22,36]:
        tray=tray.union(pin(x,y,-11.8,3,29.8)).cut(pin(x,y,8,1.1,12))
        lid=lid.cut(pin(x,y,17,1.4,5)).cut(pin(x,y,19,2.6,3))
for i,(x,y) in enumerate([(49.022,22.86),(30.48,-13.97),(42.418,-13.97),(54.356,-13.97)]):
    # Offset openings from display glass with a cantilever.
    end=40 if i==0 else -27
    # Slide the keyed plunger into the guide from the inside before closing.
    width=15 if i==0 else 6
    guide=box(x,end,11.5,width+3.2,8.2,6.6,1.9)
    opening=box(x,end,11.4,width+.5,5.5,10,1.05)
    lid=lid.union(guide).cut(opening)
    stem=box(x,end,10,width,5,12,.8)
    flange=box(x,end,9,width+2.4,7,2.5,1.4)
    key=stem.union(flange).union(box(x,(y+end)/2,8,5,abs(y-end)+4,1.5,1))
    key=key.union(pin(x,y,3.55,1.6,5))
    # Opposed rests under the flange leave 0.50 mm of axial travel.
    for side in (-1,1):
        tray=tray.union(box(x+side*(width/2+.4),end,-11.8,1.4,5,20.3,.3))
    add('Button'+str(i),key,'coral',True)
add('Tray',tray,'ivory',True)
add('Face',lid,'ivory',True)
stand=box(48,4,0,86,72,3,3)
for x in (12,84):
    cheek=cq.Workplane('YZ',origin=(x,0,0)).polyline([(-19,2),(30,2),(30,41),(15,41),(4.55,2)]).close().extrude(4)
    stand=stand.union(cheek).union(box(x+2,-31,2,4,3,7))
add('Stand',stand.translate((0,0,-41.13)).rotate((0,0,0),(1,0,0),-75),'slategray',True)
assembly.save('DewAir.step')
print('Exported',len(assembly.objects))
for name,part in [('carrier',carrier),('glass',glass),('cell',box(48,6,-11.4,54,48.5,4.1)),('connector',box(48,-10,11.9,10,4.4,2.1))]:
    for other,shape in [('face',lid),('tray',tray),('board',board)]:
        overlap=0
        for solid in shape.solids().vals():
            b=solid.BoundingBox()
            c=part.val().BoundingBox()
            if b.zmax<=c.zmin or b.zmin>=c.zmax:continue
            overlap+=solid.intersect(part.val()).Volume()
        print(name,other,round(overlap,4))
