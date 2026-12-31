import test from 'node:test'
import assert from 'node:assert/strict'
import {measurePlacement} from '../../resources/easyeda/skills/makermind-hardware/scripts/measure-placement.mjs'
import {measureProcess} from '../../resources/easyeda/skills/makermind-hardware/scripts/measure-process.mjs'

function fixture(){
  const part={ref:'J1',x:10,y:10,width:8,height:8,layer:1,angle:0}
  const pad={...part,net:'GND',width:3,height:3,pin:'A'}
  const board={width:25,height:25,parts:[part],pads:[pad],tracks:[],vias:[]}
  const rules={minEdge:.2,minClearance:.2,minAssembly:.4,layers:2,minDrill:.3,minAnnular:.1}
  return {part,pad,board,rules,process:()=>measureProcess(board,rules,'placement'),
    collision:()=>measurePlacement(board,rules).issues.find(i=>i.code==='clearance')}
}
test('containment vector includes full escape and assembly distance, does not move a lock',()=>{
  const {board,rules,part,collision}=fixture()
  const inner={...part,ref:'C1',x:11,width:2,height:2}
  board.parts.unshift(inner)
  rules.locks=[part]
  assert.deepEqual(collision().separation,{move:'C1',against:'J1',direction:'+x',distanceMm:4.4,dx:4.4,dy:0})
  rules.locks.push(inner)
  assert.equal(collision().separation,undefined)
  rules.locks.pop()
  inner.x+=collision().separation.dx
  assert.equal(collision(),undefined)
})
test('fixed keepout vector resolves a rotated moving body, opposite layers do not conflict',()=>{
  const {board,rules,part}=fixture()
  const zone={ref:'post',width:2,height:2,x:10,y:8,layer:2}
  rules.keepouts=[zone]
  part.angle=45
  const run=()=>measurePlacement(board,rules).issues.filter(i=>i.code==='keepout')
  assert.deepEqual(run(),[])
  zone.layer=1
  const {dx,dy}=run()[0].separation
  part.x+=dx
  part.y+=dy
  assert.deepEqual(run(),[])
})
test('short slot dimension and pin provenance are independent of axis order',()=>{
  const {pad,board,rules,process}=fixture()
  board.vias=[{x:15,y:8,diameter:1,drill:.45,net:'GND'}]
  rules.minSlotWidth=.5
  for(const [drill,drill_h] of [[.25,1.2],[1.2,.25]]){
    Object.assign(pad,{drill,drill_h})
    const r=process()
    assert.deepEqual(r.measurements.drillSource,{kind:'pad',ref:'J1',pin:'A',id:null,at:[10,10],plated:null,slot:true,size:.25})
    assert.equal(r.metrics.manufacturing,0)
    assert.ok(r.issues.some(i=>i.code==='minSlotWidth'))
    assert.ok(r.issues.some(i=>i.code==='minDrill'))
  }
})
test('NPTH holes do not contribute annular rings and missing rules block manufacturing',()=>{
  const {board,rules,process}=fixture()
  board.holes=Array.from({length:4},(_,i)=>({ref:'H'+i,x:2+i*5,y:3,plated:false,drill:2.2}))
  const r=process()
  assert.equal(r.metrics.manufacturing,100)
  assert.equal(r.measurements.minimum.minAnnular,undefined)
  assert.equal(r.measurements.drillSource.plated,false)
  delete rules.minDrill
  assert.equal(process().metrics.manufacturing,null)
})
test('invalid short axis and unsupported via slot cannot silently pass',()=>{
  const {pad,board,process}=fixture()
  Object.assign(pad,{drill:1,drillHeight:0})
  assert.equal(process().metrics.manufacturing,null)
  pad.drillHeight=.5
  assert.ok(process().issues.some(i=>i.code==='rule.minSlotWidth'))
  board.vias=[{x:15,y:8,diameter:1,drill:.45,drill_h:.4,net:'GND'}]
  assert.ok(process().issues.some(i=>i.code==='geometry.viaSlot'))
})
