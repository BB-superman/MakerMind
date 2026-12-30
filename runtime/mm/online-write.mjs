import {readTestPoint} from './online-testpoint.mjs'
// Only the main process supplies this manifest, from a confirmed persisted preview.
export function onlineManifest(list){
  if(!list?.approved)throw Error("请先确认完整器件清单")
  return candidateManifest(list)
}

export function candidateManifest(list){
  if(!list.parts?.length || list.parts.length!==list.items?.length)
    throw Error('请先确认完整器件清单')
  const ids=new Set()
  return list.parts.map(p=>{
    const ref=p.id
    if(!/^[A-Z]+\d+$/.test(ref)||ids.has(ref))throw Error('位号异常')
    ids.add(ref)
    const row=list.items.find(x=>x.id===ref)
    const matches=row?.candidates?.filter(d=>d.code===row.choice)
    const d=matches?.[0]
    const testPoint=d?.testPoint===true&&p.symbol==='TEST_POINT'&&p.footprint==='TP0.5'&&d.code==='系统测试点'
    if(matches?.length!==1||row.reason||(!testPoint&&!/^C\d+$/.test(d.code))||!d.symbol||!d.footprint||!d.uuid||!d.packageName)
      throw Error(ref+' 缺少唯一器件')
    const sch=list.schematic?.place?.[ref],pcb=list.plan?.pcb?.place?.[ref]
    for(const pos of [sch,pcb]){
      if(pos?.length!==3||!pos.every(Number.isFinite)||![0,90,180,270].includes(pos[2]))throw Error(ref+' 坐标异常')
    }
    if(Object.keys(p.pins||{}).length!==(testPoint?1:2)||!p.pins[1]||(!testPoint&&!p.pins[2]))throw Error(ref+' 暂不支持该引脚映射')
    return {ref,sch,pcb,testPoint,pins:p.pins,code:d.code,uuid:d.uuid,symbol:d.symbol,footprint:d.footprint,packageName:d.packageName}
  })
}

