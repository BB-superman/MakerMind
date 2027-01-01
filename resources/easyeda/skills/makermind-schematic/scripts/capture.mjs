// SDK objects must be serialized inside the bound document.
export function snapshotCode(draft=false){
return `
await guard()
const doc=await eda.dmt_SelectControl.getCurrentDocumentInfo()
const C=eda.sch_PrimitiveComponent
const parts=await C.getAll()
const pins={},bbox={},errors=[]
async function measure(items,fn){
 for(let i=0;i<items.length;i+=12)await Promise.all(items.slice(i,i+12).map(fn))
}
await measure(parts,async c=>{
 const id=c.primitiveId
 if(c.componentType==='part')pins[c.designator]=await C.getAllPinsByPrimitiveId(id)
 bbox[id]=await eda.sch_Primitive.getPrimitivesBBox([id])
})
const attrs=await eda.sch_PrimitiveAttribute.getAll()
const wires=await eda.sch_PrimitiveWire.getAll()
const rects=await eda.sch_PrimitiveRectangle.getAll()
const texts=await eda.sch_PrimitiveText.getAll()
const metrics={}
const items=[...texts,...attrs.filter(a=>a.valueVisible&&['Name','Designator','NET'].includes(a.key))]
await measure(items,async i=>{
 metrics[i.primitiveId]=await eda.sch_Primitive.getPrimitivesBBox([i.primitiveId])
})
const r={doc,metrics,parts,pins,bbox,attrs,wires,rects,texts,errors}
if(${draft}){
 r.draft=true
 r.attrs=attrs.filter(a=>a.valueVisible)
}else for(const [key,fn] of Object.entries({
 netlist:()=>eda.sch_Netlist.getNetlist(),
 overlaps:()=>eda.sch_Document.checkComponentOverlaps(),
 drc:()=>eda.sch_Drc.check(true,false,true),
 svg:async()=>{
   const source=await (await eda.sch_ManufactureData.getSvgFile(doc.name||doc.uuid)).text()
   const sheet=parts.find(p=>p.componentType==='sheet')
   const pages=source.match(/<svg[\\s\\S]*?<\\/svg>/g)||[]
   return pages.find(page=>sheet && page.includes(sheet.primitiveId)) || source
 }
}))try{r[key]=await fn()}catch(e){errors.push([key,e.message])}
const bytes=new TextEncoder().encode(JSON.stringify(r))
let data=''
for(let i=0;i<bytes.length;i+=16384)data+=String.fromCharCode(...bytes.subarray(i,i+16384))
return btoa(data)
`
}
export const captureCode=snapshotCode()
