import assert from 'node:assert/strict'

const nets = row => Object.values(row.pinInfoMap).map(pin=>pin.net)
const named = (row,pattern) => Object.values(row.pinInfoMap).find(pin=>pattern.test(pin.name))?.net
const ref = row => row.props.Designator

export function regulator(rows,rail,ground,part) {
  const matches = rows.filter(row=>named(row,/^(VOUT|OUT|VO)$/i)===rail &&
    named(row,/^(GND|VSS)$/i)===ground && (!part || row.props['Manufacturer Part']===part))
  assert(matches.length===1,'请指定唯一匹配输出和地的稳压器型号')
  const row=matches[0]
  const input=named(row,/^(VIN|IN|VI)$/i)
  assert(input && input!==rail && input!==ground,'请核对稳压器输入')
  const enable=named(row,/^(EN|ENABLE)$/i)
  assert(enable===undefined || enable===input,'独立使能控制需要补充启动模型')
  return {row,input}
}

export function selectPlan(rows,request) {
  if(!request.scope) return request
  const {rail,ground,scope}=request
  const plan={...request,rc:[],buses:[],supply:[],edges:[],storage:false,loadsPf:request.loadsPf??[]}
  const pullups=new Set()
  const grounded=new Set()
  const bus=new Set()
  for(const row of rows){
    const pair=nets(row)
    if(pair.length===2 && /^R\d+$/i.test(ref(row)) && pair.includes(rail))
      pullups.add(pair.find(n=>n!==rail))
    if(pair.length===2 && /^C\d+$/i.test(ref(row)) && pair.includes(ground))
      grounded.add(pair.find(n=>n!==ground))
    for(const pin of Object.values(row.pinInfoMap))
      if(/(^|_)(SDA|SCL)\d*$/i.test(pin.name) || /(^|_)(SDA|SCL)\d*$/i.test(pin.net)) bus.add(pin.net)
  }
  const regular=scope==='daily'
  const changed=rows.find(row=>ref(row)===request.changed)
  assert(regular || scope==='bus' || (scope==='change' && changed),'请明确变更位号或检查范围')
  const affected=new Set(scope==='bus' ? request.networks : changed ? nets(changed) : [])
  if(scope==='bus') assert(affected.size,'请选择通信网络')
  for(const net of pullups){
    if(!net || net===rail || net===ground || (!regular && !affected.has(net))) continue
    if(bus.has(net)) plan.buses.push(net)
    else if(scope!=='bus' && grounded.has(net)) plan.rc.push(net)
  }
  if(scope==='bus') assert(plan.buses.length===affected.size,'请核对通信网络和上拉电阻')
  if(regular || (scope==='change' && !plan.rc.length && !plan.buses.length)){
    const {row,input}=regulator(rows,rail,ground,plan.ldo?.part)
    if(!regular) assert(changed===row || (/^C\d+$/i.test(ref(changed)) && affected.has(ground) &&
      (affected.has(input)||affected.has(rail))),'请为该器件指定对应支路')
    plan.supply=request.supply??['上电','负载阶跃']
  }
  assert(plan.rc.length+plan.buses.length+plan.supply.length,'未找到符合范围的支路')
  return plan
}

const profiles={
  'AP2112K-3.3TRG1':{output:3.3,limit:.6,drop:.25,resistance:.15,source:'AP2112 系列 3.3 V / 600 mA，压差和动态阻抗按项目等效假设'}
}

export function supplyModel(rows,plan,storage){
  const {row,input}=regulator(rows,plan.rail,plan.ground,plan.ldo?.part)
  const part=row.props['Manufacturer Part']
  const profile=plan.ldo || profiles[part]
  assert(profile && part && profile.output===plan.volts && typeof profile.source==='string' && profile.source.trim(),
    '请提供与实际型号、电压一致的稳压器参数及依据')
  const {output,limit,drop,resistance,source}=profile
  const {vin,feed,esr,idle,load,peak,sag}=plan.conditions??{}
  const legacy=!plan.scope && !plan.ldo && profiles[part] && !plan.conditions
  const values=legacy ? [5,.2,.03,.02,.32,.45,3.2] : [vin,feed,esr,idle,load,peak??load,sag??vin]
  assert([...values,output,limit,drop,resistance].every(v=>Number.isFinite(v)&&v>0),'请核对供电和负载参数')
  const [v,r,e,i,l,p,s]=values
  assert(i<=l && i<limit && v-i*r-drop>=output,'请核对输入电压与静态负载')
  const fuse=rows.find(x=>/^F\d+$/.test(ref(x)) && nets(x).includes(input))
  const upstream=fuse && nets(fuse).find(n=>n!==input)
  const protection=[]
  for(const diode of rows.filter(x=>/^D\d+$/.test(ref(x)))){
    const bus=named(diode,/^VBUS$/i) || (diode.props['Manufacturer Part']==='USBLC6-2SC6'
      ? diode.pinInfoMap['5']?.net : undefined)
    if(bus && [input,upstream].includes(bus))
      protection.push(ref(diode)+' 取电 '+bus+(fuse ? (bus===input?'（保险丝后）':'（保险丝前）'):'')+'。仅核对连接，静电钳位需另测。')
  }
  const refs=[...(fuse?[ref(fuse)]:[]),ref(row),...storage.input.refs,...storage.refs]
  const conditions=[
    ['上电','PWL(0 0 1m '+v+')',i,1],
    ['输入跌落与恢复','PWL(0 '+v+' 1m '+v+' 1.1m '+s+' 2m '+s+' 2.1m '+v+')',l,1],
    ['负载阶跃',v,l,1],['降容 50%',v,l,.5],['并发峰值',v,p,1]
  ]
  assert(plan.supply.every(name=>conditions.some(([label])=>name===label)),'未知供电工况')
  const jobs=[]
  for(const [label,wave,current,scale] of conditions){
    if(!plan.supply.includes(label)) continue
    if(!legacy && label==='输入跌落与恢复') assert(s<v,'请指定跌落电压')
    if(!legacy && label==='并发峰值') assert(p>l,'请指定并发峰值')
    assert(current<limit,'负载超出线性模型范围，需要限流模型')
    const c=storage.c*scale
    const low=label==='输入跌落与恢复'?s:v
    const steady=Math.min(output,low-current*r-drop)-current*resistance
    assert(steady>0,'供电条件超出稳压模型范围')
    jobs.push({kind:'supply',label,net:plan.rail,refs,c,amps:current,stop:.003,
      steady,finalVolts:output-i*resistance,
      model:part+' · '+current*1000+' mA · '+(c*1e6).toFixed(2)+' µF',
      circuit:['Vin usb 0 '+wave,'Rfeed usb vin '+r,'Cin vin 0 '+storage.input.value+' IC=0',
        'Btarget target 0 V=max(0,min('+output+',V(vin)-'+drop+'))',
        'Bpass vin out I=max(0,min('+limit+',(V(target)-V(out))/'+resistance+'))',
        'Resr out cap '+e,'Cout cap 0 '+c+' IC=0',
        'Iload out 0 PULSE('+i+' '+current+' 1m 2u 2u 1m 5m)']})
  }
  return {jobs,part,ref:ref(row),description:[source,'输入 '+v+' V，串阻 '+r+' Ω，输入电容 '+(storage.input.value*1e6).toFixed(3)+' µF，ESR '+e+' Ω（输出），静态 '+i*1000+' mA。','等效压差 '+drop+' V，输出阻抗 '+resistance+' Ω，限流 '+limit+' A。',...protection].join(' ')}
}