// Serialized for the isolated CLI host. No free variables or interpolated user code.
export async function writeOnlineStage(eda,{uuid,items,stage},getPoint){
  const devices=async()=>{
    const codes=[...new Set(items.filter(x=>!x.testPoint).map(x=>x.code))]
    const ds=codes.length?await eda.lib_Device.getByLcscIds(codes):[]
    const point=items.some(x=>x.testPoint)?await getPoint(eda):null
    for(const code of codes){
      if(!ds.some(d=>d.otherProperty?.['Supplier Part']===code)){
        const extra=await eda.lib_Device.getByLcscIds([code])
        ds.push(...extra.filter(d=>d.otherProperty?.['Supplier Part']===code))
      }
    }
    return items.map(x=>{
      if(x.testPoint){
        if(!['uuid','symbol','footprint','packageName'].every(k=>point.candidate[k]===x[k]))throw Error('测试点已变化')
        return point.device
      }
      const matches=ds.filter(d=>d.otherProperty?.['Supplier Part']===x.code)
      const d=matches[0]
      if(matches.length!==1||d.uuid!==x.uuid||d.otherProperty.Symbol!==x.symbol||
         d.otherProperty.Footprint!==x.footprint||!d.footprintUuid||!d.symbolUuid)
        throw Error(x.ref+' 在线器件标识变化，请重新预检')
      return d
    })
  }
  if(stage==='inspect'||stage==='pins'){
    const selected=await devices()
    const cache=new Map()
    async function rows(api,id,library){
      const key=library+':'+id
      if(!cache.has(key)){
        const source=await api.getDocumentSource(id,library)
        const records=source.split(/\r?\n/).filter(line=>line.includes('||')).map(line=>{
          const pos=line.indexOf('||')
          const {id,type}=JSON.parse(line.slice(0,pos))
          return {id,type,data:JSON.parse(line.slice(pos+2).trim().replace(/\|$/,''))}
        })
        cache.set(key,records)
      }
      return cache.get(key)
    }
    const evidence=[]
    for(const [i,x] of items.entries()){
      const d=selected[i]
      // readTestPoint has already checked its single pin and 0.5 mm pad.
      let pins=['1'],pads=['1']
      if(!x.testPoint){
        if(d.symbolUuid!==x.symbol||d.footprintUuid!==x.footprint)throw Error(x.ref+' 库关联变化')
        const symbol=await rows(eda.lib_Symbol,x.symbol,d.symbol?.libraryUuid||d.libraryUuid)
        const footprint=await rows(eda.lib_Footprint,x.footprint,d.footprint?.libraryUuid||d.libraryUuid)
        pins=symbol.filter(r=>r.type==='PIN').map(pin=>{
          const attrs=symbol.filter(r=>r.type==='ATTR'&&r.data.parentId===pin.id&&r.data.key==='Pin Number')
          return attrs.length===1?String(attrs[0].data.value):''
        }).sort()
        pads=footprint.filter(r=>r.type==='PAD').map(r=>String(r.data.num)).sort()
      }
      const expected=Object.keys(x.pins).sort()
      if([pins,pads].some(numbers=>numbers.length!==expected.length||numbers.some((n,j)=>n!==expected[j])))
        throw Error(x.ref+' 符号引脚或封装焊盘与配方不符，请改选器件')
      evidence.push({ref:x.ref,code:x.code,pins,pads})
    }
    return stage==='pins'?evidence:true
  }
  if(!uuid||!['schematic','pcb'].includes(stage))throw Error('无效写入目标')
  const project=async()=>{
    if((await eda.dmt_Project.getCurrentProjectInfo())?.uuid!==uuid)throw Error('工程已切换')
  }
  await project()
  const boards=await eda.dmt_Board.getAllBoardsInfo()
  const board=boards[0]
  if(boards.length!==1||board.schematic?.page?.length!==1||!board.schematic.uuid||!board.pcb?.uuid)
    throw Error('板卡或图页不唯一')
  const target=stage==='pcb'?board.pcb.uuid:board.schematic.page[0].uuid
  if(!target)throw Error('缺少目标图页')
  const tab=await eda.dmt_EditorControl.openDocument(target)
  await eda.dmt_EditorControl.activateDocument(tab)
  if(!await eda.dmt_EditorControl.waitForDocumentReady(tab,30000))throw Error('文档未就绪')
  const guard=async()=>{
    await project()
    const doc=await eda.dmt_SelectControl.getCurrentDocumentInfo()
    if(doc?.uuid!==target||(doc.parentProjectUuid&&doc.parentProjectUuid!==uuid))throw Error('文档已切换')
  }
  await guard()
  if(stage==='schematic'){
    const components=eda.sch_PrimitiveComponent,wires=eda.sch_PrimitiveWire
    if((await components.getAll()).length||(await wires.getAll()).length)throw Error('原理图非空，停止重复写入')
    const ds=await devices()
    for(const [i,x] of items.entries()){
      await guard()
      const [px,py,r]=x.sch
      const c=await components.create(ds[i],px,py,undefined,r,false,!x.testPoint,true)
      await guard()
      if(!c||!await components.modify(c,{designator:x.ref}))throw Error(x.ref+' 放置失败')
    }
    const placed=await components.getAll()
    if(placed.length!==items.length)throw Error('器件数量不一致')
    for(const x of items){
      const c=placed.find(v=>v.getState_Designator()===x.ref)
      const pins=await c?.getAllPins()
      if(pins?.length!==(x.testPoint?1:2))throw Error(x.ref+' 引脚数量不符')
      for(const [num,net] of Object.entries(x.pins)){
        const pin=pins.find(p=>String(p.getState_PinNumber())===num)
        if(!pin)throw Error(x.ref+' 缺少引脚 '+num)
        const px=pin.getState_X(),py=pin.getState_Y()
        const dx=px-c.getState_X(),dy=py-c.getState_Y()
        if(![px,py,dx,dy].every(Number.isFinite)||(!dx&&!dy&&!x.testPoint))throw Error('引脚坐标不明确')
        const horizontal=Math.abs(dx)>=Math.abs(dy)
        const line=x.testPoint?[px,py,px,py-30]:[px,py,px+(horizontal?Math.sign(dx)*30:0),py+(horizontal?0:Math.sign(dy)*30)]
        await guard()
        if(!await wires.create(line,net))throw Error('网络写入失败 '+net)
      }
    }
    await guard()
    if(!await eda.sch_Document.save())throw Error('原理图保存失败')
    await guard()
    const raw=await eda.sch_Netlist.getNetlist()
    const rows=Object.values((typeof raw==='string'?JSON.parse(raw):raw).components)
    if(rows.length!==items.length)throw Error('网表器件数量不符')
    for(const x of items){
      const row=rows.find(r=>r.props.Designator===x.ref)
      if(!row||(x.testPoint ? row.props.FootprintName!==x.packageName : row.props['Supplier Part']!==x.code))throw Error(x.ref+' 料号不符')
      const pins=Object.values(row.pinInfoMap)
      if(pins.length!==(x.testPoint?1:2)||!Object.entries(x.pins).every(([n,net])=>pins.some(p=>String(p.number)===n&&p.net===net)))
        throw Error(x.ref+' 网络回读不符，停止 PCB 导入')
    }
    return {count:rows.length}
  }
  const components=eda.pcb_PrimitiveComponent
  if((await components.getAll()).length)throw Error('PCB 非空，禁止重复导入')
  await guard()
  const status=await Promise.race([eda.pcb_Document.importChanges(board.schematic.uuid,true),
    new Promise(resolve=>setTimeout(()=>resolve('pending'),14000))])
  await guard()
  const placed=await components.getAll()
  if(status===false||placed.length!==items.length||!items.every(x=>placed.some(c=>c.getState_Designator()===x.ref)))
    throw Error('PCB 导入未核实，请检查现有工程，勿重复导入')
  for(const x of items){
    const c=placed.find(v=>v.getState_Designator()===x.ref)
    const [px,py,rotation]=x.pcb
    await guard()
    if(!await components.modify(c.getState_PrimitiveId(),{x:px,y:py,rotation}))throw Error(x.ref+' PCB 放置失败')
  }
  await guard()
  if(!await eda.pcb_Document.save())throw Error('PCB 保存失败')
  return {count:placed.length,pending:status==='pending'}
}

export const onlineStageCode='return await ('+writeOnlineStage.toString()+')(eda,__CLI__.args,('+readTestPoint.toString()+'))'
