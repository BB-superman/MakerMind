import {supplyModel} from './planner.mjs'
import {readFileSync,existsSync} from 'node:fs'
import {join} from 'node:path'
import {execFile} from 'node:child_process'
import {promisify} from 'node:util'
import {rank} from './copilot/search.mjs'

export async function extend(rows, plan, jobs) {
  const {supply=[],edges=[],temperature=false,tolerance=false}=plan
  if(!Array.isArray(supply) || !Array.isArray(edges) || typeof temperature!=='boolean' ||
     typeof tolerance!=='boolean') throw Error('请检查仿真范围')
  const parts=rows.filter(row=>/^[UDQ]\d+$/i.test(row.props.Designator))
  const lookup=[]
  let version
  let config
  if(supply.length || tolerance){
    const root=[process.env.MAKERMIND_SPICE_TOOLS,
      join(import.meta.dirname,"../../../engineering-tools/P7libs"),
      join(import.meta.dirname,'../../../../../../P7libs'),
      join(import.meta.dirname,'../../../../../local-data/P7libs')]
      .find(p=>p&&existsSync(join(p,'tools.json')))
    if(!root) throw Error('请配置本地仿真工具目录')
    config={tools:root,python:join(root,'../python/python.exe'),...JSON.parse(readFileSync(join(root,'tools.json'),'utf8'))}
  }
  const rc = jobs.filter(job=>job.kind==='rc')
  if(tolerance && !rc.length) throw Error('容差分析需要指定 RC 网络')
  if(tolerance) {
    const pairs = rc.map(({r,c})=>[r,c])
    const {stdout}=await promisify(execFile)(config.python, ['-P',join(import.meta.dirname,'corners.py'),
      config.tools,JSON.stringify(pairs)],{windowsHide:true,timeout:60000})
    const results=JSON.parse(stdout)
    for(const [i,job] of rc.entries()){
      const {rise,quantiles,factors}=results[i]
      if(Math.abs(rise/job.expected-1)>1e-6) throw Error('Lcapy 传递函数与 RC 参数不符')
      job.stats='容差抽样 1000 次，P5 / P50 / P95 为 '+quantiles.map(x=>(1000*x).toFixed(3)).join(' / ')+' ms'
      for(const f of factors){
        if(f===1) continue
        const r=job.r*(f<1 ? .99 : 1.01)
        const c=job.c*f
        jobs.push({...job,r,c,label:f<1?'快速角':'慢速角',stop:5*r*c,expected:r*c*Math.log(7/3),
          model:'R ±1%、C ±20% 极限组合',circuit:[job.circuit[0],'R1 in out '+r,'C1 out 0 '+c+' IC=0']})
      }
    }
  }
  const {rail,ground,volts}=plan
  const storage=jobs.at(-1)?.kind==='reservoir' ? jobs.pop() : jobs.find(job=>job.kind==='rail')
  const pins=row=>Object.values(row.pinInfoMap).map(p=>p.net)
  for(const net of new Set(edges)){
    if(!/(^|_)(CLK|SCLK|SCK|MOSI|DIN)$/.test(net)) throw Error("不支持的数字边沿网络 "+net)
    const endpoints=rows.filter(row=>pins(row).includes(net))
    if(endpoints.length!==2 || !endpoints.some(r=>/^U\d+$/.test(r.props.Designator))) throw Error("请确认数字接口端点 "+net)
    for(const pf of [20,100]){
      const c=pf*1e-12
      jobs.push({kind:'bus',net,refs:endpoints.map(row=>row.props.Designator),c,
        label:'数字边沿 '+pf+' pF',model:'等效输出 33 Ω，负载 '+pf+' pF',
        stop:5*33*c,expected:33*c*Math.log(7/3),
        circuit:['Vs in 0 '+volts,'R1 in out 33','C1 out 0 '+c+' IC=0']})
    }
  }
  const thermal=jobs.filter(j=>j.kind==='bus' && !j.label && Math.abs(j.c-100e-12)<1e-18)
  if(temperature && !thermal.length) throw Error('温漂分析需要 100 pF 总线工况')
  for(const job of temperature ? thermal : []){
    for(const temp of [-20,70]){
      const factor=1+(temp-25)*1e-4
      jobs.push({...job,label:temp+' °C · 100 pF',model:'上拉温度系数 +100 ppm/°C',
        expected:job.expected*factor,circuit:[job.circuit[0],'R1 in out '+job.r+' tc1=0.0001',
          job.circuit[2],'.options tnom=25','.temp '+temp]})
    }
  }
  let description
  if(supply.length){
    const supplyPath=supplyModel(rows,plan,storage)
    description=supplyPath.description
    const index=JSON.parse(readFileSync(join(config.tools,'library','index.json'),'utf8'))
    version=index.version
    for(const row of parts){
      const part=row.props['Manufacturer Part']
      if(!part) continue
      const exact=rank(index.models,part).filter(item=>item.match==='exact')
      lookup.push({ref:row.props.Designator,part,count:exact.length,
        sources:exact.map(item=>item.path)})
    }
    jobs.push(...supplyPath.jobs)
  }
  if(!jobs.length) throw Error('请指定与需求相关的仿真项目')
  return {lookup,version,description}
}

