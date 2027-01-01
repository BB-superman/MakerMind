import importlib.util
import math
import subprocess
from types import SimpleNamespace

import matplotlib
matplotlib.use('Agg')
import matplotlib.pyplot as plt
from matplotlib import font_manager
from pathlib import Path
import numpy as np
import shapely as sh
from board import MM, point

font=Path('C:/Windows/Fonts/msyh.ttc')
if font.exists():
    plt.rcParams['font.family']=font_manager.FontProperties(fname=font).get_name()


def field_plot(samples, faces, net, current, filename):
    x,y,resistance,layer = samples.T
    voltage = resistance*current
    xy = samples[faces,:2]
    gradient = np.linalg.solve(xy[:,1:]-xy[:,:1],
        (voltage[faces[:,1:]]-voltage[faces[:,:1]])[...,None])
    density = np.linalg.norm(gradient[:,:,0],axis=1)/1.724e-5
    fig, axes = plt.subplots(2,2,figsize=(11,6),layout='constrained')
    for col in range(2):
        mask = layer[faces[:,0]]==col+1
        if not mask.any():
            for ax in axes[:,col]:
                ax.axis('off')
            continue
        for row in range(2):
            ax = axes[row,col]
            ax.set_aspect('equal')
            ax.set_title(('顶层' if col==0 else '底层')+' · '+('压降 (mV)' if row==0 else '电流密度 (A/mm²)'))
            if row==0:
                chart=ax.tripcolor(x,y,faces[mask],voltage*1000,shading='gouraud',cmap='viridis',vmin=0,vmax=voltage.max()*1000)
            else:
                chart=ax.tripcolor(x,y,faces[mask],facecolors=density[mask],cmap='inferno',vmin=0,vmax=np.percentile(density,99))
            fig.colorbar(chart,ax=ax,shrink=.8)
    fig.suptitle(f'{net}   /   {current*1000:g} mA   /   坐标 mm   /   电流密度色标上限取第 99 百分位')
    fig.savefig(filename,dpi=140)
    plt.close(fig)


def crosscheck(board, cfg, root):
    # Independent centre-line conductance graph with explicit via barrels.
    spec = importlib.util.spec_from_file_location('kipida_solver',root/'KiPIDA-HEAD/solver.py')
    solver = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(solver)
    net = cfg['rail']
    edges = []
    nodes = set()
    for line in board.data['Line']:
        if line['net']!=net:
            continue
        a = (line['layer'],line['startX'],line['startY'])
        b = (line['layer'],line['endX'],line['endY'])
        length = math.dist(a,b)
        if length:
            edges.append((a,b,cfg['copper_um']*line['lineWidth']/length/.01724))
            nodes.update([a,b])
    for v in board.vias:
        a,b = [(i,v['x'],v['y']) for i in (1,2)]
        if v['net']==net and a in nodes and b in nodes:
            edges.append((a,b,math.pi*v['holeDiameter']*MM*cfg['via_um']/cfg['thickness']/.01724))
    def endpoint(ref):
        pad=board.terminal(ref,net)
        origin=(pad['x'],pad['y'])
        node=min((n for n in nodes if n[0]==pad['layer']),key=lambda n:math.dist(origin,n[1:]))
        if math.dist(origin,node[1:])>min(pad['pad'][1:3])/2:
            raise ValueError('端口与线段不匹配')
        return node
    ids = {n:i for i,n in enumerate(sorted(nodes))}
    mesh=SimpleNamespace(nodes=list(ids.values()),edges=[(ids[a],ids[b],g) for a,b,g in edges])
    sink=ids[endpoint(cfg['sink'])]
    result=solver.Solver().solve(mesh,[dict(node_id=ids[endpoint(cfg['source'])],voltage=0.)],
                                 [dict(node_id=sink,current=1.)])
    if not math.isfinite(result[sink]) or result[sink]>=0:
        raise ValueError('中心线网络存在断点')
    return -result[sink]


def transient(cfg, resistance, spice, out):
    netlist = f"""MakerMind load step
Vrail reg 0 {cfg['volts']}
Rpath reg load {resistance}
Resr load cap {cfg['esr']}
Cdec cap 0 {cfg['cap_uf']}u
Iload load 0 PULSE({cfg['low']} {cfg['peak']} 10u 1u 1u 50u 100u)
.control
tran 0.1u 100u
set numdgt=12
wrdata wave.dat v(load)
quit
.endc
.end
"""
    (out/'load.cir').write_text(netlist,encoding='ascii')
    subprocess.run([spice,'-b','-o','spice.log','load.cir'],cwd=out,check=True,timeout=25,stdout=subprocess.DEVNULL)
    wave = np.loadtxt(out/'wave.dat')
    if not np.isfinite(wave).all() or wave[-1,0]<99e-6:
        raise ValueError('瞬态数据不完整')
    fig,ax=plt.subplots(figsize=(8,3),layout='constrained')
    ax.plot(wave[:,0]*1e6,wave[:,1])
    ax.set(xlabel='时间 (µs)',ylabel='负载电压 (V)',title='负载阶跃 · 理想电源、供电回路与近端电容')
    ax.ticklabel_format(useOffset=False)
    fig.savefig(out/'wave.png',dpi=130)
    plt.close(fig)
    return float(wave[:,1].min())


