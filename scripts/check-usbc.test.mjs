import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {screen} from './check-usbc.mjs'
const {devices}=JSON.parse(readFileSync(new URL('../docs/reports/113-usbc.json',import.meta.url)))
test('replay online USB-C selection with both orientations and shield pads',()=>{
  for(const d of devices)assert.deepEqual(screen(d),d.result,d.code)
  assert.deepEqual(devices.filter(d=>d.result.reason==='candidate').map(d=>d.code),['C9900062935','C9900031540'])
  assert.equal(devices[0].result.below10.length,11)
})
test('reject missing data contact and unmapped pad',()=>{
  const d=devices.find(d=>d.code==='C9900031540')
  assert.equal(screen({...d,pins:d.pins.filter(([id])=>id!=='B6')}).reason,'missing USB2 pins')
  assert.equal(screen({...d,pads:d.pads.filter(([id])=>id!=='A5')}).reason,'pin/pad mismatch')
})
