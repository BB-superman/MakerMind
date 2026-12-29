export function compareBoardNetlist(components,board){
 const report={paired:0,matchedPads:0,unresolved:0,differenceCount:0,differences:[]}
 const index=items=>{
  const map=new Map()
  for(const item of items){
   if(!item.ref){report.unresolved++;continue}
   map.set(item.ref,map.has(item.ref)?null:item)
  }
  return map
 }
 const sch=index(components.filter(c=>c.boardId===board.boardId&&c.addIntoPcb!==false))
 const pcb=index(board.components)
 for(const ref of new Set([...sch.keys(),...pcb.keys()])){
  const a=sch.get(ref),b=pcb.get(ref)
  if(!a||!b){report.unresolved++;continue}
  report.paired++
  function diff(field,schematic,layout){
   report.differenceCount++
   if(report.differences.length<30)report.differences.push({ref,field,schematic,pcb:layout})
  }
  for(const field of ['uniqueId','name','footprint']){
   if(!a[field]||!b[field])report.unresolved++
   else if(a[field]!==b[field])diff(field,a[field],b[field])
  }
  const pins=new Map()
  for(const pin of a.pins||[]){
   const num=String(pin.number??'').trim()
   if(!num){report.unresolved++;continue}
   pins.set(num,pins.has(num)?null:pin)
  }
  const seen=new Set()
  for(const pad of b.pads||[]){
   const num=String(pad.number??'').trim()
   const pin=pins.get(num)
   seen.add(num)
   if(!pin||pin.noConnected||(!pin.net&&!pad.net)){report.unresolved++;continue}
   if(pin.net!==pad.net)diff('net.'+num,pin.net,pad.net)
   else report.matchedPads++
  }
  for(const num of pins.keys())if(!seen.has(num))report.unresolved++
 }
 return report
}

export function comparisonText(report){
 const example=report.differences.slice(0,4).map(d=>d.ref+' '+({name:'名称',footprint:'封装',uniqueId:'唯一标识'}[d.field]||d.field)+'「'+d.schematic+'」→「'+d.pcb+'」')
 return ' 本地按位号配对 '+report.paired+' 个器件，按编号核对到 '+report.matchedPads+' 个同网焊盘，发现 '+report.differenceCount+' 处差异，'+report.unresolved+' 项未核实。'+(example.length?'原理图 → PCB 示例为 '+example.join('、')+'。':'')+'具体原因仍需查看官方 Import Changes。'
}
