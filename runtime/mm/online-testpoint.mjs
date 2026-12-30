// Serialized for EDA. Source IDs are from the bundled TEST_POINT and TP0.5 templates.
export async function readTestPoint(eda){
  const library='0819f05c4eef4c71ace90d822a990e87'
  const uuid='d45be48edf5f4f4eb9e20c75671b7f3b'
  const symbol='0ef2c756326f421eab3c316c79eda910'
  const footprint='e44e8913964d4a4db53eb387244727d6'
  const device=await eda.lib_Device.get(uuid,library)
  const a=device?.association
  if(device?.uuid!==uuid||device.libraryUuid!==library||a?.symbolUuid!==symbol||
    a.footprintUuid!==footprint||a.symbol?.libraryUuid!==library||a.footprint?.libraryUuid!==library)
    throw Error('测试点库关联不匹配')
  function records(source){
    return source.split(/\r?\n/).filter(line=>line.includes('||')).map(line=>{
      const i=line.indexOf('||')
      const {id,type}=JSON.parse(line.slice(0,i))
      return {id,type,data:JSON.parse(line.slice(i+2).trim().replace(/\|$/,''))}
    })
  }
  const pads=records(await eda.lib_Footprint.getDocumentSource(footprint,library)).filter(x=>x.type==='PAD')
  const p=pads[0]?.data
  if(pads.length!==1||p.num!=='1'||p.layerId!==1||p.hole!==null||p.padType!=='TEST'||
    p.defaultPad?.padType!=='ELLIPSE'||p.defaultPad.width!==19.685||p.defaultPad.height!==19.685)
    throw Error('测试点不是 0.5 mm 单圆形顶层焊盘')
  const rows=records(await eda.lib_Symbol.getDocumentSource(symbol,library))
  const pins=rows.filter(x=>x.type==='PIN')
  const numbers=rows.filter(x=>x.type==='ATTR'&&x.data.key==='Pin Number'&&x.data.parentId===pins[0]?.id)
  if(pins.length!==1||numbers.length!==1||numbers[0].data.value!=='1')throw Error('测试点引脚不匹配')
  return {device,candidate:{code:'系统测试点',name:device.name,packageName:'Test-Point-0.5mm',
    description:'顶层圆形测试焊盘，不计入采购',uuid,symbol,footprint,testPoint:true}}
}
