import test from 'node:test'
import assert from 'node:assert/strict'
import {climateFrames} from './c3-frame-search.mjs'
import {c3MmInput} from './c3-mm-adapter.mjs'
import {planMechanicalIntent} from './mechanical-intent.mjs'
import {measurePlacement} from '../../resources/easyeda/skills/makermind-hardware/scripts/measure-placement.mjs'

const boxes={J1:[200,60],J2:[194,205],U2:[300,450],R1:[40,20],C3:[40,20],
 SW1:[140,100],SW2:[140,100],SW3:[140,100]}
const design={name:'C3Climate',board:{layers:2,width:2200,height:1700},
 parts:Object.keys(boxes).map(id=>({id,pins:{},...({
  J1:{footprint:{name:'HDR_4P_I2C'}},J2:{lcsc:'C165948',powerEntry:true}
 })[id]}))}
const geometry={footprints:Object.entries(boxes).map(([ref,[x,y]])=>({ref,
 bbox:{x1:-x,x2:x,y1:-y,y2:ref==='J2'?123:y},
 pads:ref==='J2'?[{num:'A1',at:[0,0],net:'GND',width:10,height:10}]:[]}))}
const frames=(d=design,c={})=>climateFrames(d,geometry,{constraints:{fixedSize:{width:35,height:35},...c}})

test('access follows rotated USB and exchanged control banks on all four board edges',()=>{
 const all=frames()
 assert.equal(all.length,8)
 for(const f of all){
  const place={R1:[400,400,0],C3:[500,400,0],...f.anchors}
  const {board,rules}=c3MmInput({...design,board:{layers:2,width:f.w/.0254,height:f.h/.0254}},
   geometry,{...f,place})
  assert.equal(rules.access.length,5)
  for(const a of rules.access){
   assert.equal(a.angle,place[a.ref][2])
   assert.equal(a.assemblyVerified,false)
   assert.equal(a.side,a.ref==='J2'?f.usbSide:a.ref==='J1'?
    ({top:'bottom',bottom:'top',left:'right',right:'left'})[f.buttonSide]:f.buttonSide)
   assert.equal(a.width,(a.ref==='J1'?400:a.ref==='J2'?388:200)*.0254)
  }
  assert.deepEqual(planMechanicalIntent(board,rules).unresolved,[])
  const issues=b=>measurePlacement(b,rules).issues.filter(i=>['setback','orientation','blocked_access'].includes(i.code))
  assert.deepEqual(issues(board),[])
  const usb=board.parts.find(p=>p.ref==='J2')
  usb.x=usb.y=17.5
  assert.ok(issues(board).some(i=>i.code==='setback'))
 }
})

test('preserve explicit constraints and never substitute a side port for a vertical header',()=>{
 const d=structuredClone(design)
 Object.assign(d.parts[0],{lcsc:'C2905435',matingDirection:'vertical'})
 const access=[{ref:'SW1',side:'right',angle:0,width:9,depth:2}]
 for(const f of frames(d,{access})){
  assert.deepEqual(f.constraints.access.filter(a=>a.ref==='SW1'),access)
  assert.ok(!f.constraints.access.some(a=>a.ref==='J1'))
 }
 assert.equal(access.length,1)
})