def thermal(board,cfg,out):
    from pcbthermal.model import problem_from_dict
    from pcbthermal.fvm import solve_steady
    # Approximate the machined edge by chords between arc endpoints.
    outline, = [p['polygon']['polygon'] for p in board.data['Polyline'] if p['layer']==11]
    coords=[]
    i=0
    while i<len(outline):
        if outline[i]=='ARC':
            i+=2
        elif outline[i]=='L':
            i+=1
        coords.append((outline[i]*MM,outline[i+1]*MM))
        i+=2
    boundary=sh.Polygon(coords)
    x0,y0,x1,y1=boundary.bounds
    def local(p):
        return [p['x']*MM-x0,p['y']*MM-y0]
    def rect(x,y,w,h):
        return [[x,y],[x+w,y],[x+w,y+h],[x,y+h]]
    heaters=[]
    for ref, watts, w,h in cfg['heaters']:
        x,y=local(board.parts[ref])
        heaters.append(dict(name=ref,layer=board.parts[ref]['layer'],power_w=watts,
                            polygon_mm=rect(x-w/2,y-h/2,w,h)))
    zones=[]
    for i,layer in enumerate(board.layers,1):
        for x in np.arange(x0,x1,1.):
            for y in np.arange(y0,y1,1.):
                w,h=min(1,x1-x),min(1,y1-y)
                area=layer.intersection(sh.box(x,y,x+w,y+h)).area
                if area>1e-6:
                    zones.append(dict(layer=i,polygon_mm=rect(x-x0,y-y0,w,h),fill=min(1,area/w/h)))
    vias=[dict(x_mm=local(v)[0],y_mm=local(v)[1],diameter_mm=v['holeDiameter']*MM) for v in board.vias]
    model=problem_from_dict(dict(board=dict(width_mm=x1-x0,height_mm=y1-y0,layers=2,
        outline_mm=[[x-x0,y-y0] for x,y in coords[:-1]],ambient_c=cfg['ambient'],
        thickness_mm=cfg['thickness'],copper_thickness_mm=cfg['copper_um']/1000,
        via_plating_mm=cfg['via_um']/1000),heaters=heaters,zones=zones,vias=vias))
    result=solve_steady(model,cell_mm=.6)
    if abs(result.balance_error)>1e-4 or not result.power_out:
        raise ValueError('热平衡检查失败')
    xs,ys=result.coords()
    sensor=board.parts[cfg['sensor']]
    x,y=local(sensor)
    field=result.T[sensor['layer']-1]
    t=field[np.argmin(abs(ys*1000-y)),np.argmin(abs(xs*1000-x))]
    fig,ax=plt.subplots(figsize=(8,5),layout='constrained')
    im=ax.imshow(field,origin='lower',extent=(x0,x1,y0,y1),cmap='inferno')
    for ref in [cfg['sensor']]+[a[0] for a in cfg['heaters']]:
        p=point(board.parts[ref])
        ax.scatter(p.x,p.y,color='cyan',s=14)
        ax.text(p.x+.4,p.y+.4,ref,color='cyan',bbox=dict(facecolor='black',alpha=.6))
    ax.set_title(f"裸板稳态温度估算   /   {result.power_in*1000:.0f} mW   /   环境 {result.ambient:g} °C")
    fig.colorbar(im,ax=ax,label='°C')
    fig.savefig(out/'thermal.png',dpi=140)
    plt.close(fig)
    return dict(sensor=float(t),peak=result.t_max,balance=result.balance_error,warnings=result.warnings)


def buses(board,cfg,spice,out):
    rows=[]
    for net,ref,ohms,loads in cfg['buses']:
        for terminal in (net,cfg['rail']):
            board.terminal(ref,terminal)
        lines=[t for t in board.data['Line'] if t['net']==net]
        if not lines:
            raise ValueError('总线走线缺失')
        lengths=[math.hypot(t['startX']-t['endX'],t['startY']-t['endY']) for t in lines]
        series=sum(l/t['lineWidth'] for l,t in zip(lengths,lines))*.01724/cfg['copper_um']
        for pf in loads:
            # The load includes trace capacitance. All branches in series bound copper loss.
            rise=ohms*pf*1e-12
            circuit=f"""MakerMind bus RC
V1 rail 0 {cfg['volts']}
R1 rail out {ohms+series}
C1 out 0 {pf}p ic=0
.control
tran {rise/100} {rise*5} uic
set numdgt=12
wrdata bus.dat v(out)
quit
.endc
.end
"""
            stem='bus-'+str(len(rows))
            (out/(stem+'.cir')).write_text(circuit.replace('bus.dat',stem+'.dat'),encoding='ascii')
            subprocess.run([spice,'-b','-o',stem+'.log',stem+'.cir'],cwd=out,timeout=20,check=True,stdout=subprocess.DEVNULL)
            data=np.loadtxt(out/(stem+'.dat'))
            t=np.interp(np.array([.3,.7])*cfg['volts'],data[:,1],data[:,0])
            measured=t[1]-t[0]
            if abs(measured/(math.log(7/3)*(ohms+series)*pf*1e-12)-1)>.001:
                raise ValueError('总线上升时间复核失败')
            rows.append(dict(net=net,mm=sum(lengths)*MM,pf=pf,ns=measured*1e9))
    return rows
