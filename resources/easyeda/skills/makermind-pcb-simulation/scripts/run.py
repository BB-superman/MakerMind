"""Run only the networks and workloads selected in the stage plan."""
import hashlib
import json
import re
import os
from pathlib import Path
import subprocess
import sys
import time
import zipfile

root = Path(os.environ['MAKERMIND_PCB_TOOLS']).resolve()
sys.path.extend(str(root/p) for p in ['eext-paden-integration-HEAD/paden-service',
    'pcb-thermal-lab-HEAD','gerber2ems-HEAD/src'])
from board import Board, solve_path, np, sh
from analysis import crosscheck, thermal, transient, field_plot, buses


def pair_dimensions(board, cfg):
    rows=[]
    for plus,minus in cfg['pairs']:
        candidates=[]
        def traces(net):
            for t in board.data['Line']:
                if t['net']==net:
                    yield t, np.array([[t['startX'],t['startY']],[t['endX'],t['endY']]],float)
        for a,p in traces(plus):
            for b,q in traces(minus):
                if a['layer']!=b['layer'] or a['lineWidth']!=b['lineWidth']:
                    continue
                v=p[1]-p[0]
                if not np.linalg.norm(v):
                    continue
                normal=np.array([-v[1],v[0]])/np.linalg.norm(v)
                if abs((q[1]-q[0])@normal)>.01:
                    continue
                gap=abs((q[0]-p[0])@normal)-a['lineWidth']
                bounds=sorted((q-p[0])@(v/np.linalg.norm(v)))
                common=min(np.linalg.norm(v),bounds[1])-max(0,bounds[0])
                if common>0 and 2.5<=gap<=100:
                    candidates.append(dict(pair=plus+'/'+minus,width=a['lineWidth'],gap=gap,
                        length=common*.0254,height=cfg['height'],er=cfg['er'],copper=cfg['copper_um']))
        if candidates:
            rows.append(max(candidates,key=lambda r:r['length']))
    return rows


def gerber_check(archive,out):
    from gerber2ems.gerber_io import GerberFile
    info={}
    with zipfile.ZipFile(archive) as z:
        for suffix in ['.GTL','.GBL']:
            member,=[n for n in z.namelist() if n.upper().endswith(suffix)]
            path=out/('layer'+suffix)
            content=z.read(member).replace(b'G54D',b'D')
            path.write_bytes(re.sub(rb'G0([123])X', rb'G0\1*X', content))
            parsed=GerberFile(path)
            info[suffix]=dict(pads=len(parsed.pads),traces=len(parsed.traces))
    return info


