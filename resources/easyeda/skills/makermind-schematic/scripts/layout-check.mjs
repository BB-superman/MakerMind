import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'

const {result:s} = JSON.parse(readFileSync(process.argv[2],'utf8'))
const parts = s.parts.filter(p=>p.componentType==='part')
const boxes = parts.map(p=>({...s.bbox[p.primitiveId],ref:p.designator}))
const findings = []
// Multi-sheet exports contain a separate title table for each sheet ID.
const sheet = s.parts.find(p=>p.componentType==='sheet')
const cells = []
for(const match of (s.svg || '').matchAll(/<rect id="table-([^"]+)-fill-rect" x="([^"]+)" y="([^"]+)" width="([^"]+)" height="([^"]+)"/g)){
  if(!sheet || !match[1].startsWith(sheet.primitiveId+'-'))continue
  const [x,y,w,h]=match.slice(2).map(Number)
  cells.push({minX:x,maxX:x+w,minY:-y-h,maxY:-y})
}
if(cells.length){
  const objects = [...boxes]
  for(const item of [...s.texts,...s.attrs.filter(a=>a.valueVisible)]){
    const box=s.metrics[item.primitiveId]
    if(box && item.parentPrimitiveId!==sheet.primitiveId)
      objects.push({...box,ref:item.content||item.value||item.primitiveId})
  }
  for(const r of s.rects)objects.push({minX:r.topLeftX,maxX:r.topLeftX+r.width,
    minY:r.topLeftY-r.height,maxY:r.topLeftY,ref:r.primitiveId})
  for(const wire of s.wires){
    const line=wire.line
    for(let i=2;i<line.length;i+=2){
      const [x,y,u,v]=line.slice(i-2,i+2)
      if(x===u||y===v)objects.push({minX:Math.min(x,u),maxX:Math.max(x,u),
        minY:Math.min(y,v),maxY:Math.max(y,v),ref:wire.primitiveId})
    }
  }
  for(const b of objects){
    if(cells.some(c=>b.maxX>c.minX && b.minX<c.maxX && b.maxY>c.minY && b.minY<c.maxY))
      findings.push(['title-block',b.ref])
  }
}
for (const [i,b] of boxes.entries()) {
  assert(b.maxX>b.minX && b.maxY>b.minY,'缺少尺寸 '+b.ref)
  for (const a of boxes.slice(i+1)) {
    if (a.maxX>b.minX && a.minX<b.maxX && a.maxY>b.minY && a.minY<b.maxY)
      findings.push(['overlap',a.ref,b.ref])
  }
  if (s.rects.length && !s.rects.some(r=>b.minX>=r.topLeftX && b.maxX<=r.topLeftX+r.width &&
      b.maxY<=r.topLeftY && b.minY>=r.topLeftY-r.height)) findings.push(['outside',b.ref])
}
assert(parts.length && !s.errors.length && Array.isArray(s.drc))
assert(s.overlaps.checkedCount>=parts.length && !s.overlaps.uncheckedComponents.length)
console.log(JSON.stringify({parts:parts.length,findings,drc:s.drc,overlaps:s.overlaps.overlaps}))
if (findings.length || s.drc.length || s.overlaps.overlaps.length) process.exitCode=1
