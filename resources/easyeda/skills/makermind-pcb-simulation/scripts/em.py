"""Local straight segment, ideal return plane. Normalized pulse probes only."""
import subprocess
from xml.etree import ElementTree as xml
import math
import numpy as np
import matplotlib.pyplot as plt
from board import MM


def segment(board,cfg,exe,out):
    name=cfg['em_net']
    def length(t):
        return math.hypot(t['startX']-t['endX'],t['startY']-t['endY'])*MM
    trace=max((t for t in board.data['Line'] if t['net']==name),key=length)
    width=trace['lineWidth']*MM
    span=length(trace)
    h=cfg['height']*MM
    if not .5<span<100 or not .05<=width<=2 or not .04<=h<=3:
        raise ValueError('检查电磁建模参数')
    case=out/'em'
    case.mkdir(exist_ok=True)
    sub=xml.SubElement
    doc=xml.Element('openEMS')
    fd=sub(doc,'FDTD',NumberOfTimesteps='12000',endCriteria='1e-5')
    sub(fd,'Excitation',Type='0',f0='0',fc='6000000000')
    sub(fd,'BoundaryCond',**{axis+end:'MUR' for axis in 'xyz' for end in ('min','max')})
    cs=sub(doc,'ContinuousStructure',CoordSystem='0')
    grid=sub(cs,'RectilinearGrid',DeltaUnit='0.001',CoordSystem='0')
    for key,values in [('X',np.linspace(-3,span+3,101)),('Y',np.r_[np.linspace(-4,-width/2,20),0,np.linspace(width/2,4,20)]),
                       ('Z',np.r_[np.linspace(-2,0,11),np.linspace(0,h,13)[1:],np.linspace(h,h+3,16)[1:]])]:
        sub(grid,key+'Lines').text=','.join(f'{x:.10g}' for x in values)
    props=sub(cs,'Properties')
    def box(tag,label,a,b,priority,**kw):
        item=sub(props,tag,Name=label,**kw)
        shape=sub(sub(item,'Primitives'),'Box',Priority=str(priority))
        for key,pt in [('P1',a),('P2',b)]:
            sub(shape,key,**dict(zip('XYZ',map(str,pt))))
        return item
    substrate=box('Material','FR4',(-3,-4,0),(span+3,4,h),1)
    sub(substrate,'Property',Epsilon=str(cfg['er']))
    box('Metal','return',(-3,-4,0),(span+3,4,0),5)
    box('Metal','signal',(0,-width/2,h),(span,width/2,h),5)
    box('Excitation','drive',(-.09,-.05,0),(.09,.05,h),10,Type='0',Excite='0,0,1')
    for label,x in [('near',span*.2),('far',span*.9)]:
        box('ProbeBox',label,(x,0,0),(x,0,h),0,Type='0',Weight='1')
    xml.ElementTree(doc).write(case/'segment.xml',encoding='utf-8',xml_declaration=True)
    with (case/'solver.log').open('wb') as log:
        subprocess.run([exe,'segment.xml','--numThreads=2'],cwd=case,timeout=100,check=True,
                       stdout=log,stderr=subprocess.STDOUT)
    fig,ax=plt.subplots(figsize=(8,3),layout='constrained')
    for label in ['near','far']:
        data=np.loadtxt(case/label,comments='%')
        if len(data)<25 or not np.isfinite(data).all() or not np.max(abs(data[:,1]))>0:
            raise ValueError('电磁探针无有效响应')
        ax.plot(data[:,0]*1e12,data[:,1]*1000,label=label)
    ax.set(title=f'{name} · {span:.2f} mm · 局部开路线段 / 理想地平面',xlabel='时间 (ps)',ylabel='探针 (mV)')
    ax.legend()
    fig.savefig(out/'em.png',dpi=130)
    plt.close(fig)
    return dict(net=name,length=span,width=width,layer=trace['layer'],samples=len(data))
