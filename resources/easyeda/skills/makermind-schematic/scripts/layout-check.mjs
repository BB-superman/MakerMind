import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'

const {result:s} = JSON.parse(readFileSync(process.argv[2],'utf8'))
const parts = s.parts.filter(p=>p.componentType==='part')
const boxes = parts.map(p=>({...s.bbox[p.primitiveId],ref:p.designator}))
const findings = []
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
