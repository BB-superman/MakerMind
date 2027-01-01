// Native DRC often repeats a whole-project finding in every page snapshot.
export function groupDrc(rows){
  const groups=new Map()
  for(const row of rows){
    const names=String(row.net??'').split('、').map(name=>name.trim())
    let category=row.rule
    if(row.rule==='ONENETNAME' && names.length>1 && names.every(Boolean))
      category=new Set(names).size===1?'重复同名':'异名待查'
    const sheets=[...new Set((row.primitives??[]).map(p=>p.sheet))].sort()
    const key=JSON.stringify([category,row.type,sheets])
    if(!groups.has(key))groups.set(key,{category,type:row.type,sheets,rows:[]})
    groups.get(key).rows.push(row)
  }
  return [...groups.values()]
}

// Spread a row or column from its fixed low-coordinate end. Return proposals
// only. Pin-attached wires must be rerouted before applying any displacement.
export function spreadParts(shot,refs,{axis='y',grid=5,gap=5,limit,keepouts=[]}={}){
  if(!['x','y'].includes(axis) || !Number.isFinite(grid) || grid<=0 || !Number.isFinite(gap) ||
     gap<0 || !Number.isFinite(limit) || !refs.length || new Set(refs).size!==refs.length)
    throw Error('请指定方向、图框边界和器件清单')
  const {parts,bbox}=shot.result
  const min=axis==='y'?'minY':'minX',max=axis==='y'?'maxY':'maxX'
  const selected=parts.filter(p=>refs.includes(p.designator))
  if(selected.length!==refs.length)throw Error('器件未匹配')
  const obstacles=parts.filter(p=>p.componentType==='part' && !selected.includes(p))
    .map(p=>bbox[p.primitiveId]).concat(keepouts)
  selected.sort((a,b)=>a[axis]-b[axis])
  let edge=-Infinity
  return selected.map(part=>{
    const box=bbox[part.primitiveId]
    const shift=Math.max(0,Math.ceil((edge+gap-box[min])/grid)*grid)
    const moved={...box,[min]:box[min]+shift,[max]:box[max]+shift}
    edge=moved[max]
    if(!Number.isFinite(edge) || edge>limit || obstacles.some(b=>
      moved.minX<=b.maxX && moved.maxX>=b.minX && moved.minY<=b.maxY && moved.maxY>=b.minY))
      throw Error('需重新分区 '+part.designator)
    return {ref:part.designator,axis,shift,position:part[axis]+shift}
  })
}

// Return a reviewable plan for an existing drawing. Never guess a library
// binding or recreate a wire with conflicting name attributes.
export function repairPlan(shot,devices){
  const {parts,wires,attrs,draft,errors}=shot.result
  if(draft || errors.length)throw Error('修复前请完整采集图页')
  const names=new Map()
  for(const attr of attrs){
    if(attr.key!=='Name')continue
    if(!names.has(attr.parentPrimitiveId))names.set(attr.parentPrimitiveId,[])
    names.get(attr.parentPrimitiveId).push(attr.value)
  }
  const branches=[],bindings=[],manual=[]
  for(const wire of wires){
    const labels=names.get(wire.primitiveId)??[]
    if(labels.length<2)continue
    const line=wire.line
    if(!wire.net || labels.some(value=>value!==wire.net) ||
       !line?.length || line.length%4 || !line.every(Number.isFinite)){
      manual.push(wire.primitiveId)
      continue
    }
    const paths=[]
    for(let i=0;i<line.length;i+=4)paths.push(line.slice(i,i+4))
    branches.push({id:wire.primitiveId,net:wire.net,paths})
  }
  for(const part of parts){
    if(part.componentType!=='part')continue
    const device=devices[part.designator]
    const name=device?.otherProperty?.Name
    if(!name || name===part.name)continue
    if(!part.supplierId || part.supplierId!==device.supplierId ||
       !device.libraryUuid || part.component?.libraryUuid!==device.libraryUuid ||
       !device.name || part.component.name!==device.name || !/^=\{[^{}]+\}$/.test(name)){
      manual.push(part.designator)
      continue
    }
    bindings.push({id:part.primitiveId,ref:part.designator,previous:part.name,name})
  }
  return {project:shot.project,page:shot.page,branches,bindings,manual}
}

export function auditPages(shots,target){
  if(!shots.length || !Object.keys(target).length)throw Error('缺少快照或连接目标')
  const seen=new Set(),pages=new Set(),issues=[]
  const findings=new Map()
  let pins=0,nc=0
  for(const {project,page,result} of shots){
    if(!project || project!==shots[0].project || !page || pages.has(page) || result.draft ||
       result.doc.uuid!==page || result.doc.parentProjectUuid!==project)throw Error('快照身份异常')
    pages.add(page)
    const data=typeof result.netlist==='string'?JSON.parse(result.netlist):result.netlist
    if(data.projectId && data.projectId!==project)throw Error('网表工程不匹配')
    const rows=new Map()
    for(const row of Object.values(data.components)){
      const ref=row.props.Designator
      if(rows.has(ref) || !Object.hasOwn(target,ref))issues.push([page,ref,'网表重复或多余'])
      rows.set(ref,row)
    }
    for(const key of ['errors','drc']){
      if(key==='drc' && Array.isArray(result.drc)){
        for(const row of result.drc)findings.set(JSON.stringify(row),row)
        continue
      }
      if(!Array.isArray(result[key]) || result[key].length)issues.push([page,key,result[key]])
    }
    if(!Array.isArray(result.overlaps?.overlaps) || result.overlaps.overlaps.length ||
       result.overlaps.uncheckedComponents?.length)issues.push([page,'重叠检查',result.overlaps])
    for(const part of result.parts.filter(p=>p.componentType==='part')){
      const ref=part.designator
      const expected=target[ref],row=rows.get(ref)
      if(seen.has(ref) || !expected || !row || (expected.id && expected.id!==part.primitiveId)){
        issues.push([page,ref,'器件不匹配'])
        continue
      }
      seen.add(ref)
      const missing=new Set(Object.keys(expected.nets))
      for(const pin of result.pins[ref]??[]){
        const key=String(pin.pinNumber),net=expected.nets[key]
        const actual=row.pinInfoMap[key]?.net
        pins++
        if(pin.noConnected)nc++
        if(!missing.delete(key) || (net==='-')!==Boolean(pin.noConnected) || actual!==(net==='-'?'':net))
          issues.push([page,ref,key,net,actual,pin.noConnected])
      }
      for(const key of missing)issues.push([page,ref,key,'缺脚'])
    }
  }
  for(const ref of Object.keys(target))if(!seen.has(ref))issues.push([ref,'缺件'])
  for(const group of groupDrc(findings.values()))issues.push([group.sheets,'drc',group])
  return {pages:pages.size,parts:seen.size,pins,nc,issues}
}
