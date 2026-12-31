import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {repairOffline,actionsFor} from './pcb-repair.mjs'
import {shiftEscapeGroup} from './escape-group.mjs'
import {pcbReference} from './pcb-loop.mjs'

const issue={code:'routeFailed',severity:'hard',net:'BUS',blockedTerminals:[
 {ref:'U1',pin:1,x:.8,y:4,width:.2,clearance:.2}]}
const sealed={...issue,net:'DN',blockedTerminals:[{...issue.blockedTerminals[0],maxPossibleGapMm:.19}]}
test('specific pin diagnosis outranks open duplicates and skips proven fixed pad conflicts',()=>{
 assert.deepEqual(actionsFor(sealed),[])
 const initial={issues:[{code:'open',severity:'hard',net:'DN'},sealed,issue]}
 const dir=mkdtempSync(join(tmpdir(),'pin-'))
 const result=repairOffline({initial,dir,limit:1,trial:()=>{throw Error('unavailable')}})
 assert.equal(result.history[0].action,'shiftEscapeGroup')
 assert.equal(result.history[0].issue.net,'BUS')
 assert.equal(result.history[0].error,'unavailable')
})

test('edge shift keeps the filter vector and rejects a locked group member',()=>{
 const parts=[['U1',.8],['C1',3]].map(([ref,x])=>({ref,x,y:4,width:1,height:1,angle:0,layer:1,footprint:'f'}))
 const board={width:12,height:8,revision:'test',parts,tracks:[],vias:[],pours:[],
  pads:['BUS','GND'].flatMap((net,i)=>parts.map(({ref,x,y})=>({ref,pin:i+1,net,x,y:y+.6*i,width:.3,height:.3,layer:1,shape:'rect'})))}
 const rules={fixedSize:{width:12,height:8},layers:2,minWidth:.2,minClearance:.2,minEdge:.2,
  minAssembly:.2,minDrill:.2,minAnnular:.1,locks:[],access:[],keepouts:[],planes:{},
  alignmentGroups:[],thermalPairs:[],highSpeed:[],differentialPairs:[],supplies:[],
  criticalPairs:[{kind:'filter',a:{ref:'C1',pin:1},b:{ref:'U1',pin:1},maxDistance:3,net:'BUS'}]}
 const original=structuredClone(board)
 const shifted=shiftEscapeGroup(board,pcbReference(board,rules,{}),issue)
 assert.ok(shifted)
 assert.equal(shifted.escapeEdit.dx,.4)
 assert.ok(Math.abs(shifted.board.pads[1].x-shifted.board.pads[0].x-2.2)<1e-8)
 assert.deepEqual(board,original)
 board.parts[1].locked=true
 assert.equal(shiftEscapeGroup(board,pcbReference(board,rules,{}),issue),null)
})