def run(cfg,out):
    board=Board(cfg['snapshot'],cfg['gerber'])
    level=cfg['level']
    if level not in ('quick','standard','deep') or not 0<cfg['low']<=cfg['peak']:
        raise ValueError('检查强度和负载')
    rows=[]
    images=[]
    notes=[]
    checks={}
    def log(value):
        print(value,flush=True)
        notes.append(value)
    def image(name):
        images.append(name)
        notes.append(f'![{name}]({name})')
    paths=[[cfg['rail'],cfg['source'],cfg['sink']],[cfg['ground'],cfg['source'],cfg['sink']]]
    if level!='quick':
        paths.extend(cfg.get('extra',[]))
    log('## 供电路径')
    for index,(net,a,b) in enumerate(paths):
        def solve(step):
            return solve_path(board,net,a,b,step,cfg['thickness'],cfg['copper_um'],cfg['via_um'])
        step=.35 if level=='quick' else (.12 if index!=1 else .3)
        r,v,t=solve(step)
        row=dict(net=net,source=a,sink=b,ohms=r,step=step,vertices=len(v))
        rows.append(row)
        log(f"{net} · {a} 至 {b}，{r*1000:.3f} mΩ，低负载 {cfg['low']*r*1000:.3f} mV，峰值 {cfg['peak']*r*1000:.3f} mV。")
        if level=='deep':
            coarse=solve(step*1.5)[0]
            row['mesh_delta']=abs(coarse/r-1)
            log(f"网格 {step*1.5:.2f} → {step:.2f} mm，电阻相差 {row['mesh_delta']:.2%}。")
        name=f'path-{index}.png'
        field_plot(v,t,net,cfg['peak'],out/name)
        image(name)
    loop=rows[0]['ohms']+rows[1]['ohms']
    log(f"负载端供电回路峰值压降 {loop*cfg['peak']*1000:.3f} mV。按各端首个同网焊盘注入电流，孔按等效筒壁跨层，铜层图按峰值负载，电流密度色标截至第 99 百分位。")
    if level=='deep':
        checks['centre_ohms']=crosscheck(board,cfg,root)
        log(f"独立中心线模型正向压降 {checks['centre_ohms']*cfg['peak']*1000:.3f} mV。面模型另计实际焊盘和铜面扩展。")
    if level!='quick' and cfg.get('cap_uf'):
        checks['minimum']=transient(cfg,loop,os.environ['MAKERMIND_NGSPICE'],out)
        log(f"## 负载阶跃\n理想 {cfg['volts']} V 源，近端 {cfg['cap_uf']} µF、ESR {cfg['esr']} Ω，1 µs 上升沿，50 µs 脉宽。最低 {checks['minimum']:.5f} V。稳压器动态、走线电感与真实刷新电流待测。")
        image('wave.png')
    if level!='quick' and cfg.get('heaters'):
        result=thermal(board,cfg,out)
        checks['thermal']=result
        log(f"## 裸板热分析\n环境 {cfg['ambient']} °C，热源 "+'、'.join(f'{ref} {power*1000:g} mW' for ref,power,*_ in cfg['heaters'])+
            f"。板温最高 {result['peak']:.2f} °C，{cfg['sensor']} 附近 {result['sensor']:.2f} °C，能量平衡相对误差 {result['balance']:.2e}。铜面按 1 mm 网格折算覆盖率，板框弧段用弦近似，按自然散热假设估算。装配后需测传感器实际偏差。")
        image('thermal.png')
    if level!='quick' and cfg.get('buses'):
        checks['buses']=buses(board,cfg,os.environ['MAKERMIND_NGSPICE'],out)
        log('## 总线上升时间\n按走线总长度计铜阻，负载含布线电容，按 30% 至 70% 测量并解析复算。')
        for row in checks['buses']:
            log(f"{row['net']} · {row['mm']:.2f} mm，{row['pf']} pF 时 {row['ns']:.1f} ns。")
    if level!='quick' and cfg.get('pairs'):
        dims=pair_dimensions(board,cfg)
        proc=subprocess.run([os.environ['MAKERMIND_NODE'],Path(__file__).with_name('impedance.cjs'),root],
            input=json.dumps(dims),text=True,capture_output=True,check=True,timeout=20)
        checks['pairs']=json.loads(proc.stdout)
        log('## 差分阻抗预检\n取最长同宽平行段，介质厚度 '+str(cfg['height'])+' mil，Er '+str(cfg['er'])+'，阻焊按默认值估算。')
        for pair in checks['pairs']:
            value='超出训练范围，需板厂复核' if pair['extrapolation'] else f"{pair['ohms']:.1f} Ω"
            log(f"{pair['pair']} · 平行 {pair['length']:.2f} mm，宽 {pair['width']} mil，间隙 {pair['gap']:.2f} mil，{value}。")
        if len(dims)!=len(cfg['pairs']):
            log('部分线对缺少适用平行段。')
    if level=='deep' and cfg.get('pairs'):
        checks['gerber']=gerber_check(cfg['gerber'],out)
        log('两层 Gerber 已导入电磁前处理。')
    if level=='deep' and cfg.get('em_net'):
        from em import segment
        sim=segment(board,cfg,root/'em37/openEMS/openEMS.exe',out)
        checks['em']=sim
        log(f"## 局部电磁分析\n{sim['net']} · 取最长直线 {sim['length']:.2f} mm，宽 {sim['width']:.4f} mm。采用理想参考面、开路端和归一化高斯激励，比较两处探针。仅评估时间窗内的脉冲响应。")
        if 'Max. number of timesteps was reached' in (out/'em/solver.log').read_text(errors='replace'):
            log("计算到达时间步上限，尾波未收敛，暂不判定信号质量。")
        image('em.png')
    return dict(paths=rows,checks=checks,images=images,notes=notes)


if __name__=='__main__':
    start=time.monotonic()
    cfg=json.loads(Path(sys.argv[1]).read_text(encoding='utf-8-sig'))
    out=Path(sys.argv[2]).resolve()
    out.mkdir(exist_ok=False)
    def hashes():
        return {cfg[k]:hashlib.sha256(Path(cfg[k]).read_bytes()).hexdigest() for k in ('snapshot','gerber')}
    before=hashes()
    result=run(cfg,out)
    if before!=hashes():
        raise RuntimeError('工程文件已变化，请重新生成')
    intro=f"# PCB 仿真 · {cfg['snapshot']}\n\n板厚 {cfg['thickness']} mm，铜厚 {cfg['copper_um']} µm，孔铜 {cfg['via_um']} µm。低负载 {cfg['low']*1000:g} mA，峰值 {cfg['peak']*1000:g} mA。"
    report='\n\n'.join([intro,*result.pop('notes')])
    (out/'报告.md').write_text(report,encoding='utf8')
    result.update(inputs=before,plan=cfg,seconds=time.monotonic()-start)
    (out/'result.json').write_text(json.dumps(result,ensure_ascii=False,allow_nan=False,indent=2),encoding='utf8')
