import {verifyOnlineAssembly} from '../runtime/mm/online-assembly.mjs'
import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import {normalizeProjectGraph,analyzeProjectGraph} from '../runtime/mm/review.mjs'
import {compareBoardNetlist} from '../runtime/mm/netlist-comparison.mjs'

function snapshot(path){
 const {graph}=JSON.parse(readFileSync(path,'utf8'))
 const header={code:'C124375',packageName:'HDR-TH_2P-P2.54-V-M-1'}
 const selected={J1:header,J2:header,R1:{code:'C25804',packageName:'R0603'},C1:{code:'C14663',packageName:'C0603'}}
 const expectedParts=[
  {id:'J1',pins:{1:'SIG_IN',2:'GND'}},{id:'J2',pins:{1:'SIG_OUT',2:'GND'}},
  {id:'R1',symbol:'RES',value:'10k',pins:{1:'SIG_IN',2:'SIG_OUT'}},
  {id:'C1',symbol:'CAP',value:'100nF',pins:{1:'SIG_OUT',2:'GND'}}
 ]
 const assembly=verifyOnlineAssembly(graph,{uuid:process.env.MM_EXPECTED_RC_UUID||graph.project.uuid,parts:expectedParts,selected})
 assert.deepEqual(assembly.issues,[])
 assert.equal(assembly.evidence.length,8)
 const normalized=normalizeProjectGraph(graph)
 const [board]=normalized.pcbBoards
 const comparison=compareBoardNetlist(normalized.components,board)
 const report=analyzeProjectGraph(normalized)
 const parts=board.components.map(c=>[c.ref,c.x,c.y,c.rotation,c.footprint,c.pads.map(p=>[p.number,p.net]).sort()]).sort()
 const schematic=Object.values(graph.schematicNetlist.components).map(({props,pinInfoMap})=>[props.Designator,props['Supplier Part'],props.Value||'',Object.values(pinInfoMap).map(p=>[p.number,p.net]).sort()]).sort()
 assert.ok(graph.project.uuid)
 assert.equal(board.components.length,4)
 assert.equal(comparison.matchedPads,8)
 assert.equal(report.findings.some(f=>f.ruleId==='OFFICIAL-NETLIST-MISMATCH'),false)
 assert.ok(['failed','passed'].includes(graph.boards[0].pcb.drc?.state))
 assert.deepEqual(schematic,[
  ['C1','C14663','100nF',[['1','SIG_OUT'],['2','GND']]],
  ['J1','C124375','',[['1','SIG_IN'],['2','GND']]],
  ['J2','C124375','',[['1','SIG_OUT'],['2','GND']]],
  ['R1','C25804','10kΩ',[['1','SIG_IN'],['2','SIG_OUT']]]
 ])
 console.log('PCB DRC',graph.boards[0].pcb.drc.state,'issues',report.findings.map(f=>f.title))
 return {uuid:graph.project.uuid,parts,schematic}
}
assert.ok(process.argv[2]&&process.argv[3]&&process.argv[2]!==process.argv[3])
assert.deepEqual(snapshot(process.argv[2]),snapshot(process.argv[3]))
console.log('RC 快照一致，含料号、参数、坐标、方向、封装和引脚网络。此检查不授予制造资格。')
