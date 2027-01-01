import {regulator} from './planner.mjs'
import assert from 'node:assert/strict'

export function benches(rows, plan, parse) {
  const {rail,ground,volts,rc,buses,loadsPf,stepMa,holdUs} = plan
  assert(rail && ground && rail!==ground && typeof rail==='string' && typeof ground==='string')
  assert(Array.isArray(rc) && Array.isArray(buses) && Array.isArray(loadsPf))
  assert(!buses.length || loadsPf.length>0,'请指定总线负载')
  const nets = new Set(rows.flatMap(r=>Object.values(r.pinInfoMap).map(p=>p.net)))
  for (const name of [rail,ground,...rc,...buses]) assert(nets.has(name),'网表缺少 '+name)
  assert(new Set([rail,ground,...rc,...buses]).size===2+rc.length+buses.length)
  assert([volts,...loadsPf].every(v=>Number.isFinite(v)&&v>0&&v<=1e6))
  assert(rc.length+buses.length*loadsPf.length<=32,'请分批运行')
  function group(prefix,a,b) {
    const data = rows.filter(row=>{
      const pins=Object.values(row.pinInfoMap).map(p=>p.net)
      return new RegExp('^'+prefix+'[0-9]+$','i').test(row.props.Designator) &&
        pins.length===2 && pins.includes(a) && pins.includes(b)
    })
    assert(data.length,'未找到 '+a+' 与 '+b+' 的 '+prefix+' 支路')
    const values=data.map(({props})=>{
      const value=String(props.Value).replace(/Ω$|F$/,'').replace('μ','u')
      const number=parse(value,prefix==='R'?'resistance':'capacitance')
      assert(number>0 && Number.isFinite(number),'阻容值异常')
      return number
    })
    return {refs:data.map(row=>row.props.Designator),value:prefix==='R'
      ? 1/values.reduce((sum,v)=>sum+1/v,0) : values.reduce((sum,v)=>sum+v,0)}
  }
  const jobs=[]
  for(const net of [...rc,...buses]){
    const r=group('R',rail,net)
    const bus=buses.includes(net)
    const caps=bus ? loadsPf.map(pf=>({refs:[],value:pf*1e-12})) : [group('C',net,ground)]
    for(const c of caps){
      const tau=r.value*c.value
      jobs.push({kind:bus?'bus':'rc',net,refs:[...r.refs,...c.refs],r:r.value,c:c.value,
        stop:5*tau,expected:tau*Math.log(7/3),
        circuit:['Vs in 0 '+volts,'R1 in out '+r.value,'C1 out 0 '+c.value+' IC=0']})
    }
  }
  if(!plan.storage && !plan.supply?.length && (rc.length || buses.length || plan.edges?.length)) return jobs
  const storage=group('C',rail,ground)
  if(plan.supply?.length) storage.input=group('C',regulator(rows,rail,ground,plan.ldo?.part).input,ground)
  if(plan.supply?.length && !plan.storage){
    jobs.push({kind:'reservoir',net:rail,refs:storage.refs,input:storage.input,c:storage.value})
    return jobs
  }
  assert([stepMa,holdUs].every(v=>Number.isFinite(v)&&v>0&&v<=1e6))
  const stop=holdUs*1e-6
  const amps=stepMa*1e-3
  assert(amps*stop/storage.value<volts,'设定负载会把电容完全放空，请缩短观察时间')
  jobs.push({kind:'rail',net:rail,refs:storage.refs,input:storage.input,c:storage.value,stop,
    expected:amps*stop/storage.value,circuit:['C1 out 0 '+storage.value+' IC='+volts,'I1 out 0 '+amps]})
  return jobs
}