export function documentReport({traces,models,hash,plan}) {
  const lines=['# 原理图仿真报告','','## 仿真结果','',
    '| 网络 | 工况 | 测量值 | 关联器件 |','|---|---|---|---|']
  for(const t of traces){
    const name=t.label || (t.kind==='rail'?'储能':t.kind==='bus'?Math.round(t.c*1e12)+' pF':'标称复位')
    const metric=t.metric || (t.kind==='rail'?(t.measured*1000).toFixed(2)+' mV':
      t.kind==='bus'?(t.measured*1e9).toFixed(1)+' ns':(t.measured*1000).toFixed(3)+' ms')
    lines.push('| '+[t.net,name,metric,t.refs.join('、')].join(' | ')+' |')
  }
  lines.push('','## 工况与判据')
  if(traces.some(t=>['rc','bus'].includes(t.kind))) lines.push('','信号上升时间取 30% 至 70%。')
  if(traces.some(t=>t.kind==='rail')) lines.push('','储能按 '+plan.stepMa+' mA、'+plan.holdUs+' µs 计算。')
  for(const net of plan.buses){
    const sweep=traces.filter(t=>t.net===net && !t.label)
    const limit=ns=>Math.max(0,...sweep.filter(t=>t.measured<=ns*1e-9).map(t=>Math.round(t.c*1e12)))
    lines.push('',net+' · 上升时间按 1000 ns / 300 ns 对照，扫描中满足条件的最大负载分别为 '+limit(1000)+' / '+limit(300)+' pF。')
  }
  for(const t of traces.filter(t=>t.kind==='rc'&&!t.label&&t.stats)){
    lines.push('',t.net+' · '+t.stats+'。电阻 ±1%、电容 ±20% 独立均匀分布，固定种子 714，Lcapy 求传递函数，spicelib 扫描电容边界。')
  }
  for(const note of new Set(traces.filter(t=>t.kind==='bus' && t.model).map(t=>t.model))) lines.push('',note)
  if(traces.some(t=>t.kind==='supply')) lines.push('',
    models.description,'','供电波形采用参数化行为模型，上电取 3 ms 终值，阶跃取 1–3 ms 最低值。')
  for(const t of traces.filter(t=>t.kind==='supply')){
    const note=t.label==='输入跌落与恢复'?'（额外压力测试，输入降至 '+(plan.conditions?.sag??3.2)+' V）':''
    lines.push('',t.label+note+' · '+t.model)
  }
  if(models.lookup.length) lines.push('','## 模型检索','', 'MakerMind 模型索引 '+models.version+' · 已编译模型精确匹配数','',
    ...models.lookup.map(m=>'- '+m.ref+' '+m.part+' · '+m.count+' '+m.sources.join('、')))
  lines.push('','网表 SHA-256 · '+hash)
  return lines.join('\n')
}
