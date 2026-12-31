import test from 'node:test'
import assert from 'node:assert/strict'
import {hardwareSkillPrompt,agentGuidance} from './skills.mjs'
import {routeTree} from './route-tree.mjs'
import {routePolicy} from './route-policy.mjs'
import {findPath} from './path-search.mjs'

test('adopted upstream guidance retains local constraints and a separate explicit-only recipe',()=>{
  const sch=hardwareSkillPrompt('整理原理图和网络标签')
  assert.match(sch,/只用网络标签.*相邻同地脚.*不叠加 GND/)
  assert.equal(hardwareSkillPrompt('整理网格标签'),sch)
  const pcb=hardwareSkillPrompt('设计PCB，检查布线')
  assert.match(pcb,/先模块后板框.*去耦贴近服务脚/)
  assert.match(pcb,/电源干线.*不穿芯片下方.*先差分再普通信号.*地铜最后铺/)
  assert.match(pcb,/禁用官方自动布线/)
  assert.match(pcb,/先保连通与无违规.*短 45°.*仅同阶段/)
  assert.doesNotMatch(pcb,/并铺 GND|再布差分对与普通信号|先铺铜|全部显式接线/)
  assert.doesNotMatch(agentGuidance(['H6'],{explicitTracks:true}),/包含 GND|先铺铜/)
})

// Fixed-placement conflict derived from easyeda-agent's fixed-route-order case, MIT.
// A greedy horizontal trace cuts off B's short vertical connection.
const mm=n=>n*.0254
const board={width:mm(300),height:mm(200),tracks:[],vias:[],
  pads:[[30,100],[270,100],[150,115],[150,85]].map(([x,y],i)=>({
    ref:'J'+i,pin:'1',net:i<2?'A':'B',x:mm(x),y:mm(y),shape:'circle',layer:1,width:mm(6),height:mm(6)
  }))}
const rules={layers:2,minWidth:mm(4),minClearance:mm(5),minEdgeMm:mm(5),gridMm:mm(10),maxVias:0,maxExpanded:50000}
const run=opts=>routeTree(board,routePolicy(board,{...rules,...opts}),findPath)
test('short shared channels reorder movable blockers and keep both nets intact',()=>{
  const baseline=run({autoCorridor:false}),auto=run({}),explicit=run({maxDetourMm:mm(40)})
  for(const r of [auto,explicit]){
    assert.deepEqual(r.failures,[])
    assert.equal(r.board.vias.length,0)
    assert.deepEqual(new Set(r.board.tracks.map(t=>t.net)),new Set(['A','B']))
    assert.ok(r.events.some(e=>e.action==='reroute'&&e.displaced==='A'))
    assert.ok(r.lengthMm<baseline.lengthMm)
  }
  assert.equal(board.tracks.length,0)
})
test('zero detour is binding and a protected peer is never ripped up',()=>{
  const r=run({maxDetourMm:0,protectedNets:['A']})
  assert.equal(r.failures.length,1)
  assert.equal(r.failures[0].net,'B')
  assert.deepEqual(r.board.tracks.map(t=>t.net),['A'])
  assert.deepEqual(run({protectedNets:['A']}).failures,[])
})
