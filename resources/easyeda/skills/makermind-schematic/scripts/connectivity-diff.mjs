import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'

function extract(file) {
  const {project,page,result:s} = JSON.parse(readFileSync(file,'utf8'))
  assert(project && page && s.doc.uuid === page && s.doc.parentProjectUuid === project)
  const netlist = typeof s.netlist === 'string' ? JSON.parse(s.netlist) : s.netlist
  const rows = Object.values(netlist.components)
  const parts = s.parts.filter(p=>p.componentType==='part')
  assert(parts.length && parts.length===rows.length,'器件数量异常')
  const devices = new Map()
  const pins = new Map()
  for (const {props,pinInfoMap} of rows) {
    const ref = props.Designator
    const part = parts.find(p=>p.designator===ref)
    assert(part && ref && !devices.has(ref),'缺少器件或位号重复 '+ref)
    devices.set(ref,[props.Device,props.Symbol,props.Footprint,part.supplierId,part.manufacturerId,part.name])
    const raw = s.pins[ref]
    assert(raw.length && raw.length===Object.keys(pinInfoMap).length,ref+' 引脚数量异常')
    for (const pin of raw) {
      const key = ref+'.'+pin.pinNumber
      const entry = Object.values(pinInfoMap).find(p=>String(p.number)===String(pin.pinNumber))
      assert(entry && !pins.has(key) && typeof pin.noConnected==='boolean',key+' 引脚信息异常')
      pins.set(key,[pin.pinName,entry.net,pin.noConnected])
    }
  }
  return {project,page,devices,pins}
}

const before = extract(process.argv[2])
const after = extract(process.argv[3])
assert.deepEqual(after,before,'工程、器件或逐脚连接发生变化')
const nets = new Set([...after.pins.values()].map(p=>p[1]).filter(Boolean))
console.log(JSON.stringify({parts:after.devices.size,pins:after.pins.size,nets:nets.size,differences:0}))
