import test from 'node:test'
import assert from 'node:assert/strict'
import {compareBoardNetlist} from './netlist-comparison.mjs'
import {analyzeProjectGraph} from './review.mjs'

function fixture(){
 const common={boardId:'a',ref:'R1',uniqueId:'gge1',footprint:'R0603'}
 const pins=[{number:'1',net:'IN'},{number:'2',net:'OUT'}]
 const components=[{...common,addIntoPcb:true,name:'10k',pins}]
 const board={boardId:'a',pcbId:'pcb',components:[{...common,name:'R0603',pads:pins.toReversed().map(p=>({...p}))}]}
 return {components,board}
}
test('pin numbers take precedence over order and other boards are isolated',()=>{
 const {components,board}=fixture()
 components.push({...components[0],boardId:'b'})
 const result=compareBoardNetlist(components,board)
 assert.equal(result.matchedPads,2)
 assert.deepEqual(result.differences,[{ref:'R1',field:'name',schematic:'10k',pcb:'R0603'}])
 board.components[0].pads[0].net='GND'
 assert.equal(compareBoardNetlist(components,board).differences[1].field,'net.2')
 components.push(components[0])
 assert.equal(compareBoardNetlist(components,board).paired,0)
})
test('same local connectivity cannot clear an official mismatch or affect unrelated violations',()=>{
 const {components,board}=fixture()
 board.components[0].name='10k'
 const items=[{ruleName:'Import Changes',explanation:'Netlist mismatch'},{ruleName:'Clearance',explanation:'Too close'}]
 const graph={components,pcbBoards:[{...board,nets:[],outline:[]}],sources:{schematicNetlist:'sch_Netlist.getNetlist:json-v2'},officialChecks:{pcbDrc:[{boardId:'a',pcbId:'pcb',checked:true,items}]}}
 const report=analyzeProjectGraph(graph)
 const mismatch=report.findings.find(x=>x.ruleId==='OFFICIAL-NETLIST-MISMATCH')
 assert.equal(report.summary.status,'failed')
 assert.equal(mismatch.evidence.comparison.differenceCount,0)
 assert.deepEqual(mismatch.evidence.raw,items[0])
 assert.equal(report.findings.find(x=>x.ruleId==='OFFICIAL-PCB-DRC').evidence.comparison,undefined)
})
test('distinct unconnected pads on one PCB retain separate official findings',()=>{
 const {components,board}=fixture()
 const items=board.components[0].pads.map((pad,i)=>{
  pad.padId='pad'+i
  return {ruleName:'Common',errorType:'No Connection',obj1:pad.padId,explanation:'Common'}
 })
 const report=analyzeProjectGraph({components,pcbBoards:[{...board,nets:[],outline:[]}],officialChecks:{pcbDrc:[{boardId:'a',pcbId:'pcb',checked:true,items}]}})
 const disconnected=report.findings.filter(f=>f.ruleId==='OFFICIAL-PCB-DRC')
 assert.equal(disconnected.length,2)
 assert.ok(disconnected.some(f=>f.message.includes('R1.1 · IN')))
 assert.ok(disconnected.some(f=>f.message.includes('R1.2 · OUT')))
})
