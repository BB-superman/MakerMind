import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'

const {result:s} = JSON.parse(readFileSync(process.argv[2],'utf8'))
const wires = new Set(s.wires.map(w=>w.primitiveId))
const verticalLabels = s.attrs.filter(a=>wires.has(a.parentPrimitiveId) && a.valueVisible && a.rotation%180)
const diagonal = []
const short = []
const lines = []
let segments = 0
for (const {net,line} of s.wires) {
  assert(line.length && line.length%4===0 && line.every(Number.isFinite),'导线缺少独立线段坐标')
  for (let i=0;i<line.length;i+=4) {
    const [x,y,u,v] = line.slice(i,i+4)
    lines.push({net,minX:Math.min(x,u),maxX:Math.max(x,u),minY:Math.min(y,v),maxY:Math.max(y,v)})
    segments++
    if (x!==u && y!==v) diagonal.push([net,x,y,u,v])
    if (Math.abs(x-u)+Math.abs(y-v)<10) short.push([net,x,y,u,v])
  }
}
const conflicts = []
const measured = []
const labels = s.attrs.filter(a=>a.valueVisible && a.value && ['Name','Designator','NET'].includes(a.key))
for (const item of [...labels,...s.texts]) {
  const box = s.metrics?.[item.primitiveId]
  const value = item.value || item.content
  if (!box) {
    conflicts.push(['missing measurement',value])
    continue
  }
  for (const other of measured) {
    if (box.minX<other.maxX && box.maxX>other.minX && box.minY<other.maxY && box.maxY>other.minY)
      conflicts.push(['text overlap',value,other.value])
  }
  measured.push({...box,value})
  if (item.key!=='Designator') continue
  for (const line of lines) {
    if (box.minX<=line.maxX && box.maxX>=line.minX && box.minY<=line.maxY && box.maxY>=line.minY)
      conflicts.push(['designator-wire',value,line.net])
  }
}
console.log(JSON.stringify({segments,diagonal,short,verticalLabels:verticalLabels.map(a=>a.value),measured:measured.length,conflicts}))
if (diagonal.length || conflicts.length) process.exitCode=1
